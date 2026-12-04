import assert from 'node:assert/strict'
import { test } from 'node:test'
import { currentFormalProjectResultId, install, stageFormalProjectResult } from '../src/host/project-progress.js'
import { installLifecycle } from '../src/host/work-lifecycle.js'

function card() {
  return { id: 'task', rounds: [{ ownerId: 'developer', dispatchId: 'dispatch-1', planNode: {} }], lifecycle: {
    schemaVersion: 1, formalResults: {}, deliveries: {}, stages: { overall: { state: 'in_progress' } }, issues: [],
  } }
}

test('a resumed original execution creates an independent formal result identity without changing its root receipt', () => {
  const value = card(), round = value.rounds[0]
  const root = stageFormalProjectResult(value, round, 'The original block.', 1)
  root.state = 'settled'; root.settledAt = 2
  round.planNode.continuations = [{ id: 'continuation:recover-1', resumedAt: 3 }]

  assert.equal(currentFormalProjectResultId(round), 'formal-result:dispatch-1:continuation:continuation:recover-1')
  const continuation = stageFormalProjectResult(value, round, 'The recovered submit.', 4)
  assert.equal(root.text, 'The original block.')
  assert.equal(root.state, 'settled')
  assert.deepEqual(continuation, {
    id: 'formal-result:dispatch-1:continuation:continuation:recover-1', coordinationVersion: 1,
    dispatchId: 'dispatch-1', text: 'The recovered submit.', state: 'pending', createdAt: 4,
    continuationDeliveryId: 'continuation:recover-1', continuationOf: 'formal-result:dispatch-1',
  })
})

test('settling a continuation notifies its coordinator without closing the immutable root protocol work', async () => {
  const value = card(), round = value.rounds[0]
  const root = stageFormalProjectResult(value, round, 'The original block.', 1)
  root.state = 'settled'; root.coordinationVersion = 0
  round.planNode.continuations = [{ id: 'continuation:recover-1' }]
  const continuation = stageFormalProjectResult(value, round, 'The recovered submit.', 2)
  const room = { id: 'room', projectCards: { task: value } }
  const settled = [], coordination = []
  const rt = { state: { rooms: { room } }, roomOf: id => id === 'room' ? room : undefined, teamTools: [], ctx: { on() {} },
    save: async ({ mutate } = {}) => mutate?.(), completeFormalProjectWork: async () => assert.fail('A continuation must not close the root work'),
    enqueueFormalCoordination: async (...args) => coordination.push(args), warn() {}, reportTaskIssue: async () => {} }
  install(rt)
  rt.enqueueFormalCoordination = async (...args) => coordination.push(args)
  await rt.flushLifecycleOutbox('room', 'task')
  settled.push(value.lifecycle.formalResults[continuation.id])
  assert.equal(settled[0].state, 'settled')
  assert.equal(settled[0].settledAt !== undefined, true)
  assert.deepEqual(coordination, [['room', 'task', continuation.id]])
})

test('a cancelled root still suppresses a continuation, while a current bound reminder can replay after a closed root', () => {
  const records = () => ({ dispatch: { protocol: true } })
  const rt = { state: { rooms: {}, works: {} }, ctx: { on() {}, effect() {} }, isTaskContinuationDelivery: args => args.protocolDeliveryId === 'current-p08' }
  installLifecycle(rt, { records, receipt: id => id === 'dispatch' ? { status: 'cancelled' } : undefined,
    serial: (_id, fn) => fn(), destination: () => 'session', send: async () => {} })
  assert.equal(rt.protocolSkipReplay({ exchangeId: 'dispatch', protocolDeliveryId: 'current-p08', taskId: 'task', roomId: 'room', toId: 'developer', sessionId: 'session' }), true)

  const replay = { state: { rooms: {}, works: {} }, ctx: { on() {}, effect() {} }, isTaskContinuationDelivery: args => args.protocolDeliveryId === 'current-p08' }
  installLifecycle(replay, { records, receipt: id => id === 'dispatch' ? { status: 'settled' } : undefined,
    serial: (_id, fn) => fn(), destination: () => 'session', send: async () => {} })
  assert.equal(replay.protocolSkipReplay({ exchangeId: 'dispatch', protocolDeliveryId: 'current-p08', taskId: 'task', roomId: 'room', toId: 'developer', sessionId: 'session' }), false)
})
