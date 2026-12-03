import { taskInputError } from './task-action-contracts.js'

export function unstartedDispatchTarget(card, args) {
  const round = card.rounds?.[args.round - 1], plan = card.plans?.at(-1)
  if (!card.lifecycle || card.lifecycle.terminal || !round || round.startedAt || round.sentAt || round.result || round.planNode?.block ||
      round.planNode?.supersededBy || plan?.version !== args.version || round.planNode?.version !== args.version || round.planNode.node !== args.node) return
  const delivery = Object.values(card.lifecycle.deliveries ?? {}).find(item => item.kind === 'execution' && item.round === args.round && item.dispatchId === round.dispatchId)
  const latest = card.rounds.findLast(item => item.planNode?.version === args.version && item.planNode?.node === args.node)
  return delivery && ['pending', 'uncertain', 'blocked'].includes(delivery.state) && !delivery.sentAt && latest === round ? { round, delivery } : undefined
}

function sameReceipt(receipt, facts) {
  return receipt.dispatchId === facts.dispatchId && receipt.sessionId === facts.receivedSessionId &&
    receipt.basis === receiptBasis(facts)
}

function receiptBasis(facts) {
  const basis = facts.receiptBasis ?? facts.receiptEvidence
  return basis?.startsWith?.('reconciled_') ? basis : 'reconciled_' + basis
}

// Reconcile only a receipt that has a durable execution binding and the matching
// protocol work.  A message found in an arbitrary Bot chat is not enough to turn
// an old uncertain dispatch into a delivered task assignment.
export function reconcileReceivedDispatch(card, args, observation, actor, now = Date.now()) {
  observation?.assertCurrent?.(card)
  const facts = observation?.facts
  const found = unstartedDispatchTarget(card, args)
  const existingRound = card.rounds?.[args.round - 1]
  if (!found && existingRound?.deliveryReceipt) {
    if (sameReceipt(existingRound.deliveryReceipt, facts ?? {})) return args.round
    throw taskInputError('This dispatch already has a different received receipt.')
  }
  if (!found || facts?.kind !== 'undelivered_dispatch' || facts.deliveryState !== 'received')
    throw taskInputError('Inspect this unchanged dispatch and confirm its exact received execution receipt.')
  if (facts.ownerId !== found.round.ownerId || facts.deliveryId !== found.delivery.id ||
      facts.dispatchId !== found.round.dispatchId || !facts.receivedSessionId || !facts.workId || !facts.receiptEvidence)
    throw taskInputError('The received receipt does not identify this exact dispatch, execution Session and work.')
  const bindings = Object.values(card.taskSessions ?? {}).filter(binding => binding.botId === found.round.ownerId &&
    binding.purpose === 'execution' && binding.workId === found.round.dispatchId && binding.sessionId === facts.receivedSessionId &&
    binding.phase === 'ready' && !binding.transition)
  if (bindings.length !== 1) throw taskInputError('The received dispatch needs one ready execution Session binding.')
  if (facts.workDispatchId !== found.round.dispatchId || facts.workTaskId !== card.id || facts.workOwnerId !== found.round.ownerId ||
      facts.workSessionId !== facts.receivedSessionId)
    throw taskInputError('The received receipt is not bound to this task, owner, work and execution Session.')
  const observedAt = Number.isSafeInteger(facts.observedAt) ? facts.observedAt : now
  const receipt = { dispatchId: found.round.dispatchId, sessionId: facts.receivedSessionId, receivedAt: observedAt,
    basis: receiptBasis(facts), confirmedAt: now }
  found.round.sentAt = now
  found.round.executionSession ??= facts.receivedSessionId
  found.round.planNode.session ??= facts.receivedSessionId
  found.round.deliveryReceipt = receipt
  found.delivery.state = 'sent'
  found.delivery.sentAt = now
  ;(found.delivery.reconciliations ??= []).push({ at: now, by: actor, receipt, workId: facts.workId,
    observedAt, observationIsConfirmation: true })
  return args.round
}
