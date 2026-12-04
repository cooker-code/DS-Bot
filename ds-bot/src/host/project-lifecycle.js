import { isDeepStrictEqual } from 'node:util'
import { assertQuestionAdoption, evaluateTaskReadiness, hasHistoricalAnswerCompletion, readinessError } from './project-question-state.js'
import { taskInputError } from './task-action-contracts.js'

// Lifecycle facts are kept on the task card.  Callers supply node views so this
// module cannot introduce a project-plan import cycle or a second TODO store.
export const LIFECYCLE_SCHEMA_VERSION = 1
export const lifecycleStages = ['requirements', 'development', 'testing', 'integration', 'overall']
export const lifecycleStageStates = ['pending', 'running', 'blocked', 'failed', 'completed', 'stale', 'not_applicable']
const issueStates = new Set(['open', 'decided', 'waiting', 'resolved'])
const terminalKinds = new Set(['stopped', 'cancelled', 'deleted', 'parent_completed'])

const text = (value, label, max = 4000) => {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw taskInputError('Supply ' + label + ' (up to ' + max + ' characters).')
  return value.trim()
}
const at = value => Number.isFinite(value) ? value : Date.now()
const actorId = actor => typeof actor === 'string' ? actor : actor?.id
const policyStage = (policy, stage) => policy?.completionPolicy?.[stage] ?? policy?.[stage]
const planVersionOf = (card, nodes) => Math.max(0, ...(nodes ?? []).map(n => n.planVersion ?? n.version ?? 0), card.plans?.at(-1)?.version ?? 0)

function bump(lifecycle, now) {
  lifecycle.revision = (lifecycle.revision ?? 0) + 1
  lifecycle.updatedAt = now
}
function blankLifecycle(now) {
  return { schemaVersion: LIFECYCLE_SCHEMA_VERSION, revision: 0, createdAt: now, updatedAt: now,
    stages: Object.fromEntries(lifecycleStages.map(stage => [stage, { state: 'pending' }])), receipts: [], issues: [] }
}

// Existing cards stay on their historical contract until an explicit migration.
export function ensureLifecycle(card, { create = false, migration = false, now } = {}) {
  if (!card || typeof card !== 'object') throw taskInputError('A task card is required.')
  if (card.lifecycle?.schemaVersion === LIFECYCLE_SCHEMA_VERSION) return card.lifecycle
  if (card.lifecycle) throw taskInputError('Unsupported lifecycle schema.')
  if (!create && !migration) return undefined
  const lifecycle = blankLifecycle(at(now))
  if (migration) lifecycle.migratedAt = at(now)
  card.lifecycle = lifecycle
  return lifecycle
}
function assertRevision(lifecycle, expectedRevision) {
  if (expectedRevision != null && expectedRevision !== lifecycle.revision) throw taskInputError('Read the current lifecycle revision before changing this task.', 'TASK_REVISION_CONFLICT')
}
function normalPolicy(raw) {
  if (!raw || typeof raw !== 'object') throw taskInputError('Supply completionPolicy for development, testing and integration.')
  const completionPolicy = {}
  for (const stage of ['development', 'testing', 'integration']) {
    const source = raw.completionPolicy?.[stage] ?? raw[stage]
    if (!source || typeof source.required !== 'boolean') throw taskInputError('Supply completionPolicy.' + stage + '.required.')
    const item = { required: source.required }
    for (const key of ['reason', 'targetKind', 'targetRef', 'repository', 'authorizationId']) if (source[key] != null) item[key] = text(source[key], 'completionPolicy.' + stage + '.' + key, 2000)
    if (source.independent != null) item.independent = Boolean(source.independent)
    if (!item.required && !item.reason) throw taskInputError('Explain why ' + stage + ' is not applicable.')
    completionPolicy[stage] = item
  }
  return { completionPolicy, humanAcceptanceRequired: Boolean(raw.humanAcceptanceRequired), ...(raw.version != null ? { version: raw.version } : {}) }
}
function planReference(plan) {
  if (!plan || typeof plan !== 'object') return plan
  return { version: plan.version, itemIds: Array.isArray(plan.nodes) ? plan.nodes.map(node => node.itemId).filter(Boolean) : plan.itemIds }
}

// A08.  It saves v2, acceptance, a *reference* to the canonical plan, and the
// completion policy under one optimistic lifecycle revision.
export function publishRequirements(card, args = {}, actor, { now } = {}) {
  const lifecycle = ensureLifecycle(card, { create: args.create === true, migration: args.migration === true, now })
  if (!lifecycle) throw taskInputError('This existing task has no lifecycle contract; migrate it explicitly first.')
  if (lifecycle.terminal) throw taskInputError('A stopped task cannot publish new requirements.')
  assertRevision(lifecycle, args.expectedRevision)
  const changedAt = at(now)
  const requirementsV2 = args.requirementsV2 ?? args.requirements
  const acceptanceCriteria = args.acceptanceCriteria ?? args.acceptance
  const executionPlan = args.executionPlan ?? args.plan
  if (requirementsV2 == null || acceptanceCriteria == null || executionPlan == null) throw taskInputError('Supply requirementsV2, acceptanceCriteria and executionPlan.')
  const version = args.requirementsVersion ?? args.version ?? 2
  if (!Number.isSafeInteger(version) || version < 1) throw taskInputError('requirementsVersion must be a positive integer.')
  assertQuestionAdoption(card, args.questionIds ?? [])
  const requirements = { version, requirementsV2, acceptanceCriteria, executionPlan: planReference(executionPlan),
    ...(args.questionIds?.length ? { questionIds: [...args.questionIds] } : {}),
    ...(args.analysisSources != null ? { analysisSources: args.analysisSources } : {}) }
  const readiness = evaluateTaskReadiness(card, undefined, 'publish', { requirements, planVersion: executionPlan.version })
  if (!readiness.ready) throw readinessError(readiness)
  const policy = normalPolicy(args.completionPolicy ?? args.policy)
  const previous = lifecycle.requirements
  if (!previous && version !== 2) throw taskInputError('The first lifecycle requirements submission is v2.')
  if (previous && version < previous.version) throw taskInputError('Requirements versions cannot move backwards.')
  if (previous && version === previous.version) {
    const sameRequirements = isDeepStrictEqual({ version: previous.version, requirementsV2: previous.requirementsV2, acceptanceCriteria: previous.acceptanceCriteria,
      executionPlan: previous.executionPlan, ...(previous.questionIds?.length ? { questionIds: previous.questionIds } : {}), ...(previous.analysisSources != null ? { analysisSources: previous.analysisSources } : {}) }, requirements)
    if (!sameRequirements || !isDeepStrictEqual(lifecycle.policy, policy)) throw taskInputError('That requirements version already has different details.')
    return lifecycleView(card, { now: changedAt })
  }
  if (previous && version !== previous.version + 1) throw taskInputError('Requirements versions must advance one version at a time.')
  lifecycle.requirements = { ...requirements, submittedAt: changedAt, submittedBy: actorId(actor) }
  lifecycle.policy = policy
  lifecycle.stages.requirements = { state: 'completed', completedAt: changedAt, completedBy: actorId(actor), requirementsVersion: version }
  for (const stage of ['development', 'testing', 'integration', 'overall']) lifecycle.stages[stage] = { state: 'pending' }
  bump(lifecycle, changedAt)
  return lifecycleView(card, { now: changedAt })
}

function receiptStage(receipt) {
  const stage = receipt?.stage ?? receipt?.kind
  return ['development', 'testing', 'integration', 'acceptance'].includes(stage) ? stage : undefined
}
function successful(receipt, stage) {
  if (!receipt?.effective || receipt.voidedAt || receipt.supersededAt) return false
  const result = receipt.result ?? receipt.status
  return stage === 'testing' ? ['passed', 'pass', 'completed', 'success'].includes(result) : ['completed', 'success', 'merged', 'approved', 'passed', 'pass'].includes(result)
}
function receiptKey(receipt) { return receipt.receiptId ?? [receiptStage(receipt), receipt.itemId, receipt.round, receipt.planVersion, receipt.targetRef, receipt.artifact].map(v => v ?? '').join('|') }
function mergeReceipts(lifecycle, receipts, now) {
  let changed = false
  for (const raw of receipts ?? []) {
    const stage = receiptStage(raw)
    if (!stage) throw taskInputError('A lifecycle receipt must name development, testing, integration or acceptance.')
    if (raw.effective !== true) throw taskInputError('Only an explicit effective receipt can advance a lifecycle.')
    if (stage !== 'acceptance' && (!raw.itemId || !Number.isSafeInteger(raw.round))) throw taskInputError('A lifecycle receipt must name its work item and execution round.')
    const receipt = { ...raw, stage, at: raw.at ?? now, recordedAt: now }
    const previous = lifecycle.receipts.find(item => receiptKey(item) === receiptKey(receipt))
    if (previous) {
      if (raw.at == null) receipt.at = previous.at
      const previousFacts = { ...previous }, receiptFacts = { ...receipt }
      for (const key of ['recordedAt', 'supersededAt', 'voidedAt']) {
        delete previousFacts[key]
        delete receiptFacts[key]
      }
      if (!isDeepStrictEqual(previousFacts, receiptFacts)) throw taskInputError('A lifecycle receipt ID cannot be reused with different facts.')
      for (const key of ['supersededAt', 'voidedAt']) {
        if (previous[key] == null && raw[key] != null) { previous[key] = raw[key]; changed = true }
      }
    } else { lifecycle.receipts.push(receipt); changed = true }
  }
  return changed
}
function latestReceipt(lifecycle, stage, planVersion, requirementVersion) {
  return lifecycle.receipts.filter(receipt => receiptStage(receipt) === stage && successful(receipt, stage) &&
    (planVersion == null || receipt.planVersion == null || receipt.planVersion === planVersion) &&
    (requirementVersion == null || receipt.requirementsVersion == null || receipt.requirementsVersion === requirementVersion)).at(-1)
}
function receiptMeetsPolicy(receipt, policy) {
  if (!policy) return false
  for (const key of ['targetKind', 'targetRef', 'repository', 'authorizationId']) if (policy[key] != null && receipt[key] !== policy[key]) return false
  return !policy.independent || receipt.independent === true
}
function terminal(card, lifecycle) {
  return lifecycle.terminal ?? (card.deletedAt ? { kind: 'deleted', at: card.deletedAt } : undefined) ??
    (card.completedWithTaskId ? { kind: 'parent_completed', at: card.completedAt, taskId: card.completedWithTaskId } : undefined)
}
function todoReceipt(node, lifecycle, receipts) {
  const stage = node.stage ?? 'development'
  const version = node.planVersion ?? node.version
  return receipts.find(receipt => receipt.itemId === node.itemId && receipt.round === node.round && receiptStage(receipt) === stage &&
    receipt.planVersion === version && receipt.requirementsVersion === lifecycle.requirements?.version &&
    successful(receipt, stage) && receiptMeetsPolicy(receipt, policyStage(lifecycle.policy, stage)))
}
function todoStatus(node, lifecycle, receipts) {
  if (node.deletedAt || node.status === 'superseded') return 'stale'
  if (['omitted', 'not_applicable'].includes(node.status)) return 'not_applicable'
  if (todoReceipt(node, lifecycle, receipts)) return 'completed'
  if (['verified', 'completed'].includes(node.status)) return 'submitted'
  if (node.status === 'submitted') return 'submitted'
  if (['active', 'running', 'review'].includes(node.status)) return 'running'
  if (['assigned', 'sent', 'delivered'].includes(node.status)) return 'assigned'
  if (node.status === 'blocked') return 'blocked'
  if (node.status === 'failed') return 'failed'
  return 'pending'
}
function stageView(lifecycle, stage, nodes, issues) {
  if (stage === 'requirements') return lifecycle.stages.requirements ?? { state: 'pending' }
  const policy = policyStage(lifecycle.policy, stage)
  if (!policy) return { state: 'pending' }
  if (!policy.required) return { state: 'not_applicable', reason: policy.reason }
  const issue = issues.find(item => item.stage === stage && item.state !== 'resolved')
  if (issue) return { state: 'blocked', issueId: issue.id, waitingFor: issue.waitingFor }
  const relevant = nodes.filter(node => (node.stage ?? 'development') === stage)
  const states = relevant.map(node => todoStatus(node, lifecycle, lifecycle.receipts))
  const receipts = relevant.map(node => todoReceipt(node, lifecycle, lifecycle.receipts))
  if (relevant.length && receipts.every(Boolean)) {
    const receipt = receipts.toSorted((left, right) => (right.at ?? 0) - (left.at ?? 0))[0]
    return { state: 'completed', completedAt: receipt.at, receiptIds: receipts.map(item => item.receiptId), itemIds: relevant.map(node => node.itemId) }
  }
  if (states.includes('failed')) return { state: 'failed' }
  if (states.includes('blocked')) return { state: 'blocked' }
  if (states.some(state => ['running', 'submitted'].includes(state))) return { state: 'running' }
  if (states.includes('assigned')) return { state: 'pending', waitingFor: 'execution_start' }
  return { state: 'pending' }
}
function derive(card, { nodes = [], receipts, now } = {}) {
  const lifecycle = receipts == null ? card.lifecycle : { ...card.lifecycle, receipts: (card.lifecycle.receipts ?? []).map(receipt => ({ ...receipt })) }
  if (receipts != null) mergeReceipts(lifecycle, receipts, at(now))
  const stopped = terminal(card, lifecycle), issues = lifecycle.issues ?? [], version = planVersionOf(card, nodes)
  const stages = Object.fromEntries(['requirements', 'development', 'testing', 'integration'].map(stage => [stage, stageView(lifecycle, stage, nodes, issues)]))
  if (stopped) for (const stage of Object.keys(stages)) if (!['completed', 'not_applicable'].includes(stages[stage].state)) stages[stage] = { state: 'stale', terminal: stopped.kind }
  const open = issues.find(issue => issue.state !== 'resolved' && issue.blocksCompletion !== false)
  const questionReadiness = evaluateTaskReadiness({ ...card, lifecycle }, undefined, 'dispatch', { checkIssues: false })
  const allRequired = ['requirements', 'development', 'testing', 'integration'].every(stage => ['completed', 'not_applicable'].includes(stages[stage].state))
  const accepted = !lifecycle.policy?.humanAcceptanceRequired || Boolean(latestReceipt(lifecycle, 'acceptance', version, lifecycle.requirements?.version))
  stages.overall = stopped ? { state: 'stale', terminal: stopped.kind } : open ? { state: 'blocked', waitingFor: 'assistant_resolution', issueId: open.id } :
    allRequired && accepted && (questionReadiness.ready || hasHistoricalAnswerCompletion(card)) ? { state: 'completed', completedAt: lifecycle.stages.overall?.state === 'completed' ? lifecycle.stages.overall.completedAt : at(now) } : { state: 'pending' }
  const todos = nodes.map(node => {
    const related = issues.filter(issue => issue.itemId === node.itemId && issue.round === node.round && issue.state !== 'resolved')
    return { itemId: node.itemId, title: node.title, stage: node.stage ?? 'development', deliveryKind: node.deliveryKind ?? 'other', ownerId: node.ownerId,
      status: related.some(issue => issue.state !== 'resolved') ? 'blocked' : todoStatus(node, lifecycle, lifecycle.receipts),
      planVersion: node.planVersion ?? node.version, round: node.round, waitingFor: node.waiting?.length ? 'approved_dependencies' : undefined,
      issueIds: related.map(issue => issue.id), updatedAt: node.updatedAt }
  })
  const complete = new Set(todos.filter(todo => todo.status === 'completed').map(todo => todo.itemId))
  const readyNodes = !stopped && stages.requirements.state === 'completed' ? todos.filter(todo => todo.status === 'pending' &&
    evaluateTaskReadiness(card, todo).ready &&
    nodes.find(node => node.itemId === todo.itemId)?.dependsOn?.every(dependency => complete.has(dependency) || complete.has(nodes.find(node => node.no === dependency)?.itemId))) : []
  const nextAction = stopped ? { kind: 'none', reason: stopped.kind } : open ? { kind: 'assistant_resolution', issueId: open.id } :
    stages.overall.state === 'completed' ? { kind: 'complete' } :
    !questionReadiness.ready ? { kind: questionReadiness.reasons.includes('AWAITING_INPUT') ? 'await_user_input' : 'apply_user_answer', ...questionReadiness } :
    stages.requirements.state !== 'completed' ? { kind: 'publish_requirements' } : readyNodes.length ? { kind: 'dispatch', itemIds: readyNodes.map(node => node.itemId) } :
    allRequired && !accepted ? { kind: 'await_human_acceptance' } : { kind: 'await_receipt' }
  return { stages, todos, issues: issues.map(issue => ({ ...issue })), readyNodes, lifecycleRevision: lifecycle.revision, nextAction, ...(stopped ? { terminal: stopped } : {}) }
}

export function lifecycleView(card, options = {}) {
  if (!card?.lifecycle || card.lifecycle.schemaVersion !== LIFECYCLE_SCHEMA_VERSION) return undefined
  return derive(card, options)
}
// These accessors keep dispatch/progress adapters from depending on storage
// spelling when they need to snapshot the current contract.
export function lifecycleRequirementsVersion(card) { return card?.lifecycle?.requirements?.version }
export function lifecyclePolicy(card) { return card?.lifecycle?.policy }
export function advanceLifecycle(card, { nodes = [], receipts = [], expectedRevision, now } = {}) {
  const lifecycle = ensureLifecycle(card)
  if (!lifecycle) throw taskInputError('This task has no lifecycle contract.')
  assertRevision(lifecycle, expectedRevision)
  const changedAt = at(now)
  const receiptChanged = !terminal(card, lifecycle) && mergeReceipts(lifecycle, receipts, changedAt)
  const view = derive(card, { nodes, now: changedAt })
  const stageChanged = !isDeepStrictEqual(lifecycle.stages, view.stages)
  if (stageChanged) lifecycle.stages = view.stages
  if (receiptChanged || stageChanged) bump(lifecycle, changedAt)
  return { ...view, lifecycleRevision: lifecycle.revision }
}
function fingerprint(args) { return args.dedupeKey ?? [args.stage ?? '', args.itemId ?? '', args.round ?? '', args.kind ?? 'issue', args.reason].join('|') }
export function reportTaskIssue(card, args = {}, actor, { now } = {}) {
  const lifecycle = ensureLifecycle(card)
  if (!lifecycle) throw taskInputError('This task has no lifecycle contract.')
  if (terminal(card, lifecycle)) throw taskInputError('A stopped task cannot open a new issue.')
  assertRevision(lifecycle, args.expectedRevision)
  const changedAt = at(now), reason = text(args.reason, 'issue reason'), key = fingerprint({ ...args, reason })
  let issue = lifecycle.issues.find(item => item.fingerprint === key && item.state !== 'resolved')
  const changedEvidence = Boolean(issue && args.evidence != null && !isDeepStrictEqual(issue.evidence, args.evidence))
  if (issue) { issue.lastReportedAt = changedAt; issue.reportCount = (issue.reportCount ?? 1) + 1; if (args.evidence != null) issue.evidence = args.evidence } else {
    issue = { id: args.id ?? 'issue-' + (lifecycle.issues.length + 1), fingerprint: key, state: 'open', reason,
      ...(args.stage ? { stage: args.stage } : {}), ...(args.itemId ? { itemId: args.itemId } : {}), ...(Number.isSafeInteger(args.round) ? { round: args.round } : {}),
      ...(args.kind ? { kind: args.kind } : {}), ...(args.waitingFor ? { waitingFor: args.waitingFor } : {}), ...(args.evidence != null ? { evidence: args.evidence } : {}),
      ...(args.blocksCompletion === false ? { blocksCompletion: false } : {}), openedAt: changedAt, openedBy: actorId(actor), lastReportedAt: changedAt, reportCount: 1 }
    lifecycle.issues.push(issue)
  }
  bump(lifecycle, changedAt)
  return { issue: { ...issue }, changedEvidence, ...lifecycleView(card, { now: changedAt }) }
}
// A coordination decision is not a completion receipt.  Resolve requires
// evidence; otherwise the issue remains decided or waiting.
export function resolveLifecycleIssue(card, args = {}, actor, { now } = {}) {
  const lifecycle = ensureLifecycle(card)
  if (!lifecycle) throw taskInputError('This task has no lifecycle contract.')
  assertRevision(lifecycle, args.expectedRevision)
  const issue = lifecycle.issues.find(item => item.id === args.issueId)
  if (!issue) throw taskInputError('Read the current task issue before deciding it.')
  const changedAt = at(now), decision = text(args.decision, 'issue decision')
  assertQuestionAdoption(card, args.questionIds ?? [], { issue })
  issue.decisions ??= []; issue.decisions.push({ ...(args.questionIds?.length ? { questionIds: [...args.questionIds], requirementsVersion: lifecycle.requirements?.version, planVersion: card.plans?.at(-1)?.version } : {}), decision, at: changedAt, by: actorId(actor), ...(args.evidence != null ? { evidence: args.evidence } : {}) })
  if (args.state != null && !issueStates.has(args.state)) throw taskInputError('Use open, decided, waiting or resolved for issue state.')
  if (args.resolved === true || args.state === 'resolved') { issue.resolutionEvidence = text(args.resolutionEvidence, 'resolution evidence'); issue.state = 'resolved'; issue.resolvedAt = changedAt; issue.resolvedBy = actorId(actor) }
  else if (args.waitingFor) { issue.state = 'waiting'; issue.waitingFor = text(args.waitingFor, 'waitingFor', 1000) } else issue.state = args.state ?? 'decided'
  bump(lifecycle, changedAt)
  return { issue: { ...issue }, ...lifecycleView(card, { now: changedAt }) }
}
export function stopLifecycle(card, args = {}, actor, { now } = {}) {
  const lifecycle = ensureLifecycle(card)
  if (!lifecycle) throw taskInputError('This task has no lifecycle contract.')
  assertRevision(lifecycle, args.expectedRevision)
  const kind = args.kind ?? 'stopped'
  if (!terminalKinds.has(kind)) throw taskInputError('Use stopped, cancelled, deleted or parent_completed to terminate a task.')
  lifecycle.terminal ??= { kind, reason: text(args.reason, 'stop reason'), at: at(now), by: actorId(actor) }
  bump(lifecycle, at(now))
  return lifecycleView(card, { now })
}
// Replanning can only stale an old fact; it cannot revive an old receipt.
export function reconcileLifecycle(card, { nodes = [], staleReceipts = [], expectedRevision, now, migration = false } = {}) {
  const lifecycle = ensureLifecycle(card, { migration, now })
  if (!lifecycle) throw taskInputError('This task has no lifecycle contract.')
  assertRevision(lifecycle, expectedRevision)
  const live = new Set(nodes.map(node => node.itemId + ':' + node.round)), changedAt = at(now)
  for (const receipt of lifecycle.receipts) if (staleReceipts.includes(receipt.receiptId) || (receipt.itemId && receipt.round && !live.has(receipt.itemId + ':' + receipt.round))) receipt.supersededAt ??= changedAt
  const view = derive(card, { nodes, now: changedAt }); lifecycle.stages = view.stages; bump(lifecycle, changedAt)
  return { ...view, lifecycleRevision: lifecycle.revision }
}

export function lifecycleTaskStatus(card, view) {
  if (!view) return undefined
  if (view.terminal) return card.lifecycle.stopVerification?.state === 'unconfirmed' ? 'blocked' : 'cancelled'
  if (view.stages.overall.state === 'completed') return 'done'
  if (view.stages.overall.state === 'blocked' && !view.todos.some(todo => todo.status === 'running')) return 'blocked'
  if (Object.values(view.stages).some(stage => stage.state === 'failed')) return 'failed'
  if (view.stages.requirements.state !== 'completed') return 'planning'
  if (card.humanReview?.status === 'pending') return 'human_review'
  return view.todos.some(todo => ['running', 'submitted', 'completed'].includes(todo.status)) ? 'active' : 'dispatching'
}

