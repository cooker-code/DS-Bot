import { unstartedDispatchTarget } from './project-dispatch-receipt.js'
import { taskInputError } from './task-action-contracts.js'
import { resolveLifecycleIssue } from './project-lifecycle.js'
import { evaluateTaskReadiness, readinessError } from './project-question-state.js'

function matchingIssues(card, round, delivery) {
  const binding = round.lifecycleBinding ?? {}
  // A round number alone is not a recovery scope: an execution can have a
  // separate business issue in the same round.  Only the system worktree and
  // delivery diagnostics which identify this exact dispatched input may be
  // retired with it.  Older delivery diagnostics did not always record round.
  const scopeMatches = issue => (!issue.stage || !binding.stage || issue.stage === binding.stage) &&
    (!issue.itemId || !binding.itemId || issue.itemId === binding.itemId)
  return (card.lifecycle.issues ?? []).filter(issue => issue.state !== 'resolved' && issue.openedBy === 'system' && scopeMatches(issue) &&
    ((issue.kind === 'worktree' && issue.round === delivery.round) ||
      (issue.kind === 'delivery' && issue.evidence === delivery.id && (!issue.round || issue.round === delivery.round))))
}

function resolveReplacementIssues(card, args, actor, round, delivery) {
  const issues = matchingIssues(card, round, delivery)
  const resolutions = args.issueResolutions ?? []
  const ids = new Set()
  if (resolutions.length !== issues.length || resolutions.some(resolution => {
    if (!resolution || typeof resolution.issueId !== 'string' || ids.has(resolution.issueId)) return true
    ids.add(resolution.issueId)
    return !issues.some(issue => issue.id === resolution.issueId)
  })) throw taskInputError('Resolve each unresolved issue for this exact legacy dispatch in the replacement transaction.')
  for (const resolution of resolutions) {
    const issue = issues.find(item => item.id === resolution.issueId)
    resolveLifecycleIssue(card, { ...resolution, resolved: true,
      questionIds: issue.round === args.round ? args.questionIds ?? [] : [] }, actor)
  }
}

function existingReplacement(card, args, facts) {
  const round = card.rounds?.[args.round - 1]
  const replacement = round?.planNode?.replacement
  if (facts?.kind !== 'undelivered_dispatch' || facts.taskId !== card.id || facts.version !== args.version ||
      facts.node !== args.node || facts.round !== args.round || facts.ownerId !== args.ownerId ||
      round?.planNode?.version !== args.version || round?.planNode?.node !== args.node ||
      facts.deliveryId !== replacement?.deliveryId || facts.dispatchId !== round?.dispatchId ||
      args.action !== 'resume' || args.replaceUnconfirmed !== true || !replacement ||
      args.ownerId !== facts?.ownerId || args.inspection !== facts?.inspection ||
      typeof args.reason !== 'string' || args.reason.trim() !== replacement.reason ||
      replacement.inspection !== facts.inspection || round.planNode.supersededBy !== replacement.replacementRound)
    return
  const successor = card.rounds?.[replacement.replacementRound - 1]
  const delivery = card.lifecycle?.deliveries?.[facts.deliveryId]
  if (!successor || successor.dispatchId !== replacement.replacementDispatchId || successor.ownerId !== round.ownerId ||
      successor.planNode?.previousRound !== args.round || delivery?.id !== facts.deliveryId || delivery?.dispatchId !== facts.dispatchId ||
      delivery?.state !== 'superseded' || delivery.supersededBy?.round !== replacement.replacementRound ||
      delivery.supersededBy?.dispatchId !== replacement.replacementDispatchId ||
      delivery.supersededBy?.deliveryId !== `lifecycle:${card.id}:round:${replacement.replacementRound}:${replacement.replacementDispatchId}`) return
  return replacement.replacementRound
}

// Once the original round is superseded, a fresh inspect_recovery correctly no
// longer describes it as an actionable dispatch.  Resume retries still need a
// stable acknowledgement, but must not turn that acknowledgement into another
// recovery operation.  Rebuild only the immutable identity from the saved card
// and let existingReplacement perform the same exact-decision checks.
export function replayUnconfirmedDispatch(card, args) {
  const round = card?.rounds?.[args?.round - 1]
  const delivery = Object.values(card?.lifecycle?.deliveries ?? {}).find(item => item.kind === 'execution' &&
    item.round === args?.round && item.dispatchId === round?.dispatchId && item.ownerId === round?.ownerId)
  if (!round || !delivery) return
  return existingReplacement(card, args, { kind: 'undelivered_dispatch', taskId: card.id, version: round.planNode?.version,
    node: round.planNode?.node, round: args.round, ownerId: round.ownerId, dispatchId: round.dispatchId, deliveryId: delivery.id,
    inspection: args.inspection })
}

// A legacy dispatch can lack the pre-send proof introduced later.  Replacing it
// deliberately preserves its unknown request records and makes the old round
// permanently ineligible, while giving the same plan node one new dispatch ID.
export function replaceUnconfirmedDispatch(card, args, actor, observation, assignment) {
  const facts = observation?.facts
  // A named-request retry can arrive after the first transaction committed.
  // Its original inspection is now intentionally stale, so recognize only the
  // exact persisted decision and return its successor without allocating again.
  const previous = existingReplacement(card, args, facts)
  if (previous) return previous
  observation?.assertCurrent?.(card)
  const found = unstartedDispatchTarget(card, args)
  if (!found || args.action !== 'resume' || args.replaceUnconfirmed !== true ||
      args.ownerId !== facts?.ownerId || args.inspection !== facts?.inspection ||
      facts.deliveryState !== 'unconfirmed' || facts.replacementEligible !== true)
    throw taskInputError('Replace only the exact inspected legacy dispatch that is eligible and still unconfirmed.')
  if (typeof args.reason !== 'string' || !args.reason.trim()) throw taskInputError('Record the replacement decision reason.')

  const { round, delivery } = found
  resolveReplacementIssues(card, args, actor, args.round, delivery)
  const plan = card.plans.at(-1)
  const node = plan.nodes.find(item => item.no === args.node)
  const readiness = evaluateTaskReadiness(card, { ...node, itemId: round.lifecycleBinding?.itemId ?? node.itemId ?? args.version + ':' + args.node }, 'resume')
  if (!readiness.ready) throw readinessError(readiness)

  const replacement = assignment(round.ownerId, round.plan)
  if (round.workspace) replacement.workspace = structuredClone(round.workspace)
  if (round.reviewBase) replacement.reviewBase = round.reviewBase
  replacement.planNode = {
    version: round.planNode.version,
    node: round.planNode.node,
    inputs: structuredClone(round.planNode.inputs ?? []),
    previousRound: args.round,
  }
  replacement.replacementOfDeliveryId = delivery.id

  const number = card.rounds.push(replacement)
  const at = Date.now()
  const replacementDeliveryId = `lifecycle:${card.id}:round:${number}:${replacement.dispatchId}`
  round.planNode.supersededBy = number
  round.planNode.replacement = { at, by: actor, reason: args.reason.trim(), inspection: facts.inspection, deliveryId: delivery.id,
    replacementRound: number, replacementDispatchId: replacement.dispatchId }
  delivery.state = 'superseded'
  delivery.supersededAt = at
  delivery.supersededBy = { round: number, dispatchId: replacement.dispatchId, deliveryId: replacementDeliveryId,
    by: actor, reason: args.reason.trim(), inspection: facts.inspection }
  return number
}
