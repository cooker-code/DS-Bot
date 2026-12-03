import { currentFormalProjectResultId } from './project-result-state.js'
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { taskInputError } from './task-action-contracts.js'
import { checkProjectStart, currentPlanNode } from './project-recovery.js'
import { resolveLifecycleIssue } from './project-lifecycle.js'
import { evaluateTaskReadiness, readinessError } from './project-question-state.js'

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')

function executionDelivery(card, round, number) {
  return Object.values(card.lifecycle?.deliveries ?? {}).find(delivery => delivery.kind === 'execution' &&
    delivery.round === number && delivery.dispatchId === round.dispatchId && delivery.ownerId === round.ownerId)
}

function exactBinding(card, round) {
  const matches = Object.entries(card.taskSessions ?? {}).filter(([, binding]) => binding?.botId === round.ownerId &&
    binding.purpose === 'execution' && binding.workId === round.dispatchId && binding.phase === 'ready' && !binding.transition &&
    binding.sessionId && binding.sessionId === round.executionSession && binding.sessionId === round.planNode?.session)
  return matches.length === 1 ? { id: matches[0][0], binding: matches[0][1] } : undefined
}

function scopedIssues(card, round, number, bindingId, result) {
  const all = card.lifecycle?.issues ?? []
  // `task_context` is emitted by the session layer.  It identifies the task
  // binding rather than a project-round number, which is why historical cards
  // legitimately have no `round` on this issue.
  const context = all.filter(issue => issue.kind === 'task_context' && issue.state !== 'resolved' && (issue.round == null || issue.round === number) &&
    (issue.evidence === bindingId || issue.evidence === round.dispatchId || issue.evidence === round.executionSession))
  // A formal `block` records its companion as kind `execution`.  Several
  // interruptions may exist on one started round, so select only the issue
  // named by the current formal result.  Historical resolved issues must not
  // make a later, independently settled interruption ambiguous.
  const resultIssues = (result?.issueIds ?? []).map(id => all.find(issue => issue.id === id)).filter(Boolean)
  let execution = resultIssues.filter(issue => ['execution', 'execution_interrupted'].includes(issue.kind) && issue.round === number)
  const block = round.planNode?.block
  // .52 wrote the system failure and its formal result together, but omitted
  // their link. Require the exact immutable text, dispatch and time window.
  if (!result?.issueIds?.length && block?.by === 'system' && block.cause === 'failure' &&
      result?.text === 'Execution interrupted; the task assistant must coordinate recovery. ' + block.reason &&
      Number.isSafeInteger(result.createdAt) && result.createdAt >= block.at) {
    execution = all.filter(issue => issue.kind === 'execution_interrupted' && issue.openedBy === 'system' &&
      issue.round === number && issue.evidence === round.dispatchId && issue.reason === block.reason &&
      issue.openedAt >= block.at && issue.openedAt <= result.createdAt)
  }
  return { context, execution, all }
}

function relevant(card, args) {
  const round = card?.rounds?.[args.round - 1]
  if (!round || !round.planNode || !card.lifecycle || card.lifecycle.terminal) return
  const delivery = executionDelivery(card, round, args.round)
  const bound = exactBinding(card, round)
  const receipt = round.deliveryReceipt
  const result = card.lifecycle.formalResults?.[currentFormalProjectResultId(round)]
  const issues = bound && scopedIssues(card, round, args.round, bound.id, result)
  return { round, delivery, bound, receipt, result, issues }
}

function snapshot(card, args) {
  const value = relevant(card, args)
  if (!value) return
  const { round, delivery, bound, receipt, result, issues } = value
  return { revision: card.lifecycle.revision, round: args.round, dispatchId: round.dispatchId, ownerId: round.ownerId,
    executionSession: round.executionSession, sessionBindingId: round.sessionBindingId, modelFailure: round.modelFailure, planNode: {
      version: round.planNode.version, node: round.planNode.node, session: round.planNode.session, startedAt: round.startedAt,
      checkpointAt: round.planNode.checkpointAt, completed: round.planNode.completed, remaining: round.planNode.remaining,
      workspace: round.workspace, block: round.planNode.block, supersededBy: round.planNode.supersededBy,
    }, delivery: delivery && { id: delivery.id, state: delivery.state, dispatchId: delivery.dispatchId, ownerId: delivery.ownerId },
    binding: bound && { id: bound.id, ...bound.binding }, receipt, result: result && { id: result.id, state: result.state, dispatchId: result.dispatchId, text: result.text, issueIds: result.issueIds, continuationDeliveryId: result.continuationDeliveryId },
    issues: issues?.all.map(issue => ({ id: issue.id, kind: issue.kind, state: issue.state, round: issue.round, evidence: issue.evidence,
      reason: issue.reason, openedAt: issue.openedAt, openedBy: issue.openedBy, viaFormalResultId: issue.notification?.viaFormalResultId })) }
}

function continuationId(card, round) {
  const base = `continuation:${round.dispatchId}:${round.planNode.checkpointAt ?? round.planNode.block.at}`
  return card.lifecycle.deliveries?.[base] || round.planNode.continuations?.some(item => item.id === base)
    ? `${base}:${digest({ block: round.planNode.block, result: currentFormalProjectResultId(round) }).slice(0, 16)}` : base
}

function assertRequirements(card, args, value) {
  const { round, delivery, bound, receipt, result, issues } = value
  // `project_task` already establishes manager authority before calling the
  // recovery inspector.  Keeping the authorization at that boundary also
  // supports a task-scoped coordination Session whose physical session ID is
  // distinct from the member ID stored on the room.
  if (!['inspect_recovery', 'resume'].includes(args.action) || args.continueStarted !== true)
    throw taskInputError('Inspect or resume with continueStarted for the started execution.')
  const node = currentPlanNode(card, round)
  if (args.ownerId !== round.ownerId || args.version !== round.planNode.version || args.node !== round.planNode.node ||
      !node || node.no !== args.node || node.round !== args.round || card.plans?.at(-1)?.version !== args.version ||
      round.planNode.supersededBy || round.result || !round.startedAt || !round.planNode.block || !delivery || delivery.state === 'superseded')
    throw taskInputError('Continue only the current blocked, started execution round.')
  const started = round.startReceipt
  const block = round.planNode.block
  const systemFailure = block.by === 'system' && block.cause === 'failure'
  if (started?.dispatchId !== round.dispatchId || started.sessionId !== round.executionSession || started.startedAt !== round.startedAt ||
      !(systemFailure || block.by === round.ownerId && block.cause === 'reported') || !Number.isSafeInteger(block.at) ||
      block.at < round.startedAt || block.at < round.planNode.checkpointAt)
    throw taskInputError('The original started execution and its recorded block must remain exactly recorded.')
  if (round.sessionBindingId !== bound?.id || receipt?.dispatchId !== round.dispatchId || receipt.sessionId !== bound.binding.sessionId ||
      !Number.isSafeInteger(receipt.receivedAt) || !Number.isSafeInteger(receipt.confirmedAt) || typeof receipt.basis !== 'string')
    throw taskInputError('The original dispatch needs an immutable receipt and one exact ready execution binding.')
  if ((!systemFailure || round.planNode.checkpointAt !== undefined) &&
      (!Number.isSafeInteger(round.planNode.checkpointAt) || !String(round.planNode.completed ?? '').trim() || !String(round.planNode.remaining ?? '').trim()))
    throw taskInputError('The started execution needs its saved completed and remaining checkpoint before it can continue.')
  if (result?.id !== currentFormalProjectResultId(round) || result.state !== 'settled' || result.dispatchId !== round.dispatchId)
    throw taskInputError('Continue only after the original block has its settled formal receipt.')
  if (issues.execution.length !== 1)
    throw taskInputError('The continuation must identify exactly the execution issue recorded by this formal block.')
  if (issues.execution[0].notification?.viaFormalResultId && issues.execution[0].notification.viaFormalResultId !== result.id)
    throw taskInputError('The current execution issue must point to its matching formal block receipt.')
  const permitted = new Set([...issues.context, ...issues.execution].map(issue => issue.id))
  if (issues.all.some(issue => issue.state !== 'resolved' && !permitted.has(issue.id)))
    throw taskInputError('Resolve unrelated task dependencies before continuing this execution.')
  const issue = issues.execution[0]
  if (systemFailure && (issue.kind !== 'execution_interrupted' || issue.openedBy !== 'system' ||
      issue.evidence !== round.dispatchId || issue.reason !== block.reason || issue.openedAt < block.at))
    throw taskInputError('The system failure needs its exact recorded interruption issue.')
  return continuationId(card, round)
}

function nodeFor(card, round) {
  const plan = card.plans?.at(-1)
  const node = plan?.nodes?.find(item => item.no === round.planNode?.node)
  return node && { ...node, itemId: round.lifecycleBinding?.itemId ?? node.itemId ?? plan.version + ':' + node.no }
}

function resolveScopedIssues(card, args, actor, issues) {
  const unresolved = [...issues.context, ...issues.execution].filter(issue => issue.state !== 'resolved')
  const supplied = args.issueResolutions ?? []
  const ids = new Set(supplied.map(resolution => resolution?.issueId))
  if (supplied.length !== unresolved.length || ids.size !== supplied.length || supplied.some(resolution => !resolution || typeof resolution.issueId !== 'string' || !unresolved.some(issue => issue.id === resolution.issueId)))
    throw taskInputError('Resolve each current task-context and execution issue for this exact started round in the continuation transaction.')
  for (const resolution of supplied) {
    resolveLifecycleIssue(card, { ...resolution, resolved: true, questionIds: resolution.questionIds ?? [] }, actor)
  }
}

// This inspection deliberately does not create a delivery or change a block.
// It proves that the exact original writer is idle and its saved checkpoint is
// sufficient to resume the same round, rather than allocating another round.
export async function inspectStartedContinuation(rt, room, card, args, actor) {
  const value = relevant(card, args)
  if (!value) throw taskInputError('Read the current lifecycle execution before continuing it.')
  // A replay only acknowledges the active continuation. An older inspection
  // must not be able to acknowledge a later block on the same execution.
  const saved = value.round.planNode?.continuations?.at(-1)
  if (saved && saved.inspection === args.inspection && !value.round.planNode.block && !value.round.result) {
    if (args.action !== 'resume' || args.continueStarted !== true || args.ownerId !== value.round.ownerId ||
        args.reason?.trim() !== saved.reason || actor !== saved.by)
      throw taskInputError('This started execution already has a different continuation decision.')
    return { facts: { kind: 'started_continuation', taskId: card.id, version: args.version, node: args.node, round: args.round,
      ownerId: value.round.ownerId, dispatchId: value.round.dispatchId, continuationId: saved.id, inspection: saved.inspection,
      formalResultId: saved.formalResultId, replay: true } }
  }
  const id = assertRequirements(card, args, value)
  const { round, bound } = value
  const agent = await rt.resolveAgent(bound.binding.sessionId)
  const idle = () => {
    const active = rt.live?.get(bound.binding.sessionId)
    const queued = [...(agent?.inbox?.nextTurn ?? []), ...(agent?.inbox?.nextStep ?? [])]
      .some(message => message.source?.exchangeId === round.dispatchId)
    return agent?.status === 'idle' && active?.turn === undefined && !queued && !rt.hasSubagents?.(bound.binding.sessionId)
  }
  if (!idle())
    throw taskInputError('The original execution is still in flight; wait for it to become idle before continuing.')
  await checkProjectStart(rt, card, round, bound.binding.sessionId)
  const before = structuredClone(snapshot(card, args))
  const facts = { kind: 'started_continuation', roomId: room.id, taskId: card.id, version: args.version, node: args.node, round: args.round,
    ownerId: round.ownerId, dispatchId: round.dispatchId, sessionId: bound.binding.sessionId, sessionBindingId: bound.id,
    deliveryId: value.delivery.id, continuationId: id, checkpointAt: round.planNode.checkpointAt,
    formalResultId: currentFormalProjectResultId(round), inspection: digest(before) }
  return { facts, before, assertCurrent(current) {
    if (!idle() || !isDeepStrictEqual(before, snapshot(current, args))) throw taskInputError('The started execution changed after inspection. Inspect it again.')
  } }
}

// The caller persists this mutation with its normal lifecycle CAS and then
// sends the continuation delivery.  The original dispatch, start and work are
// intentionally untouched; a retry recognizes the exact saved delivery.
export function resumeStartedContinuation(card, args, actor, observation) {
  const facts = observation?.facts
  const existing = relevant(card, args)
  if (!existing || facts?.kind !== 'started_continuation') throw taskInputError('Inspect the started execution before continuing it.')
  const previous = existing.round.planNode.continuations?.at(-1)
  if (previous?.inspection === args.inspection && !existing.round.planNode.block && !existing.round.result) {
    if (args.reason?.trim() !== previous.reason || actor !== previous.by)
      throw taskInputError('This started execution already has a different continuation decision.')
    if (facts.continuationId !== previous.id || facts.formalResultId !== previous.formalResultId)
      throw taskInputError('The started execution changed after inspection. Inspect it again.')
    return previous.id
  }
  observation.assertCurrent(card)
  const id = continuationId(card, existing.round)
  if (args.inspection !== facts.inspection || args.ownerId !== facts.ownerId || typeof args.reason !== 'string' || !args.reason.trim())
    throw taskInputError('Continue only the exact inspected owner, checkpoint and recovery reason.')
  if (facts.continuationId !== id) throw taskInputError('The checkpoint changed after inspection. Inspect it again.')
  resolveScopedIssues(card, args, actor, existing.issues)
  const readiness = evaluateTaskReadiness(card, nodeFor(card, existing.round), 'resume')
  if (!readiness.ready) throw readinessError(readiness)
  const deliveryId = id
  const existingDelivery = card.lifecycle.deliveries?.[deliveryId]
  if (existingDelivery) throw taskInputError('The continuation delivery already exists without its matching audit record.')
  const block = structuredClone(existing.round.planNode.block)
  if (block.by === 'system' && block.cause === 'failure') {
    const result = card.lifecycle.formalResults[facts.formalResultId]
    result.issueIds = [...new Set([...(result.issueIds ?? []), ...existing.issues.execution.map(issue => issue.id)])]
    for (const issue of existing.issues.execution) (issue.notification ??= {}).viaFormalResultId = result.id
  }
  const at = Date.now()
  const continuation = { id: deliveryId, at, by: actor, reason: args.reason.trim(), inspection: facts.inspection,
    checkpointAt: facts.checkpointAt, originalBlock: block, formalResultId: facts.formalResultId }
  ;(existing.round.planNode.continuations ??= []).push(continuation)
  ;(card.lifecycle.deliveries ??= {})[deliveryId] = { id: deliveryId, kind: 'continuation', state: 'pending', roomId: facts.roomId,
    taskId: card.id, version: args.version, node: args.node, round: args.round, dispatchId: existing.round.dispatchId,
    ownerId: existing.round.ownerId, sessionId: existing.bound.binding.sessionId, createdAt: at, continuationOf: facts.formalResultId }
  delete existing.round.planNode.block
  delete existing.bound.binding.contextFailure
  return deliveryId
}
