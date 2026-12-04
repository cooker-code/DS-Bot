import assert from 'node:assert/strict'
import { test } from 'node:test'
import { install } from '../src/host/delivery.js'

function fixture({ failReceiptSave = false, changeRoundBeforeReceipt = false } = {}) {
  const round = { ownerId: 'developer', dispatchId: 'dispatch-1', planNode: { version: 1, node: 1 } }
  const room = { id: 'room', projectCards: { task: { rounds: [round] } } }
  const inbox = { nextStep: [], nextTurn: [] }
  const agent = {
    session: { id: 'execution-session' },
    inbox,
    followup(message) { inbox.nextTurn.push(message) },
  }
  let failures = failReceiptSave ? 1 : 0
  const rt = {
    ctx: {
      sessionController: { resolveAgent: async () => ({ agent }) },
      sessions: { flush: async () => {} },
    },
    state: {
      exchanges: [],
      works: { 'dispatch-1': { protocol: true } },
    },
    ledger: {
      importer() {},
      records() { return [] },
      append() {},
      written: async () => {},
    },
    groupOwners: new Map(),
    pastOwners: new Map(),
    botOf(id) { return { id, name: id } },
    roomOf(id) { return id === 'room' ? room : undefined },
    hideBotUnusedTools() {},
    ensureCapabilities: async () => {},
    async *eventsBackwards() {},
    async save({ mutate }) {
      if (changeRoundBeforeReceipt) {
        round.executionSession = 'another-session'
        changeRoundBeforeReceipt = false
      }
      const undo = mutate?.()
      if (failures) {
        failures--
        undo?.()
        throw new Error('required receipt save failed')
      }
    },
  }
  install(rt)
  const args = {
    roomId: 'room',
    taskId: 'task',
    cardRound: 1,
    dispatchInput: 'Implement the requested feature.',
    requirementVersion: 2,
    exchangeId: 'dispatch-1',
    fromId: 'assistant',
    toId: 'developer',
    sessionId: 'execution-session',
    role: 'request',
    text: 'Execute the saved assignment.',
  }
  return { rt, round, agent, args }
}

test('a formal delivery keeps its receipt uncertain until the required round save commits, then reconciles the same inbox message', async () => {
  const { rt, round, agent, args } = fixture({ failReceiptSave: true })
  await assert.rejects(rt.deliver(args), error => error.deliveryUncertain === true)
  assert.equal(agent.inbox.nextTurn.length, 1)
  assert.equal(round.deliveryReceipt, undefined)
  assert.equal(round.executionSession, undefined)
  assert.equal(round.sentAt, undefined)

  await rt.deliver(args)
  assert.equal(agent.inbox.nextTurn.length, 1)
  assert.deepEqual(round.deliveryReceipt && {
    dispatchId: round.deliveryReceipt.dispatchId,
    sessionId: round.deliveryReceipt.sessionId,
    basis: round.deliveryReceipt.basis,
  }, {
    dispatchId: 'dispatch-1',
    sessionId: 'execution-session',
    basis: 'session_flush',
  })
  assert.equal(typeof round.deliveryReceipt.receivedAt, 'number')
  assert.equal(typeof round.deliveryReceipt.confirmedAt, 'number')
  assert.equal(round.executionSession, 'execution-session')
  assert.equal(typeof round.sentAt, 'number')
})

test('a changed round cannot receive a stale formal-delivery receipt after its message enters a Session', async () => {
  const { rt, round, agent, args } = fixture({ changeRoundBeforeReceipt: true })
  await assert.rejects(rt.deliver(args), error => error.deliveryUncertain === true)
  assert.equal(agent.inbox.nextTurn.length, 1)
  assert.equal(round.executionSession, 'another-session')
  assert.equal(round.deliveryReceipt, undefined)
})

test('a persisted Session event can confirm its exact handoff without enqueuing again', async () => {
  const { rt, round, agent, args } = fixture({ failReceiptSave: true })
  await assert.rejects(rt.deliver(args), { deliveryUncertain: true })
  const { source } = agent.inbox.nextTurn.pop()
  rt.eventsBackwards = async function* () { yield { type: 'user/message', data: { source } } }
  await rt.deliver(args)
  assert.equal(round.deliveryReceipt.basis, 'session_history')
  assert.equal(agent.inbox.nextTurn.length, 0)
})

test('a message for another project with the same exchange ID cannot certify this delivery', async () => {
  const { rt, round, agent, args } = fixture({ failReceiptSave: true })
  await assert.rejects(rt.deliver(args), { deliveryUncertain: true })
  const original = agent.inbox.nextTurn[0]
  agent.inbox.nextTurn[0] = { ...original, source: { ...original.source, taskId: 'other-task' } }
  await assert.rejects(rt.deliver(args), { deliveryUncertain: true })
  assert.equal(round.deliveryReceipt, undefined)
  assert.equal(agent.inbox.nextTurn.length, 1)
})
