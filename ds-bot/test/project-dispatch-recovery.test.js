import assert from 'node:assert/strict'
import { test } from 'node:test'
import { inspectUndeliveredDispatch, resumeUndeliveredDispatch } from '../src/host/project-dispatch-recovery.js'
import { lifecycleView, lifecycleTaskStatus, resolveLifecycleIssue } from '../src/host/project-lifecycle.js'
import { install as installRequests } from '../src/host/requests.js'
import { lifecycleSummary, recordLifecycleIssue } from '../src/host/project-lifecycle-actions.js'

function fixture() {
  const args = { action: 'resume', version: 1, node: 1, round: 1, ownerId: 'dev', reason: 'Verified repaired service and absent delivery' }
  const round = { ownerId: 'dev', dispatchId: 'dispatch', assignedAt: 1, planNode: { version: 1, node: 1, inputs: [] }, lifecycleBinding: { itemId: '1:1', stage: 'development', requirementsVersion: 2 } }
  const delivery = { id: 'lifecycle:task:round:1:dispatch', kind: 'execution', round: 1, dispatchId: 'dispatch', state: 'pending', attempt: { id: 'attempt', state: 'not_sent', dispatchId: 'dispatch', sessionId: 'execution' } }
  const card = { id: 'task', rounds: [round], plans: [{ version: 1, nodes: [{ no: 1, itemId: '1:1', stage: 'development', dependsOn: [] }] }],
    questions: [{ id: 'permission', itemIds: ['1:1'], nodes: [1], answer: { text: 'Authorize repair and load' } }], lifecycle: { schemaVersion: 1, revision: 1,
      requirements: { version: 2 }, stages: { requirements: { state: 'completed' } }, receipts: [], policy: { completionPolicy: { development: { required: true }, testing: { required: false }, integration: { required: false } } },
      issues: [{ id: 'issue-1', kind: 'worktree', round: 1, state: 'waiting', reason: 'service unavailable', waitingFor: 'Load repair; verify dispatch' }], deliveries: { [delivery.id]: delivery } } }
  const room = { id: 'room', members: ['assistant', 'dev'], admin: 'assistant', projectAssistantId: 'assistant', sessions: { dev: 'execution' }, projectCards: { task: card } }
  const rt = { state: { works: {}, requests: {}, rooms: { room } }, roomOf: () => room, botOf: () => ({ sessionId: 'private' }), live: new Map(),
    resolveAgent: async () => ({ inbox: { nextTurn: [], nextStep: [] } }), eventsBackwards: async function* () { yield* [] }, ledger: { records: () => [] },
    own: (object, key) => object[key], readOnly: () => undefined, save: async () => {}, warn() {} }
  installRequests(rt)
  const named = rt.requestIdentity({ caller: 'assistant', context: 'room:room', name: delivery.id, payload: { message: 'execute' } })
  const dispatch = rt.requestIdentity({ caller: 'assistant', context: 'project-dispatch:task', name: '1', payload: { owner: 'dev' } })
  for (const request of [named, dispatch]) rt.state.requests[request.key] = { fingerprint: request.print, outcome: 'uncertain', at: 2 }
  return { rt, room, card, args, named, dispatch }
}

test('legacy round-only issue adopts the exact saved node answer, while a different node remains rejected', () => {
  const { card } = fixture()
  assert.throws(() => resolveLifecycleIssue(card, { issueId: 'issue-1', questionIds: ['wrong'], decision: 'adopt' }, 'assistant'), /answered/)
  card.questions.push({ id: 'other', itemIds: ['1:2'], nodes: [2], answer: { text: 'Other work' } })
  assert.throws(() => resolveLifecycleIssue(card, { issueId: 'issue-1', questionIds: ['other'], decision: 'adopt' }, 'assistant'), /does not apply/)
  resolveLifecycleIssue(card, { issueId: 'issue-1', questionIds: ['permission'], decision: 'Authorized, still awaiting runtime check', waitingFor: 'Runtime check' }, 'assistant')
  assert.equal(card.lifecycle.issues[0].state, 'waiting')
  assert.deepEqual(card.lifecycle.issues[0].decisions[0].questionIds, ['permission'])
  const legacy = fixture().card
  legacy.questions = [{ id: 'legacy', nodes: [1], answer: { text: 'Node one only' } }]
  legacy.plans[0].nodes.push({ no: 2, itemId: '1:2', stage: 'development' })
  legacy.rounds.push({ planNode: { version: 1, node: 2 } })
  legacy.lifecycle.issues[0].round = 2
  assert.throws(() => resolveLifecycleIssue(legacy, { issueId: 'issue-1', questionIds: ['legacy'], decision: 'Wrong-node adoption' }, 'assistant'), /does not apply/)
})

test('an inspected absent dispatch restores both original identities once, retains audit and can roll back', async () => {
  const { rt, room, card, args, named, dispatch } = fixture()
  const observation = await inspectUndeliveredDispatch(rt, room, card, args)
  assert.equal(observation.facts.deliveryState, 'not_sent')
  const before = structuredClone(rt.state.requests)
  const draft = structuredClone(card)
  assert.equal(resumeUndeliveredDispatch(draft, { ...args, inspection: observation.facts.inspection, questionIds: ['permission'],
    issueResolutions: [{ issueId: 'issue-1', decision: 'Service verified; no original input found', resolutionEvidence: 'Verified runtime service and all saved receiving histories' }] }, 'assistant', observation), 1)
  const undo = observation.retryRequests()
  undo()
  assert.deepEqual(rt.state.requests, before)
  observation.retryRequests()
  let sends = 0
  const run = () => rt.admitRequest(named, () => rt.admitRequest(dispatch, async () => { sends++; return 'delivered' }))
  await Promise.all([run(), run()])
  assert.equal(sends, 1)
  assert.equal(rt.state.requests[named.key].recoveryHistory[0].outcome, 'uncertain')
  assert.equal(draft.rounds.length, 1)
  assert.equal(draft.rounds[0].startedAt, undefined)
})

for (const mode of ['inbox', 'history', 'unreadable', 'pending', 'stale', 'empty_legacy']) test('dispatch recovery refuses ' + mode + ' evidence without changing requests', async () => {
  const { rt, room, card, args } = fixture()
  if (mode === 'inbox') rt.resolveAgent = async () => ({ inbox: { nextTurn: [{ source: { exchangeId: 'dispatch' } }] } })
  if (mode === 'history') rt.eventsBackwards = async function* () { yield { type: 'user/message', data: { source: { exchangeId: 'dispatch' } } } }
  if (mode === 'unreadable') rt.eventsBackwards = async function* () { yield* []; throw new Error('history unavailable') }
  if (mode === 'empty_legacy') delete Object.values(card.lifecycle.deliveries)[0].attempt
  if (mode === 'pending') Object.values(rt.state.requests)[0].outcome = 'pending'
  const observation = await inspectUndeliveredDispatch(rt, room, card, args)
  if (mode === 'stale') card.lifecycle.revision++
  const before = structuredClone(rt.state.requests)
  assert.throws(() => resumeUndeliveredDispatch(structuredClone(card), { ...args, inspection: observation.facts.inspection }, 'assistant', observation))
  assert.deepEqual(rt.state.requests, before)
})

test('auxiliary repair is visible without fabricating formal start, and assigned stages wait for execution', () => {
  const { card, room, rt } = fixture()
  rt.state.works.help = { protocol: true, taskId: 'task', to: 'dev', ref: 'W25', state: 'open', at: 10 }
  const summary = lifecycleSummary(card, rt.state.works)
  assert.equal(summary.status, 'blocked')
  assert.equal(summary.recovery.workRef, 'W25')
  assert.equal(summary.recovery.functionStarted, false)
  const view = lifecycleView(card, { nodes: [{ ...card.plans[0].nodes[0], round: 1, planVersion: 1, status: 'assigned' }] })
  assert.equal(view.stages.development.state, 'pending')
  assert.equal(view.stages.development.waitingFor, 'execution_start')
  assert.equal(lifecycleTaskStatus(card, view), 'blocked')
  recordLifecycleIssue(rt, room, card, { kind: 'delivery', evidence: 'lifecycle:task:round:1:dispatch', reason: 'prepare failed' })
  assert.equal(card.lifecycle.issues.at(-1).itemId, '1:1')
  assert.equal(card.lifecycle.issues.at(-1).stage, 'development')
})

test('legacy unknown can be retired only with two original requests, a complete inspection and no work or recipient evidence', async () => {
  const { rt, room, card, args, dispatch } = fixture()
  const delivery = Object.values(card.lifecycle.deliveries)[0]
  delete delivery.attempt
  delivery.ownerId = 'dev'
  rt.protocolWorksView = () => []
  card.lifecycle.issues[0].openedBy = 'system'
  card.lifecycle.issues.push({ id: 'issue-2', kind: 'delivery', openedBy: 'system', evidence: delivery.id, state: 'waiting' })
  const inbox = []
  rt.resolveAgent = async () => ({ inbox: { nextTurn: inbox } })
  const inspect = () => inspectUndeliveredDispatch(rt, room, card, args)
  const initial = await inspect()
  assert.equal(initial.facts.deliveryState, 'unconfirmed')
  assert.equal(initial.facts.replacementEligible, true)
  inbox.push({ source: { exchangeId: 'dispatch' } })
  assert.equal((await inspect()).facts.replacementEligible, undefined)
  assert.throws(() => initial.assertCurrent(card), /changed/)
  inbox.length = 0
  rt.state.works.dispatch = { protocol: true, dispatchId: 'dispatch' }
  assert.equal((await inspect()).facts.replacementEligible, undefined)
  delete rt.state.works.dispatch
  rt.eventsBackwards = async function* () { yield* []; throw new Error('unreadable') }
  assert.equal((await inspect()).facts.replacementEligible, undefined)
  rt.eventsBackwards = async function* () { yield* [] }
  delete rt.state.requests[dispatch.key]
  assert.equal((await inspect()).facts.replacementEligible, undefined)
})

test('existing protocol work and matching recipient history confirm receipt without reopening requests or starting work', async () => {
  const { rt, room, card, args, named } = fixture()
  const delivery = Object.values(card.lifecycle.deliveries)[0]
  delete delivery.attempt
  card.taskSessions = { exec: { botId: 'dev', purpose: 'execution', workId: 'dispatch', phase: 'ready', sessionId: 'execution' } }
  rt.state.works.dispatch = { protocol: true, from: 'assistant', to: 'dev', taskId: 'task', dispatchId: 'dispatch',
    fromRoom: 'room', toSession: 'execution', state: 'open' }
  rt.eventsBackwards = async function* () { yield { type: 'user/message', data: { source: {
    kind: 'bot', role: 'request', roomId: 'room', taskId: 'task', exchangeId: 'dispatch', senderSessionId: 'assistant' } } } }
  const observation = await inspectUndeliveredDispatch(rt, room, card, args)
  assert.equal(observation.facts.receivedSessionId, 'execution')
  const draft = structuredClone(card)
  resumeUndeliveredDispatch(draft, { ...args, inspection: observation.facts.inspection, questionIds: ['permission'],
    issueResolutions: [{ issueId: 'issue-1', decision: 'Loaded repaired service and found original receipt', resolutionEvidence: 'Original recipient history' }] }, 'assistant', observation)
  assert.equal(draft.rounds.length, 1)
  assert.equal(draft.rounds[0].startedAt, undefined)
  assert.equal(draft.rounds[0].deliveryReceipt.dispatchId, 'dispatch')
  assert.equal(draft.lifecycle.deliveries[delivery.id].state, 'sent')
  assert.equal(rt.state.requests[named.key].outcome, 'uncertain')
})

test('a buffered receipt flushes and rechecks persisted history before the original round is reconciled', async () => {
  const { rt, room, card, args } = fixture()
  const delivery = Object.values(card.lifecycle.deliveries)[0]
  delete delivery.attempt
  card.taskSessions = { exec: { botId: 'dev', purpose: 'execution', workId: 'dispatch', phase: 'ready', sessionId: 'execution' } }
  rt.state.works.dispatch = { protocol: true, from: 'assistant', to: 'dev', taskId: 'task', dispatchId: 'dispatch',
    fromRoom: 'room', toSession: 'execution', state: 'open' }
  const source = { kind: 'bot', role: 'request', roomId: 'room', taskId: 'task', exchangeId: 'dispatch', senderSessionId: 'assistant' }
  let flushed = 0, persisted = false
  rt.resolveAgent = async () => ({ session: 'execution', inbox: { nextTurn: [{ source }] } })
  rt.eventsBackwards = async function* () { if (persisted) yield { type: 'user/message', data: { source } } }
  rt.ctx = { sessions: { flush: async () => { flushed++; persisted = true } } }
  const observation = await inspectUndeliveredDispatch(rt, room, card, args)
  assert.equal(observation.facts.receiptEvidence, 'inbox_or_active_turn')
  observation.confirmedReceipt = await observation.confirmBufferedReceipt()
  assert.equal(flushed, 1)
  assert.equal(observation.confirmedReceipt.receiptEvidence, 'session_history')
  const draft = structuredClone(card)
  resumeUndeliveredDispatch(draft, { ...args, inspection: observation.facts.inspection, questionIds: ['permission'],
    issueResolutions: [{ issueId: 'issue-1', decision: 'Persisted receipt confirmed', resolutionEvidence: 'Execution Session history after flush' }] }, 'assistant', observation)
  assert.equal(draft.rounds[0].deliveryReceipt.basis, 'reconciled_session_history')
  assert.equal(draft.rounds[0].startedAt, undefined)
})

test('a buffered receipt that does not enter persisted history keeps the round unreconciled', async () => {
  const { rt, room, card, args } = fixture()
  const delivery = Object.values(card.lifecycle.deliveries)[0]
  delete delivery.attempt
  card.taskSessions = { exec: { botId: 'dev', purpose: 'execution', workId: 'dispatch', phase: 'ready', sessionId: 'execution' } }
  rt.state.works.dispatch = { protocol: true, from: 'assistant', to: 'dev', taskId: 'task', dispatchId: 'dispatch', fromRoom: 'room', toSession: 'execution' }
  const source = { kind: 'bot', role: 'request', roomId: 'room', taskId: 'task', exchangeId: 'dispatch', senderSessionId: 'assistant' }
  rt.resolveAgent = async () => ({ session: 'execution', inbox: { nextTurn: [{ source }] } })
  rt.ctx = { sessions: { flush: async () => {} } }
  const observation = await inspectUndeliveredDispatch(rt, room, card, args)
  await assert.rejects(observation.confirmBufferedReceipt(), /not found in the persisted/)
  assert.equal(card.rounds[0].sentAt, undefined)
  assert.equal(delivery.state, 'pending')
})
