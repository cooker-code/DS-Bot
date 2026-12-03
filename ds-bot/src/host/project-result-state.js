// A recovered execution resumes in the original execution Session, but it must
// not reuse the already-settled root-work return as evidence for its next
// conclusion.  The recovery records a durable continuation delivery id; make
// that id part of the formal-result identity so each resumed conclusion has an
// independently auditable coordinator delivery.
export function currentFormalProjectResultId(round) {
  if (!round?.dispatchId) return
  const continuation = round.planNode?.continuations?.at(-1)
  return continuation?.id ? `formal-result:${round.dispatchId}:continuation:${continuation.id}` : `formal-result:${round.dispatchId}`
}

export function formalResultNeedsCoordination(card, result, toId) {
  if (result.coordinationVersion !== 1) return false
  const round = card.rounds?.find(item => item.dispatchId === result.dispatchId)
  if (!round || card.lifecycle.stages?.overall?.state === 'completed' || card.lifecycle.terminal || card.deletedAt || round.planNode?.supersededBy) return false
  if (toId && result.coordinationDeliveries?.[toId]) return false
  if (result.issueIds?.length) {
    const issues = result.issueIds.map(id => card.lifecycle.issues.find(issue => issue.id === id)).filter(Boolean)
    const handledByRecipient = Boolean(toId && issues.length && issues.every(issue => issue.decisions?.some(decision => decision.by === toId)))
    if (handledByRecipient) return false
    if (issues.some(issue => issue.state !== 'resolved')) return true
    // Resolving an issue does not resume its blocked round.  The coordinator
    // who decided it already has context; a newly appointed one still needs it.
    return Boolean(toId && round.planNode?.block && !handledByRecipient)
  }
  if (round.planNode?.acceptedAt && round.planNode.acceptedBy !== 'system:delivery-contract') return false
  if (!Object.keys(result.coordinationDeliveries ?? {}).length) return true
  return Boolean(round.result && round.planNode && !round.planNode.acceptedAt && card.lifecycle.stages.overall.state !== 'completed')
}
