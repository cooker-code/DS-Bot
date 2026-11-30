import { execFile } from 'node:child_process'
import { realpath } from 'node:fs/promises'
import { promisify } from 'node:util'
import { advanceLifecycle, ensureLifecycle, publishRequirements } from './project-lifecycle.js'

const run = promisify(execFile)
const commitId = value => typeof value === 'string' && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(value) ? value.toLowerCase() : undefined
const itemIdOf = (card, version, node) => card.planItemLinks?.[version + ':' + node] ?? version + ':' + node

function roundAndNode(card, number) {
  if (!Number.isSafeInteger(number) || number < 1) throw new Error('adoptedRounds must contain positive round numbers.')
  const round = card.rounds?.[number - 1], binding = round?.planNode
  const plan = binding && card.plans?.find(item => item.version === binding.version)
  const node = plan?.nodes[binding.node - 1]
  if (!round || !binding || !plan || !node) throw new Error('Adopted round ' + number + ' no longer identifies a historical plan node.')
  if (!round.submittedAt || !round.result || !binding.acceptedAt || binding.block || binding.supersededBy)
    throw new Error('Adopted round ' + number + ' must have a real submitted and accepted result without a block or supersession.')
  return { round, binding, plan, node, number, itemId: itemIdOf(card, plan.version, binding.node) }
}

function oldStage(node, round) {
  if (node.stage) return node.stage
  if (node.mergeToDev || round.integration || round.mergeReceipt) return 'integration'
  return node.independentReview ? 'testing' : 'development'
}

function receiptsFor(record, requirementsVersion) {
  const { round, binding, plan, node, number, itemId } = record
  const stage = oldStage(node, round)
  const artifact = round.mainReview?.commit ?? round.validation?.candidates?.[0] ?? binding.artifact
  const base = { receiptId: 'legacy-round:' + number + ':' + stage, stage, effective: true, itemId, round: number,
    planVersion: plan.version, requirementsVersion, artifact, at: round.submittedAt }
  if (node.mergeToDev) return [
    { ...base, receiptId: 'legacy-round:' + number + ':testing', stage: 'testing', itemId: itemId + ':testing', result: 'passed', targetKind: 'candidate',
      artifact: round.validation?.candidates?.[0] ?? round.mergeReceipt?.commit ?? artifact, independent: Boolean(node.independentReview) },
    { ...base, receiptId: 'legacy-round:' + number + ':integration', stage: 'integration', result: 'merged', targetKind: 'local',
      repository: round.integration?.repository ?? round.mergeReceipt?.repository ?? node.repository, targetRef: round.integration?.branch ?? 'dev' },
  ]
  if (stage === 'testing') return [{ ...base, result: 'passed', targetKind: round.validation ? 'candidate' : node.deliveryKind ?? 'other',
    independent: Boolean(node.independentReview && binding.inputs?.every(input => cardRoundOwner(record, input) !== round.ownerId)) }
  ]
  if (stage === 'integration') return [{ ...base, result: 'merged', targetKind: 'local', repository: round.integration?.repository ?? round.mergeReceipt?.repository ?? node.repository,
    targetRef: round.integration?.branch ?? 'dev' }]
  const deliveryKind = node.deliveryKind ?? (node.writePaths?.length ? 'code' : 'other')
  return [{ ...base, result: 'completed', targetKind: deliveryKind === 'code' ? 'commit' : deliveryKind }]
}

function cardRoundOwner(record, input) { return record.card?.rounds?.[input.round - 1]?.ownerId }

function probeFor(record) {
  const { round, node, number } = record
  if (oldStage(node, round) === 'integration') {
    const merge = commitId(round.integration?.commit ?? round.mergeReceipt?.mergeCommit)
    const source = commitId(round.mergeReceipt?.commit ?? round.integration?.candidate ?? round.validation?.candidates?.[0])
    return { round: number, kind: 'integration', repository: round.integration?.repository ?? round.mergeReceipt?.repository ?? node.repository,
      candidate: source, mergeCommit: merge, targetRef: round.integration?.branch ?? 'dev' }
  }
  const candidate = commitId(round.mainReview?.commit)
  if (candidate) return { round: number, kind: 'commit', repository: round.mainReview.repository ?? node.repository, commit: candidate,
    branch: round.mainReview.branch }
}

const deliveryKindOf = node => node.deliveryKind ?? (node.writePaths?.length ? 'code' : 'other')

// This projects the old canonical plan; it deliberately does not persist a
// second checklist. Accepted legacy rounds are pending until explicitly adopted.
export function legacyLifecycleProjection(card) {
  const plan = card?.plans?.at(-1), adopted = new Set(card?.lifecycle?.adoptedRounds ?? [])
  if (!card?.lifecycle?.migratedAt || !plan || plan.version !== card.lifecycle.migratedPlanVersion) return
  const byNode = new Map()
  for (const [index, round] of (card.rounds ?? []).entries()) {
    const binding = round.planNode
    if (binding?.version === plan.version && !binding.supersededBy) byNode.set(binding.node, { round, number: index + 1, binding })
  }
  const nodes = []
  for (const node of plan.nodes) {
    const historical = byNode.get(node.no), itemId = itemIdOf(card, plan.version, node.no), adoptedRound = historical && adopted.has(historical.number)
    const actualStatus = !historical ? 'pending' : historical.binding.acceptedAt || historical.round.result ? 'submitted' :
      historical.round.startedAt ? 'running' : historical.round.assignedAt ? 'assigned' : 'pending'
    const base = { ...node, itemId, planVersion: plan.version, round: historical?.number, ownerId: historical?.round.ownerId ?? node.ownerId,
      deliveryKind: deliveryKindOf(node), status: adoptedRound ? 'completed' : actualStatus, dependsOn: (node.dependsOn ?? []).map(no => itemIdOf(card, plan.version, no)) }
    if (node.mergeToDev && adoptedRound) nodes.push({ ...base, itemId: itemId + ':testing', title: node.title + ' (historical validation)', stage: 'testing', legacyItemId: itemId }, { ...base, stage: 'integration' })
    else nodes.push({ ...base, stage: node.stage ?? (node.independentReview ? 'testing' : 'development') })
  }
  const receipts = (card.lifecycle.receipts ?? []).filter(receipt => adopted.has(receipt.round) && receipt.planVersion === plan.version && receipt.requirementsVersion === card.lifecycle.requirements?.version)
  return { nodes, receipts }
}

export function prepareLegacyLifecycleReconciliation(card, args = {}) {
  if (!card || card.lifecycle) throw new Error('Controlled reconciliation applies only to the original historical card without a lifecycle contract.')
  if (!Array.isArray(args.adoptedRounds) || !args.adoptedRounds.length || new Set(args.adoptedRounds).size !== args.adoptedRounds.length)
    throw new Error('Identify distinct existing historical delivery rounds to adopt; reconciliation cannot set done.')
  const requirementsV2 = args.requirementsV2 ?? args.plan, acceptanceCriteria = args.acceptanceCriteria ?? args.acceptance
  if (typeof requirementsV2 !== 'string' || !requirementsV2.trim() || typeof acceptanceCriteria !== 'string' || !acceptanceCriteria.trim())
    throw new Error('Controlled reconciliation needs a coordinator-supplied requirements v2 and acceptance criteria.')
  const records = args.adoptedRounds.map(number => ({ ...roundAndNode(card, number), card }))
  const nodes = records.flatMap(record => {
    const base = { itemId: record.itemId, no: record.binding.node, title: record.node.title, ownerId: record.round.ownerId,
      stage: oldStage(record.node, record.round), deliveryKind: deliveryKindOf(record.node), status: 'completed', round: record.number, planVersion: record.plan.version, dependsOn: [] }
    return record.node.mergeToDev ? [{ ...base, itemId: base.itemId + ':testing', title: base.title + ' (historical validation)', stage: 'testing', legacyItemId: base.itemId }, base] : [base]
  })
  const requirementsVersion = args.requirementsVersion ?? 2
  const receipts = records.flatMap(record => receiptsFor(record, requirementsVersion))
  const probes = records.map(probeFor).filter(Boolean)
  const problems = []
  for (const receipt of receipts) {
    if (!receipt.artifact) problems.push({ round: receipt.round, reason: 'The accepted historical result has no immutable artifact or candidate.' })
    if (receipt.stage === 'integration' && (!receipt.repository || !receipt.targetRef || !receipt.artifact)) problems.push({ round: receipt.round, reason: 'The historical integration receipt lacks repository, target or merge evidence.' })
  }
  for (const record of records) {
    if (deliveryKindOf(record.node) === 'code' && !commitId(record.round.mainReview?.commit))
      problems.push({ round: record.number, reason: 'The accepted historical code delivery has no verified mainReview commit.' })
    if ((oldStage(record.node, record.round) === 'testing' || record.node.mergeToDev) &&
        (!record.node.independentReview || !(record.binding.inputs ?? []).every(input => cardRoundOwner(record, input) !== record.round.ownerId)))
      problems.push({ round: record.number, reason: 'Historical testing does not prove independence from its real input authors.' })
  }
  return { cardId: card.id, adoptedRounds: [...args.adoptedRounds], requirementsVersion, requirementsV2: requirementsV2.trim(), acceptanceCriteria: acceptanceCriteria.trim(),
    analysisSources: args.analysisSources, completionPolicy: args.completionPolicy, nodes, receipts, probes, problems }
}

async function git(repository, ...args) {
  return (await run('git', ['--no-optional-locks', '-c', 'core.hooksPath=/dev/null', '-C', repository, ...args],
    { timeout: 30000, maxBuffer: 1024 * 1024, env: { ...process.env, LC_ALL: 'C', GIT_TERMINAL_PROMPT: '0' } })).stdout.trim()
}

export async function verifyLegacyGitEvidence(prepared) {
  const proofs = [], problems = [...prepared.problems]
  for (const probe of prepared.probes) {
    const repository = await realpath(probe.repository).catch(() => undefined)
    if (!repository) { problems.push({ round: probe.round, reason: 'Historical repository is unavailable for read-only verification.' }); continue }
    if (probe.kind === 'commit') {
      const type = await git(repository, 'cat-file', '-t', probe.commit).catch(() => '')
      if (type !== 'commit') problems.push({ round: probe.round, reason: 'Historical delivery commit is absent from its repository.' })
      else proofs.push({ round: probe.round, kind: 'commit', repository, commit: probe.commit })
    } else {
      const [candidateType, mergeType, target] = await Promise.all([
        probe.candidate && git(repository, 'cat-file', '-t', probe.candidate).catch(() => ''),
        git(repository, 'cat-file', '-t', probe.mergeCommit).catch(() => ''),
        git(repository, 'rev-parse', '--verify', 'refs/heads/' + probe.targetRef + '^{commit}').catch(() => ''),
      ])
      if (!probe.candidate || candidateType !== 'commit' || mergeType !== 'commit' || !target) { problems.push({ round: probe.round, reason: 'Historical merge evidence is incomplete in the repository.' }); continue }
      const [candidateInMerge, mergeInTarget] = await Promise.all([
        git(repository, 'merge-base', '--is-ancestor', probe.candidate, probe.mergeCommit).then(() => true, error => error.code === 1 ? false : Promise.reject(error)),
        git(repository, 'merge-base', '--is-ancestor', probe.mergeCommit, target).then(() => true, error => error.code === 1 ? false : Promise.reject(error)),
      ])
      if (!candidateInMerge || !mergeInTarget) problems.push({ round: probe.round, reason: 'The recorded candidate→merge→target ancestry chain cannot be proven.' })
      else proofs.push({ round: probe.round, kind: 'integration', repository, candidate: probe.candidate, mergeCommit: probe.mergeCommit, targetRef: probe.targetRef, target })
    }
  }
  return { proofs, problems }
}

export function applyLegacyLifecycleReconciliation(card, prepared, verified, actor, { now } = {}) {
  if (card?.id !== prepared?.cardId || card.lifecycle) throw new Error('Reconciliation must apply to the unchanged original historical card.')
  if (verified?.problems?.length || prepared.problems?.length) return { applied: false, problems: [...(prepared.problems ?? []), ...(verified?.problems ?? [])] }
  const proofRounds = new Set((verified?.proofs ?? []).map(proof => proof.round))
  if (prepared.probes.some(probe => !proofRounds.has(probe.round))) return { applied: false, problems: [{ reason: 'Every historical Git probe needs a successful read-only proof before migration.' }] }
  ensureLifecycle(card, { migration: true, now })
  if (Object.hasOwn(card, 'status')) { card.lifecycle.legacyStatus = card.status; delete card.status }
  card.lifecycle.adoptedRounds = [...prepared.adoptedRounds]
  card.lifecycle.migratedPlanVersion = Math.max(...prepared.nodes.map(node => node.planVersion))
  const projection = legacyLifecycleProjection(card)
  publishRequirements(card, { expectedRevision: 0, migration: true, requirementsVersion: prepared.requirementsVersion, requirementsV2: prepared.requirementsV2,
    acceptanceCriteria: prepared.acceptanceCriteria, analysisSources: prepared.analysisSources, executionPlan: { version: Math.max(...projection.nodes.map(node => node.planVersion)), nodes: projection.nodes },
    completionPolicy: prepared.completionPolicy }, actor, { now })
  const result = advanceLifecycle(card, { nodes: projection.nodes, receipts: prepared.receipts, now })
  return { applied: true, result }
}
