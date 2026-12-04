import assert from 'node:assert/strict'
import test from 'node:test'
import { advanceLifecycle, ensureLifecycle, publishRequirements } from '../src/host/project-lifecycle.js'
import { lifecyclePlanInputs, nodeViews, savePlan } from '../src/host/project-plan.js'

const room = { admin: 'manager', members: ['manager', 'developer', 'tester'] }
const policy = { development: { required: true }, testing: { required: false, reason: 'This fixture has no independent test.' }, integration: { required: false, reason: 'This fixture has no integration.' } }
const work = (title, extra = {}) => ({ title, ownerId: 'developer', stage: 'development', deliveryKind: 'document', instructions: 'Perform ' + title, deliverable: title + ' result', acceptance: title + ' is recorded', dependsOn: [], ...extra })

function lifecycleCard() {
  const card = { id: 'receipt-card', rounds: [] }
  ensureLifecycle(card, { create: true, now: 1 })
  publishRequirements(card, { expectedRevision: 0, requirementsVersion: 2, requirementsV2: 'v2', acceptanceCriteria: 'recorded', executionPlan: { version: 1, nodes: [] }, completionPolicy: policy }, 'manager', { now: 2 })
  return card
}
function acceptedDevelopment(card) {
  card.rounds.push({ dispatchId: 'dev-dispatch', ownerId: 'developer', submittedAt: 10, result: 'Source result',
    planNode: { version: 1, node: 1, inputs: [], acceptedAt: 11, artifact: 'source-artifact' },
    lifecycleBinding: { requirementsVersion: 2, planVersion: 1, stage: 'development', itemId: '1:1' } })
}
function acceptedTesting(card) {
  card.rounds.push({ dispatchId: 'test-dispatch', ownerId: 'tester', submittedAt: 11, result: 'Independent test passed',
    planNode: { version: 1, node: 2, inputs: [{ node: 1, round: 1 }], acceptedAt: 12, artifact: 'test-artifact' },
    lifecycleBinding: { requirementsVersion: 2, planVersion: 1, stage: 'testing', itemId: '1:2' } })
}
function persist(card, now) {
  const inputs = lifecyclePlanInputs(card)
  advanceLifecycle(card, { ...inputs, expectedRevision: card.lifecycle.revision, now })
  return inputs
}

test('A28 carries an accepted round through a separate immutable adoption receipt', () => {
  const card = lifecycleCard()
  savePlan(card, { version: 1, nodes: [work('development'), work('still pending', { ownerId: 'tester', stage: 'testing', independentReview: true, dependsOn: [1] })] }, room, 'manager')
  acceptedDevelopment(card)
  persist(card, 12)
  savePlan(card, { version: 2, reason: 'Keep the accepted development result while changing the remaining plan.', nodes: [
    { ...work('development'), itemId: '1:1' },
    work('still pending', { ownerId: 'tester', stage: 'testing', independentReview: true, dependsOn: [1] }),
  ] }, room, 'manager')
  const inputs = persist(card, 13)
  const source = card.lifecycle.receipts.find(receipt => receipt.receiptId === 'round:dev-dispatch')
  const adoption = card.lifecycle.receipts.find(receipt => receipt.receiptId === 'adoption:dev-dispatch:2:2:1:1')
  assert.deepEqual({ planVersion: source.planVersion, requirementsVersion: source.requirementsVersion, itemId: source.itemId }, { planVersion: 1, requirementsVersion: 2, itemId: '1:1' })
  assert.deepEqual({ planVersion: adoption.planVersion, requirementsVersion: adoption.requirementsVersion, itemId: adoption.itemId }, { planVersion: 2, requirementsVersion: 2, itemId: '1:1' })
  assert.equal(adoption.adoptedFrom.receiptId, source.receiptId)
  assert.equal(inputs.receipts.filter(receipt => receipt.receiptId === adoption.receiptId).length, 1)
  const count = card.lifecycle.receipts.length
  persist(card, 99)
  assert.equal(card.lifecycle.receipts.length, count, 'replay must not append another source or adoption receipt')
})

test('A08 cross-requirements reuse requires explicit adoption but permits the same independent test contract', () => {
  const card = lifecycleCard()
  savePlan(card, { version: 1, nodes: [work('development'), work('test', { ownerId: 'tester', stage: 'testing', independentReview: true, dependsOn: [1] })] }, room, 'manager')
  acceptedDevelopment(card)
  acceptedTesting(card)
  persist(card, 12)
  savePlan(card, { version: 2, requirementsVersion: 3, reason: 'The requirement changed; retain only the approved development artifact.', nodes: [
    { ...work('development'), itemId: '1:1', reuseRound: 1 },
    work('test', { ownerId: 'tester', stage: 'testing', independentReview: true, dependsOn: [1] }),
  ] }, room, 'manager')
  assert.equal(nodeViews(card, card.plans.at(-1))[1].round, undefined, 'old testing evidence must not occupy the new requirement node')
  publishRequirements(card, { expectedRevision: card.lifecycle.revision, requirementsVersion: 3, requirementsV2: 'v3', acceptanceCriteria: 'recorded', executionPlan: { version: 2, nodes: [] }, completionPolicy: policy }, 'manager', { now: 13 })
  persist(card, 14)
  const source = card.lifecycle.receipts.find(receipt => receipt.receiptId === 'round:dev-dispatch')
  const adoption = card.lifecycle.receipts.find(receipt => receipt.receiptId === 'adoption:dev-dispatch:3:2:1:1')
  assert.equal(source.planVersion, 1)
  assert.equal(source.requirementsVersion, 2)
  assert.equal(adoption.planVersion, 2)
  assert.equal(adoption.requirementsVersion, 3)
  assert.equal(nodeViews(card, card.plans.at(-1))[1].status, 'ready')
  savePlan(card, { version: 3, requirementsVersion: 4, reason: 'Explicitly retain the identical independent test of the same candidate.', nodes: [
    { ...work('development'), itemId: '1:1', reuseRound: 1 },
    { ...work('test', { ownerId: 'tester', stage: 'testing', independentReview: true, dependsOn: [1] }), itemId: '1:2', reuseRound: 2 },
  ] }, room, 'manager')
  assert.equal(nodeViews(card, card.plans.at(-1))[1].round, 2)
})

test('only an internal A08 retirement grant may remove a constrained old stage', () => {
  const card = lifecycleCard()
  savePlan(card, { version: 1, nodes: [work('development'), work('test', { ownerId: 'tester', stage: 'testing', independentReview: true, dependsOn: [1] })] }, room, 'manager')
  const revised = [{ ...work('development'), itemId: '1:1' }]
  assert.throws(() => savePlan(card, { version: 2, reason: 'A28 may not remove independent verification.', nodes: revised }, room, 'manager'), /preserve the existing constrained nodes/)
  savePlan(card, { version: 2, reason: 'A user-approved requirement change retired testing.', allowedRetiredStages: ['testing'], nodes: revised }, room, 'manager')
  assert.equal(card.plans.at(-1).nodes.length, 1)
})

test('receipt IDs are immutable while prior invalidation audit marks remain effective', () => {
  const card = lifecycleCard()
  const base = { receiptId: 'round:immutable', stage: 'development', itemId: 'item', round: 1, planVersion: 1, requirementsVersion: 2, artifact: 'artifact-a', effective: true, result: 'completed' }
  advanceLifecycle(card, { nodes: [], expectedRevision: 1, now: 10, receipts: [base] })
  card.lifecycle.receipts[0].supersededAt = 11
  advanceLifecycle(card, { nodes: [], expectedRevision: 2, now: 12, receipts: [base] })
  assert.equal(card.lifecycle.receipts[0].supersededAt, 11)
  assert.equal(card.lifecycle.receipts[0].at, 10)
  assert.throws(() => advanceLifecycle(card, { nodes: [], expectedRevision: 2, now: 13, receipts: [{ ...base, artifact: 'artifact-b' }] }), /cannot be reused with different facts/)
})
