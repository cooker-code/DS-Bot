import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { taskInputError } from './task-action-contracts.js'
import { resolveLifecycleIssue } from './project-lifecycle.js'
import { evaluateTaskReadiness } from './project-question-state.js'
import { reconcileReceivedDispatch, unstartedDispatchTarget } from './project-dispatch-receipt.js'
import { SOURCE_KIND } from './constants.js'
import { openSessions } from './threads.js'

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')

function requests(rt, room, card, args, delivery) {
  return Object.fromEntries(Object.entries(rt.state.requests ?? {}).filter(([key]) => {
    const [, context, name] = key.split('\0')
    return context === 'project-dispatch:' + card.id && name === String(args.round) || context === 'room:' + room.id && name === delivery.id
  }))
}

function currentDispatchIssue(card, round, delivery, number) {
  return card.lifecycle.issues?.some(issue => issue.openedBy === 'system' && issue.kind === 'worktree' && issue.round === number) &&
    card.lifecycle.issues.some(issue => issue.openedBy === 'system' && issue.kind === 'delivery' &&
      issue.evidence === delivery.id && (!issue.round || issue.round === number)) &&
    delivery.ownerId === round.ownerId
}

// Read only: never allocate a Session, move a folder or clear a request here.
export async function inspectUndeliveredDispatch(rt, room, card, args) {
  const found = unstartedDispatchTarget(card, args)
  if (!found) return
  const { round, delivery } = found
  const lookup = current => {
    const bot = rt.botOf(round.ownerId)
    const bindings = Object.values(current.taskSessions ?? {}).filter(binding => binding.botId === round.ownerId &&
      binding.purpose === 'execution' && binding.workId === round.dispatchId)
    const exact = [delivery.attempt?.sessionId, ...bindings.flatMap(binding => [binding.sessionId, ...(binding.parts ?? []).map(part => part.sessionId)])].filter(Boolean)
    const sessions = [...new Set(exact.length ? exact : [room.sessions?.[round.ownerId], ...(room.segments?.[round.ownerId] ?? []).map(part => part.sessionId),
      bot?.sessionId ?? bot?.id, ...(bot?.segments ?? []).map(part => part.sessionId), ...openSessions(bot)].filter(Boolean))].sort()
    const work = rt.state.works?.[round.dispatchId]
    const works = (rt.protocolWorksView?.() ?? []).filter(item => item.id === round.dispatchId || item.dispatchId === round.dispatchId)
    const bookMatch = (room.members ?? []).some(sender =>
      rt.ledger?.records('pair-' + [sender, round.ownerId].sort().join('-')).some(entry => entry.id === round.dispatchId))
    return { sessions, bindings, work: work && { to: work.to, from: work.from, taskId: work.taskId, fromRoom: work.fromRoom, dispatchId: work.dispatchId,
      toSession: work.toSession, protocol: work.protocol, state: work.state }, works: works.map(({ id, toSession, roomId, status }) => ({ id, toSession, roomId, status })),
      bookMatch, closed: Boolean(rt.protocolClosed?.(round.dispatchId)), abandoned: Boolean(rt.state.abandonedWorks?.[round.dispatchId]) }
  }
  const snapshot = current => ({ round: current.rounds[args.round - 1], delivery: current.lifecycle.deliveries[delivery.id],
    revision: current.lifecycle.revision, requests: requests(rt, room, current, args, delivery), routes: lookup(current) })
  const before = structuredClone(snapshot(card))
  const { sessions, bindings, work, works, bookMatch, closed, abandoned } = before.routes
  const requestFacts = before.requests
  const matches = source => source?.exchangeId === round.dispatchId || source?.protocolDeliveryId === delivery.id
  const observations = new Map(), agents = new Map()
  let readable = sessions.length > 0
  const receiptRank = basis => basis === 'session_history' ? 2 : 1
  const record = (id, basis, source) => {
    if (!matches(source)) return
    const exact = source.kind === SOURCE_KIND && source.role === 'request' && source.taskId === card.id &&
      source.roomId === room.id && source.exchangeId === round.dispatchId && source.senderSessionId === work?.from
    const existing = observations.get(id)
    if (!existing || (!existing.exact && exact) || (exact === existing.exact && receiptRank(basis) > receiptRank(existing.basis)))
      observations.set(id, { basis, exact })
  }
  const pendingSources = (agent, id) => [rt.live?.get(id)?.info, ...(agent.inbox?.nextTurn ?? []).map(msg => msg.source),
    ...(agent.inbox?.nextStep ?? []).map(msg => msg.source)].filter(matches)
  for (const id of sessions) {
    try {
      const agent = await rt.resolveAgent(id)
      agents.set(id, agent)
      for (const source of pendingSources(agent, id)) record(id, 'inbox_or_active_turn', source)
      for await (const event of rt.eventsBackwards(id, AbortSignal.timeout(5000))) {
        if (event.type === 'user/message') record(id, 'session_history', event.data?.source)
      }
    } catch { readable = false }
  }
  const records = Object.values(requestFacts)
  const hasReceipt = records.some(rec => rec.outcome === 'delivered')
  const hasWork = Boolean(work || works.length || closed || abandoned)
  const clear = readable && !observations.size && !hasReceipt && !hasWork && !bookMatch && !records.some(rec => rec.outcome === 'pending')
  const unsent = delivery.attempt?.state === 'not_sent' && delivery.attempt.dispatchId === round.dispatchId && delivery.attempt.sessionId
  const state = hasReceipt || observations.size ? 'received' : clear && unsent && bindings.every(b => b.phase === 'ready' && !b.transition) ? 'not_sent' : 'unconfirmed'
  // An unknown legacy attempt remains unknown. Replacement retires the old execution authority
  // in the same transaction as the new round; it never releases the original request names.
  const names = Object.keys(requestFacts).map(key => key.split('\0'))
  const originalPair = names.length === 2 && names[0][0] === names[1][0] &&
    names.some(([,ctx,name]) => ctx === 'room:' + room.id && name === delivery.id) &&
    names.some(([,ctx,name]) => ctx === 'project-dispatch:' + card.id && name === String(args.round))
  const replacementEligible = state === 'unconfirmed' && clear && originalPair && records.every(rec => rec.outcome === 'uncertain') &&
    Boolean(rt.ledger && rt.protocolWorksView) && !delivery.attempt && !bindings.length && !round.executionSession && !round.planNode.session &&
    currentDispatchIssue(card, round, delivery, args.round)
  const bound = bindings.length === 1 && bindings[0].phase === 'ready' && !bindings[0].transition && bindings[0].sessionId
  const proof = observations.get(bound)
  const received = readable && observations.size === 1 && proof?.exact && work?.protocol && !closed && !abandoned &&
    work.dispatchId === round.dispatchId && work.taskId === card.id && work.fromRoom === room.id && work.to === round.ownerId &&
    work.toSession === bound && (!round.executionSession || round.executionSession === bound) && (!round.planNode.session || round.planNode.session === bound)
  const facts = { kind: 'undelivered_dispatch', taskId: card.id, version: args.version, node: args.node, round: args.round,
    ownerId: round.ownerId, dispatchId: round.dispatchId, deliveryId: delivery.id, deliveryState: state, checkedSessions: sessions,
    ...(replacementEligible && { replacementEligible: true }),
    ...(received && { receivedSessionId: bound, workId: round.dispatchId, receiptEvidence: proof.basis,
      workDispatchId: work.dispatchId, workTaskId: work.taskId, workOwnerId: work.to, workSessionId: work.toSession }) }
  facts.inspection = digest({ before, facts })
  return { facts, before, requestFacts, async confirmBufferedReceipt() {
    if (facts.deliveryState !== 'received' || facts.receiptEvidence !== 'inbox_or_active_turn') return facts
    const agent = agents.get(facts.receivedSessionId)
    if (!agent || !rt.ctx?.sessions?.flush) throw taskInputError('The received dispatch cannot be persisted through its execution Session.')
    await rt.ctx.sessions.flush(agent.session)
    let persisted = false
    for await (const event of rt.eventsBackwards(facts.receivedSessionId, AbortSignal.timeout(5000))) {
      if (event.type !== 'user/message') continue
      const source = event.data?.source
      if (matches(source) && source.kind === SOURCE_KIND && source.role === 'request' && source.taskId === card.id &&
          source.roomId === room.id && source.exchangeId === round.dispatchId && source.senderSessionId === work?.from) {
        persisted = true
        break
      }
    }
    if (!persisted) throw taskInputError('The received dispatch was not found in the persisted execution Session history.')
    return { ...facts, receiptEvidence: 'session_history', observedAt: Date.now() }
  }, assertCurrent(current) {
    if (!unstartedDispatchTarget(current, args) || !isDeepStrictEqual(before, snapshot(current)) ||
        (clear && [...agents].some(([id, agent]) => pendingSources(agent, id).length)))
      throw taskInputError('The original dispatch changed after inspection. Inspect it again.')
  }, retryRequests() {
    const saved = structuredClone(requestFacts)
    for (const [key, record] of Object.entries(requestFacts)) rt.state.requests[key] = { ...record, outcome: 'retryable',
      recoveryHistory: [...(record.recoveryHistory ?? []), { outcome: record.outcome, at: Date.now(), inspection: facts.inspection }] }
    return () => { for (const [key, value] of Object.entries(saved)) rt.state.requests[key] = value }
  } }
}

export function resumeUndeliveredDispatch(card, args, actor, observation) {
  observation.assertCurrent(card)
  const { facts } = observation
  if (args.action !== 'resume' || args.ownerId !== facts.ownerId || args.inspection !== facts.inspection || !(facts.deliveryState === 'not_sent' || (facts.deliveryState === 'received' && facts.receivedSessionId)))
    throw taskInputError('Inspect the same owner’s dispatch for confirmed non-delivery or an exact receiving Session receipt.')
  if (typeof args.reason !== 'string' || !args.reason.trim()) throw taskInputError('Record the recovery reason.')
  const found = unstartedDispatchTarget(card, args), adopted = new Set()
  if (facts.receivedSessionId) reconcileReceivedDispatch(card, args, { ...observation,
    facts: observation.confirmedReceipt ?? facts }, actor)
  for (const resolution of args.issueResolutions ?? []) {
    const issue = card.lifecycle.issues.find(item => item.id === resolution.issueId)
    if (!issue || adopted.has(issue.id) || !(issue.round === args.round || issue.evidence === found.delivery.id))
      throw taskInputError('Resolve each original dispatch issue once; do not resolve unrelated work.')
    adopted.add(issue.id)
    resolveLifecycleIssue(card, { ...resolution, resolved: true,
      questionIds: issue.round === args.round ? args.questionIds : [] }, actor)
  }
  const node = card.plans.at(-1).nodes.find(node => node.no === args.node)
  const readiness = evaluateTaskReadiness(card, { ...node, itemId: found.round.lifecycleBinding?.itemId ?? node.itemId ?? args.version + ':' + args.node }, 'resume')
  if (!readiness.ready) throw taskInputError('Resolve the saved issues and adopt the answered questions in this recovery transaction.')
  if (facts.receivedSessionId) return args.round
  found.delivery.state = 'pending'
  delete found.delivery.error
  ;(found.delivery.recoveries ??= []).push({ at: Date.now(), by: actor, reason: args.reason, inspection: args.inspection, state: 'confirmed_not_sent' })
  return args.round
}
