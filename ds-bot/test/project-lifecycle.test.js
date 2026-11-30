import assert from 'node:assert/strict'
import test from 'node:test'
import {
  LIFECYCLE_SCHEMA_VERSION, advanceLifecycle, ensureLifecycle, lifecyclePolicy,
  lifecycleRequirementsVersion, lifecycleView, publishRequirements, reconcileLifecycle,
  reportTaskIssue, resolveLifecycleIssue, stopLifecycle,
} from '../src/host/project-lifecycle.js'

const policy = ({ testing = true, integration = true } = {}) => ({
  development: { required: true, targetKind: 'commit' },
  testing: testing ? { required: true, independent: true, targetKind: 'candidate' } : { required: false, reason: 'No testing role is selected for this task.' },
  integration: integration ? { required: true, targetKind: 'merge', repository: 'org/repo', authorizationId: 'auth-1' } : { required: false, reason: 'This task has no Git integration.' },
  humanAcceptanceRequired: false,
})
const nodes = () => [
  { itemId: 'dev', no: 1, title: 'Implement', stage: 'development', deliveryKind: 'code', ownerId: 'dev', status: 'ready', round: 1, planVersion: 1, dependsOn: [] },
  { itemId: 'test', no: 2, title: 'Test', stage: 'testing', deliveryKind: 'other', ownerId: 'test', status: 'waiting', round: 2, planVersion: 1, dependsOn: [1] },
  { itemId: 'merge', no: 3, title: 'Merge', stage: 'integration', deliveryKind: 'code', ownerId: 'git', status: 'waiting', round: 3, planVersion: 1, dependsOn: [2] },
]
function card() { return { id: 'task-1', plans: [{ version: 1 }], rounds: [] } }
function publish(card, completionPolicy = policy()) {
  return publishRequirements(card, { create: true, expectedRevision: 0, requirementsVersion: 2, requirementsV2: 'v2', acceptanceCriteria: 'AC-1',
    executionPlan: { version: 1, nodes: nodes() }, completionPolicy }, 'assistant', { now: 10 })
}
function receipt(stage, itemId, round, result, extra = {}) {
  const contract = stage === 'development' ? { targetKind: 'commit' } : stage === 'testing' ? { targetKind: 'candidate', independent: true } :
    stage === 'integration' ? { targetKind: 'merge', repository: 'org/repo', authorizationId: 'auth-1' } : {}
  return { receiptId: stage + '-' + round, stage, itemId, round, result, effective: true, planVersion: 1, requirementsVersion: 2, artifact: 'artifact-' + round, ...contract, ...extra }
}

test('only a new or explicitly migrated card receives lifecycle schema v1', () => {
  const old = card()
  assert.equal(ensureLifecycle(old), undefined)
  const migrated = ensureLifecycle(old, { migration: true, now: 4 })
  assert.equal(migrated.schemaVersion, LIFECYCLE_SCHEMA_VERSION)
  assert.equal(migrated.migratedAt, 4)
})

test('requirements save v2, acceptance, plan reference and policy with optimistic revision', () => {
  const task = card()
  const view = publish(task)
  assert.equal(lifecycleRequirementsVersion(task), 2)
  assert.deepEqual(task.lifecycle.requirements.executionPlan, { version: 1, itemIds: ['dev', 'test', 'merge'] })
  assert.equal(lifecyclePolicy(task).completionPolicy.integration.authorizationId, 'auth-1')
  assert.equal(view.stages.requirements.state, 'completed')
  const replay = publishRequirements(task, { expectedRevision: 1, requirementsVersion: 2, requirementsV2: 'v2', acceptanceCriteria: 'AC-1',
    executionPlan: { version: 1, nodes: nodes() }, completionPolicy: policy() }, 'assistant', { now: 11 })
  assert.equal(replay.lifecycleRevision, 1, 'exact same v2 is idempotent')
  assert.throws(() => publishRequirements(task, { expectedRevision: 1, requirementsVersion: 2, requirementsV2: 'changed', acceptanceCriteria: 'AC-1', executionPlan: { version: 1 }, completionPolicy: policy() }, 'assistant'), /different details/)
  assert.throws(() => publishRequirements(task, { expectedRevision: 0 }, 'assistant'), /current lifecycle revision/)
})

test('only effective explicit receipts complete the independent stages and release ready nodes', () => {
  const task = card(); publish(task)
  let view = lifecycleView(task, { nodes: nodes(), now: 11 })
  assert.deepEqual(view.readyNodes.map(node => node.itemId), ['dev'])
  view = advanceLifecycle(task, { nodes: nodes(), expectedRevision: 1, now: 12, receipts: [receipt('development', 'dev', 1, 'completed')] })
  assert.equal(view.stages.development.state, 'completed')
  assert.deepEqual(view.readyNodes.map(node => node.itemId), ['test'])
  view = advanceLifecycle(task, { nodes: nodes(), expectedRevision: 2, now: 13, receipts: [receipt('testing', 'test', 2, 'passed')] })
  assert.equal(view.stages.testing.state, 'completed')
  assert.deepEqual(view.readyNodes.map(node => node.itemId), ['merge'])
  view = advanceLifecycle(task, { nodes: nodes(), expectedRevision: 3, now: 14, receipts: [receipt('integration', 'merge', 3, 'merged')] })
  assert.equal(view.stages.integration.state, 'completed')
  assert.equal(view.stages.overall.state, 'completed')
  assert.throws(() => advanceLifecycle(task, { nodes: nodes(), receipts: [{ stage: 'development', itemId: 'dev', round: 1, result: 'completed' }] }), /explicit effective receipt/)
})

test('a receipt for an old node or a mismatched completion policy cannot advance a stage', () => {
  const task = card(); publish(task)
  let view = advanceLifecycle(task, { nodes: nodes(), expectedRevision: 1, now: 12,
    receipts: [receipt('development', 'old-dev', 9, 'completed')] })
  assert.equal(view.stages.development.state, 'pending')
  view = advanceLifecycle(task, { nodes: nodes(), expectedRevision: 2, now: 13,
    receipts: [receipt('development', 'dev', 1, 'completed', { targetKind: 'document' })] })
  assert.equal(view.stages.development.state, 'pending')
})

test('every required work item needs a matching receipt, and read-only receipt projection does not persist it', () => {
  const task = card(); publish(task)
  const steps = nodes()
  steps.splice(1, 0, { itemId: 'dev-docs', no: 2, title: 'Document', stage: 'development', deliveryKind: 'document', ownerId: 'dev', status: 'ready', round: 4, planVersion: 1, dependsOn: [] })
  const onlyOne = lifecycleView(task, { nodes: steps, receipts: [receipt('development', 'dev', 1, 'completed')], now: 12 })
  assert.equal(onlyOne.stages.development.state, 'pending')
  assert.equal(task.lifecycle.receipts.length, 0, 'view receipt is not a write')
  const both = advanceLifecycle(task, { nodes: steps, expectedRevision: 1, now: 13, receipts: [receipt('development', 'dev', 1, 'completed'), receipt('development', 'dev-docs', 4, 'completed')] })
  assert.equal(both.stages.development.state, 'completed')
})

test('normalized TODO statuses and stable item dependencies do not redispatch active or completed work', () => {
  const task = card(); publish(task, policy({ testing: false, integration: false }))
  const steps = [
    { itemId: 'one', no: 7, title: 'One', stage: 'development', ownerId: 'dev', status: 'completed', round: 1, planVersion: 1, dependsOn: [] },
    { itemId: 'two', no: 8, title: 'Two', stage: 'development', ownerId: 'dev', status: 'running', round: 2, planVersion: 1, dependsOn: ['one'] },
    { itemId: 'three', no: 9, title: 'Three', stage: 'development', ownerId: 'dev', status: 'pending', round: 3, planVersion: 1, dependsOn: ['one'] },
    { itemId: 'four', no: 10, title: 'Four', stage: 'development', ownerId: 'dev', status: 'not_applicable', round: 4, planVersion: 1, dependsOn: [] },
  ]
  const withoutReceipt = lifecycleView(task, { nodes: steps, now: 12 })
  assert.equal(withoutReceipt.todos.find(todo => todo.itemId === 'one').status, 'submitted')
  assert.deepEqual(withoutReceipt.readyNodes, [], 'a status label alone cannot unlock dependent work')
  const view = lifecycleView(task, { nodes: steps, receipts: [receipt('development', 'one', 1, 'completed')], now: 12 })
  assert.equal(view.todos.find(todo => todo.itemId === 'two').status, 'running')
  assert.equal(view.todos.find(todo => todo.itemId === 'four').status, 'not_applicable')
  assert.deepEqual(view.readyNodes.map(node => node.itemId), ['three'])
})

test('legally absent testing is not forged as completed', () => {
  const task = card(); publish(task, policy({ testing: false, integration: false }))
  const view = advanceLifecycle(task, { nodes: nodes(), expectedRevision: 1, now: 12, receipts: [receipt('development', 'dev', 1, 'completed')] })
  assert.equal(view.stages.testing.state, 'not_applicable')
  assert.equal(view.stages.integration.state, 'not_applicable')
  assert.equal(view.stages.overall.state, 'completed')
})

test('issues deduplicate; a decision does not falsely complete or resolve the blocked work', () => {
  const task = card(); publish(task)
  const first = reportTaskIssue(task, { expectedRevision: 1, stage: 'testing', itemId: 'test', round: 2, reason: 'Need a reproducible candidate.' }, 'tester', { now: 20 })
  const again = reportTaskIssue(task, { expectedRevision: 2, stage: 'testing', itemId: 'test', round: 2, reason: 'Need a reproducible candidate.' }, 'tester', { now: 21 })
  assert.equal(first.issue.id, again.issue.id)
  assert.equal(again.issue.reportCount, 2)
  const decided = resolveLifecycleIssue(task, { expectedRevision: 3, issueId: first.issue.id, decision: 'Ask development to publish a candidate.' }, 'assistant', { now: 22 })
  assert.equal(decided.issue.state, 'decided')
  assert.equal(decided.stages.testing.state, 'blocked')
  assert.equal(decided.stages.overall.state, 'blocked')
  const resolved = resolveLifecycleIssue(task, { expectedRevision: 4, issueId: first.issue.id, decision: 'Candidate now exists.', resolved: true, resolutionEvidence: 'commit abc' }, 'assistant', { now: 23 })
  assert.equal(resolved.issue.state, 'resolved')
})

test('a no-op advance keeps lifecycle revision and completion time stable', () => {
  const task = card(); publish(task, policy({ testing: false, integration: false }))
  const first = advanceLifecycle(task, { nodes: nodes(), expectedRevision: 1, now: 50, receipts: [receipt('development', 'dev', 1, 'completed')] })
  const second = advanceLifecycle(task, { nodes: nodes(), expectedRevision: 2, now: 99, receipts: [receipt('development', 'dev', 1, 'completed')] })
  assert.equal(first.lifecycleRevision, 2)
  assert.equal(second.lifecycleRevision, 2)
  assert.equal(second.stages.overall.completedAt, 50)
})

test('stopped, deleted, or stale work cannot be revived by later receipts', () => {
  const task = card(); publish(task)
  stopLifecycle(task, { expectedRevision: 1, reason: 'User cancelled it.' }, 'assistant', { now: 30 })
  const stopped = advanceLifecycle(task, { nodes: nodes(), expectedRevision: 2, now: 31, receipts: [receipt('development', 'dev', 1, 'completed')] })
  assert.equal(stopped.stages.development.state, 'stale')
  assert.equal(stopped.nextAction.kind, 'none')
  const another = card(); publish(another)
  const stale = reconcileLifecycle(another, { nodes: [], expectedRevision: 1, now: 40, staleReceipts: [] })
  assert.equal(stale.stages.development.state, 'pending')
})
