import assert from 'node:assert/strict'
import test from 'node:test'
import { plannedDevelopmentProducers, developmentProducerRounds, isInputProducer } from '../src/host/project-producers.js'
import { snapshotTaskRoles } from '../src/host/task-role-plugins.js'
import { dispatchNode, lifecyclePlanInputs, savePlan } from '../src/host/project-plan.js'
import { inspectRecovery } from '../src/host/project-recovery.js'
import { prepareLegacyLifecycleReconciliation } from '../src/host/project-lifecycle-reconcile.js'

const room = { admin: 'manager', members: ['manager', 'a', 'b', 'c'], taskRoleBindings: { version: 1, roles: {
  reception: { enabled: true, members: ['manager'] }, coordination: { enabled: true, members: ['manager'] },
  development: { enabled: true, members: ['a', 'b'] }, testing: { enabled: true, members: ['a', 'b', 'c'] },
  'git-integration': { enabled: false, members: [] },
}, integrationAuthorizations: [] } }
const policy = { development: { required: true }, testing: { required: true, independent: true }, integration: { required: false, reason: 'No integration.' } }
const node = (ownerId, stage, dependsOn = []) => ({ ownerId, stage, title: stage + ' work for ' + ownerId, instructions: 'Do the assigned work.', deliverable: 'Named evidence.', acceptance: 'Evidence is saved.', deliveryKind: 'document', dependsOn, ...(stage === 'testing' && { independentReview: true }) })

function card() {
  const nodes = [node('a', 'development'), node('b', 'development'), node('a', 'testing', [2]), node('b', 'testing', [1, 3])]
  return { id: 'independence', plans: [{ version: 1, nodes: nodes.map((item, index) => ({ ...item, no: index + 1 })) }], rounds: [
    { ownerId: 'a', planNode: { version: 1, node: 1, inputs: [], acceptedAt: 1, artifact: 'a-doc' }, submittedAt: 1, result: 'A' },
    { ownerId: 'b', planNode: { version: 1, node: 2, inputs: [], acceptedAt: 1, artifact: 'b-doc' }, submittedAt: 1, result: 'B' },
    { ownerId: 'a', planNode: { version: 1, node: 3, inputs: [{ node: 2, round: 2 }], acceptedAt: 1, artifact: 'test-a' }, submittedAt: 1, result: 'Test A' },
    { ownerId: 'b', planNode: { version: 1, node: 4, inputs: [{ node: 1, round: 1 }, { node: 3, round: 3 }], block: { decisions: [] } } },
  ] }
}

test('all entry points follow recursive development producers through test/document nodes', async () => {
  const task = card(), review = task.rounds[3], planned = task.plans[0].nodes[3]
  assert.deepEqual(plannedDevelopmentProducers(task.plans[0].nodes, planned).map(item => item.ownerId).sort(), ['a', 'b'])
  assert.deepEqual(developmentProducerRounds(task, review).map(item => item.ownerId).sort(), ['a', 'b'])
  assert.equal(isInputProducer(task, review, 'b'), true, 'the repeated owner on node 2 remains visible')
  assert.throws(() => snapshotTaskRoles(room, policy, task.plans[0].nodes), /independent/)
  const pendingDispatch = structuredClone(task); pendingDispatch.rounds.pop()
  assert.throws(() => dispatchNode(pendingDispatch, { version: 1, node: 4 }, room, 'manager', ownerId => ({ ownerId, dispatchId: 'new' })), /independent/)
  await assert.rejects(inspectRecovery({ chatOf: () => 'old', memberSession: async () => 'new', resolveAgent: async () => ({ status: 'idle', session: {} }), live: new Map(), sessionFolder: () => '/tmp', inData: async () => false }, room, task, { version: 1, node: 4, round: 4, ownerId: 'b' }, 'manager'), /independent/)
  const historical = structuredClone(task); Object.assign(historical.rounds[3], { submittedAt: 2, result: 'Test B' }); Object.assign(historical.rounds[3].planNode, { acceptedAt: 2, artifact: 'test-b' }); delete historical.rounds[3].planNode.block
  assert.equal(lifecyclePlanInputs({ ...historical, lifecycle: { receipts: [] } }).receipts.find(receipt => receipt.round === 4)?.independent, false)
  const migration = prepareLegacyLifecycleReconciliation(historical, { adoptedRounds: [4], plan: 'v2', acceptance: 'reviewed', analysisSources: ['legacy'] })
  assert.match(migration.problems.map(item => item.reason).join('\n'), /independence/)
})

test('an actually independent reviewer remains valid and duplicate owner nodes are both retained', () => {
  const task = card()
  task.plans[0].nodes[3].ownerId = 'c'; task.rounds[3].ownerId = 'c'
  assert.equal(isInputProducer(task, task.rounds[3], 'c'), false)
  assert.doesNotThrow(() => snapshotTaskRoles(room, policy, task.plans[0].nodes))
})

test('plan reuse rejects a historical testing receipt whose nested development producer is its owner', () => {
  const task = { id: 'reuse', rounds: [] }
  const first = [node('a', 'development'), node('b', 'development'), node('a', 'testing', [2]), node('b', 'testing', [1, 3])]
  savePlan(task, { version: 1, nodes: first }, room, 'manager')
  task.rounds.push(
    { ownerId: 'a', planNode: { version: 1, node: 1, inputs: [], acceptedAt: 1, artifact: 'a' }, result: 'a' },
    { ownerId: 'b', planNode: { version: 1, node: 2, inputs: [], acceptedAt: 1, artifact: 'b' }, result: 'b' },
    { ownerId: 'a', planNode: { version: 1, node: 3, inputs: [{ node: 2, round: 2 }], acceptedAt: 1, artifact: 'ta' }, result: 'ta' },
    { ownerId: 'b', planNode: { version: 1, node: 4, inputs: [{ node: 1, round: 1 }, { node: 3, round: 3 }], acceptedAt: 1, artifact: 'tb' }, result: 'tb' },
  )
  assert.throws(() => savePlan(task, { version: 2, reason: 'Reuse the same review.', nodes: first.map((item, index) => ({ ...item, reuseRound: index + 1 })) }, room, 'manager'), /independent/)
})
