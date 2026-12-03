import assert from 'node:assert/strict'
import { test } from 'node:test'
import { reconcileReceivedDispatch } from '../src/host/project-dispatch-receipt.js'

function fixture() {
  const args = { version: 1, node: 1, round: 1 }
  const round = { ownerId: 'dev', dispatchId: 'dispatch', planNode: { version: 1, node: 1 } }
  const delivery = { id: 'lifecycle:task:round:1:dispatch', kind: 'execution', round: 1, dispatchId: 'dispatch', state: 'uncertain' }
  const card = { id: 'task', rounds: [round], plans: [{ version: 1, nodes: [{ no: 1 }] }], taskSessions: {
    bind: { botId: 'dev', purpose: 'execution', workId: 'dispatch', sessionId: 'session', phase: 'ready' },
  }, lifecycle: { schemaVersion: 1, deliveries: { [delivery.id]: delivery } } }
  const facts = { kind: 'undelivered_dispatch', deliveryState: 'received', ownerId: 'dev', deliveryId: delivery.id,
    dispatchId: 'dispatch', receivedSessionId: 'session', workId: 'work', receiptEvidence: 'inbox',
    workDispatchId: 'dispatch', workTaskId: 'task', workOwnerId: 'dev', workSessionId: 'session' }
  return { args, card, facts }
}

test('reconciles a single received execution receipt without marking the round started', () => {
  const { args, card, facts } = fixture()
  let assertions = 0
  assert.equal(reconcileReceivedDispatch(card, args, { facts, assertCurrent() { assertions++ } }, 'assistant', 7), 1)
  assert.equal(assertions, 1)
  assert.equal(card.rounds[0].sentAt, 7)
  assert.equal(card.rounds[0].startedAt, undefined)
  assert.equal(card.rounds[0].executionSession, 'session')
  assert.equal(card.lifecycle.deliveries['lifecycle:task:round:1:dispatch'].state, 'sent')
  assert.deepEqual(card.rounds[0].deliveryReceipt, { dispatchId: 'dispatch', sessionId: 'session', receivedAt: 7,
    basis: 'reconciled_inbox', confirmedAt: 7 })
})

test('requires one exact ready binding and the matching protocol work facts', () => {
  const { args, card, facts } = fixture()
  delete card.taskSessions.bind
  assert.throws(() => reconcileReceivedDispatch(card, args, { facts }, 'assistant'), /one ready execution Session binding/)
  const next = fixture()
  next.facts.workSessionId = 'other'
  assert.throws(() => reconcileReceivedDispatch(next.card, next.args, { facts: next.facts }, 'assistant'), /not bound/)
})

test('replay preserves the one receipt and rejects a changed receipt', () => {
  const { args, card, facts } = fixture()
  reconcileReceivedDispatch(card, args, { facts }, 'assistant', 7)
  reconcileReceivedDispatch(card, args, { facts }, 'assistant', 9)
  assert.equal(card.lifecycle.deliveries['lifecycle:task:round:1:dispatch'].reconciliations.length, 1)
  const changed = { ...facts, receiptEvidence: 'history' }
  assert.throws(() => reconcileReceivedDispatch(card, args, { facts: changed }, 'assistant'), /already has a different/)
})
