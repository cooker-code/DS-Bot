import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { realpath } from 'node:fs/promises'
import { promisify } from 'node:util'
import { isDeepStrictEqual } from 'node:util'
import { projectRepository } from './project-branches.js'
import { executionNode } from './project-plan.js'
import { currentBinding } from './project-recovery.js'

const run = promisify(execFile)
const commitId = value => typeof value === 'string' && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(value) ? value.toLowerCase() : undefined
const clone = value => structuredClone(value)

async function git(repository, ...args) {
  return (await run('git', ['--no-optional-locks', '-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', '-C', repository, ...args], {
    timeout: 30000, maxBuffer: 8 * 1024 * 1024, env: { ...process.env, LC_ALL: 'C', GIT_TERMINAL_PROMPT: '0' },
  })).stdout.trim()
}

function policyOf(card) {
  const integration = card?.lifecycle?.policy?.completionPolicy?.integration
  if (!integration?.required) throw new Error('Git integration is not required by this task lifecycle policy.')
  if (!integration.authorizationId) throw new Error('The integration policy has no user authorization reference.')
  return integration
}

function authorizationOf(room, card, policy) {
  const bindings = room?.taskRoleBindings
  const all = bindings?.integrationAuthorizations
  const authorization = Array.isArray(all) ? all.find(item => item?.id === policy.authorizationId) : undefined
  const frozen = card?.lifecycle?.roleSnapshot?.integrationAuthorization
  if (!authorization || authorization.by !== 'user' || !frozen || frozen.id !== authorization.id) throw new Error('The referenced Git integration authorization is unavailable, not user-created, or not frozen in the published role policy.')
  if (!['local', 'remote'].includes(authorization.targetKind) || !Array.isArray(authorization.operations))
    throw new Error('The referenced Git integration authorization is malformed.')
  for (const key of ['repository', 'targetKind', 'targetRef', 'operations']) {
    if (policy[key] != null && !isDeepStrictEqual(authorization[key], policy[key])) throw new Error('The referenced Git integration authorization no longer matches the published policy.')
    if (frozen[key] != null && !isDeepStrictEqual(frozen[key], authorization[key]))
      throw new Error('The current Git authorization differs from the published authorization snapshot.')
  }
  return authorization
}

function sameRole(round, node, actor) {
  return !!round && !!node && round.ownerId === actor && node.ownerId === actor && !round.result && !round.failedAt &&
    !round.planNode?.block && !round.planNode?.supersededBy
}

function directInputs(card, round) {
  return (round?.planNode?.inputs ?? []).map(input => ({ input, round: card.rounds?.[input.round - 1] })).filter(item => item.round)
}

// The integration node may depend on testing, which in turn depends on development.
// Follow only durable dispatched inputs; caller-provided commits never participate.
function developmentCandidates(card, round, seen = new Set()) {
  const number = card.rounds?.indexOf(round) + 1
  if (!number || seen.has(number)) return []
  seen.add(number)
  const node = executionNode(card, round)
  if (node?.stage === 'development') return commitId(round.mainReview?.commit) ? [{ round: number, commit: round.mainReview.commit.toLowerCase(), repository: round.mainReview.repository, branch: round.mainReview.branch }] : []
  return directInputs(card, round).flatMap(item => developmentCandidates(card, item.round, seen))
}

function testedCandidate(card, round) {
  const testing = directInputs(card, round).map(item => ({ ...item, node: executionNode(card, item.round) })).find(item => item.node?.stage === 'testing')
  if (!testing) return undefined
  const candidate = testing.round.validation?.candidates?.[0] ?? testing.round.mainReview?.commit
  return commitId(candidate) ? candidate.toLowerCase() : undefined
}

function operationId(card, round, candidate, authorization) {
  return 'integration-' + createHash('sha256').update(JSON.stringify([card.id, card.plans?.at(-1)?.version, card.rounds.indexOf(round) + 1,
    candidate, authorization.id, authorization.repository, authorization.targetKind, authorization.targetRef])).digest('hex').slice(0, 24)
}

function appendOperation(card, value) {
  const operations = card.lifecycle.integrationOperations ??= []
  const existing = operations.find(item => item.id === value.id)
  if (existing) return existing
  operations.push(value)
  return value
}

function issueInput(kind, reason, round, node, evidence) {
  return { kind, stage: 'integration', itemId: node?.itemId, round, reason, evidence, waitingFor: 'Task assistant coordination' }
}

async function report(rt, room, card, input, actor) {
  if (typeof rt.reportTaskIssue === 'function') return rt.reportTaskIssue(room.id, card.id, input, actor)
}

async function saveIntent(rt, room, taskId, operation) {
  let created = false
  await rt.save({ required: true, mutate() {
    const card = rt.roomOf(room.id)?.projectCards?.[taskId]
    if (!card?.lifecycle || card.lifecycle.terminal) throw new Error('The task lifecycle is no longer available for Git integration.')
    const existing = appendOperation(card, operation)
    created = existing === operation
    if (created) return () => { card.lifecycle.integrationOperations = (card.lifecycle.integrationOperations ?? []).filter(item => item.id !== operation.id) }
  } })
  return { created, operation: rt.roomOf(room.id)?.projectCards?.[taskId]?.lifecycle?.integrationOperations?.find(item => item.id === operation.id) }
}

async function saveOutcome(rt, room, taskId, id, update) {
  await rt.save({ required: true, mutate() {
    const card = rt.roomOf(room.id)?.projectCards?.[taskId]
    const operation = card?.lifecycle?.integrationOperations?.find(item => item.id === id)
    if (!card || !operation) throw new Error('The saved Git integration intent is unavailable.')
    const before = clone(card)
    try { update(card, operation) } catch (error) {
      for (const key of Object.keys(card)) delete card[key]
      Object.assign(card, before)
      throw error
    }
    return () => {
      for (const key of Object.keys(card)) delete card[key]
      Object.assign(card, before)
    }
  } })
}

async function resolveLocalRepository(rt, room, authorization) {
  const repository = await projectRepository(rt, room, authorization.repository)
  const authorized = await realpath(authorization.repository).catch(() => undefined)
  if (!authorized || repository !== authorized) throw new Error('The authorized local repository path no longer resolves exactly; obtain a fresh user authorization.')
  return repository
}

async function isAncestor(repository, candidate, target) {
  try { await git(repository, 'merge-base', '--is-ancestor', candidate, target); return true }
  catch (error) { if (error.code === 1) return false; throw error }
}

async function checkedLocalTarget(repository, targetRef) {
  const [branch, dirty] = await Promise.all([
    git(repository, 'symbolic-ref', '--quiet', '--short', 'HEAD').catch(() => undefined),
    git(repository, 'status', '--porcelain=v1', '--untracked-files=all'),
  ])
  if (branch !== targetRef) throw new Error('The local checkout HEAD is not the authorized target branch; do not checkout automatically.')
  if (dirty) throw new Error('The authorized target checkout has uncommitted or untracked changes.')
}

function recoveryDecision(card, operationId) {
  return card?.lifecycle?.issues?.some(issue => issue.evidence === operationId && issue.state === 'resolved' && issue.decisions?.length)
}

function requireOperation(authorization, operation) {
  if (!authorization.operations.includes(operation)) throw new Error('The user authorization does not permit ' + operation + '.')
}

function sourceDispatch(rt, source, actor, taskId) {
  if (!source?.exchangeId) throw new Error('Use the saved protocol work for this integration execution.')
  const work = rt.state?.works?.[source.exchangeId]
  const dispatchId = work?.dispatchId ?? source.exchangeId
  if (work && (work.taskId !== taskId || (work.to && work.to !== actor))) throw new Error('The protocol work is not assigned to this integration role.')
  return dispatchId
}

async function gh(args, { cwd } = {}) {
  return (await run('gh', args, { cwd, timeout: 30000, maxBuffer: 8 * 1024 * 1024,
    env: { ...process.env, LC_ALL: 'C', GH_PROMPT_DISABLED: '1', GIT_TERMINAL_PROMPT: '0' } })).stdout.trim()
}

function githubProvider() {
  const json = async (repository, number) => JSON.parse(await gh(['pr', 'view', String(number), '--repo', repository,
    '--json', 'number,state,mergedAt,mergeCommit,headRefName,headRefOid,baseRefName,url']))
  return {
    async target({ repository, targetRef }) { return (await gh(['api', `repos/${repository}/git/ref/heads/${targetRef}`, '--jq', '.object.sha'])).trim() },
    async find({ repository, targetRef, headRef }) {
      const rows = JSON.parse(await gh(['pr', 'list', '--repo', repository, '--base', targetRef, '--head', headRef,
        '--state', 'open', '--json', 'number,state,mergedAt,mergeCommit,headRefName,headRefOid,baseRefName,url']))
      return rows[0]
    },
    async push({ candidate, headRef, localRepository }) {
      await git(localRepository, 'push', 'origin', `${candidate}:refs/heads/${headRef}`)
    },
    async verifyOrigin({ repository, localRepository }) {
      const url = await git(localRepository, 'remote', 'get-url', 'origin')
      const match = /(?:github\.com[/:])([^/\s:]+)\/([^/\s]+?)(?:\.git)?\/?$/.exec(url)
      if (!match || `${match[1]}/${match[2]}`.toLowerCase() !== repository.toLowerCase()) throw new Error('The local origin does not point to the authorized GitHub repository.')
    },
    async create({ repository, targetRef, headRef, title, body }) {
      const url = await gh(['pr', 'create', '--repo', repository, '--base', targetRef, '--head', headRef, '--title', title, '--body', body])
      const match = /\/(\d+)\/?$/.exec(url); if (!match) throw new Error('GitHub did not return a pull-request URL.')
      return json(repository, match[1])
    },
    async inspect({ repository, number }) { return json(repository, number) },
    async merge({ repository, number, candidate }) {
      await gh(['pr', 'merge', String(number), '--repo', repository, '--merge', '--match-head-commit', candidate])
      return json(repository, number)
    },
  }
}

function remoteBranch(candidate) {
  const value = candidate.branch
  if (typeof value !== 'string' || !value || value.startsWith('-') || value.startsWith('refs/')) throw new Error('The verified development receipt has no safe feature branch for a pull request.')
  return value
}

async function remoteIntegration(rt, { authorization, candidate, expectedTargetCommit, localRepository, card, initialPull, onPull }) {
  const provider = rt.githubIntegrationProvider ?? githubProvider()
  const target = await provider.target({ repository: authorization.repository, targetRef: authorization.targetRef })
  if (target !== expectedTargetCommit) throw new Error('The remote target changed from the expected baseline; do not merge a stale observation.')
  const headRef = remoteBranch(candidate)
  let pull = initialPull ?? await provider.find({ repository: authorization.repository, targetRef: authorization.targetRef, headRef })
  if (pull && (pull.baseRefName !== authorization.targetRef || pull.headRefOid !== candidate.commit)) throw new Error('The existing pull request does not match the fixed candidate and target.')
  if (!pull) {
    requireOperation(authorization, 'push')
    await provider.verifyOrigin?.({ repository: authorization.repository, localRepository })
    await provider.push({ repository: authorization.repository, candidate: candidate.commit, headRef, localRepository })
    requireOperation(authorization, 'create-pr')
    pull = await provider.create({ repository: authorization.repository, targetRef: authorization.targetRef, headRef,
      title: `Task ${card.id} integration`, body: `Integrates verified delivery ${candidate.commit}.` })
  }
  if (pull.headRefOid !== candidate.commit || pull.baseRefName !== authorization.targetRef) throw new Error('GitHub pull-request verification failed after creation.')
  await onPull?.({ number: pull.number, url: pull.url })
  requireOperation(authorization, 'merge-pr')
  const merged = await provider.merge({ repository: authorization.repository, number: pull.number, candidate: candidate.commit })
  if (merged.state !== 'MERGED' || !merged.mergeCommit?.oid) throw new Error('GitHub did not confirm the pull request as merged.')
  const actualTarget = await provider.target({ repository: authorization.repository, targetRef: authorization.targetRef })
  if (actualTarget !== merged.mergeCommit.oid) throw new Error('GitHub merged the pull request but the target ref does not match the confirmed merge commit.')
  return { mergeCommit: merged.mergeCommit.oid, pullRequest: { number: merged.number, url: merged.url }, target: actualTarget }
}

async function finalizeIntegration(rt, room, taskId, roundNumber, node, candidate, authorization, operation, checks) {
  await saveOutcome(rt, room, taskId, operation.id, (current, saved) => {
    saved.checks = checks; saved.checkedAt = Date.now()
    const active = current.rounds?.[roundNumber - 1]
    const receipt = { receiptId: 'integration:' + saved.id, stage: 'integration', effective: true, result: 'merged', itemId: node.itemId, round: roundNumber,
      planVersion: saved.planVersion, requirementsVersion: saved.requirementsVersion, artifact: saved.mergeCommit, candidate: candidate.commit, mergeCommit: saved.mergeCommit,
      ...(saved.pullRequest ? { pullRequest: saved.pullRequest } : {}), checks: structuredClone(checks), targetKind: authorization.targetKind,
      targetRef: authorization.targetRef, repository: authorization.repository, actualRepository: saved.repository,
      authorizationId: authorization.id, at: Date.now() }
    current.lifecycle.receipts ??= []
    if (!current.lifecycle.receipts.some(item => item.receiptId === receipt.receiptId)) current.lifecycle.receipts.push(receipt)
    active.result ??= `Integrated ${candidate.commit} into ${authorization.targetRef} at ${saved.mergeCommit}.`
    active.submittedAt ??= Date.now()
    rt.stageFormalProjectResult?.(current, active, active.result)
  })
  await rt.queueProjectAdvance?.(room.id, taskId)
  await rt.flushLifecycleOutbox?.(room.id, taskId)
  return { taskId, round: roundNumber, operationId: operation.id, candidate: candidate.commit, mergeCommit: operation.mergeCommit, targetRef: authorization.targetRef, status: 'merged' }
}

export async function integrateProjectTask(rt, room, args, actor, { source, session } = {}) {
  const taskId = args?.taskId?.toLowerCase?.() ?? source?.taskId
  const card = rt.roomOf(room?.id)?.projectCards?.[taskId]
  if (!room || rt.roomOf(room.id) !== room || !card || card.lifecycle?.schemaVersion !== 1) throw new Error('Read the current lifecycle task before Git integration.')
  const roundNumber = args?.round
  const round = card.rounds?.[roundNumber - 1], node = executionNode(card, round)
  if (!Number.isSafeInteger(roundNumber) || node?.stage !== 'integration' || !sameRole(round, node, actor) || !round.startedAt || !currentBinding(card, round))
    throw new Error('Use the current dispatched integration node assigned to this role.')
  if (sourceDispatch(rt, source, actor, taskId) !== round.dispatchId) throw new Error('Use the dispatched integration work, not an unrelated chat.')
  const policy = policyOf(card), authorization = authorizationOf(room, card, policy)
  if (typeof rt.taskRoleAllows !== 'function' || !rt.taskRoleAllows(card.lifecycle.roleSnapshot, rt.taskRoleForNode?.(node) ?? 'git-integration', actor, 'git-integration'))
    throw new Error('The current actor is not enabled for the Git integration role.')
  const candidates = developmentCandidates(card, round)
  if (candidates.length !== 1) throw new Error('The integration inputs must resolve to exactly one verified development commit.')
  const candidate = candidates[0]
  const tested = testedCandidate(card, round)
  const testing = card.lifecycle.stages?.testing?.state
  if (testing === 'completed' && tested !== candidate.commit) throw new Error('The completed test evidence does not match the verified development commit.')
  if (!['completed', 'not_applicable'].includes(testing)) throw new Error('Development is ready, but testing has not passed or been legally marked not applicable.')
  if (card.lifecycle.stages?.development?.state !== 'completed') throw new Error('The development stage is not completed.')

  const expectedBase = commitId(args?.expectedTargetCommit ?? args?.expectedBase)
  if (!expectedBase) throw new Error('Supply the full expectedTargetCommit from the current Git observation.')
  if (authorization.targetKind === 'remote') {
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(authorization.repository)) {
      await report(rt, room, card, issueInput('remote_integration_unsupported', 'The authorized remote is not a supported GitHub owner/repository target.', roundNumber, node, authorization.id), actor)
      throw new Error('The authorized remote target is not supported by the installed GitHub provider.')
    }
    const localRepository = candidate.repository ? await projectRepository(rt, room, candidate.repository) : undefined
    const operation = { id: operationId(card, round, candidate.commit, authorization), state: 'intent', stage: 'integration', itemId: node.itemId,
      round: roundNumber, planVersion: round.lifecycleBinding?.planVersion ?? card.plans?.at(-1)?.version, requirementsVersion: round.lifecycleBinding?.requirementsVersion,
      candidate: candidate.commit, expectedTargetCommit: expectedBase, repository: authorization.repository, targetKind: authorization.targetKind, targetRef: authorization.targetRef,
      authorizationId: authorization.id, actor, source: source.exchangeId, session, intendedAt: Date.now() }
    const intent = await saveIntent(rt, room, taskId, operation)
    const newIntent = intent.created
    const expectedTargetCommit = intent.operation.expectedTargetCommit
    try {
      const savePull = async pullRequest => saveOutcome(rt, room, taskId, operation.id, (current, saved) => { saved.pullRequest = pullRequest; saved.prObservedAt = Date.now() })
      if (!newIntent) {
        const old = rt.roomOf(room.id).projectCards[taskId].lifecycle.integrationOperations.find(item => item.id === operation.id)
        const provider = rt.githubIntegrationProvider ?? githubProvider()
        if (old.state === 'unknown' && !recoveryDecision(card, operation.id)) throw new Error('The uncertain remote operation requires a saved assistant resolution before recovery.')
        let recovered = old.pullRequest
        if (!recovered?.number) {
          const found = await provider.find({ repository: authorization.repository, targetRef: authorization.targetRef, headRef: remoteBranch(candidate) })
          if (found) {
            if (found.baseRefName !== authorization.targetRef || found.headRefOid !== candidate.commit) throw new Error('The recovered pull request does not match the fixed candidate and target.')
            recovered = { number: found.number, url: found.url }; await savePull(recovered)
          } else {
            const target = await provider.target({ repository: authorization.repository, targetRef: authorization.targetRef })
            if (!recoveryDecision(card, operation.id) || target !== expectedTargetCommit) throw new Error('The missing remote pull-request receipt requires a saved assistant decision and unchanged target before recovery.')
            const remote = await remoteIntegration(rt, { authorization, candidate, expectedTargetCommit, localRepository, card, onPull: savePull })
            await saveOutcome(rt, room, taskId, operation.id, (current, saved) => { saved.state = 'merged'; saved.mergeCommit = remote.mergeCommit; saved.pullRequest = remote.pullRequest; saved.recoveredAt = Date.now() })
          }
        }
        if (recovered?.number) {
          const checked = await provider.inspect({ repository: authorization.repository, number: recovered.number })
          if (checked.state === 'MERGED' && checked.mergeCommit?.oid && checked.headRefOid === candidate.commit && checked.baseRefName === authorization.targetRef) {
            await saveOutcome(rt, room, taskId, operation.id, (current, saved) => { saved.state = 'merged'; saved.mergeCommit = checked.mergeCommit.oid; saved.recoveredAt = Date.now() })
          } else if (checked.state === 'OPEN' && checked.headRefOid === candidate.commit && checked.baseRefName === authorization.targetRef) {
            const remote = await remoteIntegration(rt, { authorization, candidate, expectedTargetCommit, localRepository, card, initialPull: checked, onPull: savePull })
            await saveOutcome(rt, room, taskId, operation.id, (current, saved) => { saved.state = 'merged'; saved.mergeCommit = remote.mergeCommit; saved.pullRequest = remote.pullRequest; saved.recoveredAt = Date.now() })
          } else throw new Error('The previous remote integration intent remains unresolved; ask the task assistant to coordinate it.')
        }
      } else {
        const remote = await remoteIntegration(rt, { authorization, candidate, expectedTargetCommit, localRepository, card, onPull: savePull })
        await saveOutcome(rt, room, taskId, operation.id, (current, saved) => { saved.state = 'merged'; saved.mergeCommit = remote.mergeCommit; saved.pullRequest = remote.pullRequest; saved.completedAt = Date.now() })
      }
    } catch (error) {
      await saveOutcome(rt, room, taskId, operation.id, (current, saved) => { saved.state = 'unknown'; saved.error = String(error.message ?? error); saved.checkedAt = Date.now() })
      await report(rt, room, card, issueInput('remote_integration_unknown', String(error.message ?? error), roundNumber, node, operation.id), actor)
      throw error
    }
    const saved = rt.roomOf(room.id).projectCards[taskId].lifecycle.integrationOperations.find(item => item.id === operation.id)
    return finalizeIntegration(rt, room, taskId, roundNumber, node, candidate, authorization, saved, [{ name: 'github-pr-merge', state: 'passed', pullRequest: saved.pullRequest, at: Date.now() }])
  }
  if (authorization.targetKind !== 'local') throw new Error('The authorized integration target kind is unsupported.')
  const repository = await resolveLocalRepository(rt, room, authorization)
  if (candidate.repository && await realpath(candidate.repository).catch(() => undefined) !== repository)
    throw new Error('The development receipt repository does not match the authorized integration repository.')
  if (!authorization.operations.includes('merge') && !authorization.operations.includes('local-merge')) throw new Error('The user authorization does not permit a local merge.')
  const operation = { id: operationId(card, round, candidate.commit, authorization), state: 'intent', stage: 'integration', itemId: node.itemId,
    round: roundNumber, planVersion: round.lifecycleBinding?.planVersion ?? card.plans?.at(-1)?.version, requirementsVersion: round.lifecycleBinding?.requirementsVersion,
    candidate: candidate.commit, expectedTargetCommit: expectedBase, repository, targetKind: authorization.targetKind, targetRef: authorization.targetRef, authorizationId: authorization.id,
    actor, source: source?.exchangeId, session, intendedAt: Date.now() }
  const intent = await saveIntent(rt, room, taskId, operation)
  const newIntent = intent.created
  const expectedTargetCommit = intent.operation.expectedTargetCommit
  const target = 'refs/heads/' + authorization.targetRef
  let base
  try {
    await checkedLocalTarget(repository, authorization.targetRef)
    base = await git(repository, 'rev-parse', '--verify', target + '^{commit}')
    if (!newIntent && intent.operation.state === 'unknown' && !recoveryDecision(card, operation.id))
      throw new Error('The uncertain local operation requires a saved assistant resolution before recovery.')
    if (!newIntent && intent.operation.state !== 'merged') {
      if (!await isAncestor(repository, candidate.commit, base)) throw new Error('The saved local operation has no verified merge result; ask the task assistant to coordinate it.')
      await saveOutcome(rt, room, taskId, operation.id, (current, saved) => { saved.state = 'merged'; saved.mergeCommit = base; saved.recoveredAt = Date.now() })
    }
    if (newIntent && base !== expectedTargetCommit) throw new Error('The target branch changed from the expected baseline; do not merge a stale observation.')
    if (newIntent && await isAncestor(repository, candidate.commit, base)) {
      await saveOutcome(rt, room, taskId, operation.id, (current, saved) => { saved.state = 'merged'; saved.mergeCommit = base; saved.completedAt = Date.now(); saved.alreadyContained = true })
    } else if (newIntent) {
      await git(repository, 'merge', '--no-ff', '--no-edit', candidate.commit)
      const mergeCommit = await git(repository, 'rev-parse', '--verify', target + '^{commit}')
      if (!await isAncestor(repository, candidate.commit, mergeCommit)) throw new Error('Git reported success but the target does not contain the candidate.')
      await saveOutcome(rt, room, taskId, operation.id, (current, saved) => { saved.state = 'merged'; saved.mergeCommit = mergeCommit; saved.completedAt = Date.now() })
    }
  } catch (error) {
    const current = await git(repository, 'rev-parse', '--verify', target + '^{commit}').catch(() => undefined)
    if (current && await isAncestor(repository, candidate.commit, current).catch(() => false)) {
      await saveOutcome(rt, room, taskId, operation.id, (card, saved) => { saved.state = 'unknown'; saved.observedTarget = current; saved.error = String(error.message ?? error); saved.checkedAt = Date.now() })
      await report(rt, room, card, issueInput('integration_unknown', 'Git command outcome is uncertain; the target now contains the candidate and requires assistant verification before any retry.', roundNumber, node, operation.id), actor)
    } else {
      await git(repository, 'merge', '--abort').catch(() => {})
      await saveOutcome(rt, room, taskId, operation.id, (card, saved) => { saved.state = 'failed'; saved.error = String(error.message ?? error); saved.failedAt = Date.now() })
      await report(rt, room, card, issueInput('integration_conflict', 'Authorized local merge failed: ' + String(error.message ?? error), roundNumber, node, operation.id), actor)
    }
    throw error
  }
  try {
    const mergeCommit = rt.roomOf(room.id).projectCards[taskId].lifecycle.integrationOperations.find(item => item.id === operation.id).mergeCommit
    const diff = await git(repository, 'diff', '--check', expectedTargetCommit + '..' + mergeCommit)
    const saved = rt.roomOf(room.id).projectCards[taskId].lifecycle.integrationOperations.find(item => item.id === operation.id)
    return await finalizeIntegration(rt, room, taskId, roundNumber, node, candidate, authorization, saved,
      [{ name: 'git-diff-check', state: 'passed', output: diff, at: Date.now() }])
  } catch (error) {
    await saveOutcome(rt, room, taskId, operation.id, (current, saved) => { saved.state = 'merged'; saved.postMergeError = String(error.message ?? error); saved.postMergeFailedAt = Date.now() })
    await report(rt, room, card, issueInput('integration_post_merge', String(error.message ?? error), roundNumber, node, operation.id), actor)
    throw error
  }
}

export function install(rt) { Object.assign(rt, { integrateProjectTask: (room, args, actor, context) => integrateProjectTask(rt, room, args, actor, context) }) }
