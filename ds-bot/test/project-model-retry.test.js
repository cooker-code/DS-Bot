import assert from 'node:assert/strict'
import { test } from 'node:test'
import { installModelFailureRecovery, isTransientModelFailure, MODEL_RECOVERY_DELAYS_MS } from '../src/host/project-model-retry.js'
import { currentFormalProjectResultId } from '../src/host/project-result-state.js'
import { startedContinuationFixture } from './project-continuation-fixture.js'

function fixture(t, shared) {
  const f = shared ?? startedContinuationFixture(), { card, room, rt } = f
  room.id = 'room'; room.admin = 'admin'; room.projectAssistantId = 'assistant'; room.members = ['admin', 'assistant', 'dev']
  room.taskManagementEnabled = true; room.projectCards = { task: card }
  let time = 1000, timerId = 0
  const timers = new Map(), disposers = [], sent = [], notices = []
  const agent = { status: 'idle', inbox: { nextTurn: [], nextStep: [] } }
  rt.state = { rooms: { room } }; rt.roomOf = id => id === room.id ? room : undefined
  rt.ctx = { effect: run => disposers.push(run()) }; rt.resolveAgent = async () => agent
  rt.load = async () => {}; rt.readOnly = () => undefined; rt.redactSecrets = text => text
  rt.warn = () => {}; rt.save = async ({ mutate }) => { const undo = mutate(); if (rt.failSave) { undo?.(); throw Error('disk unavailable') } }
  rt.taskLifecycleChanged = async () => {}
  rt.flushLifecycleOutbox = async () => {
    for (const d of Object.values(card.lifecycle.deliveries)) if (d.kind === 'continuation' && d.state === 'pending') { sent.push(d.id); d.state = 'sent' }
  }
  rt.requestIdentity = x => x.name; rt.admitRequest = async (id, send) => { if (notices.includes(id)) return { status: 'replay' }; await send(); notices.push(id); return { status: 'sent' } }
  rt.deliver = async () => {}; rt.taskCoordinationSession = async () => 'manager'
  const clock = { now: () => time, later(fn, delay) { timers.set(++timerId, { fn, at: time + delay }); return timerId }, cancel(id) { timers.delete(id) } }
  const start = () => installModelFailureRecovery(rt, clock)
  const fail = (reason = 'PI_AI_ERROR · Codex error: Our servers are currently overloaded. Please try again later.') => {
    const round = card.rounds[0], id = currentFormalProjectResultId(round)
    round.planNode.block = { at: time, cause: 'failure', by: 'system', reason }
    const issue = { id: 'failure-' + time, state: 'waiting', kind: 'execution_interrupted', round: 1, evidence: 'dispatch',
      openedBy: 'system', openedAt: time, reason }
    card.lifecycle.issues = card.lifecycle.issues.filter(i => i.state === 'resolved'); card.lifecycle.issues.push(issue)
    card.lifecycle.formalResults[id] = { id, dispatchId: 'dispatch', createdAt: time, state: 'settled',
      text: 'Execution interrupted; the task assistant must coordinate recovery. ' + reason, issueIds: [issue.id] }
  }
  const close = async () => { await Promise.all(disposers.splice(0).map(dispose => dispose())) }
  t.after(close)
  return { ...f, agent, timers, sent, notices, start, fail, close, setTime: value => { time = value },
    now: () => time, run: () => rt.runModelFailureRecovery() }
}

test('only transient model failures are classified for automatic recovery', () => {
  for (const reason of ['Our servers are currently overloaded.', 'HTTP 429 Too many requests', 'TIMEOUT', 'transport ECONNRESET'])
    assert.equal(isTransientModelFailure({ by: 'system', cause: 'failure', reason }, { code: 'PI_AI_ERROR', message: reason }), true, reason)
  for (const reason of ['AUTH invalid api key; overloaded', 'quota exceeded', 'permission denied', 'unknown model error', 'Context window exceeded',
    'HTTP 429 insufficient credits', 'insufficient funds; timeout', 'rate limit: credit balance exhausted', 'HTTP 429 usage limit', 'HTTP 429 spend cap'])
    assert.equal(isTransientModelFailure({ by: 'system', cause: 'failure', reason }, { code: 'PI_AI_ERROR', message: reason }), false, reason)
  assert.equal(isTransientModelFailure({ by: 'dev', cause: 'reported', reason: 'overloaded' }), false)
  assert.equal(isTransientModelFailure({ by: 'system', cause: 'restart', reason: 'overloaded' }), false)
  assert.equal(isTransientModelFailure({ by: 'system', cause: 'failure', reason: 'timeout' }, { code: 'UNKNOWN_TOOL_ERROR' }), false)
  assert.equal(isTransientModelFailure({ by: 'system', cause: 'failure', reason: 'overloaded' }, { code: 'LOCAL_AGENT_ERROR', status: 403 }), false)
})

test('three durable same-round recoveries wait exactly 1, 2 and 5 minutes, then notify once', async t => {
  const f = fixture(t); f.fail(); f.start()
  const original = structuredClone(f.card.rounds[0].startReceipt)
  for (let i = 0; i < 3; i++) {
    await f.run()
    const due = f.card.rounds[0].modelRecovery.pending.dueAt
    assert.equal(due, f.now() + MODEL_RECOVERY_DELAYS_MS[i])
    f.setTime(due - 1); await f.run(); assert.equal(f.sent.length, i)
    f.setTime(due); await Promise.all([f.run(), f.run()])
    assert.equal(f.sent.length, i + 1)
    assert.equal(f.card.rounds.length, 1)
    assert.deepEqual(f.card.rounds[0].startReceipt, original)
    assert.equal(f.card.rounds[0].modelRecovery.attempts.length, i + 1)
    f.setTime(due + 1); f.fail()
  }
  await f.run(); await f.run()
  assert.equal(f.sent.length, 3)
  assert.equal(new Set(f.sent).size, 3, 'unchanged checkpoint must not reuse a delivery')
  assert.equal(f.card.rounds[0].modelRecovery.state, 'exhausted')
  assert.equal(f.notices.length, 1)
  assert.equal(f.timers.size, 0)
})

test('restart retains the persisted deadline and automatic attempt count', async t => {
  const f = fixture(t); f.fail(); f.start(); await f.run()
  const due = f.card.rounds[0].modelRecovery.pending.dueAt
  await f.close()
  const restored = fixture(t, { ...f, card: structuredClone(f.card) })
  restored.setTime(due - 1); restored.start(); await restored.run()
  assert.equal(restored.card.rounds[0].modelRecovery.pending.dueAt, due)
  assert.equal(restored.sent.length, 0)
  restored.setTime(due); await restored.run()
  assert.equal(restored.sent.length, 1)
  assert.equal(restored.card.rounds[0].modelRecovery.attempts.length, 1)
})

test('stopped or superseded work and non-transient failures never wake', async t => {
  for (const change of [
    f => { f.card.lifecycle.terminal = { kind: 'stopped' } },
    f => { f.card.rounds[0].planNode.supersededBy = 2 },
    f => { f.card.plans[0].version = 3 },
    f => { f.card.rounds[0].planNode.block.reason = 'AUTH missing credential' },
  ]) {
    const f = fixture(t); f.fail(); f.start(); await f.run(); change(f)
    f.setTime(1_000_000); await f.run(); assert.equal(f.sent.length, 0)
  }
})

test('busy, queued or child execution cannot consume an automatic attempt', async t => {
  for (const change of [
    f => { f.agent.status = 'running' },
    f => { f.agent.inbox.nextTurn.push({ source: { exchangeId: 'dispatch' } }) },
    f => { f.rt.hasSubagents = () => true },
  ]) {
    const f = fixture(t); f.fail(); f.start(); await f.run(); change(f)
    f.setTime(61_000); await f.run()
    assert.equal(f.sent.length, 0)
    assert.equal(f.card.rounds[0].modelRecovery.attempts.length, 0)
  }
})

test('a failed recovery save rolls back issues, delivery and retry budget', async t => {
  const f = fixture(t); f.fail(); f.start(); await f.run(); f.setTime(61_000)
  const before = structuredClone(f.card)
  f.rt.failSave = true; await f.run()
  assert.deepEqual(f.card, before)
  assert.equal(f.sent.length, 0)
  f.rt.failSave = false; await f.run()
  assert.equal(f.sent.length, 1)
})

test('an unreadable original execution pauses recovery and notifies without spending an attempt', async t => {
  const f = fixture(t); f.fail(); f.start(); await f.run(); f.setTime(61_000)
  f.rt.resolveAgent = async () => { throw Error('Session unavailable') }
  await f.run(); await f.run()
  assert.equal(f.card.rounds[0].modelRecovery.state, 'blocked')
  assert.equal(f.card.rounds[0].modelRecovery.attempts.length, 0)
  assert.equal(f.notices.length, 1)
  assert.equal(f.sent.length, 0)
})

test('provider retry-after can extend but never shorten the user recovery delays, and disposal clears timers', async t => {
  const f = fixture(t); f.fail()
  f.card.rounds[0].modelFailure = { blockAt: 1000, code: 'RATE_LIMIT', providerRetryAfterMs: 180_000 }
  f.start(); await f.run()
  assert.equal(f.card.rounds[0].modelRecovery.pending.dueAt, 181_000)
  await f.close()
  assert.equal(f.timers.size, 0)
  f.setTime(181_000); await f.run(); assert.equal(f.sent.length, 0)
})

test('failure metadata from an older block cannot authorize the current automatic recovery', async t => {
  const f = fixture(t); f.fail()
  f.card.rounds[0].modelFailure = { blockAt: 999, code: 'SERVER', message: 'overloaded' }
  f.start(); f.setTime(1_000_000); await f.run()
  assert.equal(f.sent.length, 0)
  assert.equal(f.card.rounds[0].modelRecovery, undefined)
})
