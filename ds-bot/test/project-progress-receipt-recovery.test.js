import assert from 'node:assert/strict'
import { test } from 'node:test'
import { install, registerLifecycleDispatch } from '../src/host/project-progress.js'

test('restart settles a pending execution delivery with its saved formal receipt before it can prepare or report again', async () => {
  const card = { id: 'task', lifecycle: { schemaVersion: 1 }, plans: [{ version: 1, nodes: [{ no: 1, stage: 'development', dependsOn: [] }] }],
    rounds: [{ ownerId: 'developer', dispatchId: 'dispatch', planNode: { version: 1, node: 1, inputs: [] },
      executionSession: 'execution-session', sentAt: 10,
      deliveryReceipt: { dispatchId: 'dispatch', sessionId: 'execution-session', receivedAt: 10, confirmedAt: 10, basis: 'session_flush' } }] }
  const delivery = registerLifecycleDispatch(card, { roomId: 'room', taskId: card.id, version: 1, node: 1, round: 1, ownerId: 'developer', managerSession: 'manager' })
  const room = { id: 'room', projectCards: { [card.id]: card } }
  let delivered = 0, reported = 0
  const rt = { state: { rooms: { room } }, roomOf: id => id === 'room' ? room : undefined,
    teamTools: [{ name: 'message_bot', async execute() { delivered++; throw new Error('must not prepare or deliver again') } }],
    botOf: id => id === 'developer' ? { id, name: 'Developer' } : undefined,
    ctx: { on() {} }, save: async ({ mutate }) => mutate(), warn() {},
    async reportTaskIssue() { reported++ },
  }
  install(rt)

  await rt.flushLifecycleOutbox('room', card.id)

  assert.equal(delivered, 0)
  assert.equal(reported, 0)
  assert.equal(delivery.state, 'sent')
  assert.equal(delivery.sentAt, 10)
  assert.equal(card.rounds[0].deliveryReceipt.sessionId, 'execution-session')
})
