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

async function acceptWork(rt, room, intakeId, reason, title, delegatedSeq, document, contextSources) {
  await rt.save({ required: true, mutate() {
    if (!taskRoom(room)) throw taskError('TASK_MANAGEMENT_DISABLED')
    const contextRefs = rt.resolveTaskContextSources?.(room, contextSources)
    const existing = cardForIntake(room, intakeId)
    if (existing) {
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
        return () => { room.projectCards[existing.id] = existing }
      }
      return
    }
    const receipt = room.projectInbox?.find(item => item.id === intakeId)
    if (!receipt || room.deletedTaskIntakes?.includes(intakeId)) throw taskInputError('This intake is unavailable.')
    const previous = { ...receipt }
    const card = intakeCard(room, receipt, field(reason, 'the independently verifiable outcome for this new task', 4000), title)
    ensureLifecycle(card, { create: true })
    if (contextRefs !== undefined) card.contextRefs = contextRefs
    const originals = projectSources(rt, room, card.intakes, card.id, delegatedSeq)
    card.goal = originals.map(line => taskMessage(line.text, room).body).join('\n\n')
    card.requirementSources = originals.map(line => line.seq)
    if (document) {
      card.receptionDraft = document
    }
    if (delegatedSeq) card.delegatedSeq = delegatedSeq
    stageMissingTaskAssistant(rt, room, card)
    return () => {
      delete room.projectCards[card.id]
      delete receipt.reason
      Object.assign(receipt, previous)
    }
  } })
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
