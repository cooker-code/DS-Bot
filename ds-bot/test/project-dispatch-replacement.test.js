import assert from 'node:assert/strict'
import { test } from 'node:test'
import { replaceUnconfirmedDispatch } from '../src/host/project-dispatch-replacement.js'

function fixture() {
  const delivery = { id: 'lifecycle:task:round:1:old-dispatch', kind: 'execution', round: 1, dispatchId: 'old-dispatch', state: 'uncertain', ownerId: 'developer' }
  const round = { ownerId: 'developer', dispatchId: 'old-dispatch', assignedAt: 1, plan: 'Implement the original task',
    workspace: { root: '/worktrees/original' }, planNode: { version: 1, node: 1, inputs: ['original input'] },
    lifecycleBinding: { itemId: '1:1', stage: 'development', requirementsVersion: 2 } }
  const card = { id: 'task', rounds: [round], plans: [{ version: 1, nodes: [{ no: 1, itemId: '1:1', stage: 'development', dependsOn: [] }] }],
    lifecycle: { schemaVersion: 1, revision: 3, requirements: { version: 2 },
      stages: { requirements: { state: 'completed' }, development: { state: 'pending' }, testing: { state: 'pending' }, integration: { state: 'pending' }, overall: { state: 'pending' } },
      receipts: [], policy: { completionPolicy: { development: { required: true }, testing: { required: false, reason: 'not applicable' }, integration: { required: false, reason: 'not applicable' } } }, issues: [
      { id: 'worktree', openedBy: 'system', kind: 'worktree', round: 1, stage: 'development', itemId: '1:1', state: 'waiting', reason: 'preparation failed' },
      { id: 'delivery', openedBy: 'system', kind: 'delivery', evidence: delivery.id, state: 'waiting', reason: 'delivery unknown' },
      { id: 'unrelated', openedBy: 'system', kind: 'execution', round: 1, stage: 'development', itemId: '1:other', state: 'waiting', reason: 'separate business problem' },
    ], deliveries: { [delivery.id]: delivery } } }
  const facts = { kind: 'undelivered_dispatch', taskId: 'task', version: 1, node: 1, round: 1, ownerId: 'developer', dispatchId: 'old-dispatch', deliveryId: delivery.id, deliveryState: 'unconfirmed', replacementEligible: true, inspection: 'inspection' }
  let assertions = 0
  const observation = { facts, assertCurrent(current) { assertions++; assert.equal(current, card) } }
  const args = { action: 'resume', replaceUnconfirmed: true, version: 1, node: 1, round: 1, ownerId: 'developer', inspection: 'inspection',
    reason: 'No recipient evidence exists; replace the legacy dispatch once.', issueResolutions: [
      { issueId: 'worktree', decision: 'Repair installed and checked', resolutionEvidence: 'runtime check' },
      { issueId: 'delivery', decision: 'No receipt or work record exists', resolutionEvidence: 'inspection records' },
    ] }
  const assignment = (ownerId, plan) => ({ ownerId, plan, assignedAt: 2, dispatchId: 'new-dispatch', sessionRouting: 'task_binding' })
  return { card, args, observation, assignment, get assertions() { return assertions } }
}

test('replaces only the inspected legacy dispatch, keeps its audit, and reuses the same successor on retry', () => {
  const subject = fixture()
  assert.equal(replaceUnconfirmedDispatch(subject.card, subject.args, 'manager', subject.observation, subject.assignment), 2)
  const [oldRound, successor] = subject.card.rounds
  const oldDelivery = subject.card.lifecycle.deliveries['lifecycle:task:round:1:old-dispatch']
  assert.equal(subject.assertions, 1)
  assert.equal(oldRound.planNode.supersededBy, 2)
  assert.equal(oldDelivery.state, 'superseded')
  assert.deepEqual(oldDelivery.supersededBy, { round: 2, dispatchId: 'new-dispatch', deliveryId: 'lifecycle:task:round:2:new-dispatch',
    by: 'manager', reason: subject.args.reason, inspection: 'inspection' })
  assert.equal(successor.dispatchId, 'new-dispatch')
  assert.equal(successor.sessionRouting, 'task_binding')
  assert.equal(successor.planNode.previousRound, 1)
  assert.deepEqual(successor.workspace, oldRound.workspace)
  assert.notEqual(successor.workspace, oldRound.workspace)
  assert.equal(subject.card.lifecycle.issues.find(issue => issue.id === 'worktree').state, 'resolved')
  assert.equal(subject.card.lifecycle.issues.find(issue => issue.id === 'delivery').state, 'resolved')
  assert.equal(subject.card.lifecycle.issues.find(issue => issue.id === 'unrelated').state, 'waiting')
  assert.equal(replaceUnconfirmedDispatch(subject.card, subject.args, 'manager', subject.observation, subject.assignment), 2)
  assert.equal(subject.card.rounds.length, 2)
  assert.equal(subject.assertions, 1)
})

test('replay requires the same inspected card, dispatch, delivery, and replacement decision', () => {
  for (const [target, mutate] of [
    ['facts', facts => { facts.taskId = 'other-task' }],
    ['facts', facts => { facts.dispatchId = 'other-dispatch' }],
    ['facts', facts => { facts.deliveryId = 'other-delivery' }],
    ['args', args => { args.reason = 'Different recovery decision.' }],
  ]) {
    const subject = fixture()
    replaceUnconfirmedDispatch(subject.card, subject.args, 'manager', subject.observation, subject.assignment)
    const before = structuredClone(subject.card)
    mutate(target === 'args' ? subject.args : subject.observation.facts)
    assert.throws(() => replaceUnconfirmedDispatch(subject.card, subject.args, 'manager', subject.observation, subject.assignment))
    assert.deepEqual(subject.card, before)
  }
})

test('refuses incomplete, stale, or wrong-scope replacement before changing the legacy round', () => {
  for (const mutate of [
    args => { delete args.replaceUnconfirmed },
    args => { args.issueResolutions.pop() },
    (args, observation) => { observation.facts.replacementEligible = false },
    (args, observation) => { observation.assertCurrent = () => { throw new Error('stale') } },
  ]) {
    const subject = fixture(), before = structuredClone(subject.card)
    mutate(subject.args, subject.observation)
    assert.throws(() => replaceUnconfirmedDispatch(subject.card, subject.args, 'manager', subject.observation, subject.assignment))
    assert.deepEqual(subject.card, before)
  }
})
