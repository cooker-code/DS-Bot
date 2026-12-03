import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { taskInputError } from './task-action-contracts.js'
import { resolveLifecycleIssue } from './project-lifecycle.js'
import { evaluateTaskReadiness } from './project-question-state.js'
import { openSessions } from './threads.js'

const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')

function target(card, args) {
  const round = card.rounds?.[args.round - 1], plan = card.plans?.at(-1)
  if (!card.lifecycle || card.lifecycle.terminal || !round || round.startedAt || round.sentAt || round.result || round.planNode?.block ||
      round.planNode?.supersededBy || plan?.version !== args.version || round.planNode?.version !== args.version || round.planNode.node !== args.node) return
  const delivery = Object.values(card.lifecycle.deliveries ?? {}).find(item => item.kind === 'execution' && item.round === args.round && item.dispatchId === round.dispatchId)
  const latest = card.rounds.findLast(item => item.planNode?.version === args.version && item.planNode?.node === args.node)
  return delivery && ['pending', 'uncertain', 'blocked'].includes(delivery.state) && !delivery.sentAt && latest === round ? { round, delivery } : undefined
}

function requests(rt, room, card, args, delivery) {
  return Object.fromEntries(Object.entries(rt.state.requests ?? {}).filter(([key]) => {
    const [, context, name] = key.split('\0')
    return context === 'project-dispatch:' + card.id && name === String(args.round) || context === 'room:' + room.id && name === delivery.id
  }))
}

// Read only: never allocate a Session, move a folder or clear a request here.
export async function inspectUndeliveredDispatch(rt, room, card, args) {
  const found = target(card, args)
  if (!found) return
  const { round, delivery } = found
  const bot = rt.botOf(round.ownerId)
  const bindings = Object.values(card.taskSessions ?? {}).filter(binding => binding.botId === round.ownerId && binding.purpose === 'execution' && binding.workId === round.dispatchId)
  const exact = [delivery.attempt?.sessionId, ...bindings.flatMap(binding => [binding.sessionId, ...(binding.parts ?? []).map(part => part.sessionId)])].filter(Boolean)
  const sessions = [...new Set((exact.length ? exact : [room.sessions?.[round.ownerId], ...(room.segments?.[round.ownerId] ?? []).map(part => part.sessionId),
    bot?.sessionId, ...(bot?.segments ?? []).map(part => part.sessionId), ...openSessions(bot)]).filter(Boolean))].sort()
  const requestFacts = structuredClone(requests(rt, room, card, args, delivery))
  const before = structuredClone({ round, delivery, revision: card.lifecycle.revision, requests: requestFacts, sessions })
  const unsentProof = delivery.attempt?.state === 'not_sent' && delivery.attempt.dispatchId === round.dispatchId && delivery.attempt.sessionId
  let state = unsentProof && sessions.length && rt.eventsBackwards ? 'not_sent' : 'unconfirmed'
  if (Object.values(requestFacts).some(record => record.outcome === 'delivered')) state = 'received'
  else if (Object.values(requestFacts).some(record => record.outcome === 'pending')) state = 'unconfirmed'
  const matches = source => source?.exchangeId === round.dispatchId || source?.protocolDeliveryId === delivery.id
  if ((rt.protocolWorksView?.() ?? Object.values(rt.state.works ?? {})).some(work => work.id === round.dispatchId || work.dispatchId === round.dispatchId && work.protocol)) state = 'unconfirmed'
  for (const sender of room.members ?? []) {
    const book = 'pair-' + [sender, round.ownerId].sort().join('-')
    if ((rt.ledger?.records(book) ?? []).some(entry => entry.id === round.dispatchId)) state = 'unconfirmed'
  }
  for (const id of sessions) {
    try {
      const agent = await rt.resolveAgent(id)
      if ([...(agent.inbox?.nextTurn ?? []), ...(agent.inbox?.nextStep ?? [])].some(message => matches(message.source)) || matches(rt.live?.get(id)?.info)) state = 'received'
      for await (const event of rt.eventsBackwards(id, AbortSignal.timeout(5000))) {
        if (event.type === 'user/message' && matches(event.data?.source)) { state = 'received'; break }
      }
    } catch { if (state !== 'received') state = 'unconfirmed' }
  }
  if (bindings.some(binding => binding.phase !== 'ready' || binding.transition)) state = 'unconfirmed'
  const facts = { kind: 'undelivered_dispatch', taskId: card.id, version: args.version, node: args.node, round: args.round,
    ownerId: round.ownerId, deliveryId: delivery.id, deliveryState: state, checkedSessions: sessions,
    inspection: digest({ ...before, state }) }
  return { facts, before, requestFacts, assertCurrent(current) {
    const fresh = target(current, args)
    if (!fresh || !isDeepStrictEqual(before, { round: fresh.round, delivery: fresh.delivery, revision: current.lifecycle.revision,
      requests: requests(rt, room, current, args, fresh.delivery), sessions })) throw taskInputError('The original dispatch changed after inspection. Inspect it again.')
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
  if (args.action !== 'resume' || args.ownerId !== facts.ownerId || args.inspection !== facts.inspection || facts.deliveryState !== 'not_sent')
    throw taskInputError('Resume the same owner only after inspection confirms the original dispatch was not sent.')
  if (typeof args.reason !== 'string' || !args.reason.trim()) throw taskInputError('Record the recovery reason.')
  const found = target(card, args), adopted = new Set()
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
  found.delivery.state = 'pending'
  delete found.delivery.error
  ;(found.delivery.recoveries ??= []).push({ at: Date.now(), by: actor, reason: args.reason, inspection: args.inspection, state: 'confirmed_not_sent' })
  return args.round
}
