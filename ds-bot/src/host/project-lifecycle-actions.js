import { evaluateTaskReadiness, readinessError } from './project-question-state.js'
import { saveTaskMutation, taskInputError } from './task-action-contracts.js'
import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { installProjectStop } from './project-stop.js'
import { prepareLegacyLifecycleReconciliation, verifyLegacyGitEvidence, applyLegacyLifecycleReconciliation } from './project-lifecycle-reconcile.js'
import { assistantId, runsProject, projectNotice } from './project-assistant.js'
import { taskRoom } from './task-routing.js'
import { resolvePlanWorkspaces } from './project-branches.js'
import { savePlan, field, nodeViews, planItemId, lifecyclePlanView, advancePlanLifecycle } from './project-plan.js'
import { lifecycleTaskStatus, publishRequirements, reportTaskIssue, resolveLifecycleIssue, lifecycleRequirementsVersion } from './project-lifecycle.js'

const stagePolicy = { type: 'object', additionalProperties: false, properties: {
  required: { type: 'boolean', required: true }, reason: { type: 'string' }, independent: { type: 'boolean' },
  targetKind: { type: 'string' }, targetRef: { type: 'string' }, repository: { type: 'string' }, authorizationId: { type: 'string' },
} }
export const lifecycleParameters = {
  issueResolutions: { type: 'array', description: 'With submit_requirements, resolve the specified old issues in the same transaction as the validated replacement plan. Supply actual resolution evidence; never resolve first and allow the old plan to run.', items: { type: 'object', additionalProperties: false, properties: { issueId: { type: 'string', required: true }, decision: { type: 'string', required: true }, resolutionEvidence: { type: 'string', required: true } } } },
  questionIds: { type: 'array', items: { type: 'string' }, description: 'Answered, current question IDs adopted by this exact requirement version or resolve_issue decision. Does not resolve permissions or business blockers.' },
  expectedRevision: { type: 'integer', description: 'Current lifecycleRevision returned by read. Required for analysis and coordination decisions.' },
  requirementsVersion: { type: 'integer', description: 'Requirement version, first analyzed version is 2. Plan version is independent.' },
  scopeChangeId: { type: 'string', description: 'Existing user edit or answered-question authority from read.scopeChanges. Required to lower a previously required stage; it is not a model authorization flag.' },
  analysisSources: { type: 'array', items: { type: 'string' }, description: 'Actual skills, documents, source locations or evidence used to understand the requirement.' },
  completionPolicy: { type: 'object', additionalProperties: false, properties: {
    development: stagePolicy, testing: stagePolicy, integration: stagePolicy, humanAcceptanceRequired: { type: 'boolean' },
  } },
  issueId: { type: 'string' }, decision: { type: 'string' }, resolved: { type: 'boolean' },
  resolutionEvidence: { type: 'string' }, issueState: { type: 'string', enum: ['open', 'decided', 'waiting', 'resolved'] },
  testVerdict: { type: 'string', enum: ['passed'], description: 'Explicit passing verdict for a non-code independent review, with result and evidence.' },
  authorizationId: { type: 'string', description: 'Reference to an existing user-granted integration authorization. This argument does not grant permission.' },
  targetKind: { type: 'string', enum: ['local', 'remote'] }, targetRef: { type: 'string' }, expectedTargetCommit: { type: 'string' },
  adoptedRounds: { type: 'array', items: { type: 'integer' }, description: 'Historical submitted rounds to verify and adopt on the original card; never an arbitrary done override.' },
}

export function lifecycleStatus(card, view = lifecyclePlanView(card)) {
  return lifecycleTaskStatus(card, view)
}

export function lifecycleSummary(card, works = {}) {
  const view = lifecyclePlanView(card)
  if (!view) return {}
  const issueIds = new Set(view.issues.filter(issue => issue.state !== 'resolved').map(issue => issue.id))
  const helping = Object.entries(works).filter(([id, work]) => work.taskId === card.id && work.protocol && (!work.issueId || issueIds.has(work.issueId)) &&
    !card.rounds.some(round => round.dispatchId === id) && ['open', 'paused', 'need_input'].includes(work.state)).sort((a, b) => (b[1].at ?? 0) - (a[1].at ?? 0))[0]
  const recovery = issueIds.size ? { state: helping ? helping[1].state === 'open' ? 'working' : 'waiting' : 'waiting',
    issueIds: [...issueIds], functionStarted: card.rounds.some(round => Number.isFinite(round.startedAt)),
    ...(helping && { workId: helping[0], workRef: helping[1].ref, ownerId: helping[1].to }),
    waitingFor: view.issues.find(issue => issue.state !== 'resolved')?.waitingFor } : undefined
  return { status: lifecycleStatus(card, view), stages: view.stages, todos: view.todos, issues: view.issues, ...(recovery && { recovery }),
    lifecycleRevision: view.lifecycleRevision, requirementsVersion: lifecycleRequirementsVersion(card) ?? 1,
    formalResults: Object.values(card.lifecycle.formalResults ?? {}).map(({ id, dispatchId, state, coordinationVersion, issueIds, coordinationDeliveries }) => ({ id, dispatchId, state, coordinationVersion, issueIds, coordinationDeliveries })),
    scopeChanges: scopeChangeSources(card), nextAction: view.nextAction, ...(view.terminal && { terminal: view.terminal }),
    ...(card.lifecycle.stopVerification && { stopVerification: structuredClone(card.lifecycle.stopVerification) }) }
}

export function maybeRequestLifecycleAcceptance(card) {
  const view = lifecyclePlanView(card)
  if (!view || !card.lifecycle.policy?.humanAcceptanceRequired || view.terminal ||
      !['requirements', 'development', 'testing', 'integration'].every(stage => ['completed', 'not_applicable'].includes(view.stages[stage].state))) return
  const version = card.plans?.at(-1)?.version
  if (card.humanReview?.version === version) return
  const last = nodeViews(card, card.plans.at(-1)).findLast(node => node.round)
  const round = card.rounds[last?.round - 1]
  if (card.humanReview) (card.previousReviews ??= []).push(structuredClone(card.humanReview))
  card.humanReview = { id: randomUUID(), version, requirementsVersion: lifecycleRequirementsVersion(card),
    ...(last && { node: last.no, round: last.round }), artifact: round?.planNode?.artifact ?? 'requirements-v' + lifecycleRequirementsVersion(card),
    requestedAt: Date.now(), status: 'pending' }
}

const coordinatingBot = (rt, room) => room.unresolvedTaskAssistant || (room.projectAssistantId && !assistantId(room)) ? undefined : assistantId(room)
const getCard = (rt, roomId, taskId) => rt.roomOf(roomId)?.projectCards?.[taskId]

export function recordLifecycleIssue(rt, room, card, args, actor = 'system') {
  const safe = { ...args }
  if (actor === 'system' && args.preDispatchFailure) {
    const delivery = card.lifecycle.deliveries?.[args.preDispatchFailure.deliveryId]
    if (delivery?.attempt?.id === args.preDispatchFailure.attemptId && delivery.attempt.state === 'preparing') {
      delivery.attempt.state = 'not_sent'
      delivery.state = 'blocked'
    }
  }
  if (!safe.round && typeof safe.evidence === 'string') {
    safe.round = Object.values(card.lifecycle?.deliveries ?? {}).find(delivery => delivery.id === safe.evidence)?.round
  }
  const round = Number.isSafeInteger(safe.round) && card.rounds?.[safe.round - 1]
  const node = round && card.plans?.find(plan => plan.version === round.planNode?.version)?.nodes.find(node => node.no === round.planNode.node)
  if (round?.lifecycleBinding || node) {
    safe.itemId ??= round.lifecycleBinding?.itemId ?? node?.itemId ?? (node && round.planNode.version + ':' + node.no)
    safe.stage ??= round.lifecycleBinding?.stage ?? node.stage
  }
  for (const key of ['reason', 'evidence', 'waitingFor']) if (typeof safe[key] === 'string') safe[key] = rt.redactSecrets?.(safe[key]) ?? safe[key]
  const result = reportTaskIssue(card, safe, actor)
  const issue = card.lifecycle.issues.find(item => item.id === result.issue.id)
  const coordinator = coordinatingBot(rt, room)
  if (coordinator) issue.coordinatorId = coordinator
  else delete issue.coordinatorId
  if (result.changedEvidence) delete issue.notification
  issue.notification ??= { id: 'task-issue:' + card.id + ':' + issue.id + (result.changedEvidence ? ':evidence:' + issue.reportCount : ''),
    state: actor === issue.coordinatorId ? 'in_context' : 'pending',
    ...(actor === issue.coordinatorId ? { toId: actor, deliveries: { [actor]: { at: Date.now(), inContext: true } } } : {}) }
  return result
}

export function installLifecycleActions(rt) {
  installProjectStop(rt)
  const notifying = new Set(), publishing = new Set()
  rt.ensureLifecycleAcceptance = maybeRequestLifecycleAcceptance
  rt.recordLifecycleIssue = (room, card, args, actor) => recordLifecycleIssue(rt, room, card, args, actor)
  rt.stageLifecycleNotifications = (roomId, card) => {
    const view = lifecyclePlanView(card)
    if (!view || view.terminal) return
    const completed = view.stages.overall.state === 'completed'
    const review = card.humanReview?.status === 'pending' && card.humanReview
    if (!completed && !review) return
    const id = completed ? 'task-complete:' + card.id + ':' + lifecycleRequirementsVersion(card) + ':' + card.plans.at(-1)?.version : 'task-acceptance:' + review.id
    ;(card.lifecycle.notifications ??= {})[id] ??= { id, roomId, taskId: card.id, state: 'pending', createdAt: Date.now(),
      kind: completed ? 'completed' : 'human_acceptance', facts: { stages: view.stages, requirementsVersion: lifecycleRequirementsVersion(card),
        todos: view.todos, ...(review && { reviewId: review.id }) } }
  }
  rt.flushLifecycleNotifications = async (roomId, taskId) => {
    const key = roomId + ':' + taskId
    if (publishing.has(key)) return
    publishing.add(key)
    try {
      const room = rt.roomOf(roomId), card = room?.projectCards?.[taskId]
      if (!card?.lifecycle || card.lifecycle.terminal) return
      for (const notice of Object.values(card.lifecycle.notifications ?? {})) {
        if (notice.state !== 'pending' || !room.admin || !room.members.includes(room.admin)) continue
        await projectNotice(rt, room, room.admin, { taskId }, notice.id,
          'Saved task lifecycle facts. Explain the five stage results and artifacts to the user; use project_task report. Ordinary display must not dispatch more work.\n' + JSON.stringify(notice.facts))
        await rt.save({ required: true, mutate() {
          const current = getCard(rt, roomId, taskId)?.lifecycle?.notifications?.[notice.id]
          if (current?.state !== 'pending') return
          current.state = 'delivered'; current.deliveredAt = Date.now(); current.toId = room.admin
          return () => { current.state = 'pending'; delete current.deliveredAt; delete current.toId }
        } })
      }
    } finally { publishing.delete(key) }
  }
  rt.flushTaskIssues = async (roomId, taskId) => {
    const key = roomId + ':' + taskId
    if (notifying.has(key)) return
    notifying.add(key)
    try {
      const room = rt.roomOf(roomId), card = room?.projectCards?.[taskId]
      if (!card?.lifecycle) return
      for (const issue of card.lifecycle.issues) {
        if (issue.state === 'resolved' || !issue.notification) continue
        if (issue.notification.viaFormalResultId && card.lifecycle.formalResults?.[issue.notification.viaFormalResultId]) continue
        const toId = coordinatingBot(rt, room)
        if (!toId || !room.members.includes(toId) || issue.notification.deliveries?.[toId] ||
            (issue.notification.toId === toId && ['delivered', 'in_context'].includes(issue.notification.state))) continue
        const noticeId = issue.notification.id
        const stillDue = () => {
          const currentRoom = rt.roomOf(roomId), current = currentRoom?.projectCards?.[taskId]?.lifecycle?.issues.find(item => item.id === issue.id)
          return Boolean(current && current.state !== 'resolved' && current.notification?.id === noticeId && !current.notification.viaFormalResultId &&
            coordinatingBot(rt, currentRoom) === toId && !current.notification.deliveries?.[toId])
        }
        try { await projectNotice(rt, room, toId, { taskId }, noticeId,
          'Task problem for its coordinator. Read the original card, preserve valid results and save a concrete resolve_issue decision.\n' +
          JSON.stringify({ issueId: issue.id, stage: issue.stage, itemId: issue.itemId, round: issue.round, reason: issue.reason, evidence: issue.evidence, waitingFor: issue.waitingFor }), { validateDestination: stillDue }) }
        catch (error) { if (!stillDue()) continue; throw error }
        await rt.save({ required: true, mutate() {
          const current = getCard(rt, roomId, taskId)?.lifecycle?.issues.find(item => item.id === issue.id)
          if (!current?.notification || current.notification.id !== noticeId) return
          const previous = structuredClone(current.notification)
          Object.assign(current.notification, { state: 'delivered', toId, at: Date.now() })
          ;(current.notification.deliveries ??= {})[toId] = { at: Date.now() }
          return () => { current.notification = previous }
        } })
      }
    } finally { notifying.delete(key) }
  }
  rt.reportTaskIssue = async (roomId, taskId, args, actor = 'system') => {
    let result
    await rt.save({ required: true, mutate() {
      const room = rt.roomOf(roomId), card = room?.projectCards?.[taskId]
      if (!taskRoom(room) || !card?.lifecycle) return
      const before = structuredClone(card.lifecycle)
      result = recordLifecycleIssue(rt, room, card, args, actor)
      return () => { card.lifecycle = before }
    } })
    if (result) await rt.flushTaskIssues(roomId, taskId)
    return result
  }
  rt.validateLifecycleExecutionStages = validateExecutionStages
  rt.projectLifecycleView = lifecyclePlanView
  rt.dispatchLifecycleReady = async (roomId, taskId, ready) => {
    const room = rt.roomOf(roomId), card = room?.projectCards?.[taskId]
    if (!card?.lifecycle || card.lifecycle.terminal || lifecycleStatus(card) === 'done') return
    const plan = card.plans?.at(-1), node = plan && nodeViews(card, plan).find(node => node.itemId === ready.itemId)
    const manager = coordinatingBot(rt, room)
    if (!node || !manager || !room.members.includes(manager) || !lifecyclePlanView(card).readyNodes.some(item => item.itemId === ready.itemId)) return
    const session = await rt.taskCoordinationSession?.(room, card, manager) ?? await rt.memberSession(room, manager)
    if (!lifecyclePlanView(getCard(rt, roomId, taskId))?.readyNodes.some(item => item.itemId === ready.itemId)) return
    return rt.teamTools.find(tool => tool.name === 'project_task').execute({ action: 'dispatch', taskId, version: plan.version, node: node.no },
      { agent: { id: session }, projectContext: { roomId, taskId, role: 'request' } })
  }
  rt.taskLifecycleChanged = async (roomId, taskId) => {
    rt.queueProjectAdvance?.(roomId, taskId)
    await rt.flushTaskIssues(roomId, taskId)
  }
}

function scopeChangeSources(card) {
  const used = new Set((card.lifecycle?.policyChanges ?? []).map(change => change.authority?.id))
  const edit = card.lifecycle?.pendingRequirementEdit
  return [
    ...(edit ? [{ id: edit.id ?? 'user-edit:' + edit.field + ':' + edit.at, kind: 'user_edit', field: edit.field, at: edit.at, requirementsVersion: edit.requirementsVersion }] : []),
    ...(card.questions ?? []).filter(question => !question.withdrawnAt && question.answer?.by === 'user' && question.answer.at >= (card.lifecycle?.requirements?.submittedAt ?? Infinity))
      .map(question => ({ id: 'question:' + question.id, kind: 'user_answer', questionId: question.id, at: question.answer.at })),
  ].filter(source => !used.has(source.id))
}

export function validateExecutionStages(nodes, policy) {
  const ancestors = []
  const stageOf = node => node.stage ?? (node.independentReview ? 'testing' : 'development')
  for (const [index, node] of nodes.entries()) {
    const stage = node.stage ?? (node.independentReview ? 'testing' : 'development')
    if (!policy?.[stage]?.required) throw taskInputError('Every work item must belong to an applicable stage: ' + stage)
    if (node.mergeToDev) throw taskInputError('New tasks separate candidate testing from Git integration.')
    const parents = node.dependsOn ?? []
    if (!Array.isArray(parents) || parents.some(no => !Number.isSafeInteger(no) || no < 1 || no > index)) throw taskInputError('Execution dependencies must name earlier nodes.')
    const before = new Set(parents.flatMap(no => [no, ...(ancestors[no - 1] ?? [])]))
    ancestors.push(before)
    if (stage === 'testing' && policy.testing.independent && !node.independentReview) throw taskInputError('The required independent test must use independentReview.')
    if (stage === 'integration') {
      if (!policy.integration.repository || !policy.integration.targetKind || !policy.integration.targetRef) throw taskInputError('Git integration needs its actual repository, target kind and target ref.')
      for (const [upstreamIndex, upstream] of nodes.entries()) if (['development', 'testing'].includes(upstream.stage ?? (upstream.independentReview ? 'testing' : 'development')) && !before.has(upstreamIndex + 1))
        throw taskInputError('Git integration must depend on every required development and testing item.')
    }
  }
  if (policy?.testing?.required && policy?.development?.required) {
    const development = nodes.flatMap((node, index) => stageOf(node) === 'development' ? [index + 1] : [])
    const testing = nodes.flatMap((node, index) => stageOf(node) === 'testing' ? [index] : [])
    for (const index of testing) if (!development.some(number => ancestors[index].has(number))) throw taskInputError('Every required test must depend on the development artifact it verifies.')
    for (const number of development) if (!testing.some(index => ancestors[index].has(number))) throw taskInputError('Required testing must cover every development artifact in the execution chain.')
  }
  for (const stage of ['development', 'testing', 'integration']) if (policy?.[stage]?.required && !nodes.some(node => (node.stage ?? (node.independentReview ? 'testing' : 'development')) === stage))
    throw taskInputError('The required ' + stage + ' stage needs a work item.')
}

export async function executeLifecycleAction(rt, args, context) {
  const { room, card, actor, session, source, manager, reviseRequirement, projectSources, summary } = context
  if (args.action === 'roles') return { catalog: await rt.readTaskRoleCatalog(), bindings: rt.getTaskRoleBindings(room), skills: rt.taskKnowledgeSkills(actor) }
  if (args.action === 'block' && card?.lifecycle && manager) {
    await rt.reportTaskIssue(room.id, card.id, { kind: 'coordination', stage: 'requirements', reason: args.reason, evidence: args.evidence, waitingFor: args.waitingFor }, actor)
    return summary(getCard(rt, room.id, card.id))
  }
  if (!['submit_requirements', 'resolve_issue', 'stop', 'reconcile_stage', 'integrate'].includes(args.action)) return undefined
  if (!card || !taskRoom(room) || !room.members.includes(actor)) throw taskInputError('Choose the original task in its project group.')
  if (args.action === 'integrate') {
    if (!rt.integrateProjectTask) throw taskInputError('Git integration capability is unavailable.')
    return rt.integrateProjectTask(room, args, actor, { source, session })
  }
  if (args.action === 'stop') {
    const administrator = rt.taskReceptionAllows?.(session, room, card, actor) ?? (room.admin === actor && room.sessions?.[actor] === session)
    if (!administrator && (!manager || !runsProject(rt, room, actor, card) || !(rt.taskManagerSession?.(session, room, card.id, actor) ?? room.sessions?.[actor] === session)))
      throw taskInputError('Use the group administrator or appointed coordinator management session.')
    await rt.stopProjectTask(room, args, actor)
    return summary(getCard(rt, room.id, card.id))
  }
  if (!manager || !runsProject(rt, room, actor, card) || !(rt.taskManagerSession?.(session, room, card.id, actor) ?? room.sessions?.[actor] === session)) throw taskInputError('Use the appointed coordinator management session.')
  if (!card.lifecycle && args.action !== 'reconcile_stage') throw taskInputError('This historical card requires controlled reconciliation first.')
  if (card.lifecycle && (!Number.isSafeInteger(args.expectedRevision) || args.expectedRevision !== card.lifecycle.revision)) throw taskInputError('Read the current lifecycleRevision before this decision.', 'TASK_REVISION_CONFLICT')
  const beforeVersion = card.lifecycle?.revision
  const planningBasis = value => ({ goal: value.goal, acceptance: value.acceptance, intakes: value.intakes, requirementSources: value.requirementSources, receptionDraft: value.receptionDraft, plans: value.plans, questions: value.questions?.map(question => { const answer = question.answer && { ...question.answer }; if (answer) { delete answer.deliveries; delete answer.deliveredAt; delete answer.error } return { ...question, ...(answer && { answer }) } }) })
  const expectedBasis = structuredClone(planningBasis(card))
  let nodes, roleSnapshot, reconciliation, verified, historical, authority
  const retiredStages = []
  const targetRequirementsVersion = args.requirementsVersion ?? (lifecycleRequirementsVersion(card) ?? 1) + 1
  if (args.action === 'reconcile_stage') {
    if (card.lifecycle || card.deletedAt || card.completedWithTaskId) throw taskInputError('Reconcile only the original live historical card without a lifecycle contract.')
    historical = structuredClone(card)
    reconciliation = prepareLegacyLifecycleReconciliation(historical, args)
    verified = await verifyLegacyGitEvidence(reconciliation)
  }
  if (args.action === 'submit_requirements') {
    field(args.plan, 'the analyzed requirement v2', 4000)
    field(args.acceptance, 'observable acceptance criteria', 2000)
    if (!Array.isArray(args.analysisSources) || !args.analysisSources.length || args.analysisSources.some(value => typeof value !== 'string' || !value.trim())) throw taskInputError('Record the actual skills and evidence used in the requirement analysis.')
    if (!Array.isArray(args.nodes)) throw taskInputError('Provide the complete execution chain.')
    nodes = args.nodes.length ? (await resolvePlanWorkspaces(rt, room, args, actor, card)).map((node, index) => ({ ...node, no: index + 1 })) : []
    if (card.lifecycle.requirements && args.version !== card.plans.at(-1).version + 1) throw taskInputError('A new requirement version requires the next execution plan version.')
    authority = args.scopeChangeId && scopeChangeSources(card).find(source => source.id === args.scopeChangeId)
    if (args.scopeChangeId && !authority) throw taskInputError('Use an existing unconsumed user scope change from this card.')
    for (const stage of ['development', 'testing', 'integration']) if (card.lifecycle.policy?.completionPolicy?.[stage]?.required && !args.completionPolicy?.[stage]?.required) retiredStages.push(stage)
    const lowerAcceptance = card.lifecycle.policy?.humanAcceptanceRequired && !args.completionPolicy?.humanAcceptanceRequired
    if (retiredStages.length || lowerAcceptance) {
      if (!authority) throw taskInputError(lowerAcceptance ? 'A plan revision cannot waive the required user acceptance without a saved user scope change.' : 'This task requires ' + retiredStages[0] + '. A plan revision cannot silently waive it.')
      field(args.reason, 'the reason this user scope change changes the completion policy', 2000)
    }
    validateExecutionStages(nodes, args.completionPolicy)
    roleSnapshot = rt.snapshotTaskRoles(room, args.completionPolicy, nodes)
  }
  let result
  await saveTaskMutation(rt, { required: true, mutate() {
    const current = getCard(rt, room.id, card.id)
    if (!current || rt.roomOf(room.id) !== room || current.lifecycle?.revision !== beforeVersion || !isDeepStrictEqual(planningBasis(current), expectedBasis) || !runsProject(rt, room, actor, current)) throw taskInputError('The task or coordinator changed. Read the current card.', 'TASK_REVISION_CONFLICT')
    const draft = structuredClone(current)
    if (args.action === 'submit_requirements') {
      if (args.issueResolutions !== undefined && !Array.isArray(args.issueResolutions)) throw taskInputError('Supply an array of explicit issueResolutions.')
      const dispositionIds = new Set()
      for (const resolution of args.issueResolutions ?? []) {
        if (dispositionIds.has(resolution.issueId)) throw taskInputError('Resolve each old issue once in the replacement contract.')
        dispositionIds.add(resolution.issueId)
        resolveLifecycleIssue(draft, { ...resolution, resolved: true }, actor)
      }
      const readiness = evaluateTaskReadiness(draft, undefined, 'publish', { requirements: { version: targetRequirementsVersion, questionIds: args.questionIds ?? [] } })
      if (!readiness.ready) throw readinessError(readiness)
      if (rt.getTaskRoleBindings(room).version !== roleSnapshot.version || (rt.state.roleCatalogVersion ?? 0) !== roleSnapshot.catalogRevision) throw taskInputError('Role configuration changed during analysis. Read the current configuration.')
      const originals = projectSources(rt, room, draft.intakes, draft.id)
      const initial = !draft.lifecycle.requirements
      const previousText = draft.goal
      reviseRequirement(room, draft, originals, args.plan)
      if (initial && previousText === args.plan && !draft.requirementHistory?.length)
        draft.requirementHistory = [{ text: previousText, images: originals.flatMap(line => line.images ?? []) }]
      draft.goal = args.plan; draft.acceptance = args.acceptance
      draft.lifecycle.roleSnapshot = roleSnapshot
      draft.humanAcceptanceRequired = Boolean(args.completionPolicy?.humanAcceptanceRequired)
      const planArgs = { ...args, nodes, requirementsVersion: targetRequirementsVersion, allowedRetiredStages: retiredStages }
      if (authority) (draft.lifecycle.policyChanges ??= []).push({ by: actor, at: Date.now(), authority, requirementsVersion: targetRequirementsVersion,
        reason: args.reason, previousPolicy: structuredClone(draft.lifecycle.policy), nextPolicy: structuredClone(args.completionPolicy) })
      if (!nodes.length) {
        if (['development', 'testing', 'integration'].some(stage => args.completionPolicy?.[stage]?.required)) throw taskInputError('Required execution stages need work items.')
        const version = args.version ?? (draft.plans?.at(-1)?.version ?? 0) + 1
        ;(draft.plans ??= []).push({ version, at: Date.now(), by: actor, nodes: [], ...(version > 1 && { reason: field(args.reason, 'the reason for changing the plan', 2000) }) })
      } else savePlan(draft, planArgs, room, actor)
      const plan = draft.plans.at(-1)
      publishRequirements(draft, { expectedRevision: draft.lifecycle.revision,
        requirementsVersion: targetRequirementsVersion, questionIds: args.questionIds,
        requirementsV2: args.plan, acceptanceCriteria: args.acceptance, analysisSources: args.analysisSources,
        executionPlan: { version: plan.version, itemIds: plan.nodes.map(node => planItemId(draft, plan, node)) }, completionPolicy: args.completionPolicy }, actor)
      if (rt.captureTaskRoleSnapshot) (draft.roleSnapshots ??= []).push(rt.captureTaskRoleSnapshot(room, draft, undefined, 'coordination', actor))
      if (args.completionPolicy.integration.required && !roleSnapshot.integrationAuthorization)
        recordLifecycleIssue(rt, room, draft, { kind: 'integration_permission', stage: 'integration', reason: 'The planned Git integration still needs an explicit user authorization.',
          evidence: 'The development scope and integration target are known; no Git operation is authorized by this plan.', waitingFor: 'User authorization matching the saved integration target' }, actor)
      delete draft.lifecycle.pendingRequirementEdit
      advancePlanLifecycle(draft)
    } else if (args.action === 'resolve_issue') {
      if (args.authorizationId) {
        const grant = rt.getTaskRoleBindings(room).integrationAuthorizations?.find(item => item.id === args.authorizationId)
        const policy = draft.lifecycle.policy?.completionPolicy?.integration
        if (!grant || grant.by !== 'user' || !policy?.required || ['repository', 'targetKind', 'targetRef'].some(key => policy[key] && policy[key] !== grant[key]))
          throw taskInputError('Use a saved user authorization matching this task integration target.')
        Object.assign(policy, { authorizationId: grant.id, repository: grant.repository, targetKind: grant.targetKind, targetRef: grant.targetRef })
        draft.lifecycle.roleSnapshot.integrationAuthorization = structuredClone(grant)
      }
      resolveLifecycleIssue(draft, { ...args, state: args.issueState }, actor)
      advancePlanLifecycle(draft)

    } else {
      if (!isDeepStrictEqual(current, historical)) throw taskInputError('The historical task changed during evidence verification. Read it again.')
      const migrated = applyLegacyLifecycleReconciliation(draft, reconciliation, verified, actor)
      if (!migrated.applied) {
        draft.legacyReconciliation = { state: 'blocked', at: Date.now(), by: actor, problems: migrated.problems }
        room.projectCards[card.id] = draft
        result = { ...summary(draft), reconciliation: draft.legacyReconciliation }
        return () => { room.projectCards[card.id] = current }
      }
      draft.lifecycle.roleSnapshot = structuredClone(rt.getTaskRoleBindings(room))
      const grant = draft.lifecycle.roleSnapshot.integrationAuthorizations?.find(item => item.id === args.completionPolicy?.integration?.authorizationId)
      if (grant) draft.lifecycle.roleSnapshot.integrationAuthorization = structuredClone(grant)
      draft.lifecycle.reconciliation = { at: Date.now(), by: actor, proofs: verified.proofs, adoptedRounds: args.adoptedRounds }
      reviseRequirement(room, draft, projectSources(rt, room, draft.intakes ?? [], draft.id), args.plan)
      draft.goal = args.plan; draft.acceptance = args.acceptance
      draft.humanAcceptanceRequired = Boolean(args.completionPolicy?.humanAcceptanceRequired)
      delete draft.legacyReconciliation
    }

    maybeRequestLifecycleAcceptance(draft)
    rt.stageLifecycleNotifications?.(room.id, draft)
    result = summary(draft)
    const undoCatalog = args.action === 'submit_requirements' ? rt.ensureTaskRoleCatalog?.() : undefined
    room.projectCards[card.id] = draft
    return () => { room.projectCards[card.id] = current; undoCatalog?.() }
  } })

  try {
    if (getCard(rt, room.id, card.id)?.lifecycle) await rt.taskLifecycleChanged(room.id, card.id)
  } catch (error) {
    rt.warn('ds-bot: saved lifecycle decision has pending delivery: %s', error)
    return { ...result, commitState: 'saved', delivery: 'pending', action: args.action }
  }
  return { ...result, commitState: 'saved' }
}
