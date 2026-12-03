import assert from 'node:assert/strict'
import { test } from 'node:test'
import { activeLifecycleDelivery, install, lifecycleDeliveryId, missingFormalResult, recordFormalTurnEnd, registerLifecycleDispatch, stageFormalProjectResult } from '../src/host/project-progress.js'
import { recordLifecycleIssue } from '../src/host/project-lifecycle-actions.js'

function card() {
  const nodes = [1, 2, 3].map(no => ({ no, title: 'Step ' + no, dependsOn: [], stage: 'development', deliveryKind: 'document', ownerId: 'developer' }))
  return { id: 'task', lifecycle: { schemaVersion: 1 }, plans: [{ version: 2, nodes }],
    rounds: [{ dispatchId: 'dispatch-1', ownerId: 'developer', planNode: { version: 2, node: 3, inputs: [] } }] }
}

test('formal dispatch persists one delivery obligation for the round and never creates a second one on recovery', () => {
  const value = card()
  const input = { roomId: 'room', taskId: 'task', version: 2, node: 3, round: 1, ownerId: 'developer', managerSession: 'assistant-session' }
  const first = registerLifecycleDispatch(value, input, 100)
  const again = registerLifecycleDispatch(value, input, 200)
  assert.equal(first, again)
  assert.equal(first.id, lifecycleDeliveryId({ taskId: 'task', round: 1, dispatchId: 'dispatch-1' }))
  assert.equal(first.state, 'pending')
  assert.equal(Object.keys(value.lifecycle.deliveries).length, 1)
  assert.equal(activeLifecycleDelivery(value, first), true)
})

test('a stale, stopped, blocked, or submitted round cannot be replayed as a lifecycle delivery', () => {
  const value = card()
  const delivery = registerLifecycleDispatch(value, { roomId: 'room', taskId: 'task', version: 2, node: 3, round: 1, ownerId: 'developer', managerSession: 'assistant-session' })
  value.rounds[0].planNode.block = { at: 1 }
  assert.equal(activeLifecycleDelivery(value, delivery), false)
  delete value.rounds[0].planNode.block
  value.rounds[0].result = 'submitted'
  assert.equal(activeLifecycleDelivery(value, delivery), false)
  delete value.rounds[0].result
  value.lifecycle.terminal = { kind: 'stopped', at: 2 }
  assert.equal(activeLifecycleDelivery(value, delivery), false)
})

test('a round replaced by a newer plan cannot be replayed, even when its old delivery remains pending', () => {
  const value = card()
  const delivery = registerLifecycleDispatch(value, { roomId: 'room', taskId: 'task', version: 2, node: 3, round: 1, ownerId: 'developer', managerSession: 'assistant-session' })
  value.plans.push({ version: 3, nodes: structuredClone(value.plans[0].nodes) })
  assert.equal(activeLifecycleDelivery(value, delivery), false)
})

test('a formal turn gets exactly one P08 reminder then a single assistant issue, while durable outcomes suppress both', () => {
  const value = card(), round = value.rounds[0]
  assert.equal(missingFormalResult(round), true)
  assert.equal(recordFormalTurnEnd(value, round, 10).action, 'prompt')
  assert.equal(round.planNode.p08.promptedAt, 10)
  assert.equal(recordFormalTurnEnd(value, round, 20).action, 'issue')
  assert.equal(recordFormalTurnEnd(value, round, 30).action, 'none')
  round.result = 'formal receipt'
  assert.equal(recordFormalTurnEnd(value, round, 40).action, 'none')
})

test('each current continuation owns its P08 reminder identity', () => {
  const value = card(), round = value.rounds[0]
  round.planNode.continuations = [{ id: 'continue-1' }]
  assert.equal(recordFormalTurnEnd(value, round, 10).action, 'prompt')
  assert.deepEqual(round.planNode.p08, { promptedAt: 10, continuationId: 'continue-1' })
  assert.equal(recordFormalTurnEnd(value, round, 20).action, 'issue')
  round.planNode.continuations.push({ id: 'continue-2' })
  assert.equal(recordFormalTurnEnd(value, round, 30).action, 'prompt')
  assert.deepEqual(round.planNode.p08, { promptedAt: 30, continuationId: 'continue-2' })
})

test('preparing a lifecycle execution does not mark it started; only the awaited recipient pre-step can do that', async () => {
  const value = { id: 'task', lifecycle: { schemaVersion: 1 }, plans: [{ version: 1, nodes: [{ no: 1, dependsOn: [], title: 'Write', stage: 'development', deliveryKind: 'document', ownerId: 'developer' }] }],
    rounds: [{ dispatchId: 'dispatch', ownerId: 'developer', planNode: { version: 1, node: 1, inputs: [] } }] }
  registerLifecycleDispatch(value, { roomId: 'room', taskId: 'task', version: 1, node: 1, round: 1, ownerId: 'developer', managerSession: 'manager' })
  const events = {}, room = { id: 'room', admin: 'manager', members: ['manager', 'developer'], projectCards: { task: value } }
  const rt = { state: { rooms: { room } }, roomOf: id => id === 'room' ? room : undefined, teamTools: [],
    ctx: { on: (name, listener) => { events[name] = listener } }, selfOf: id => id === 'developer-session' ? 'developer' : 'manager',
    resolveAgent: async id => ({ session: { id } }), save: async ({ mutate }) => mutate(), warn: () => {} }
  install(rt)
  await rt.prepareLifecycleExecution({ roomId: 'room', taskId: 'task', round: 1, sessionId: 'developer-session', start: false })
  assert.equal(value.rounds[0].startedAt, undefined)
  assert.equal(Object.values(value.lifecycle.deliveries)[0].attempt.state, 'prepared')
  await rt.prepareLifecycleExecution({ roomId: 'room', taskId: 'task', round: 1, sessionId: 'developer-session', start: true })
  assert.equal(typeof value.rounds[0].startedAt, 'number')
  assert.equal(value.rounds[0].executionSession, 'developer-session')
  assert.equal(typeof events['agent/pre-step'], 'function')
})

test('the first execution session owns lifecycle start and repeats from it are idempotent', async () => {
  const value = card()
  registerLifecycleDispatch(value, { roomId: 'room', taskId: 'task', version: 2, node: 3, round: 1, ownerId: 'developer', managerSession: 'manager' })
  const room = { id: 'room', members: ['manager', 'developer'], projectCards: { task: value } }
  const rt = { state: { rooms: { room } }, roomOf: () => room, teamTools: [], ctx: { on() {} },
    save: async ({ mutate }) => mutate(), warn() {} }
  install(rt)
  await rt.prepareLifecycleExecution({ roomId: 'room', taskId: 'task', round: 1, sessionId: 'first', start: true })
  const startedAt = value.rounds[0].startedAt
  await rt.prepareLifecycleExecution({ roomId: 'room', taskId: 'task', round: 1, sessionId: 'first', start: true })
  assert.equal(value.rounds[0].startedAt, startedAt)
  assert.equal(value.rounds[0].executionSession, 'first')
  assert.equal(value.rounds[0].planNode.session, 'first')
  await assert.rejects(rt.prepareLifecycleExecution({ roomId: 'room', taskId: 'task', round: 1, sessionId: 'second', start: true }), /different execution session/)
  assert.equal(value.rounds[0].executionSession, 'first')
  assert.equal(value.rounds[0].planNode.session, 'first')
})

function executionStep(dispatchId = 'dispatch-1') {
  return () => ({ kind: 'accept', messages: [{ role: 'user', source: {
    kind: 'bot', roomId: 'room', taskId: 'task', exchangeId: dispatchId,
  } }] })
}

function executionRuntime(value, { beforeSave } = {}) {
  const events = {}, room = { id: 'room', members: ['manager', 'developer'], projectCards: { task: value } }
  const rt = { state: { rooms: { room } }, roomOf: () => room, teamTools: [], live: new Map(),
    ctx: { on: (name, listener) => { events[name] = listener } }, selfOf: () => 'developer', load: async () => {},
    save: async options => { beforeSave?.(); return options.mutate() }, warn() {} }
  install(rt)
  return { events, rt }
}

test('a superseded formal dispatch is rejected before its stale message can start a model turn', async () => {
  const value = card()
  registerLifecycleDispatch(value, { roomId: 'room', taskId: 'task', version: 2, node: 3, round: 1, ownerId: 'developer', managerSession: 'manager' })
  value.rounds[0].planNode.supersededBy = 2
  const { events } = executionRuntime(value)
  const result = await events['agent/pre-step']({ agent: { id: 'old-session' }, signal: AbortSignal.timeout(1000) }, executionStep())
  assert.deepEqual(result, { kind: 'reject' })
  assert.equal(value.rounds[0].startedAt, undefined)
})

test('legacy cards and a later lifecycle notification do not have their turns rejected as stale execution', async () => {
  const legacy = { id: 'task', rounds: [{ dispatchId: 'dispatch-1', ownerId: 'developer' }] }
  const legacyRuntime = executionRuntime(legacy)
  const legacyStep = await legacyRuntime.events['agent/pre-step']({ agent: { id: 'old-session' }, signal: AbortSignal.timeout(1000) }, executionStep())
  assert.equal(legacyStep.kind, 'accept')

  const value = card()
  const delivery = registerLifecycleDispatch(value, { roomId: 'room', taskId: 'task', version: 2, node: 3, round: 1, ownerId: 'developer', managerSession: 'manager' })
  value.rounds[0].result = 'submitted'
  const { events } = executionRuntime(value)
  const laterNotice = () => ({ kind: 'accept', messages: [{ role: 'user', source: {
    kind: 'bot', roomId: 'room', taskId: 'task', exchangeId: 'dispatch-1', protocolDeliveryId: 'p08:' + delivery.id,
  } }] })
  const notificationStep = await events['agent/pre-step']({ agent: { id: 'old-session' }, signal: AbortSignal.timeout(1000) }, laterNotice)
  assert.equal(notificationStep.kind, 'accept')
})

test('a current ordinary input is not confused with a stale handoff in prompt history', async () => {
  const value = card()
  registerLifecycleDispatch(value, { roomId: 'room', taskId: 'task', version: 2, node: 3, round: 1, ownerId: 'developer', managerSession: 'manager' })
  value.rounds[0].planNode.supersededBy = 2
  const { events } = executionRuntime(value)
  const result = await events['agent/pre-step']({ agent: { id: 'old-session' }, signal: AbortSignal.timeout(1000) }, () => ({ kind: 'accept', messages: [
    { role: 'user', source: { kind: 'bot', roomId: 'room', taskId: 'task', exchangeId: 'dispatch-1' } },
    { role: 'user', source: { kind: 'user' } },
  ] }))
  assert.equal(result.kind, 'accept')
})

test('two competing formal pre-steps create one durable start receipt and reject the other session', async () => {
  const value = card()
  registerLifecycleDispatch(value, { roomId: 'room', taskId: 'task', version: 2, node: 3, round: 1, ownerId: 'developer', managerSession: 'manager' })
  const { events } = executionRuntime(value)
  const [first, second] = await Promise.all([
    events['agent/pre-step']({ agent: { id: 'first' }, signal: AbortSignal.timeout(1000) }, executionStep()),
    events['agent/pre-step']({ agent: { id: 'second' }, signal: AbortSignal.timeout(1000) }, executionStep()),
  ])
  assert.equal([first, second].filter(result => result.kind === 'accept').length, 1)
  assert.equal([first, second].filter(result => result.kind === 'reject').length, 1)
  assert.equal(value.rounds[0].executionSession, 'first')
  assert.equal(value.rounds[0].planNode.session, 'first')
  assert.equal(typeof value.rounds[0].startedAt, 'number')
})

test('a replacement that wins while a formal pre-step is preparing rejects the stale input', async () => {
  const value = card()
  registerLifecycleDispatch(value, { roomId: 'room', taskId: 'task', version: 2, node: 3, round: 1, ownerId: 'developer', managerSession: 'manager' })
  const { events } = executionRuntime(value, { beforeSave: () => { value.rounds[0].planNode.supersededBy = 2 } })
  const result = await events['agent/pre-step']({ agent: { id: 'first' }, signal: AbortSignal.timeout(1000) }, executionStep())
  assert.deepEqual(result, { kind: 'reject' })
  assert.equal(value.rounds[0].startedAt, undefined)
})

test('a saved execution binding keeps a pre-start round for its bound session and permits its switched successor', async () => {
  const value = card()
  registerLifecycleDispatch(value, { roomId: 'room', taskId: 'task', version: 2, node: 3, round: 1, ownerId: 'developer', managerSession: 'manager' })
  value.rounds[0].sessionBindingId = 'binding'
  value.taskSessions = { binding: { id: 'binding', botId: 'developer', purpose: 'execution', workId: 'dispatch-1', phase: 'ready', sessionId: 'bound' } }
  const { events } = executionRuntime(value)
  const rejected = await events['agent/pre-step']({ agent: { id: 'other' }, signal: AbortSignal.timeout(1000) }, executionStep('dispatch-1'))
  assert.deepEqual(rejected, { kind: 'reject' })
  const accepted = await events['agent/pre-step']({ agent: { id: 'bound' }, signal: AbortSignal.timeout(1000) }, executionStep('dispatch-1'))
  assert.equal(accepted.kind, 'accept')
  value.taskSessions.binding.sessionId = 'successor'
  value.rounds[0].executionSession = 'successor'
  value.rounds[0].planNode.session = 'successor'
  const switched = await events['agent/pre-step']({ agent: { id: 'successor' }, signal: AbortSignal.timeout(1000) }, executionStep('dispatch-1'))
  assert.equal(switched.kind, 'accept')
})

test('only the latest continuation can enter an already-started blocked recovery round, without a second start', async () => {
  const value = card()
  const delivery = registerLifecycleDispatch(value, { roomId: 'room', taskId: 'task', version: 2, node: 3, round: 1, ownerId: 'developer', managerSession: 'manager' })
  value.rounds[0].startedAt = 1
  value.rounds[0].executionSession = 'original-session'
  value.rounds[0].planNode.session = 'original-session'
  value.rounds[0].sessionBindingId = 'binding'
  value.taskSessions = { binding: { id: 'binding', botId: 'developer', purpose: 'execution', workId: 'dispatch-1', phase: 'ready', sessionId: 'original-session' } }
  value.rounds[0].planNode.continuations = [{ id: 'continuation-1' }]
  value.lifecycle.deliveries['continuation-1'] = { id: 'continuation-1', kind: 'continuation', state: 'pending',
    taskId: 'task', round: 1, dispatchId: 'dispatch-1', ownerId: 'developer', sessionId: 'original-session' }
  value.lifecycle.deliveries['dispatch-1:p08:continuation-1'] = { id: 'dispatch-1:p08:continuation-1', kind: 'p08', state: 'pending',
    taskId: 'task', round: 1, dispatchId: 'dispatch-1', ownerId: 'developer', sessionId: 'original-session', continuationId: 'continuation-1' }
  const { events } = executionRuntime(value)
  const continuation = () => ({ kind: 'accept', messages: [{ role: 'user', source: {
    kind: 'bot', roomId: 'room', taskId: 'task', exchangeId: 'dispatch-1', protocolDeliveryId: 'continuation-1',
  } }] })
  const accepted = await events['agent/pre-step']({ agent: { id: 'original-session' }, signal: AbortSignal.timeout(1000) }, continuation)
  assert.equal(accepted.kind, 'accept')
  assert.equal(value.rounds[0].startedAt, 1)
  const reminder = () => ({ kind: 'accept', messages: [{ role: 'user', source: {
    kind: 'bot', roomId: 'room', taskId: 'task', exchangeId: 'dispatch-1', protocolDeliveryId: 'dispatch-1:p08:continuation-1',
  } }] })
  assert.equal((await events['agent/pre-step']({ agent: { id: 'original-session' }, signal: AbortSignal.timeout(1000) }, reminder)).kind, 'accept')
  const oldContinuation = () => ({ kind: 'accept', messages: [{ role: 'user', source: {
    kind: 'bot', roomId: 'room', taskId: 'task', exchangeId: 'dispatch-1', protocolDeliveryId: 'continuation-old',
  } }] })
  assert.deepEqual(await events['agent/pre-step']({ agent: { id: 'original-session' }, signal: AbortSignal.timeout(1000) }, oldContinuation), { kind: 'reject' })
  const oldReminder = () => ({ kind: 'accept', messages: [{ role: 'user', source: {
    kind: 'bot', roomId: 'room', taskId: 'task', exchangeId: 'dispatch-1', protocolDeliveryId: 'dispatch-1:p08:old',
  } }] })
  assert.deepEqual(await events['agent/pre-step']({ agent: { id: 'original-session' }, signal: AbortSignal.timeout(1000) }, oldReminder), { kind: 'reject' })
  const stale = await events['agent/pre-step']({ agent: { id: 'original-session' }, signal: AbortSignal.timeout(1000) }, executionStep())
  assert.deepEqual(stale, { kind: 'reject' })
  assert.equal(delivery.state, 'pending')
})

test('only the reminder recorded for the current continuation has closed-work replay authority', () => {
  const value = card()
  value.rounds[0].startedAt = 1
  value.rounds[0].executionSession = 'original-session'
  value.rounds[0].planNode.session = 'original-session'
  value.rounds[0].sessionBindingId = 'binding'
  value.taskSessions = { binding: { id: 'binding', botId: 'developer', purpose: 'execution', workId: 'dispatch-1', phase: 'ready', sessionId: 'original-session' } }
  value.rounds[0].planNode.continuations = [{ id: 'continuation-1' }]
  value.lifecycle.deliveries = {
    'continuation-1': { id: 'continuation-1', kind: 'continuation', state: 'sent', taskId: 'task', round: 1, dispatchId: 'dispatch-1', ownerId: 'developer', sessionId: 'original-session' },
    'dispatch-1:p08:continuation-1': { id: 'dispatch-1:p08:continuation-1', kind: 'p08', state: 'pending', taskId: 'task', round: 1, dispatchId: 'dispatch-1', ownerId: 'developer', sessionId: 'original-session', continuationId: 'continuation-1' },
  }
  const { rt } = executionRuntime(value)
  const args = { roomId: 'room', taskId: 'task', exchangeId: 'dispatch-1', toId: 'developer', sessionId: 'original-session', protocolDeliveryId: 'dispatch-1:p08:continuation-1' }
  assert.equal(rt.isTaskContinuationDelivery(args), true)
  assert.equal(rt.isTaskContinuationDelivery({ ...args, sessionId: 'other' }), false)
  assert.equal(rt.isTaskContinuationDelivery({ ...args, protocolDeliveryId: 'old-p08' }), false)
})

test('submit persists one formal-result obligation before the root work is settled, so recovery can finish it after a restart', () => {
  const value = card(), round = value.rounds[0]
  round.result = 'fixed and checked'
  stageFormalProjectResult(value, round, round.result, 10)
  assert.throws(() => stageFormalProjectResult(value, round, 'different text', 20), /different saved outcome/)
  assert.deepEqual(value.lifecycle.formalResults, { 'formal-result:dispatch-1': {
    id: 'formal-result:dispatch-1', dispatchId: 'dispatch-1', text: 'fixed and checked', state: 'pending', createdAt: 10, coordinationVersion: 1,
  } })
})

test('a failed directory preparation persists proof for that exact unsent attempt with the original node identity', async () => {
  const value = card()
  value.lifecycle.issues = []
  value.lifecycle.revision = 0
  value.lifecycle.stages = { requirements: { state: 'pending' } }
  value.lifecycle.receipts = []
  value.rounds[0].workspace = { workDir: '/isolated-folder' }
  const delivery = registerLifecycleDispatch(value, { roomId: 'room', taskId: 'task', version: 2, node: 3, round: 1, ownerId: 'developer' })
  const room = { id: 'room', members: ['admin', 'assistant', 'developer'], admin: 'admin', projectAssistantId: 'assistant', projectCards: { task: value } }
  const ctx = { on() {}, get workingDirectory() { throw new Error('workingDirectory not injected') } }
  const rt = { ctx, state: { rooms: { room } }, roomOf: () => room, teamTools: [], save: async ({ mutate }) => mutate(), warn() {} }
  rt.reportTaskIssue = async (_room, _task, args) => recordLifecycleIssue(rt, room, value, args)
  install(rt)
  await assert.rejects(rt.prepareLifecycleExecution({ roomId: 'room', taskId: 'task', round: 1, sessionId: 'executor' }), /not injected/)
  assert.equal(delivery.attempt.state, 'not_sent')
  assert.equal(delivery.state, 'blocked', 'the outbox cannot retry while coordination is pending')
  assert.equal(delivery.attempt.dispatchId, 'dispatch-1')
  assert.equal(delivery.attempt.sessionId, 'executor')
  assert.equal(value.lifecycle.issues[0].itemId, '2:3')
  assert.equal(value.lifecycle.issues[0].stage, 'development')
  assert.equal(value.rounds[0].startedAt, undefined)
})

test('a restarted outbox settles a previously saved formal result exactly once', async () => {
  const value = card(), round = value.rounds[0]
  round.result = 'saved submit'
  stageFormalProjectResult(value, round, round.result, 1)
  const room = { id: 'room', projectCards: { task: value } }, closed = []
  const rt = { state: { rooms: { room } }, roomOf: () => room, teamTools: [], ctx: { on() {} },
    save: async ({ mutate }) => mutate(), completeFormalProjectWork: async (...args) => { closed.push(args) }, warn() {} }
  install(rt)
  await rt.flushLifecycleOutbox('room', 'task')
  await rt.flushLifecycleOutbox('room', 'task')
  assert.deepEqual(closed, [['dispatch-1', 'saved submit']])
  assert.equal(value.lifecycle.formalResults['formal-result:dispatch-1'].state, 'settled')
})
