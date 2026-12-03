import { currentFormalProjectResultId } from './project-progress.js'
import { resumeStartedContinuation } from './project-started-continuation.js'
import { formalResultNeedsCoordination } from './project-result-state.js'
import { evaluateTaskReadiness, readinessError } from './project-question-state.js'
import { resumeUndeliveredDispatch } from './project-dispatch-recovery.js'
import { replaceUnconfirmedDispatch, replayUnconfirmedDispatch } from './project-dispatch-replacement.js'
import { taskBusinessError, saveTaskMutation, taskCheckpointParameters, taskContractsView, validateTaskAction, taskInputError, localTaskErrorCodes } from './task-action-contracts.js'
import { setProjectQuestions, publicProjectQuestions, questionBlocksNode, openProjectQuestions } from './project-questions.js'
import { snapshotResultFiles } from './project-result-files.js'
import { beginValidation, checkpointValidation, validationReceipt, validationInputs } from './project-validation.js'
import { taskError, editableProjectStatuses } from '../shared/task-settings.js'
import { assistantId, decidesGitWorkspace, runsProject, projectNotice, stageMissingTaskAssistant } from './project-assistant.js'
// Project cards belong to the group. Keep small assignment records here and resolve
// the original text and attachments from the group's durable ledger when delivering.
import { existingProjectDir, manageBranches, taskWorkspaceChoices, resolvePlanWorkspaces, reserveNodePaths, resolveNodeWorkspace, verifiedTree, projectRepository, reviewBaseline, verifyReviewCommit, verifyIntegration } from './project-branches.js'
import { workspacePolicyOf } from '../shared/project-workspace.js'
import { isDeepStrictEqual } from 'node:util'
import { createHash, randomUUID } from 'node:crypto'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { executionNode, approveRound, completeRelatedCards, finishSubmittedPlan, requestAcceptance, checkOwner, dispatchNode, field, nodeHandoff, nodeViews, plannedSummary, planParameters, savePlan, taskCheckout, taskWorkspaceFor, lifecyclePlanView, advancePlanLifecycle, planItemId } from './project-plan.js'
import { blockRound, checkProjectStart, currentBinding, inspectReplannedWriter, inspectRecovery, recoverNode, recoveryParameters } from './project-recovery.js'
import { codeDelivery, projectStatus, taskPhase, taskStatusBasis } from './project-status.js'
import { scopeFields, scopeOf, taskRoom } from './task-routing.js'
import { taskMessage } from '../shared/task-message.js'
import { speakerOf } from '../shared/mentions.js'
import { excerpt } from './text.js'
import { output } from './tools.js'
import { ensureLifecycle, lifecycleRequirementsVersion, resolveLifecycleIssue } from './project-lifecycle.js'
import { installLifecycleActions, executeLifecycleAction, lifecycleParameters, lifecycleSummary, recordLifecycleIssue, maybeRequestLifecycleAcceptance } from './project-lifecycle-actions.js'

export const relatedTaskGuidance = 'Before planning, list the group cards and read plausible matches. Compare the actual fix, deliverables and acceptance criteria. If one implementation can satisfy both cards, call relate with taskId for the child and parentTaskId for the primary card. Inspect existing plans and rounds. Coordinate the shared fix once on the primary card and track both acceptance criteria; do not dispatch duplicate work on the child. When a new card implements a specific previous planning delivery, pass its taskId as followsTaskId in the plan. Both cards keep independent completion. Keep independent work separate; a similar title alone is insufficient.'

export function setPredecessor(room, card, id) {
  if (typeof id !== 'string' || !Object.hasOwn(room.projectCards ?? {}, id)) throw taskInputError('Choose an existing preceding task in this group.')
  const seen = new Set([card.id])
  for (let cursor = id; cursor; cursor = room.projectCards[cursor]?.followsTaskId) {
    if (seen.has(cursor)) throw taskInputError('A task sequence cannot form a cycle.')
    seen.add(cursor)
  }
  card.followsTaskId = id
}

export function projectRoomForCard(rt, id) {
  if (typeof id !== 'string') return undefined
  return Object.values(rt.state.rooms).find(room => Object.hasOwn(room.projectCards ?? {}, id.toLowerCase()))
}

export function hasBlockedExecution(card) {
  return card?.rounds.some(run => currentBinding(card, run) && run.planNode.block && !run.result)
}

function continuationSource(card, round, source) {
  const latest = round?.planNode?.continuations?.at(-1)
  if (!latest) return undefined
  if (source?.taskId !== card?.id || source.exchangeId !== round.dispatchId) return false
  if (source.protocolDeliveryId === latest.id) return latest
  const reminder = card.lifecycle?.deliveries?.[source.protocolDeliveryId]
  return reminder?.kind === 'p08' && reminder.continuationId === latest.id && reminder.round === card.rounds.indexOf(round) + 1 &&
    reminder.dispatchId === round.dispatchId && reminder.ownerId === round.ownerId ? reminder : false
}

export function intakeLines(rt, room, intakeId) {
  return rt.ledger.records('group-' + room.id).filter(line => line.intakeId === intakeId &&
    line.who === 'User' && !line.botId && !line.kind && line.reminderFor === undefined && typeof line.text === 'string')
}

export function pendingIntakes(room) {
  return (room.projectInbox ?? []).filter(item => ['pending', 'planning', 'clarify'].includes(item.status))
}

function intakeCard(room, receipt, reason, title) {
  const existing = cardForIntake(room, receipt.id)
  const card = existing ?? { id: randomUUID(), title: title || receipt.title || reason.slice(0, 200),
    classificationReason: reason, intakes: [receipt.id], rounds: [], plans: [] }
  ;(room.projectCards ??= {})[card.id] = card
  receipt.status = 'accepted'
  receipt.reason = reason
  return card
}

// Resolve public provenance, not natural-language intent. Call again inside the
// save boundary: another intake may have accepted this source since preflight.
export function acceptanceSource(rt, room, current, seq, contractVersion) {
  if (!current?.intakeId) throw taskInputError('Accept work from an original public user intake.')
  if (seq === undefined && contractVersion === 2 && !cardForIntake(room, current.intakeId))
    throw taskInputError('Supply newWorkSourceSeq for the original user deliverable. Answer an inquiry without accepting it as new work.')
  const chosen = seq === undefined ? current : rt.ledger.record('group-' + room.id, seq)
  if ((seq !== undefined && (!Number.isSafeInteger(seq) || seq > current.seq)) || !chosen?.intakeId ||
      chosen.who !== 'User' || chosen.botId || chosen.kind || chosen.reminderFor !== undefined ||
      room.deletedTaskIntakes?.includes(chosen.intakeId) ||
      !room.projectInbox?.some(receipt => receipt.id === chosen.intakeId))
    throw taskInputError('Choose an available original public user source in this group, no later than the current message.')
  const existing = cardForIntake(room, chosen.intakeId)
  if (existing && chosen.intakeId !== current.intakeId)
    throw Object.assign(taskInputError('This source is already accepted as task ' + existing.id +
      '. Read and answer that card; attach only a genuine supplement.', 'TASK_SOURCE_ALREADY_ACCEPTED'), { existingTaskId: existing.id })
  return chosen
}

async function acceptWork(rt, room, intakeId, reason, title, delegatedSeq, document, contextSources, selection) {
  let accepted
  await rt.save({ required: true, mutate() {
    if (!taskRoom(room)) throw taskError('TASK_MANAGEMENT_DISABLED')
    if (selection) {
      const chosen = acceptanceSource(rt, room, selection.current, selection.seq, selection.contractVersion)
      intakeId = chosen.intakeId
      delegatedSeq = chosen.seq
    }
    const contextRefs = rt.resolveTaskContextSources?.(room, contextSources)
    const existing = cardForIntake(room, intakeId)
    if (existing) {
      accepted = existing
      if (existing.cancellation || existing.lifecycle?.terminal) throw new Error('This task is stopped; it cannot be advanced or dispatched.')
      const newerSource = delegatedSeq && delegatedSeq > (existing.delegatedSeq ?? 0)
      const unplanned = !existing.plans?.length && !existing.rounds?.length
      const updateDocument = document && (unplanned || newerSource)
      if (updateDocument || newerSource || contextRefs !== undefined) {
        const updated = { ...existing, ...(updateDocument ? existing.lifecycle ? { receptionDraft: document } : document : {}),
          ...(unplanned && title && { title }), ...(delegatedSeq && { delegatedSeq }), ...(contextRefs !== undefined ? { contextRefs } : {}) }
        if (updateDocument && !existing.lifecycle) reviseRequirement(room, updated, projectSources(rt, room, existing.intakes, existing.id, delegatedSeq), document.goal, existing)
        if (!openProjectQuestions(updated).some(question => question.id !== 'legacy')) delete updated.clarification
        room.projectCards[existing.id] = updated
        accepted = updated
        return () => { room.projectCards[existing.id] = existing }
      }
      return
    }
    const receipt = room.projectInbox?.find(item => item.id === intakeId)
    if (!receipt || room.deletedTaskIntakes?.includes(intakeId)) throw taskInputError('This intake is unavailable.')
    const previous = { ...receipt }
    const card = accepted = intakeCard(room, receipt, field(reason, 'the independently verifiable outcome for this new task', 4000), title)
    ensureLifecycle(card, { create: true })
    if (contextRefs !== undefined) card.contextRefs = contextRefs
    const originals = projectSources(rt, room, card.intakes, card.id, delegatedSeq)
    card.goal = originals.map(line => taskMessage(line.text, room).body).join('\n\n')
    card.requirementSources = originals.map(line => line.seq)
    if (document) {
      card.receptionDraft = document
    }
    if (delegatedSeq) card.delegatedSeq = delegatedSeq
    rt.reserveTaskReception?.(room, card, { intakeId, seq: receipt.seq })
    stageMissingTaskAssistant(rt, room, card)
    return () => {
      delete room.projectCards[card.id]
      delete receipt.reason
      Object.assign(receipt, previous)
    }
  } })
  return accepted
}

export function cardForIntake(room, intakeId) {
  return Object.values(room.projectCards ?? {}).find(card => card.intakes?.includes(intakeId))
}

// A manager classifying a new intake may need the public exchange immediately
// before it. Keep this read separate from the sources and files of a task.
export function intakeContext(rt, room, beforeSeq, query) {
  const messages = rt.ledger.records('group-' + room.id).filter(line =>
    line.seq < beforeSeq && !line.kind && line.reminderFor === undefined && (line.botId || line.who === 'User') &&
    typeof line.text === 'string' && !room.deletedTaskIntakes?.includes(line.intakeId) &&
    (!query || line.text.includes(query))).slice(-8)
  return messages.map(line => {
    const body = taskMessage(line.text, room).body
    const receipt = !line.botId && line.intakeId && room.projectInbox?.find(item => item.id === line.intakeId && item.seq < beforeSeq)
    const card = line.taskId ? room.projectCards?.[line.taskId] : line.intakeId && cardForIntake(room, line.intakeId)
    return { seq: line.seq, speaker: speakerOf(line), text: excerpt(body, query ?? '', 800),
      ...(receipt ? { status: receipt.status, reason: receipt.reason } : {}),
      ...(card ? { card: card.title, taskId: card.id } : {}) }
  })
}

export function projectSources(rt, room, intakeIds, taskId, throughSeq = Infinity) {
  const records = rt.ledger.records('group-' + room.id)
  const users = records.filter(line => line.seq <= throughSeq && line.who === 'User' && !line.botId && !line.kind && line.reminderFor === undefined && typeof line.text === 'string')
  const ids = new Set(intakeIds)
  // A copied web annotation can keep its exact text while losing its screenshot.
  // Only one earlier, unclaimed original in this group may supply the missing image.
  const annotation = line => line.text.replace(/^\[(?:intake-)?[a-f\d-]+\]\s*/i, '').trim()
  for (const line of users) {
    if (!ids.has(line.intakeId) || line.images?.length) continue
    const body = annotation(line)
    if (!body.startsWith('【网页批注】')) continue
    const originals = users.filter(other => other.seq < line.seq && other.intakeId && other.images?.length && annotation(other) === body)
    if (originals.length !== 1) continue
    const original = originals[0]
    const owner = cardForIntake(room, original.intakeId)
    if (!owner || owner.id === taskId) ids.add(original.intakeId)
  }
  return users.filter(line => ids.has(line.intakeId) || (taskId && line.taskId === taskId))
}

export const projectCardSummary = (card, taskId = card.id, works) => {
  const round = card.rounds?.at(-1)
  return {
    taskId, ...(card.followsTaskId && { followsTaskId: card.followsTaskId }), ...(card.parentTaskId ? { parentTaskId: card.parentTaskId } : {}), title: card.title, humanAcceptanceRequired: card.humanAcceptanceRequired ?? Boolean(card.humanReview), classificationReason: card.classificationReason, round: card.rounds?.length ?? 0, ownerId: round?.ownerId,
    ...(card.finishAfterIntegration && { finishAfterIntegration: card.finishAfterIntegration }),
    ...(card.updatedAt !== undefined ? { textUpdatedAt: card.updatedAt } : {}),
    submittedAt: round?.submittedAt, stoppedAt: round?.failedAt,
    ...(card.clarification ? { clarification: card.clarification } : {}),
    ...(!card.completedWithTaskId && card.humanReview?.status === 'pending' && card.humanReview.version === card.plans?.at(-1)?.version
      ? { acceptanceRequest: { id: card.humanReview.id, artifact: card.humanReview.artifact } } : {}),
    updatedAt: round?.submittedAt ?? round?.failedAt ?? round?.retries?.at(-1)?.at ?? round?.startedAt ?? round?.sentAt ?? round?.assignedAt,
    status: taskPhase(card, projectStatus(round)), ...(card.plans?.length ? plannedSummary(card) : {}),
    ...(card.managementHandoff && { handoff: { status: card.managementHandoff.status, toId: card.managementHandoff.toId,
      attempts: card.managementHandoff.attempts, ...(card.managementHandoff.error && { reason: card.managementHandoff.error }),
      ...(card.managementHandoff.deliveredAt && { deliveredAt: card.managementHandoff.deliveredAt }) } }),
    startedAt: (card.rounds ?? []).reduce((first, run) =>
      Number.isFinite(run.startedAt) && (first === undefined || run.startedAt < first) ? run.startedAt : first, undefined),
    ...lifecycleSummary(card, works),
    ...(card.cancellation && { status: 'cancelled', terminal: card.cancellation, stoppedAt: card.cancellation.at, stopVerification: card.stopVerification }),
  }
}

export function projectRequirement(room, card, sources) {
  const original = sources.find(line => line.intakeId === card.intakes?.[0]) ?? sources[0]
  return card.goal ?? (original && taskMessage(original.text, room).body) ?? card.title ?? ''
}

// Workers still need later instructions, even when the requirement itself has not changed.
export function projectWorkContext(room, card, sources) {
  const covered = new Set(card.requirementSources)
  const parts = sources.filter(line => !covered.has(line.seq)).map(line => taskMessage(line.text, room).body)
  if (card.goal !== undefined) parts.unshift(card.goal)
  return parts.length ? parts.filter(Boolean).join('\n\n') : card.title ?? ''
}

function uniqueImages(images) {
  return [...new Map(images.map(image => [image.attachmentId ?? image.id, image])).values()]
}

function documentSources(lines) {
  const seqs = lines.filter(line => line.files?.length || line.text.includes('@')).map(line => line.seq)
  return seqs.length ? { documentSources: seqs } : {}
}

export function requirementHistory(room, card, sources) {
  const history = card.requirementHistory ?? []
  const original = sources.find(line => line.intakeId === card.intakes?.[0])
  if (!original) return history
  const text = taskMessage(original.text, room).body
  // The user intake is v1, including cards whose clarified goal predates snapshots.
  if ((!text && !original.images?.length && !original.files?.length) || text === (history[0]?.text ?? projectRequirement(room, card, sources))) return history
  return [{ text, images: original.images ?? [], ...documentSources([original]) }, ...history]
}

function reviseRequirement(room, card, sources, value, previous = card) {
  const covered = new Set(previous.requirementSources ?? sources.slice(0, 1).map(line => line.seq))
  const previousSources = sources.filter(line => covered.has(line.seq))
  const current = projectRequirement(room, previous, previousSources)
  const beforeImages = uniqueImages([...previousSources.flatMap(line => line.images ?? []), ...(previous.fieldImages?.requirement ?? [])])
  const afterImages = uniqueImages([...sources.flatMap(line => line.images ?? []), ...(card.fieldImages?.requirement ?? [])])
  const imageIds = images => images.map(image => image.attachmentId ?? image.id).sort()
  if (current === value && isDeepStrictEqual(imageIds(beforeImages), imageIds(afterImages))) return
  card.requirementHistory = [...requirementHistory(room, previous, previousSources), {
    ...documentSources(previousSources), text: current, images: beforeImages,
  }]
  card.goal = value
  card.requirementSources = sources.map(line => line.seq)
  card.updatedAt = Math.max(Date.now(), (previous.updatedAt ?? 0) + 1)
}

export function projectImages(card, sources) {
  return uniqueImages([...sources.flatMap(line => line.images ?? []),
    ...(card?.fieldImages?.requirement ?? []), ...(card?.fieldImages?.acceptance ?? [])])
}

export async function readProjectImage(rt, room, card, taskId, imageId, signal) {
  const sources = projectSources(rt, room, card.intakes ?? [], taskId)
  const available = [...projectImages(card, sources), ...(card.requirementHistory ?? []).flatMap(entry => entry.images)]
  for (const round of card.rounds ?? [])
    for (const file of round.resultFiles ?? []) if (file.kind === 'image') available.push(file.ref)
  const ref = available.find(image => (image.attachmentId ?? image.id) === imageId)
  if (!ref) throw Object.assign(new Error('Image unavailable'), { code: 'bot/not-found' })
  const stored = await rt.ctx.get('attachments').readImage(ref.attachmentId ? ref : { ...ref, attachmentId: imageId }, signal)
  return 'data:' + stored.ref.mediaType + ';base64,' + Buffer.from(stored.data).toString('base64')
}

export function projectCardDetail(rt, room, card, taskId = card.id, textOnly = false, boundRound) {
  const sources = projectSources(rt, room, card.intakes ?? [], taskId)
  const text = { requirement: projectRequirement(room, card, sources), acceptance: card.acceptance ?? '' }
  const sourceImages = uniqueImages(sources.flatMap(line => line.images ?? []))
  if (sourceImages.length) text.sourceImages = sourceImages
  if (card.fieldImages) text.fieldImages = card.fieldImages
  if (textOnly) return text
  const checkout = taskCheckout(card)
  const times = values => { const finite = values.filter(Number.isFinite); return finite.length ? Math.min(...finite) : undefined }
  const timing = { receivedAt: times([...(card.intakes ?? []).map(id => room.projectInbox?.find(item => item.id === id)?.receivedAt), ...sources.map(source => source.time)]),
    firstStartedAt: times((card.rounds ?? []).map(round => round.startedAt)) }
  return {
    timing, ...projectCardSummary(card, taskId, rt.state.works), questions: publicProjectQuestions(card), toolContract: taskContractsView(card, boundRound), readiness: evaluateTaskReadiness(card), requirementHistory: requirementHistory(room, card, sources), supportsHumanAcceptance: Boolean(card.plans), ...(checkout && { taskWorkspace: checkout }), ...(card.workspace && { selectedWorkspace: card.workspace }), ...text, ...(card.humanReview ? { humanReview: card.humanReview } : {}), rounds: card.rounds ?? [],
    ...(card.plans?.length ? { plans: card.plans.map(plan => ({ ...plan, nodes: nodeViews(card, plan) })) } : {}),
    ...(card.previousReviews?.length ? { previousReviews: card.previousReviews } : {}),
    requirements: sources.map(({ seq, text, images, files }) => ({ seq, text, images, files })),
    ...(card.contextRefs && { contextRefs: card.contextRefs, relatedContext: rt.taskRelatedContext?.(room, card) ?? [] }),
    statusHistory: (card.statusHistory ?? []).map(({ basis: _basis, ...change }) => change),
    ...(rt.taskSessionProjection && { taskSessions: rt.taskSessionProjection(card) }),
  }
}

export async function updateProjectTaskStatus(rt, { roomId, taskId, previous, status, reason }) {
  if (!editableProjectStatuses.includes(status) || typeof previous !== 'string') throw taskInputError('Choose a valid task status.')
  reason = field(reason, 'the reason for changing the task status', 2000)
  await rt.save({ required: true, mutate() {
    const room = rt.roomOf(roomId)
    if (!room) throw taskError('GROUP_CONTEXT_REQUIRED')
    if (!taskRoom(room)) throw taskError('TASK_MANAGEMENT_DISABLED')
    if (typeof taskId !== 'string' || !Object.hasOwn(room.projectCards ?? {}, taskId))
      throw Object.assign(new Error('No such task'), { code: 'bot/not-found' })
    const card = room.projectCards[taskId]
    if (card.cancellation) throw new Error('This task is stopped; it cannot be advanced or dispatched.')
    const current = projectCardSummary(card).status
    if (card.lifecycle) throw taskInputError('Lifecycle status is derived from formal results. Resolve its issue, resume, or stop the original task instead of overriding its status.')
    if (current !== previous) throw taskInputError('The task status changed. Reopen it to edit the latest status.')
    if (!['blocked', 'failed'].includes(current)) throw taskInputError('Only blocked or failed tasks can be changed manually.')
    if (status === current) throw taskInputError('Choose a different task status.')
    const at = Math.max(Date.now(), (card.updatedAt ?? 0) + 1)
    const change = { from: current, status, reason, at, by: 'user', basis: taskStatusBasis(card) }
    const previousCards = room.projectCards
    const cards = { ...previousCards, [taskId]: { ...card, updatedAt: at, statusHistory: [...(card.statusHistory ?? []), change] } }
    if (status === 'done') completeRelatedCards(cards)
    room.projectCards = cards
    return () => { room.projectCards = previousCards }
  } })
  const room = rt.roomOf(roomId)
  return projectCardDetail(rt, room, room.projectCards[taskId])
}

export async function updateProjectTaskText(rt, { roomId, taskId, field: key, previous, value, removeImages = [] }, saveImages) {
  if (!['requirement', 'acceptance'].includes(key) || typeof value !== 'string' || typeof previous !== 'string')
    throw taskInputError('Invalid task edit.')
  if (!Array.isArray(removeImages) || removeImages.some(id => typeof id !== 'string')) throw taskInputError('Invalid task edit.')
  if (key === 'acceptance') field(value, 'acceptance conditions', 2000)
  const targetRoom = () => {
    const room = rt.roomOf(roomId)
    if (!room) throw taskError('GROUP_CONTEXT_REQUIRED')
    if (!taskRoom(room)) throw taskError('TASK_MANAGEMENT_DISABLED')
    if (typeof taskId !== 'string' || !Object.hasOwn(room?.projectCards ?? {}, taskId))
      throw Object.assign(new Error('No such task'), { code: 'bot/not-found' })
    return room
  }
  targetRoom()
  const added = saveImages ? await saveImages() : []
  await rt.save({ required: true, mutate() {
    const room = targetRoom()
    const card = room.projectCards[taskId]
    if (card.cancellation || card.lifecycle?.terminal) throw new Error('This task is stopped; it cannot be advanced or dispatched.')
    const beforeImages = card.fieldImages?.[key] ?? []
    const images = uniqueImages([...beforeImages.filter(image => !removeImages.includes(image.attachmentId)), ...added])
    const sources = key === 'requirement' ? projectSources(rt, room, card.intakes ?? [], taskId) : []
    const current = key === 'requirement' ? projectRequirement(room, card, sources) : card.acceptance ?? ''
    if (current !== previous && current !== value) throw taskInputError('This field has changed. Reopen it to edit the latest text.')
    const changes = {}
    if (current !== value) Object.assign(changes, key === 'requirement'
      ? { goal: value, requirementSources: sources.map(line => line.seq) } : { acceptance: value })
    if (!isDeepStrictEqual(images, beforeImages)) changes.fieldImages = { ...card.fieldImages, [key]: images }
    if (!Object.keys(changes).length) return
    if (key === 'requirement') changes.requirementHistory = [...requirementHistory(room, card, sources), {
      ...documentSources(sources),
      text: current, images: uniqueImages([...sources.flatMap(line => line.images ?? []), ...beforeImages]),
    }]
    const updatedAt = Math.max(Date.now(), (card.updatedAt ?? 0) + 1)
    if (card.plans?.length) changes.fieldEditTimes = { ...card.fieldEditTimes, [key]: updatedAt }
    const revised = { ...card, ...changes, updatedAt }
    if (card.lifecycle) {
      revised.lifecycle = structuredClone(card.lifecycle)
      revised.lifecycle.stages.requirements = { state: 'stale', reason: 'The user changed the ' + key + '; the assistant must analyze the revised scope.' }
      revised.lifecycle.pendingRequirementEdit = { id: 'user-edit:' + key + ':' + updatedAt, field: key, at: updatedAt, requirementsVersion: lifecycleRequirementsVersion(card) ?? 1 }
      recordLifecycleIssue(rt, room, revised, { kind: 'requirement_edit', stage: 'requirements', reason: 'The user edited the task ' + key + '.',
        evidence: key + ' edited at ' + updatedAt, waitingFor: 'Coordinator analysis and a new requirements submission' }, 'user')
      if (revised.humanReview) { revised.previousReviews = [...(card.previousReviews ?? []), { ...revised.humanReview, supersededAt: updatedAt }]; delete revised.humanReview }
    }
    room.projectCards[taskId] = revised
    if (!openProjectQuestions(room.projectCards[taskId]).some(question => question.id !== 'legacy')) delete room.projectCards[taskId].clarification
    return () => { room.projectCards[taskId] = card }
  } })
  const room = targetRoom()
  const card = room.projectCards[taskId]
  if (card.lifecycle) await rt.taskLifecycleChanged(room.id, taskId)
  const editedAt = card.fieldEditTimes?.[key]
  if (editedAt && projectCardSummary(card).status !== 'done') {
    await projectNotice(rt, room, assistantId(room) ?? room.admin, { taskId },
      'task-edit:' + taskId + ':' + key + ':' + editedAt,
      'The user edited the task ' + key + '. Read the latest requirement and acceptance on this card. Update affected plan nodes, coordinate any active writer, then dispatch and deliver the ready work on this card.')
  }
  return value
}

export function developmentHandoff(rt, session, room, card, owner, number, sourceOverride) {
  const sender = rt.selfOf(session)
  const round = card?.rounds[number - 1]
  const current = round?.planNode ? currentBinding(card, round) && !round.planNode.block : number === card?.rounds.length
  const source = sourceOverride ?? rt.live.get(session)?.info
  if (!room) throw taskError('GROUP_CONTEXT_REQUIRED')
  if (!room.members.includes(sender) || !room.members.includes(owner)) throw taskError('NOT_GROUP_MEMBER')
  if (source?.roomId && source.roomId !== room.id) throw taskError('GROUP_CONTEXT_MISMATCH')
  if (!taskRoom(room)) throw taskError('TASK_MANAGEMENT_DISABLED')
  if (room.unresolvedTaskAssistant || (room.projectAssistantId && !assistantId(room))) throw taskError('TASK_ASSISTANT_INVALID')
  if (!runsProject(rt, room, sender, card) || !rt.taskManagerSession(session, room, card?.id, sender)) throw taskError('TASK_ROLE_REQUIRED')
  if (!round || !current || round.ownerId !== owner ||
      (source?.intakeId && !card.intakes.includes(source.intakeId))) {
    throw taskInputError('Verify the project, manager, assigned owner and current round before dispatch.')
  }
  if (card.lifecycle) {
    const node = card.plans?.at(-1)?.nodes.find(node => node.no === round.planNode?.node)
    const readiness = evaluateTaskReadiness(card, { ...node, itemId: round.lifecycleBinding?.itemId ?? node?.itemId ?? round.planNode?.version + ':' + round.planNode?.node })
    if (!readiness.ready) throw readinessError(readiness)
  }
  const lines = projectSources(rt, room, card.intakes, card.id)
  if (!lines.length) throw taskInputError('Original project intake not found.')
  const previous = !round.planNode && card.rounds.at(-2)?.result
  const requirement = card.goal === undefined ? lines.map(line => line.text).join('\n\n') : projectWorkContext(room, card, lines)
  const legacyWorkspace = !round.planNode && round.workspace
  const folder = legacyWorkspace && 'Before starting, use working_directory to enter ' + legacyWorkspace.workDir + ' on branch ' + legacyWorkspace.workRef + '.'
  const text = [card.title, requirement, folder, previous && 'Previous delivery: ' + previous, round.planNode && nodeHandoff(card, round), 'Handoff: ' + round.plan, 'Acceptance: ' + card.acceptance].filter(Boolean).join('\n\n')
  return { text, images: projectImages(card, lines), files: lines.flatMap(line => line.files ?? []), round, requirementVersion: requirementHistory(room, card, lines).length + 1 }
}

export function install(rt) {
  installLifecycleActions(rt)
  rt.teamTools.push(defineTool({
    name: 'project_task',
    description: 'Manage the original project task through formal API facts. Reception: reply with acceptWork saves the raw user requirement v1; delegate/retry_handoff hands that same card to the appointed assistant without inventing acceptance criteria. Coordination: read the card, roles and enabled skills; analyze the real goal using skill and source evidence, prepare branches/worktree, then submit_requirements with current expectedRevision, complete requirement v2, observable acceptance, analysisSources, typed nodes and completionPolicy. The host atomically saves the contract, dispatches ready nodes, delivers assignments, validates execution context and advances stages. Do not send another message_bot after lifecycle dispatch. Preserve itemId when revising; development, testing, Git integration and overall completion are separate facts. Code submit needs an exact verified commit; documents/investigations use typed results and evidence. Independent testing requires its designated non-author and the same fixed candidate. Integration uses integrate and a saved user-granted authorization, never a model permission flag. Testing may be not applicable only with a saved allowed policy and reason. Owners checkpoint, submit or block their exact current round; final text and ordinary group @ posts do not complete or dispatch work. Save critical missing user context with clarify before publishing requirements. An unanswered or unapplied answer is normal waiting, not an API issue. Correct a rejected not_saved input once locally; escalate one issue with both diagnostics only if it still cannot proceed. A real business impediment becomes an issue for the assistant; use resolve_issue with a concrete decision and real resolutionEvidence, inspect_recovery then resume/takeover or revise requirements to create the next round. A decision alone does not resolve a problem. For a never-started dispatch, inspect_recovery returns kind=undelivered_dispatch and deliveryState. Resume with the same owner and inspection. A not_sent dispatch retries its original identity; a receivedSessionId confirms the existing received work without resending. If replacementEligible is true, use replaceUnconfirmed:true to retire the old unstarted dispatch and issue exactly one new round on the original card. For a started round paused after its current formal blocker, inspect_recovery and resume with continueStarted:true continue its saved checkpoint in the same execution session without another dispatch or start. Resolve only the current formal block issue and matching unresolved task-context issue with issueResolutions in that transaction. The delivered continuation carries the coordinator decision. stop cancels real work and verifies it stopped. Only the user can approve final acceptance or grant Git permissions. read/context/list return five stages and TODO owner/status/evidence. reconcile_stage explicitly verifies historical accepted evidence on the original card; it never sets arbitrary done. Legacy cards without a lifecycle retain plan/dispatch, explicit message_bot and approve; do not apply that two-call protocol to new lifecycle tasks.',
    parameters: {
      acceptWork: { type: 'boolean', description: 'With reply, create the formal task card before announcing acceptance of actual work, including read-only investigation.' },
      newWorkSourceSeq: { type: 'number', description: 'Original public user message that introduces the deliverable being accepted. Use the current source for a new request. If this is an inquiry quoting an already accepted source, read/reply on its existing card instead of creating another.' },
      contextSources: { type: 'array', items: { type: 'integer' }, description: 'With acceptance or management handoff, explicitly select related public messages by their sequence numbers in this group. Preserve their source and attachments; do not copy the whole group history.' },
      questions: { type: 'array', description: 'With clarify, one focused human question per entry. Use options for choices, omit them for free text. nodes names only the current plan nodes blocked by the answer; omit for a task-wide decision. Existing answers stay on the card.', items: { type: 'object', additionalProperties: false, properties: { question: { type: 'string', required: true }, detail: { type: 'string' }, options: { type: 'array', items: { type: 'object', additionalProperties: false, properties: { label: { type: 'string', required: true }, description: { type: 'string' } } } }, nodes: { type: 'array', items: { type: 'integer' } } } } },
      humanInput: { type: 'string', enum: ['requirement', 'external_permission'], description: 'For the appointed coordinator or group admin: classify a real missing requirement or external permission. Save it on this original card before requirements publication when already known. Execution owners report blockers to the coordinator.' },
      followsTaskId: { type: 'string', description: 'For plan: the existing task whose delivery this task continues.' },
      classificationReason: { type: 'string', description: 'For new work accepted by reply, specify the distinct deliverable and how its completion can be verified.' },
      action: { type: 'string', required: true, enum: ['reply', 'report', 'delegate', 'scan', 'retry_handoff', 'branches', 'describe_branch', 'prepare_worktree', 'list', 'context', 'read', 'relate', 'assign', 'attach', 'start', 'submit', 'handoff', 'plan', 'dispatch', 'approve', 'request_acceptance', 'clarify', 'chat', 'checkpoint', 'block', 'record_merge', 'return_for_changes', 'wait', 'inspect_recovery', 'resume', 'takeover', 'roles', 'submit_requirements', 'resolve_issue', 'integrate', 'stop', 'reconcile_stage'] },
      message: { type: 'string', description: 'First public answer to the current group input. Use reply before planning, or chat with message and reason to answer and classify an unassigned question together. Members are not called.' },
      ...planParameters, ...recoveryParameters, ...lifecycleParameters,
      questionOperation: { type: 'string', enum: ['append', 'revise', 'withdraw'], description: 'clarify defaults to append; never replaces other questions. revise/withdraw requires questionId and reason.' },
      questionRequestId: { type: 'string', description: 'Stable clarification request identity. Reuse unchanged on retry. Bound to the native tool call ID when available; otherwise required.' },
      questionId: { type: 'string', description: 'Existing unanswered question ID for explicit revise or withdraw.' },
      questionPhase: { type: 'string', enum: ['requirements', 'execution'], description: 'Where this question is needed; ask missing critical requirements before publishing.' },
      repository: { type: 'string', description: 'Repository root inside the configured project working folder.' },
      baseRef: { type: 'string', description: 'Local branch for merge comparison and baseline for a new worktree. Defaults to the current checkout branch.' },
      workRef: { type: 'string', description: 'Local branch to prepare. Supply reason for its purpose.' },
      roomId: { type: 'string', description: 'Group ID for list outside a project turn.' },
      query: { type: 'string', description: 'For context, an optional literal excerpt to find in earlier public group messages.' },
      taskId: { type: 'string', description: 'Persistent card ID for read, attach, start, submit or handoff.' },
      parentTaskId: { type: 'string', description: 'For relate, the existing primary project card in this group. The child keeps its ID and history.' },
      ownerId: { type: 'string', description: 'Group member ID for assign or handoff.' },
      title: { type: 'string', description: 'Short title for a new card.' },
      plan: { type: 'string', description: 'With submit_requirements, the analyzed full requirement v2 or next version; with delegate, preserve the raw v1. For legacy plan or assignment, the existing requirement/instructions.' },
      acceptance: { type: 'string', description: 'Concise numbered list of observable conditions the user can verify.' },
      round: { type: 'integer', description: 'Execution round for start, checkpoint, block, submit or handoff. Required for approve and request_acceptance together with taskId, version, node and artifact. Use the submitted node’s round from project_task read.' },
      ...taskCheckpointParameters,
      result: { type: 'string', description: 'Concise numbered acceptance outcomes, one observed result per line. Attach screenshot and Markdown evidence with resultFiles.' },
      resultFiles: { type: 'array', items: { type: 'string' }, description: 'On submit, block or return_for_changes, include available UI screenshots and delivered Markdown reports as file paths inside your assigned working folder. They appear on the card with the result.' },
      commit: { type: 'string', description: 'Full delivery commit ID for a code submission. The host checks the assigned branch for a project candidate, and dev for tested integrations. On approve, supply it for an older code delivery without verified evidence.' },
      mergeCommit: { type: 'string', description: 'For record_merge, the full immutable commit on dev resulting from integrating the candidate. Send this receipt immediately before post-merge validation.' },
      testedCommit: { type: 'string', description: 'Full immutable integration commit actually verified after merging the candidate. It must include the candidate and remain on local dev; dev may have advanced since testing.' },
      feedback: { type: 'string', description: 'For a failed integration test, actionable changes for the developer, with the failed expectation and reproduction.' },
      deliveryKind: { type: 'string', enum: ['code', 'document', 'investigation', 'other'], description: 'Delivery contract. Code needs an immutable commit; documents and investigations use their saved artifacts and evidence.' },
    },
    output,
    async execute(args, exec) {
      let committed
      try {
      if (args.action === 'clarify' && !args.questionRequestId && exec.callId) args = { ...args, questionRequestId: exec.callId }
      await rt.load()
      const session = exec.agent?.id
      const actor = rt.selfOf(session)
      const source = exec.projectContext ?? rt.live.get(session)?.info
      if (source?.workProtocol && rt.protocolCancelled?.(rt.workOf(source)) && !['list', 'read', 'context'].includes(args.action)) throw taskInputError('This delegated work was cancelled; it cannot submit or change a project card.')
      const id = args.taskId?.toLowerCase() ?? source?.taskId
      const boundRoom = rt.groupOwners.get(session)?.roomId ?? source?.roomId
      const room = rt.roomOf(boundRoom ?? args.roomId) ?? (!boundRoom && !args.roomId ? projectRoomForCard(rt, id) : undefined)
      if (!room) throw taskError('GROUP_CONTEXT_REQUIRED')
      if (!room.members.includes(actor)) throw taskError('NOT_GROUP_MEMBER')
      if (args.roomId && args.roomId !== room.id) throw taskError('GROUP_CONTEXT_MISMATCH')
      if (!['list', 'read', 'context', 'scan'].includes(args.action)) {
        if (!taskRoom(room)) throw taskError('TASK_MANAGEMENT_DISABLED')
        const receptionReport = args.action === 'report' && room.projectCards?.[id]?.managementReception
        if ((room.unresolvedTaskAssistant || (room.projectAssistantId && !assistantId(room))) && !receptionReport && !['stop', 'start', 'checkpoint', 'submit', 'block', 'return_for_changes', 'record_merge', 'integrate'].includes(args.action)) throw taskError('TASK_ASSISTANT_INVALID')
      }
      const manager = runsProject(rt, room, actor, room.projectCards?.[id]) && rt.taskManagerSession(session, room, id, actor)
      const original = Number.isSafeInteger(source?.intakeSeq) && rt.ledger.record('group-' + room.id, source.intakeSeq)
      const taskCard = room.projectCards?.[id]
      const contact = rt.taskReceptionAllows?.(session, room, taskCard, actor) ?? (rt.isAdminOf(room, actor) && room.sessions?.[actor] === session)
      const intakeRelation = args.action === 'relate' && contact && source?.role === 'request' &&
        source.roomId === room.id && !source.senderSessionId && original?.who === 'User' && !original.botId &&
        original.intakeId && (source.taskId ? original.taskId === source.taskId : original.intakeId === source.intakeId)
      const planningAccess = (manager && ['read', 'context'].includes(args.action)) ||
        ((manager || intakeRelation) && args.action === 'relate' && source?.taskId === args.parentTaskId)
      if (source?.taskId && source.taskId !== id && !planningAccess) throw taskInputError('This execution belongs to a different card.', 'TASK_CONTEXT_CONFLICT')
      const members = room.members.map(rt.botOf).filter(Boolean).map(({ id, name, role }) => ({ id, name, role }))
      const cards = Object.values(room.projectCards ?? {})
      if (args.action === 'list') return JSON.stringify({ roomId: room.id, workspacePolicy: workspacePolicyOf(room), members, inbox: pendingIntakes(room), cards: cards.map(card => projectCardSummary(card, card.id, rt.state.works)), unassigned: rt.scanProjectHandoffs?.(room) ?? [] })
      if (args.action === 'scan') {
        if (!contact && !manager) throw taskError('TASK_ROLE_REQUIRED')
        return JSON.stringify({ roomId: room.id, assistantId: assistantId(room), unassigned: rt.scanProjectHandoffs(room) })
      }
      const reminder = original?.reminderFor !== undefined
      if (reminder && !['reply', 'context', 'read'].includes(args.action) && !(args.action === 'chat' && args.message !== undefined))
        throw taskInputError('This mention asks for a group answer. Use project_task reply.')
      if (['branches', 'describe_branch', 'prepare_worktree'].includes(args.action)) return JSON.stringify(await manageBranches(rt, room, args, actor, exec))
      const card = cards.find(item => item.id === id)
      if (card?.managementReception && card.lifecycle?.stages?.overall?.state === 'completed' &&
          rt.taskSessionOf?.(session)?.binding.purpose === 'reception' && !['list', 'read', 'context', 'report'].includes(args.action))
        throw taskInputError('This completed task only allows its final report; do not resume business work.')
      const accepting = (args.action === 'reply' && args.acceptWork === true) || args.action === 'delegate' ||
        (args.action === 'plan' && !card)
      if (accepting && (args.action === 'plan' ? !manager : !contact)) {
        if (args.action === 'delegate' && card?.managementReception && rt.isAdminOf(room, actor))
          throw taskInputError('Continue this accepted task in its dedicated administrator session.', 'TASK_ROLE_REQUIRED')
        throw taskError('TASK_ROLE_REQUIRED')
      }
      const selection = { current: original, seq: args.newWorkSourceSeq, contractVersion: source?.receptionContractVersion }
      const chosen = accepting && !reminder && (contact || manager) ? acceptanceSource(rt, room, original, args.newWorkSourceSeq, source?.receptionContractVersion) : undefined
      if (args.action === 'plan' && !card && !cardForIntake(room, chosen?.intakeId) && source?.receptionContractVersion === 2)
        throw taskInputError('Accept this new requirement with reply/acceptWork first. Continue its dedicated administrator session, then let the appointed assistant publish requirements; do not create a legacy first plan.')
      if (card?.cancellation && !['read', 'context', 'stop'].includes(args.action)) throw new Error('This task is stopped; it cannot be advanced or dispatched.')
      const assistant = assistantId(room)
      if (card?.lifecycle && ['start', 'submit', 'checkpoint', 'block', 'return_for_changes', 'record_merge', 'integrate'].includes(args.action) && !manager) {
        const work = rt.state.works?.[rt.workOf?.(source)]
        const dispatchId = work?.protocol && work.taskId === card.id && work.to === actor ? work.dispatchId : source?.exchangeId
        const index = card.rounds.findIndex(round => round.dispatchId === dispatchId && round.ownerId === actor)
        if (index >= 0) {
          if (args.round !== undefined && args.round !== index + 1) throw taskInputError('The supplied round differs from this execution binding.', 'TASK_CONTEXT_CONFLICT')
          args = { ...args, round: index + 1 }
        }
      }
      // Execution callers may omit round because it is derived from the formal
      // dispatch source above. Check the current continuation only after that
      // derivation, otherwise an old root source can evade this guard.
      const continuation = continuationSource(card, card?.rounds?.[args.round - 1], source)
      if (['start', 'checkpoint', 'submit', 'block', 'return_for_changes', 'record_merge', 'integrate'].includes(args.action) &&
          card?.rounds?.[args.round - 1]?.planNode?.continuations?.length && !continuation)
        throw taskInputError('Use the current continuation handoff for this recovered execution round.', 'TASK_CONTEXT_CONFLICT')
      if (continuation && args.action === 'start')
        throw taskInputError('This continuation resumes an already-started execution; do not start it again.', 'TASK_CONTEXT_CONFLICT')
      if (card?.lifecycle && ['start', 'submit', 'checkpoint', 'block', 'return_for_changes', 'record_merge', 'integrate'].includes(args.action)) {
        const round = card.rounds[args.round - 1], node = round && executionNode(card, round)
        rt.assertTaskRoleAction(card, round, node, actor, args.action)
        validateTaskAction(args, card, round)
        const work = round && rt.protocolWorksView?.().find(work => work.dispatchId === round.dispatchId && work.to === actor)
        const execution = work?.toSession ?? round?.executionSession ?? round?.planNode?.session
        if (round && !round.planNode?.supersededBy && !round.planNode?.block && execution && session !== execution)
          throw taskInputError('Use the original formal execution conversation for this round.')
        if (node && (!rt.taskRoleAllows(card.lifecycle.roleSnapshot, rt.taskRoleForNode(node), actor) ||
            !rt.taskRoleAllows(rt.getTaskRoleBindings(room), rt.taskRoleForNode(node), actor, rt.taskRoleForNode({ ...node, roleId: undefined }))))
          throw taskInputError('The assigned task role is no longer available. Ask the coordinator to restore or reassign it.')
      }
      const lifecycleResult = await executeLifecycleAction(rt, args, { room, card, actor, session, source, manager,
        reviseRequirement, projectSources, summary: projectCardSummary })
      if (lifecycleResult !== undefined) return JSON.stringify(lifecycleResult)
      const reported = card?.lifecycle?.notifications?.[source?.exchangeId]
      if (args.action === 'report' && reported?.kind === 'completed' && reported.reportedAt &&
          actor === room.admin && source?.role === 'request' && source.roomId === room.id && source.taskId === card.id &&
          card.taskSessions?.[card.managementReception?.sessionBindingId]?.sessionId === session)
        return JSON.stringify({ reported: true })
      if (['delegate', 'retry_handoff', 'report', 'reply', 'chat', 'attach'].includes(args.action) && !contact) throw taskError('TASK_ROLE_REQUIRED')
      if (['relate', 'plan', 'dispatch', 'approve', 'request_acceptance', 'wait', 'takeover', 'resume', 'inspect_recovery'].includes(args.action) && !manager && !intakeRelation) throw taskError('TASK_ROLE_REQUIRED')
      const handoffOnReply = args.action === 'reply' && args.acceptWork === true && assistant && args.plan && args.acceptance
      if (args.action === 'retry_handoff') {
        if (!card) throw taskInputError('Choose an existing card in this group.')
        if (!assistant) throw taskInputError('Appoint a task assistant in group settings, then continue this original card.')
        if (card.plans?.length || card.rounds?.length) throw taskInputError('Continue the saved plan and execution rounds; do not repeat the handoff.')
        const missingAssistant = card.lifecycle?.issues.find(issue => issue.kind === 'assistant_missing' && issue.state !== 'resolved')
        if (missingAssistant) {
          await rt.save({ required: true, mutate() {
            const current = room.projectCards?.[card.id]
            const issue = current?.lifecycle?.issues.find(item => item.id === missingAssistant.id && item.kind === 'assistant_missing' && item.state !== 'resolved')
            if (current?.cancellation || current?.lifecycle?.terminal) throw new Error('This task is stopped; it cannot be advanced or dispatched.')
            if (!current || !assistantId(room) || !issue) return
            const previous = structuredClone(current)
            resolveLifecycleIssue(current, {
              issueId: issue.id,
              decision: 'A valid task assistant is now appointed; resume this original card through its durable handoff.',
              resolved: true,
              resolutionEvidence: 'The group settings now appoint the task assistant before retry_handoff delivers this original card.',
            }, actor)
            return () => { room.projectCards[current.id] = previous }
          } })
        }
        if (args.plan !== undefined || args.acceptance !== undefined || args.title !== undefined) {
          const document = { goal: field(args.plan ?? card.goal, 'the requirement', 4000),
            ...((args.acceptance ?? card.acceptance) && { acceptance: field(args.acceptance ?? card.acceptance, 'acceptance conditions', 2000) }) }
          await acceptWork(rt, room, card.intakes[0], card.classificationReason, field(args.title ?? card.title, 'a title', 200), undefined, document, args.contextSources)
        }
        return JSON.stringify(await rt.retryProjectHandoff(room, room.projectCards[card.id]))
      }
      if (args.action === 'delegate' || handoffOnReply) {
        if (!assistant) throw taskInputError('Appoint a task assistant in group settings, then continue this original card.')
        const intakeId = chosen?.intakeId ?? original?.intakeId
        const linked = intakeId && cardForIntake(room, intakeId)
        if (linked?.managementReception && !rt.taskReceptionAllows(session, room, linked, actor))
          throw taskInputError('Continue this accepted task in its dedicated administrator session.', 'TASK_ROLE_REQUIRED')
        if (!assistant || !contact || source?.role !== 'request' || source.roomId !== room.id || source.senderSessionId ||
            !intakeId || original.who !== 'User' || original.botId || original.reminderFor !== undefined ||
            room.deletedTaskIntakes?.includes(intakeId) || (source.intakeId !== original.intakeId && (!linked || source.taskId !== linked.id)) ||
            (id && linked?.id !== id)) throw taskInputError('Delegate from the admin chat handling this original group intake.')
        const lines = projectSources(rt, room, linked?.intakes ?? [intakeId], linked?.id, chosen.seq)
        const goal = field(args.plan ?? linked?.goal ?? lines.map(line => taskMessage(line.text, room).body).join('\n\n'), 'the received requirement', 4000)
        const acceptance = args.acceptance ?? linked?.acceptance
        const accepted = await acceptWork(rt, room, intakeId, args.classificationReason || goal, args.title, chosen.seq, {
          goal, ...(acceptance && { acceptance: field(acceptance, 'acceptance conditions', 2000) }), requirementSources: lines.map(line => line.seq),
        }, args.contextSources, selection)
        if (handoffOnReply) {
          const message = field(args.message, 'the answer for the group', 4000)
          await rt.replyToProjectIntake(room, rt.botOf(actor), original, message)
        }
        if (accepted.managementReception && !rt.taskReceptionAllows(session, room, accepted, actor)) {
          const transfer = await rt.transferTaskReception(room, accepted)
          exec.concludeTurn?.()
          return JSON.stringify({ delegated: false, ...transfer })
        }
        return JSON.stringify(await rt.retryProjectHandoff(room, accepted, { continuation: true }))
      }
      if (args.action === 'report') {
        if ((!assistant && !card?.managementReception) || !contact || source?.role !== 'request' || source.roomId !== room.id || !scopeOf(source) ||
            (args.taskId && args.taskId !== source.taskId)) throw taskInputError('Report from the group admin chat handling this task.')
        const notice = card?.lifecycle?.notifications?.[source.exchangeId]
        if (card?.managementReception && card.lifecycle?.stages?.overall?.state === 'completed' &&
            (notice?.kind !== 'completed' || notice.reportedAt))
          throw taskInputError('Report only the saved, unreported completion notice for this completed task.')
        const message = field(args.message, 'the message for the user', 4000)
        const request = rt.requestIdentity({ caller: actor, context: 'project-report:' + room.id, name: source.exchangeId, payload: { scope: scopeOf(source) } })
        const result = await rt.admitRequest(request, () => rt.postToRoom(room, rt.botOf(actor), message, { ...scopeFields(scopeOf(source)), quiet: true }))
        if (!['sent', 'replay', 'expired'].includes(result.status)) throw taskInputError('Check report delivery: ' + result.status)
        if (notice?.kind === 'completed' && card.managementReception) await rt.save({ required: true, mutate() {
          const before = notice.reportedAt
          notice.reportedAt ??= Date.now()
          return () => { if (before === undefined) delete notice.reportedAt; else notice.reportedAt = before }
        } })
        return JSON.stringify({ reported: true })
      }
      let publish
      if (args.action === 'reply' || (args.action === 'chat' && args.message !== undefined)) {
        if (!contact || source?.role !== 'request' || source.senderSessionId || source.roomId !== room.id ||
            !original?.intakeId || original.who !== 'User' || original.botId || room.deletedTaskIntakes?.includes(original.intakeId) ||
            (source.intakeId !== original.intakeId && !card?.intakes?.includes(original.intakeId)) ||
            (args.taskId && !card?.intakes?.includes(original.intakeId)))
          throw taskInputError('Reply from the manager chat handling this group message.')
        const message = field(args.message, 'the answer for the group', 4000)
        if (args.action === 'reply' && args.acceptWork === true && !reminder) {
          const document = args.plan !== undefined || args.acceptance !== undefined ? {
            goal: field(args.plan, 'the clarified requirement', 4000), acceptance: field(args.acceptance, 'acceptance conditions', 2000),
          } : undefined
          const accepted = await acceptWork(rt, room, original.intakeId, args.classificationReason, args.title, undefined, document, args.contextSources, selection)
          if (accepted?.managementReception) {
            await rt.replyToProjectIntake(room, rt.botOf(actor), original, message)
            let transfer
            try { transfer = await rt.transferTaskReception(room, accepted) }
            catch { transfer = { taskId: accepted.id, transferred: false, status: accepted.managementReception.status } }
            exec.concludeTurn?.()
            return JSON.stringify({ replied: true, ...transfer })
          }
        }
        publish = () => rt.replyToProjectIntake(room, rt.botOf(actor), original, message)
        if (args.action === 'reply' || reminder) return publish()
      }
      const sourceWork = rt.state.works?.[rt.workOf?.(source)]
      const boundReadRound = card?.rounds.find(round => round.ownerId === actor && round.dispatchId === (sourceWork?.dispatchId ?? source?.exchangeId))
      if (args.action === 'context') {
        if (card && (manager || source?.taskId === card.id)) return JSON.stringify(projectCardDetail(rt, room, card, card.id, false, boundReadRound))
        if (!contact || source?.role !== 'request' || !source.intakeId || !Number.isSafeInteger(source.intakeSeq) || source.roomId !== room.id)
          throw taskInputError('Read conversation context from the manager chat handling this group intake.')
        const before = Number.isSafeInteger(original?.reminderFor) ? original.reminderFor + 1 : source.intakeSeq
        return JSON.stringify(intakeContext(rt, room, before, args.query?.trim()))
      }
      const recorded = card && taskCheckout(card)
      let inheritedCheckout
      if (recorded?.workDir && !recorded.workspaceMode && (args.action === 'read' ||
          (args.action === 'dispatch' && manager && card.plans?.at(-1)?.nodes[args.node - 1]?.workspaceMode !== 'none'))) {
        const view = await taskWorkspaceChoices(rt, room.id, id)
        if (view.available) inheritedCheckout = view.effective
        else if (args.action === 'dispatch' && view.hasRepository) throw taskInputError('The task worktree is unavailable. Select the task branch before dispatch.')
      }
      const executionCard = inheritedCheckout ? { ...card, plannedWorkspace: inheritedCheckout } : card
      if (args.action === 'read') {
        if (!card) throw taskInputError('No such card in this group.')
        return JSON.stringify(projectCardDetail(rt, room, executionCard, executionCard.id, false, boundReadRound))
      }
      if (args.action === 'plan' && manager && Array.isArray(args.nodes)) {
        const planningCard = card ?? (source?.intakeId && cardForIntake(room, source.intakeId))
        const nodes = await resolvePlanWorkspaces(rt, room, args, actor, planningCard)
        if (planningCard?.lifecycle) {
          rt.validateLifecycleExecutionStages(nodes, planningCard.lifecycle.policy?.completionPolicy)
          rt.snapshotTaskRoles(room, planningCard.lifecycle.policy, nodes)
        }
        for (const node of nodes.filter(n => n.mergeToDev && n.candidateCommit)) {
          const producer = planningCard?.rounds.findLast(r => r.startedAt && r.ownerId !== node.ownerId && r.workspace?.repository === node.repository &&
            r.workspace.workRef === node.workRef && codeDelivery(planningCard, r))
          if (!producer) throw taskInputError('Choose an existing developer round on this feature branch.')
          await verifyReviewCommit(rt, room, node.repository, node.candidateCommit, { ...codeDelivery(planningCard, producer), base: producer.reviewBase })
        }
        args = { ...args, nodes }
      }
      let ownershipTransfer
      if (args.action === 'dispatch' && manager && card?.plans?.at(-1)?.version === args.version) {
        const node = nodeViews(executionCard, card.plans.at(-1))[args.node - 1]
        const selection = node && (node.round ? card.rounds[node.round - 1].workspace : taskWorkspaceFor(executionCard, node))
        if ((node?.workspaceMode !== 'none' && node?.writePaths) || selection) {
          if (!decidesGitWorkspace(rt, room, actor)) throw taskInputError('Only the task assistant (or the Main Bot if unassigned) can dispatch Git assignments.')
          if (node.writePaths) {
            await resolveNodeWorkspace(rt, room, node, selection)
            ownershipTransfer = await inspectReplannedWriter(rt, card, node)
          }
          else await verifiedTree(rt, node.repository, node.workRef, node.workDir)
        } else if (node?.workDir && !node.contextGap) await existingProjectDir(node.workDir)
      }
      if (manager && card?.plans?.length && ['approve', 'request_acceptance'].includes(args.action) &&
          (!Number.isSafeInteger(args.round) || args.round < 1))
        throw taskInputError('Supply the submitted node’s round from project_task read with its version, node and verified artifact.')
      const legacyRound = card?.rounds?.[args.round - 1]
      if (args.action === 'start' && !legacyRound?.planNode && legacyRound?.workspace && !legacyRound.startedAt &&
          legacyRound.ownerId === actor && legacyRound.dispatchId === source?.exchangeId) {
        const { repository, workRef, workDir } = legacyRound.workspace
        const dir = rt.sessionFolder((await rt.resolveAgent(session)).session)
        if (await verifiedTree(rt, repository, workRef, dir) !== workDir) throw taskInputError('Enter the assigned working folder before starting this Git node.')
      }
      let observation
      if (['inspect_recovery', 'resume', 'takeover'].includes(args.action)) {
        if (!card || !manager || (source?.intakeId && !card.intakes.includes(source.intakeId))) throw taskInputError('Use the manager chat for this card.')
        if (args.action === 'inspect_recovery' || !card.rounds[args.round - 1]?.planNode?.supersededBy) observation = await inspectRecovery(rt, room, card, args, actor)
        if (args.action === 'inspect_recovery') return JSON.stringify(observation.facts)
        if (args.action === 'resume' && observation?.facts.kind === 'undelivered_dispatch' && observation.facts.receiptEvidence === 'inbox_or_active_turn') {
          if (args.ownerId !== observation.facts.ownerId || args.inspection !== observation.facts.inspection)
            throw taskInputError('Resume only the inspected owner and unchanged dispatch.')
          observation.confirmedReceipt = await observation.confirmBufferedReceipt()
        }
      }
      if (args.action === 'start' && card?.rounds[args.round - 1]?.planNode && !card.rounds[args.round - 1].startedAt) {
        const target = card.rounds[args.round - 1]
        if (target.ownerId !== actor || !source?.exchangeId || source.exchangeId !== target.dispatchId || !currentBinding(card, target)) throw taskInputError('Use the current dispatched execution.')
        if (target.planNode.block) throw taskInputError('This execution is blocked. Read its recovery decision.')
        try { await checkProjectStart(rt, card, target, session) } catch (error) {
          await rt.save({ required: true, mutate() {
            const current = rt.roomOf(room.id)?.projectCards?.[id], run = current?.rounds[args.round - 1]
            if (current?.cancellation || current?.lifecycle?.terminal || !currentBinding(current, run) || run.dispatchId !== target.dispatchId || run.planNode.block || run.startedAt) return
            blockRound(run, { by: 'system', cause: 'worktree', reason: rt.redactSecrets(error.message), waitingFor: 'Manager verification of the working tree' })
            return () => { delete run.planNode.block }
          } })
          if (assistantId(room) && room.projectCards?.[id]?.rounds[args.round - 1]?.planNode?.block)
            await projectNotice(rt, room, assistantId(room), { taskId: id }, target.dispatchId + ':block',
              'The project working tree could not be verified at start. Read the blocker and plan recovery.')
          throw error
        }
      }
      let baseline, review
      const run = legacyRound
      const scope = run && codeDelivery(card, run)
      const selectedForReview = (targetCard, target) => {
        if (!target.planNode) return targetCard.rounds.at(-1) === target
        if (currentBinding(targetCard, target)) return !target.planNode.block
        const plan = targetCard.plans?.at(-1)
        return args.action === 'approve' && args.version === plan?.version && plan?.nodes[args.node - 1]?.reuseRound === args.round
      }
      const owner = run && run.ownerId === actor && source?.exchangeId === run.dispatchId
      const testNode = run?.planNode && card.plans.find(p => p.version === run.planNode.version)?.nodes[run.planNode.node - 1]
      let resultFiles
      if (args.resultFiles !== undefined) {
        if (!['submit', 'block', 'return_for_changes'].includes(args.action) || !owner || !run.startedAt ||
            !selectedForReview(card, run) || (run.planNode && source.taskId !== card.id))
          throw taskInputError('Attach result files only from the current dispatched submit, block or return_for_changes round.')
        if (run.resultFiles) {
          if (!isDeepStrictEqual(args.resultFiles, run.resultFiles.map(file => file.path))) throw taskInputError('This round already has different result files.')
          resultFiles = run.resultFiles
        } else {
          if (run.result) throw taskInputError('This round was already submitted without result files.')
          const dir = run.workspace?.workDir ?? run.planNode?.workDir ?? rt.sessionFolder(exec.agent?.session ?? exec.agent) ?? room.workDir
          try { resultFiles = await snapshotResultFiles(rt, dir, args.resultFiles) }
          catch (error) {
            if (['ENOENT', 'ENOTDIR', 'EACCES', 'ELOOP'].includes(error.code)) throw taskInputError('Result files are not readable in the assigned folder: ' + error.message)
            throw error
          }
        }
      }
      if (args.action === 'return_for_changes') {
        if (!testNode?.independentReview || testNode.writePaths?.length !== 0 || !owner || !run.startedAt || !currentBinding(card, run)) throw taskInputError('Return changes from the current independent test execution.')
        const feedback = field(args.feedback, 'specific corrective feedback for the developer', 2000)
        args = { ...args, action: 'block', feedback, reason: feedback, waitingFor: 'Developer fix and independent retest' }
      }
      let integration, mergeReceipt
      if (testNode?.mergeToDev && owner && run.startedAt && ['record_merge', 'submit'].includes(args.action) && selectedForReview(card, run)) {
        const candidates = run.planNode.inputs.map(i => card.rounds[i.round - 1].mainReview?.commit).filter(Boolean)
        const candidate = testNode.candidateCommit ?? (candidates.length === 1 && candidates[0])
        if (!candidate || args.commit !== candidate) throw taskInputError('Submit the exact independently tested candidate commit.')
        const repo = run.workspace.repository
        await verifyReviewCommit(rt, room, repo, candidate, { branch: run.workspace.workRef })
        if (args.action === 'record_merge') {
          const merged = field(args.mergeCommit, 'the exact dev merge commit', 64)
          if (run.mergeReceipt && run.mergeReceipt.mergeCommit !== merged) throw taskInputError('This round already recorded a different merge.')
          const verified = await verifyIntegration(rt, room, repo, candidate, merged)
          mergeReceipt = { commit: candidate, mergeCommit: verified.testedCommit, devTip: verified.tip, at: Date.now() }
        } else {
          if (!run.mergeReceipt) throw taskInputError('Call record_merge before submitting post-merge validation.')
          const tested = field(args.testedCommit, 'the dev commit tested after the merge', 64)
          await verifyIntegration(rt, room, repo, run.mergeReceipt.mergeCommit, tested)
          if (run.integration && run.integration.testedCommit !== tested) throw taskInputError('This round already has a different integration receipt.')
          integration = run.integration ?? await verifyIntegration(rt, room, repo, candidate, tested)
        }
      }
      if (!run?.validation && !testNode?.mergeToDev && !scope && owner && args.action === 'submit' && run.startedAt && selectedForReview(card, run)) {
        const node = executionNode(card, run)
        if (args.commit || args.deliveryKind === 'code') {
          if (run.mainReview && args.commit?.toLowerCase() !== run.mainReview.commit) throw taskInputError('This round already has a different verified delivery commit.')
          review = run.mainReview ?? await verifyReviewCommit(rt, room, args.repository, args.commit)
        } else if (!run.result && !node?.workspaceMode && !node?.writePaths && !args.deliveryKind && room.workDir &&
            await projectRepository(rt, room, undefined, true)) {
          throw taskInputError('Specify deliveryKind as code or other for this unclassified Git assignment.')
        }
      }
      if (scope && selectedForReview(card, run)) {
        if (owner && args.action === 'start' && !run.startedAt)
          baseline = run.reviewBase ?? await reviewBaseline(rt, room, scope.repository, scope.branch)
        if ((owner && args.action === 'submit' && run.startedAt) ||
            (manager && ['approve', 'request_acceptance', 'handoff'].includes(args.action) && run.result)) {
          if (!run.mainReview) review = await verifyReviewCommit(rt, room, scope.repository, args.commit, { ...scope, base: run.reviewBase })
          else if (args.commit && args.commit.toLowerCase() !== run.mainReview.commit) throw taskInputError('This round already has a different verified delivery commit.')
        }
      }
      if (rt.readOnly() !== undefined) throw taskInputError('This host cannot write the Bot team.')
      let result
      await saveTaskMutation(rt, { required: true, mutate() {
        if (!taskRoom(room)) throw taskError('TASK_MANAGEMENT_DISABLED')
        if (rt.roomOf(room.id) !== room || !room.members.includes(actor)) throw taskInputError('Read the group again before changing a card.')
        if (args.action === 'dispatch' && card) {
          const current = room.projectCards?.[id]
          if (!current || (!isDeepStrictEqual(taskCheckout(current), taskCheckout(card)) &&
              (!inheritedCheckout || !isDeepStrictEqual(taskCheckout(current), inheritedCheckout))))
            throw taskInputError('The task workspace changed. Read the card before dispatch.')
        }
        const planSource = args.action === 'plan' && !id
          ? acceptanceSource(rt, room, original, args.newWorkSourceSeq, source?.receptionContractVersion) : undefined
        const mutationSource = planSource ? { ...source, intakeId: planSource.intakeId, intakeSeq: planSource.seq } : source
        const previousCards = room.projectCards, previousInbox = room.projectInbox
        const draft = { ...room, projectCards: { ...previousCards } }
        const linked = mutationSource?.intakeId && cardForIntake(room, mutationSource.intakeId)
        for (const key of new Set([id, linked?.id])) {
          if (key && Object.hasOwn(draft.projectCards, key)) draft.projectCards[key] = structuredClone(draft.projectCards[key])
        }
        if (ownershipTransfer) ownershipTransfer.apply(draft.projectCards[id])
        if (inheritedCheckout && draft.projectCards[id] && !draft.projectCards[id].plannedWorkspace)
          draft.projectCards[id].plannedWorkspace = inheritedCheckout
        if (review || baseline || integration || mergeReceipt) {
          const fresh = draft.projectCards[id], target = fresh?.rounds[args.round - 1]
          if (!target || target.dispatchId !== run.dispatchId || !isDeepStrictEqual(codeDelivery(fresh, target), scope))
            throw taskInputError('The assignment changed. Read the current round before submitting.')
          if (selectedForReview(fresh, target)) {
            if (mergeReceipt) {
              if (target.mergeReceipt && target.mergeReceipt.mergeCommit !== mergeReceipt.mergeCommit) throw taskInputError('This round already recorded a different merge.')
              target.mergeReceipt ??= mergeReceipt
            }
            if (integration) target.integration ??= integration
            if (baseline) target.reviewBase ??= baseline
            if (review) {
              if (target.mainReview && target.mainReview.commit !== review.commit) throw taskInputError('This round already has a different verified delivery commit.')
              target.mainReview ??= review
            }
          }
        }
        if (previousInbox) draft.projectInbox = previousInbox.map(r => r.id === mutationSource?.intakeId ? { ...r } : r)
        const intakeAction = ['attach', 'chat'].includes(args.action)
        const allowed = intakeAction ? rt.isAdminOf(room, actor) : runsProject(rt, room, actor, card) || ((args.action === 'clarify' || intakeRelation) && rt.isAdminOf(room, actor))
        const receptionAction = intakeAction || args.action === 'clarify' || intakeRelation
        const managementSession = (rt.taskManagerSession?.(session, room, id, actor) ?? room.sessions?.[actor] === session) ||
          (receptionAction && rt.taskReceptionAllows?.(session, room, room.projectCards?.[id], actor))
        result = changeProject(rt, draft, args, actor, mutationSource, id, allowed && managementSession, observation, session, exec.agent?.session ?? exec.agent)
        if (resultFiles) {
          const target = draft.projectCards[id].rounds[args.round - 1]
          if (target.dispatchId !== run.dispatchId || (target.planNode && !currentBinding(draft.projectCards[id], target)) ||
              (!run.result && previousCards[id].rounds[args.round - 1].result && !target.resultFiles) ||
              (target.resultFiles && !isDeepStrictEqual(target.resultFiles, resultFiles)))
            throw taskInputError('The result files or assignment changed. Read the current round.')
          target.resultFiles = resultFiles
        }
        const changedId = id ?? JSON.parse(result).taskId
        const changed = draft.projectCards[changedId]
        if (changed?.lifecycle) {
          const reply = JSON.parse(result)
          if (reply.dispatchRound) {
            const round = changed.rounds[reply.dispatchRound - 1]
            const plan = changed.plans.at(-1), node = plan.nodes[round.planNode.node - 1]
            round.lifecycleBinding = { requirementsVersion: lifecycleRequirementsVersion(changed), planVersion: plan.version,
              stage: node.stage, itemId: planItemId(changed, plan, node) }
            rt.captureTaskRoleSnapshot?.(room, changed, round, rt.taskRoleForNode(node), round.ownerId)
            rt.registerLifecycleDispatch(changed, { roomId: room.id, taskId: changed.id, version: plan.version,
              node: node.no, round: reply.dispatchRound, ownerId: round.ownerId, managerSession: session })
            if (round.replacementOfDeliveryId) {
              const replacement = Object.values(changed.lifecycle.deliveries ?? {}).find(delivery => delivery.kind === 'execution' &&
                delivery.round === reply.dispatchRound && delivery.dispatchId === round.dispatchId)
              const original = changed.lifecycle.deliveries?.[round.replacementOfDeliveryId]
              if (!replacement || !original || original.state !== 'superseded' || original.supersededBy?.deliveryId !== replacement.id)
                throw taskInputError('The legacy dispatch replacement changed before its new delivery was registered.')
              replacement.replacesDeliveryId = original.id
              original.supersededBy.deliveryId = replacement.id
              delete round.replacementOfDeliveryId
            }
          }
          const round = changed.rounds[args.round - 1]
          if (args.action === 'block' && round?.planNode?.block) {
            const node = executionNode(changed, round)
            const reported = recordLifecycleIssue(rt, draft, changed, { kind: node?.stage === 'testing' ? 'test_failure' : 'execution',
              stage: node?.stage, itemId: node?.itemId, round: args.round, reason: args.reason,
              evidence: args.evidence, waitingFor: args.waitingFor }, actor)
            const formal = rt.stageFormalProjectResult(changed, round, 'Execution blocked; the task assistant must coordinate recovery. ' + round.planNode.block.reason)
            formal.issueIds = [...new Set([...(formal.issueIds ?? []), reported.issue.id])]
            const issue = changed.lifecycle.issues.find(item => item.id === reported.issue.id)
            if (formal.coordinationVersion === 1) issue.notification.viaFormalResultId = formal.id
          }
          if (round && (round.result || round.planNode?.block)) for (const delivery of Object.values(changed.lifecycle.deliveries ?? {})) {
            if (delivery.round === args.round && delivery.state === 'pending') {
              if (round.result) { delivery.state = 'sent'; delivery.sentAt ??= round.sentAt ?? round.startedAt ?? Date.now() }
              else { delivery.state = 'cancelled'; delivery.cancelledAt = Date.now() }
            }
          }
          if (args.action === 'submit' && round?.result && currentBinding(changed, round)) rt.stageFormalProjectResult(changed, round, round.result)
          if (args.action === 'block' && round?.planNode?.block) rt.stageFormalProjectResult(changed, round, 'Execution blocked; the task assistant must coordinate recovery. ' + round.planNode.block.reason)
          stageMissingTaskAssistant(rt, room, changed)
          advancePlanLifecycle(changed)
          maybeRequestLifecycleAcceptance(changed)
          rt.stageLifecycleNotifications?.(room.id, changed)
          result = JSON.stringify({ ...reply, ...projectCardSummary(changed) })
        }
        if (args.action === 'approve' || args.action === 'plan' || (args.action === 'submit' && JSON.parse(result).status === 'done')) completeRelatedCards(draft.projectCards)
        const undoCatalog = changed?.lifecycle && JSON.parse(result).dispatchRound ? rt.ensureTaskRoleCatalog?.() : undefined
        const undoRequests = args.action === 'resume' && observation?.facts.deliveryState === 'not_sent' && observation.facts.kind === 'undelivered_dispatch' ? observation.retryRequests() : undefined
        if (Object.keys(draft.projectCards).length) room.projectCards = draft.projectCards
        if (previousInbox) room.projectInbox = draft.projectInbox
        return () => {
          undoRequests?.()
          undoCatalog?.()
          if (previousCards) room.projectCards = previousCards
          else delete room.projectCards
          if (previousInbox) room.projectInbox = previousInbox
        }
      } })
      committed = { result: JSON.parse(result), taskId: id, roomId: room.id }
      if (publish) await publish()
      const change = JSON.parse(result)
      const current = room.projectCards?.[id]
      if (current?.lifecycle) {
        await rt.flushLifecycleOutbox?.(room.id, id)
        await rt.taskLifecycleChanged(room.id, id)
        const formal = current.lifecycle.formalResults?.[currentFormalProjectResultId(current.rounds[args.round - 1])]
        const delivery = formal ? formal.coordinationDeliveries?.[assistantId(room)] ? 'delivered' : formalResultNeedsCoordination(current, formal, assistantId(room)) ? 'pending' : 'not_required' : undefined
        return JSON.stringify({ ...change, ...projectCardSummary(current), commitState: 'saved', ...(delivery && { delivery }) })
      }
      if (assistantId(room) || change.coordination || args.action === 'record_merge' || (args.action === 'submit' && legacyRound?.planNode && legacyRound.planNode.version < card.plans.at(-1).version)) await notifyProjectChange(rt, room, args, actor, source, change)
      return result
      } catch (error) {
        if (committed) {
          rt.warn('ds-bot: saved task action has pending delivery: %s', error)
          return JSON.stringify({ ...committed.result, action: args.action, commitState: 'saved', delivery: rt.roomOf(committed.roomId)?.projectCards?.[committed.taskId]?.lifecycle ? 'pending' : 'failed', ...(rt.roomOf(committed.roomId)?.projectCards?.[committed.taskId]?.lifecycle ? {} : { deliveryRecovery: 'No automatic delivery queue exists for this reply. Read the saved intake and its receipt before sending again.' }) })
        }
        Object.assign(error, { action: args.action, taskId: args.taskId ?? exec.projectContext?.taskId ?? rt.live.get(exec.agent?.id)?.info?.taskId, round: args.round })
        if (localTaskErrorCodes.has(error.code)) { error.phase ??= 'input'; error.commitState ??= 'not_saved'; throw error }
        const source = exec.projectContext ?? rt.live.get(exec.agent?.id)?.info
        const room = rt.roomOf(source?.roomId ?? rt.groupOwners.get(exec.agent?.id)?.roomId)
        const taskId = args.taskId?.toLowerCase() ?? source?.taskId
        const card = room?.projectCards?.[taskId], actor = rt.selfOf(exec.agent?.id)
        if (card?.lifecycle && !card.lifecycle.terminal &&
            !(card.lifecycle.stages.overall.state === 'completed' && !runsProject(rt, room, actor)) && room.members.includes(actor) &&
            (source?.taskId === taskId || (runsProject(rt, room, actor) && room.sessions?.[actor] === exec.agent?.id))) {
          try {
            const node = Number.isSafeInteger(args.node) && card.plans?.at(-1)?.nodes[args.node - 1]
            const issue = await rt.reportTaskIssue(room.id, taskId, { kind: error.businessKind ?? 'internal_fault', stage: node?.stage,
              itemId: node && planItemId(card, card.plans.at(-1), node), reason: rt.redactSecrets(String(error.message ?? error)), evidence: 'project_task.' + args.action, round: args.round }, actor)
            if (issue?.issue) error.issueId = issue.issue.id
          }
          catch (issueError) { rt.warn('ds-bot: task issue could not be saved: %s', issueError) }
        }
        throw error
      }
    },
  }))
}

async function notifyProjectChange(rt, room, args, actor, source, result) {
  const assistant = assistantId(room)
  const card = room.projectCards?.[result.taskId ?? args.taskId ?? source?.taskId]
  const scope = { ...(card ? { taskId: card.id } : { intakeId: source?.intakeId }), projectActorId: actor }
  const round = card?.rounds[args.round - 1]
  const notify = async (...noticeArgs) => {
    const notice = await projectNotice(rt, room, ...noticeArgs)
    const work = rt.state.works?.[round?.dispatchId]
    if (!['submit', 'block'].includes(args.action) || !work?.protocol || work.dispatchId !== round.dispatchId ||
        work.taskId !== card.id || work.to !== actor || work.from !== notice.toId) return
    await rt.save({ required: true, mutate() {
      if (rt.state.works[round.dispatchId] !== work) return
      const previous = work.projectNotice
      work.projectNotice = notice
      return () => { if (previous) work.projectNotice = previous; else delete work.projectNotice }
    } })
  }
  if (args.action === 'record_merge' && round?.mergeReceipt) {
    await notify(assistant ?? room.admin, scope, round.dispatchId + ':merged',
      'Merged into dev, validating. Candidate ' + round.mergeReceipt.commit + ', dev merge ' + round.mergeReceipt.mergeCommit +
      '. The tester will submit post-merge checks. Wait for that report before approving.')
  } else if (args.action === 'submit' && round?.planNode && round.planNode.version < card.plans.at(-1).version &&
      projectCardSummary(card).status !== 'done' && !round.ownershipTransfer && !currentBinding(card, round)) {
    await notify(assistant ?? room.admin, scope, round.dispatchId + ':historical-submit',
      'A previous plan execution has returned. Read the current plan and dispatch its ready work. The historical receipt does not approve a current node.')
  } else if (result.coordination) {
    const { toId, instruction } = result.coordination
    if (toId && toId !== actor) await notify(toId, scope,
      'technical-block:' + card.id + ':' + actor + ':' + (source?.exchangeId ?? '') + ':' + createHash('sha256').update(args.reason ?? args.questions?.[0]?.question ?? '').digest('hex'),
      instruction + '\nIssue or decision: ' + args.reason, {}, args.reason)
  } else if (args.action === 'submit' && ['done', 'human_review'].includes(result.status) && !result.lateReceiptRound) {
    await notify(room.admin, scope, card.id + ':delivery:' + round.planNode.version,
      result.status === 'done' ? 'Final delivery completed the task. Report the saved result to the group.' :
        'Final delivery is ready for human acceptance. Report the pending decision to the group.')
  } else if ((args.action === 'submit' || args.action === 'block') && round && !result.lateReceiptRound && (round.planNode ? currentBinding(card, round) : round === card.rounds.at(-1))) {
    const status = args.action === 'submit' ? 'submitted evidence for review' : 'reported a blocker'
    const next = args.action === 'submit' && round.planNode
      ? 'Verify the evidence. For approve, or request_acceptance when the user requested final sign-off, supply the verified artifact and ' +
        JSON.stringify({ taskId: card.id, version: card.plans.at(-1).version, node: nodeViews(card, card.plans.at(-1)).find(node => node.round === args.round)?.no, round: args.round }) + '. Then dispatch any ready successors.'
      : 'Read the card and the evidence. Review or recover the node and dispatch ready successors.'
    await notify(assistant, scope, round.dispatchId + ':' + args.action,
      'The owner ' + status + ' on round ' + args.round + '. ' + next + (round.planNode?.feedback ? '\nReturn this failed test to the developer on the same card. Dispatch a repair with these changes, then retest the new candidate: ' + round.planNode.feedback : ''))
  } else if (args.action === 'clarify' && actor !== room.admin) {
    await notify(room.admin, scope, scopeOf(scope) + ':clarify:' + (source?.exchangeId ?? ''),
      'The project has saved focused question cards. Direct the user to the question above the group composer, then coordinate the answer on this task. Question: ' + (args.reason ?? args.questions?.[0]?.question), {}, args.reason)
  } else if (card && (args.action === 'approve' && result.status === 'done' || args.action === 'request_acceptance')) {
    await notify(room.admin, scope, card.id + ':' + args.action + ':' + args.round,
      (result.status === 'done' ? 'The last node is approved. The task is complete.' : 'The task is ready for the human sign-off requested by the user.') +
      ' Read its result and verification evidence, then use project_task report to tell the user in the group.')
  }
}

function changeProject(rt, room, args, actor, source, id, manager, observation, session, executionSession) {
  if (room.deletedTaskIntakes?.includes(source?.intakeId)) throw taskInputError('This intake was deleted from the task list.')
  let card = id && Object.hasOwn(room.projectCards, id) ? room.projectCards[id] : undefined
  if ((card?.lifecycle?.terminal || card?.cancellation) && !['read', 'context', 'list'].includes(args.action)) throw taskInputError('This task is stopped; the old execution cannot advance it.')
  const receipt = room.projectInbox?.find(item => item.id === source?.intakeId)
  const linked = source?.intakeId && cardForIntake(room, source.intakeId)
  let dispatchRound
  if (args.action === 'relate') {
    const parentId = args.parentTaskId
    if (!manager) throw taskError('TASK_ROLE_REQUIRED')
    if (!card || typeof parentId !== 'string' || !Object.hasOwn(room.projectCards, parentId))
      throw taskInputError('Choose two existing project cards in this group.')
    if (linked && linked.id !== id && linked.id !== parentId) throw taskInputError('This intake belongs to a different card.')
    for (let cursor = parentId; cursor; cursor = room.projectCards[cursor]?.parentTaskId)
      if (cursor === id) throw taskInputError('Related tasks cannot form a cycle.')
    if (card.parentTaskId && card.parentTaskId !== parentId) throw taskInputError('This card already belongs to another primary task.')
    card.parentTaskId = parentId
    if (receipt && !linked) {
      ;(card.intakes ??= []).push(receipt.id)
      receipt.status = 'attached'
      delete receipt.reason
    }
    completeRelatedCards(room.projectCards)
    return JSON.stringify(projectCardSummary(room.projectCards[id]))
  }
  if ((card ?? linked)?.completedWithTaskId && !['attach', 'chat', 'submit'].includes(args.action))
    throw taskInputError('This task was completed with its primary task.')
  if (args.action === 'clarify' && id && !card) throw taskInputError('No such card in this group.')
  if (args.action === 'clarify' && (card || linked)) {
    card ??= linked
    const owner = card.rounds.some((round, i) => round.ownerId === actor && round.dispatchId === source?.exchangeId &&
      source?.taskId === card.id && (round.planNode ? currentBinding(card, round) : i === card.rounds.length - 1))
    if ((source?.intakeId && linked !== card) || (!manager && (!owner || card.lifecycle))) throw taskInputError('Use the manager chat or the assigned execution to request clarification.')
    if (projectCardSummary(card).status === 'done') throw taskInputError('This task is complete.')
    const reason = field(args.reason ?? args.questions?.[0]?.question, 'the question or coordination request', 2000)
    if (!card.lifecycle && hasBlockedExecution(card) && !(rt.isAdminOf(room, actor) && ['requirement', 'external_permission'].includes(args.humanInput))) {
      const assistant = assistantId(room)
      const toId = actor === assistant ? room.admin : assistant ?? room.admin
      const instruction = toId === room.admin && assistant
        ? 'Decide the technical blocker within the delegated scope. Use project_task clarify on this card with your concrete decision for the assistant. Only request user input for a requirement or permission genuinely outside the team.'
        : 'Read the existing card and act on this technical blocker: inspect the candidate, revise the plan or dispatch independent verification. Coordinate with the admin only if a distinct decision is needed. Record a concrete next action or recovery condition.'
      return JSON.stringify({ ...projectCardSummary(card), coordination: { toId, instruction } })
    }
    setProjectQuestions(rt, room, card, { ...args, reason }, actor)
  } else if (['wait', 'resume', 'takeover'].includes(args.action)) {
    if (!manager || !card || (source?.intakeId && !card.intakes.includes(source.intakeId))) throw taskInputError('Use the manager chat for this card.')
    if (args.continueStarted === true) {
      const continuationId = resumeStartedContinuation(card, args, actor, observation)
      return JSON.stringify({ ...projectCardSummary(card), continuedRound: args.round, continuationId })
    }
    if (args.replaceUnconfirmed === true && !observation?.facts.kind) {
      const replacementRound = replayUnconfirmedDispatch(card, args)
      if (replacementRound)
        return JSON.stringify({ ...projectCardSummary(card), replacementDispatchRound: replacementRound })
    }
    if (observation?.facts.kind === 'undelivered_dispatch') {
      if (args.replaceUnconfirmed === true) {
        const roundsBefore = card.rounds.length
        const replacementRound = replaceUnconfirmedDispatch(card, args, actor, observation, assignment)
        // A committed replacement is replayable so retries have a stable answer.
        // Only its first transaction may register/bind the successor; putting a
        // replay into dispatchRound would repeat those lifecycle side effects.
        if (card.rounds.length > roundsBefore) {
          dispatchRound = replacementRound
          reserveNodePaths(rt, room.id, card, card.rounds[dispatchRound - 1])
        }
        // The common mutation finalizer owns task-session binding, stable work
        // registration and the lifecycle outbox.  Keep this on that exact
        // dispatchRound path rather than creating a parallel replacement flow.
        return JSON.stringify({ ...projectCardSummary(card), ...(dispatchRound && { dispatchRound }), replacementDispatchRound: replacementRound })
      }
      const number = resumeUndeliveredDispatch(card, args, actor, observation)
      return JSON.stringify({ ...projectCardSummary(card), recoveredDispatchRound: number })
    }
    if (card.lifecycle && args.action !== 'wait' && !card.rounds[args.round - 1]?.planNode?.supersededBy) {
      const node = nodeViews(card, card.plans.at(-1)).find(item => item.round === args.round)
      if (!node) throw taskInputError('Read the original current round before recovery.', 'TASK_CONTEXT_CONFLICT')
      const readiness = evaluateTaskReadiness(card, node, 'resume')
      if (!readiness.ready) throw readinessError(readiness)
    }
    dispatchRound = recoverNode(room, card, args, actor, observation, assignment)
    if (dispatchRound) reserveNodePaths(rt, room.id, card, card.rounds[dispatchRound - 1])
  } else if (['plan', 'dispatch', 'approve', 'request_acceptance', 'clarify', 'chat'].includes(args.action)) {
    if (!manager) throw taskError('TASK_ROLE_REQUIRED')
    if (source?.intakeId && (!receipt || (card && linked !== card))) throw taskInputError('Use the manager chat for the original intake or its own card.')
    if (args.action === 'clarify' || args.action === 'chat') {
      if (!receipt || linked) throw taskInputError('Classify an unassigned intake.')
      receipt.reason = field(args.reason, 'the classification reason or clarification question', 2000)
      receipt.status = args.action === 'chat' ? 'chat' : 'clarify'
      return JSON.stringify(receipt)
    }
    if (args.action === 'plan') {
      if (id && !card) throw taskInputError('No such card in this group.')
      card ??= linked || undefined
      if (!card && (!receipt || id)) throw taskInputError('Create the first plan from its original intake.')
      if (card && !card.plans) throw taskInputError('This card uses the original handoff workflow.')
      if (card?.lifecycle && ((args.plan !== undefined && args.plan !== card.goal) || (args.acceptance !== undefined && args.acceptance !== card.acceptance)))
        throw taskInputError('Publish changed requirements and acceptance with submit_requirements; plan only changes the execution chain.')
      const title = field(args.title ?? card?.title, 'a title', 200)
      const acceptance = field(args.acceptance ?? card?.acceptance, 'acceptance conditions', 2000)
      if (card && card.plans?.length && (card.title !== title || card.acceptance?.trim() !== acceptance)) throw taskInputError('This card has different details.')
      card ??= { id: randomUUID(), title, acceptance, intakes: [receipt.id], rounds: [] }
      if (args.plan !== undefined) {
        const requirement = field(args.plan, 'the clarified requirement', 4000)
        const sources = projectSources(rt, room, card.intakes, card.id, source?.intakeSeq)
        if (card.plans?.at(-1)?.version === args.version && requirement !== projectRequirement(room, card, sources))
          throw taskInputError('Save a changed requirement with a new plan version.')
        reviseRequirement(room, card, sources, requirement)
      }
      if (!card.plans?.length) {
        card.title = title
        card.acceptance = acceptance
        if (!openProjectQuestions(card).some(question => question.id !== 'legacy')) delete card.clarification
      }
      if (args.followsTaskId !== undefined) setPredecessor(room, card, args.followsTaskId)
      card.humanAcceptanceRequired ??= Boolean(card.humanReview)
      card.classificationReason ??= args.classificationReason || acceptance
      const previousPlanVersion = card.plans?.at(-1)?.version
      savePlan(card, args, room, actor)
      if (card.lifecycle && args.version !== previousPlanVersion) card.lifecycle.roleSnapshot = rt.snapshotTaskRoles(room, card.lifecycle.policy, args.nodes)
      const currentIds = new Set(nodeViews(card, card.plans.at(-1)).map(node => node.itemId))
      for (const question of card.questions ?? []) if (!question.answer && question.itemIds?.length && !question.itemIds.some(id => currentIds.has(id))) question.withdrawnAt = Date.now()
      if (card.questions?.length && card.questions.every(question => question.answer || question.withdrawnAt)) delete card.clarification
      ;(room.projectCards ??= {})[card.id] = card
      if (receipt) { receipt.status = 'accepted'; delete receipt.reason }
    } else {
      if (!card?.plans?.length) throw taskInputError('Choose a planned card in this group.')
      if (args.action === 'dispatch') {
        if (card.lifecycle && lifecyclePlanView(card).stages.requirements.state !== 'completed') throw taskInputError('The coordinator must publish requirements v2 before execution.')
        if (card.lifecycle) {
          const node = card.plans.at(-1).nodes[args.node - 1]
          if (node?.stage === 'integration') {
            const policy = card.lifecycle.policy?.completionPolicy?.integration
            const frozen = card.lifecycle.roleSnapshot?.integrationAuthorization
            const grant = rt.getTaskRoleBindings(room).integrationAuthorizations?.find(item => item.id === policy?.authorizationId)
            if (!grant || grant.by !== 'user' || !frozen || !isDeepStrictEqual(grant, frozen) ||
                ['repository', 'targetKind', 'targetRef'].some(key => policy[key] !== grant[key]) ||
                card.lifecycle.issues.some(issue => issue.stage === 'integration' && issue.state !== 'resolved' && issue.blocksCompletion !== false))
              throw taskInputError('Resolve integration issues and save a matching user authorization before dispatching the Git role.')
          }
          if (!node || !rt.taskRoleAllows(rt.getTaskRoleBindings(room), rt.taskRoleForNode(node), node.ownerId, rt.taskRoleForNode({ ...node, roleId: undefined })))
            throw taskBusinessError('The planned role is unavailable. Restore the capability or revise this work item.', 'role_unavailable')
        }
        const readiness = evaluateTaskReadiness(card, nodeViews(card, card.plans.at(-1))[args.node - 1])
        if (!readiness.ready) throw readinessError(readiness)
        dispatchRound = dispatchNode(card, args, room, actor, assignment)
        reserveNodePaths(rt, room.id, card, card.rounds[dispatchRound - 1])
      }
      else if (args.action === 'request_acceptance') {
        if (!card.humanAcceptanceRequired) throw taskInputError('Human acceptance is disabled for this task.')
        requestAcceptance(card, args)
      }
      else {
        const review = card.humanReview
        if (card.clarification && (!card.questions?.length || questionBlocksNode(card, args.node))) throw taskInputError('Wait for the requested clarification before approval.')
        if ((!review || review.version !== args.version) && card.humanAcceptanceRequired && nodeViews(card, card.plans.at(-1)).every(n => ['verified', 'omitted'].includes(n.status) || (n.no === args.node && n.status === 'review'))) {
          requestAcceptance(card, args)
          return JSON.stringify(projectCardSummary(card))
        }
        if (review && review.status !== 'approved' && (review.round === args.round ||
            nodeViews(card, card.plans.at(-1)).every(n => ['verified', 'omitted'].includes(n.status) || (n.no === args.node && n.status === 'review'))))
          throw taskInputError('This artifact requires the requested human decision. Revise the plan for returned work.')
        const reused = card.plans.at(-1).nodes[args.node - 1]?.reuseRound
        if (reused && reused === args.round && args.version === card.plans.at(-1).version) {
          const original = card.rounds[reused - 1]
          if (!original.planNode?.acceptedAt || args.artifact !== original.planNode.artifact || (codeDelivery(card, original) && !original.mainReview))
            throw taskInputError('Verify the same approved artifact before reusing its delivery commit.')
        } else approveRound(card, args, actor)
      }
    }
  } else if (args.action === 'assign' || args.action === 'attach') {
    if (!manager || !source?.intakeId || !intakeLines(rt, room, source.intakeId).length) throw taskInputError('Use the manager chat handling the original group intake.')
    if (args.action === 'attach') {
      if (!card || (linked && linked !== card)) throw taskInputError('Intake and card must belong to the same project and agree.')
      if (!linked) {
        card.intakes.push(source.intakeId)
        if (!openProjectQuestions(card).some(question => question.id !== 'legacy')) delete card.clarification
      }
      if (receipt && receipt.status !== 'accepted') { receipt.status = 'attached'; delete receipt.reason }
    } else {
      if ((receipt && !linked) || linked?.plans) throw taskInputError('Save a complete plan before dispatching nodes.')
      if (args.taskId) throw taskInputError('Use attach to add the intake to an existing card.')
      const title = field(args.title, 'a title', 200)
      const plan = field(args.plan, 'a handoff plan', 4000)
      const acceptance = field(args.acceptance, 'acceptance conditions', 2000)
      if (linked) {
        const first = linked.rounds[0]
        if (linked.title !== title || first.ownerId !== args.ownerId || first.plan !== plan || linked.acceptance !== acceptance) {
          throw taskInputError('This intake was already assigned with different details. Read card ' + linked.id + '.')
        }
        card = linked
      } else {
        checkOwner(room, actor, args.ownerId)
        card = { id: randomUUID(), title, acceptance, intakes: [source.intakeId], rounds: [assignment(args.ownerId, plan)] }
        ;(room.projectCards ??= {})[card.id] = card
      }
    }
  } else {
    if (!card) throw taskInputError('No such card in this group.')
    const round = Number.isSafeInteger(args.round) && card.rounds[args.round - 1]
    // A late submission may finish its own historical record. Only a current
    // node can start work, be approved or release downstream dispatches.
    const eligible = card.plans
      ? round?.planNode?.version === card.plans.at(-1).version || (args.action === 'submit' && round?.startedAt)
      : args.round === card.rounds.length
    if (!round || !eligible) throw taskInputError('Read the current card round.')
    if (args.action === 'handoff') {
      if (card.plans) throw taskInputError('Approve the artifact and dispatch the next planned node.')
      if (!manager || !round.result || (source?.intakeId && !card.intakes.includes(source.intakeId))) throw taskInputError('The manager can hand off a submitted result.')
      checkOwner(room, actor, args.ownerId)
      const next = assignment(args.ownerId, field(args.plan, 'a handoff plan', 4000))
      if (card.workspace) next.workspace = card.workspace
      card.rounds.push(next)
    } else {
      const protocol = rt.state.works?.[rt.workOf?.(source)]
      const executionId = protocol?.protocol && protocol.to === actor && protocol.taskId === card.id ? protocol.dispatchId : source?.exchangeId
      if (!round.dispatchId || actor !== round.ownerId || executionId !== round.dispatchId || (card.plans && source.taskId !== card.id)) throw taskInputError('Only the owner in the dispatched execution can confirm or submit it.')
      const binding = round.planNode
      if (binding && (card.completedWithTaskId || binding.supersededBy || binding.block)) {
        if (args.action === 'block' && !binding.supersededBy && args.reason === binding.block.reason) return JSON.stringify(projectCardSummary(card))
        if (!round.startedAt) throw taskInputError('This execution never started before it was replaced or blocked.')
        if (args.action !== 'submit') throw taskInputError('This execution is blocked or superseded. Read its recovery decision.')
        const result = field(args.result, 'the late result', 4000)
        if (binding.lateResult && binding.lateResult !== result) throw taskInputError('This round already has a different late receipt.')
        binding.lateResult = result
        binding.lateAt ??= Date.now()
        return JSON.stringify({ ...projectCardSummary(card), lateReceiptRound: args.round, advanced: false })
      }
      if (args.action === 'start') {
        if (binding && !currentBinding(card, round)) throw taskInputError('This execution is no longer the current dispatched task round.', 'TASK_CONTEXT_CONFLICT')
        const startedSession = round.executionSession ?? binding?.session
        if (card.lifecycle && startedSession && startedSession !== session)
          throw taskInputError('A different execution session already started this task round.', 'TASK_CONTEXT_CONFLICT')
        if (binding && !round.startedAt) {
          beginValidation(card, round)
          binding.session = session
          const dir = rt.sessionFolder?.(executionSession)
          if (dir) binding.workDir = dir
        }
        if (card.lifecycle && !round.startedAt) {
          const boundSession = card.taskSessions?.[round.sessionBindingId]?.sessionId
          if (boundSession && boundSession !== session) throw taskInputError('Use the bound execution Session to start this round.', 'TASK_CONTEXT_CONFLICT')
          round.startReceipt = { dispatchId: round.dispatchId, sessionId: session, startedAt: Date.now() }
          round.startedAt = round.startReceipt.startedAt
        }
        round.executionSession ??= session
        round.startedAt ??= Date.now()
      } else if (args.action === 'record_merge') {
        if (!binding || !round.startedAt || !currentBinding(card, round) || !round.mergeReceipt) throw taskInputError('Record the merge from the assigned independent test round.')
      } else if (args.action === 'checkpoint' && binding && round.startedAt && !round.result) {
        validateTaskAction(args, card, round)
        if (round.validation) {
          checkpointValidation(round.validation, args)
        } else {
          binding.completed = field(args.completed, 'finished checks', 4000)
          binding.remaining = field(args.remaining, 'remaining checks', 4000)
        }
        if (args.artifact) binding.checkpointArtifact = field(args.artifact, 'checkpoint artifact', 2000)
        binding.checkpointAt = Math.max(Date.now(), (binding.checkpointAt ?? 0) + 1)
      } else if (args.action === 'block' && binding && !round.result) {
        const node = executionNode(card, round)
        if (node.independentReview && node.writePaths?.length === 0 && args.feedback != null) binding.feedback = field(args.feedback, 'actionable test feedback for the developer', 4000)
        blockRound(round, { by: actor, cause: 'reported', reason: field(args.reason, 'the blocker', 2000),
          waitingFor: field(args.waitingFor, 'the recovery condition', 2000), evidence: field(args.evidence, 'observed evidence', 2000) })
      } else if (args.action === 'submit' && round.startedAt) {
        const node = binding && executionNode(card, round)
        if (card.lifecycle && node?.stage === 'integration') throw taskInputError('Use integrate to execute and record the real Git result; a text submission cannot complete integration.')
        if (card.lifecycle && args.deliveryKind && node?.deliveryKind && args.deliveryKind !== node.deliveryKind)
          throw taskInputError('The declared delivery kind differs from this work item. Ask the coordinator to correct the contract.')
        if (card.lifecycle && node?.stage === 'testing' && !round.validation && (args.testVerdict !== 'passed' || !args.cleanupEvidence))
          throw taskInputError('Submit a passing independent review with testVerdict=passed and verified cleanup evidence.')
        if (card.lifecycle && node?.stage === 'testing' && !round.validation && validationInputs(card, round).some(input => codeDelivery(card, input)))
          throw taskInputError('Code testing must bind the immutable development candidates before it can pass.')
        if (binding && currentBinding(card, round) && executionNode(card, round).mergeToDev && !round.integration)
          throw taskInputError('Verify the independently tested candidate on dev before submitting.')
        if ((!binding || currentBinding(card, round)) && codeDelivery(card, round) && !round.mainReview)
          throw taskInputError('Verify the delivery commit on its assigned branch before submitting this round.')
        const result = round.validation ? validationReceipt(round.validation, args) : field(args.result, 'the verified result', 4000)
        if (round.result && result !== round.result) throw taskInputError('This round already has a different result.')
        round.result = result
        round.submittedAt ??= Date.now()
        if (binding && currentBinding(card, round)) finishSubmittedPlan(card)
      } else throw taskInputError('Confirm the start before submitting the result.')
    }
  }
  const reply = projectCardSummary(card)
  if (dispatchRound) reply.dispatchRound = dispatchRound
  if (card.plans && (args.action === 'start' || args.action === 'submit')) {
    const round = card.rounds[args.round - 1]
    reply.execution = { round: args.round, version: round.planNode.version, node: round.planNode.node, status: projectStatus(round) }
  }
  return JSON.stringify(reply)
}

function assignment(ownerId, plan) {
  return { ownerId, plan, assignedAt: Date.now(), dispatchId: randomUUID(), sessionRouting: 'task_binding' }
}

export async function decideAcceptance(rt, room, args) {
  if (!['approve', 'return'].includes(args.decision)) throw taskInputError('Choose an acceptance decision.')
  const approved = args.decision === 'approve'
  const feedback = approved ? undefined : field(args.feedback, 'the requested changes', 2000)
  const status = approved ? 'approved' : 'returned'
  let review
  await rt.save({ required: true, mutate() {
    if (!room) throw taskError('GROUP_CONTEXT_REQUIRED')
    if (!taskRoom(room)) throw taskError('TASK_MANAGEMENT_DISABLED')
    const original = room?.projectCards?.[args.taskId]
    review = original?.humanReview
    if (!room || rt.roomOf(room.id) !== room || !review || review.id !== args.reviewId ||
        review.version !== original.plans.at(-1).version) throw taskInputError('This acceptance request is no longer current.')
    if (review.status === status && review.feedback === feedback) return
    if (original.lifecycle?.terminal || original.cancellation) throw taskInputError('A stopped task cannot accept a new final review.')
    if (original.completedWithTaskId) throw taskInputError('This task was completed with its primary task.')
    if (review.status !== 'pending' || original.clarification) throw taskInputError('This task is not awaiting that decision.')
    const card = structuredClone(original)
    if (approved && (!card.lifecycle || review.round)) approveRound(card, review, 'user')
    card.humanReview = { ...review, status, decidedAt: Date.now(), ...(feedback ? { feedback } : {}) }
    if (card.lifecycle) {
      if (!approved) recordLifecycleIssue(rt, room, card, { kind: 'human_return', stage: 'overall', reason: feedback, evidence: review.artifact, waitingFor: 'Coordinator response to the user acceptance feedback' }, 'user')
      advancePlanLifecycle(card)
      rt.stageLifecycleNotifications?.(room.id, card)
    }
    const previous = room.projectCards
    const cards = { ...previous, [args.taskId]: card }
    if (approved) completeRelatedCards(cards)
    room.projectCards = cards
    return () => { room.projectCards = previous }
  } })
  if (room?.projectCards?.[args.taskId]?.lifecycle) {
    await rt.taskLifecycleChanged(room.id, args.taskId)
    return true
  }
  if (approved && assistantId(room)) await projectNotice(rt, room, room.admin, { taskId: args.taskId },
    'accepted:' + review.id, 'Human final acceptance passed. Read the card and use project_task report to tell the user the result.')
  if (!approved) {
    const manager = assistantId(room) ?? room.members.find(id => rt.isAdminOf(room, id))
    if (!manager) throw taskInputError('No project manager is available for the returned work.')
    const key = rt.requestIdentity({ caller: manager, context: 'project-acceptance:' + args.taskId, name: review.id, payload: { feedback } })
    const outcome = await rt.admitRequest(key, async () => rt.deliver({ toId: manager, sessionId: await rt.taskCoordinationSession?.(room, room.projectCards[args.taskId], manager) ?? await rt.memberSession(room, manager), roomId: room.id, taskId: args.taskId,
      role: 'request', audience: 'user', recordExchange: false,
      text: 'The user returned the final artifact. Revise the plan to address their feedback: ' + feedback }))
    if (!['sent', 'replay', 'expired'].includes(outcome.status)) throw taskInputError('Changes saved; delivery to the manager needs verification.')
  }
  return true
}
