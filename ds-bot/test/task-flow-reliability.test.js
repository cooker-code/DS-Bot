import test from 'node:test'
import assert from 'node:assert/strict'
import { ensureLifecycle, publishRequirements, resolveLifecycleIssue, reportTaskIssue, lifecycleView } from '../src/host/project-lifecycle.js'
import { evaluateTaskReadiness } from '../src/host/project-question-state.js'
import { validateTaskAction, taskCheckpointParameters, saveTaskMutation } from '../src/host/task-action-contracts.js'
import { plainToolSchema } from '../src/host/tool-schema.js'
import { formalResultNeedsCoordination } from '../src/host/project-result-state.js'

const policy = { development: { required: true }, testing: { required: false, reason: 'Read-only investigation' }, integration: { required: false, reason: 'No repository change' } }
function fixture() {
  const nodes = [1, 2].map(no => ({ no, itemId: '1:' + no, ownerId: 'worker', title: 'Inspect ' + no, stage: 'development', dependsOn: [], status: 'pending', planVersion: 1 }))
  const card = { id: 'task', rounds: [], plans: [{ version: 1, nodes }] }
  ensureLifecycle(card, { create: true })
  publishRequirements(card, { requirementsVersion: 2, requirementsV2: 'Investigate the source', acceptanceCriteria: 'Return observed evidence', executionPlan: { version: 1, itemIds: nodes.map(node => node.itemId) }, completionPolicy: policy }, 'assistant')
  return { card, nodes }
}

test('waiting input and unapplied answers never appear in readyNodes; adoption is atomic with publication', () => {
  const { card, nodes } = fixture()
  card.questions = [{ id: 'environment', nodes: [], question: 'Which environment?' }]
  assert.equal(lifecycleView(card, { nodes }).readyNodes.length, 0)
  assert.equal(lifecycleView(card, { nodes }).nextAction.kind, 'await_user_input')
  assert.equal(card.lifecycle.issues.length, 0)
  card.questions[0].answer = { text: 'Production', by: 'user' }
  assert.deepEqual(evaluateTaskReadiness(card, nodes[0]).reasons, ['ANSWER_NOT_APPLIED'])
  assert.throws(() => publishRequirements(card, { requirementsVersion: 3, requirementsV2: 'Inspect production', acceptanceCriteria: 'Return evidence', executionPlan: { version: 1 }, completionPolicy: policy }, 'assistant'), error => error.code === 'TASK_NOT_READY')
  assert.equal(card.lifecycle.requirements.version, 2)
  publishRequirements(card, { requirementsVersion: 3, requirementsV2: 'Inspect production', acceptanceCriteria: 'Return evidence', executionPlan: { version: 1 }, completionPolicy: policy, questionIds: ['environment'] }, 'assistant')
  assert.equal(lifecycleView(card, { nodes }).readyNodes.length, 2)
})

test('a waiting decision is history; the original issue controls recovery and wrong-node adoption is rejected', () => {
  const { card, nodes } = fixture()
  card.questions = [{ id: 'permission', question: 'Log permission?', nodes: [1], itemIds: ['1:1'], answer: { text: 'No access yet' } }]
  const issue = reportTaskIssue(card, { kind: 'execution', itemId: '1:1', stage: 'development', reason: 'HTTP403' }, 'worker').issue
  const unrelated = reportTaskIssue(card, { kind: 'execution', itemId: '1:2', stage: 'development', reason: 'Other source' }, 'worker').issue
  assert.throws(() => resolveLifecycleIssue(card, { issueId: unrelated.id, decision: 'Use another answer', questionIds: ['permission'] }, 'assistant'), error => error.code === 'TASK_INPUT_INVALID')
  resolveLifecycleIssue(card, { issueId: issue.id, decision: 'Keep waiting', waitingFor: 'Read-only logs', questionIds: ['permission'] }, 'assistant')
  assert.deepEqual(evaluateTaskReadiness(card, nodes[0]).reasons, ['BLOCKED_BY_ISSUE'])
  resolveLifecycleIssue(card, { issueId: issue.id, decision: 'Access verified', resolved: true, resolutionEvidence: 'Read-only log request succeeded' }, 'assistant')
  assert.equal(evaluateTaskReadiness(card, nodes[0], 'resume').ready, true)
  assert.equal(evaluateTaskReadiness(card, nodes[1], 'resume').ready, false)
})

test('ordinary progress and submit cannot silently consume independent validation fields', () => {
  const { card } = fixture()
  const ordinary = { planNode: { version: 1, node: 1 } }
  for (const key of ['checking', 'passedCheck', 'checksComplete', 'cleanupEvidence']) for (const action of ['checkpoint', 'submit']) {
    assert.throws(() => validateTaskAction({ action, completed: 'Observed', remaining: 'Next', result: 'Evidence', [key]: key === 'checksComplete' ? true : 'Check' }, card, ordinary), error => error.code === 'TASK_INPUT_INVALID' && error.commitState === 'not_saved')
  }
  validateTaskAction({ action: 'checkpoint', completed: 'Observed', remaining: 'Next' }, card, ordinary)
  const validation = { ...ordinary, validation: { passed: [] } }
  validateTaskAction({ action: 'checkpoint', checking: 'Source log' }, card, validation)
  validateTaskAction({ action: 'checkpoint', cleanupEvidence: 'No resources created' }, card, validation)
  assert.throws(() => validateTaskAction({ action: 'checkpoint', completed: 'Wrong mode', remaining: 'None' }, card, validation), /independent validation/)
  const schema = plainToolSchema({ type: 'object', properties: taskCheckpointParameters })
  assert.deepEqual(Object.keys(schema.properties), Object.keys(taskCheckpointParameters))
})

test('save errors distinguish before-mutation, rejected mutation and uncertain storage write', async () => {
  await assert.rejects(saveTaskMutation({ save: async () => { throw new Error('Read-only host') } }, { mutate() { assert.fail('Must not mutate') } }), error => error.commitState === 'not_saved')
  await assert.rejects(saveTaskMutation({ save: async options => options.mutate() }, { mutate() { throw new Error('Validation rejected') } }), error => error.commitState === 'not_saved')
  await assert.rejects(saveTaskMutation({ save: async options => { options.mutate(); throw new Error('Storage failed') } }, { mutate() {} }), error => error.commitState === 'unknown' && error.code === 'TASK_COMMIT_UNKNOWN')
})

test('formal coordination follows current unresolved facts and preserves the first auto-accepted result', () => {
  const { card } = fixture()
  const round = { dispatchId: 'dispatch', planNode: { block: { reason: 'HTTP403' } } }
  card.rounds.push(round)
  const issue = reportTaskIssue(card, { reason: 'HTTP403' }, 'worker').issue
  const result = { coordinationVersion: 1, dispatchId: 'dispatch', issueIds: [issue.id] }
  assert.equal(formalResultNeedsCoordination(card, result), true)
  card.lifecycle.issues[0].decisions = [{ by: 'b', decision: 'Awaiting export' }]
  assert.equal(formalResultNeedsCoordination(card, result, 'b'), false)
  assert.equal(formalResultNeedsCoordination(card, result, 'a'), true)
  card.lifecycle.issues[0].state = 'resolved'
  assert.equal(formalResultNeedsCoordination(card, result), false)
  assert.equal(formalResultNeedsCoordination(card, result, 'b'), false)
  assert.equal(formalResultNeedsCoordination(card, result, 'a'), true)
  const second = reportTaskIssue(card, { reason: 'Second permission', kind: 'access' }, 'worker').issue
  card.lifecycle.issues.find(item => item.id === second.id).state = 'resolved'
  result.issueIds.push(second.id)
  assert.equal(formalResultNeedsCoordination(card, result, 'b'), true)
  result.coordinationDeliveries = { b: { deliveredAt: 1 } }
  assert.equal(formalResultNeedsCoordination(card, result, 'b'), false)
  delete result.coordinationDeliveries
  delete round.planNode.block; delete result.issueIds
  round.result = 'Observed evidence'; Object.assign(round.planNode, { acceptedAt: 1, acceptedBy: 'system:delivery-contract' })
  assert.equal(formalResultNeedsCoordination(card, result), true)
  result.coordinationDeliveries = { a: { deliveredAt: 1 } }
  assert.equal(formalResultNeedsCoordination(card, result), false)
  delete result.coordinationDeliveries; round.planNode.supersededBy = 2
  assert.equal(formalResultNeedsCoordination(card, result), false)
  delete round.planNode.supersededBy; card.lifecycle.terminal = { kind: 'stopped' }
  assert.equal(formalResultNeedsCoordination(card, result), false)
})

test('pre-upgrade settled formal results do not acquire a new delivery obligation', () => {
  const { card } = fixture()
  card.rounds.push({ dispatchId: 'old-dispatch', result: 'Already delivered before the upgrade', planNode: { acceptedAt: 1, acceptedBy: 'system:delivery-contract' } })
  const old = { dispatchId: 'old-dispatch', state: 'settled' }
  assert.equal(formalResultNeedsCoordination(card, old, 'new-assistant'), false)
})

test('only a persisted completed contract preserves historical answers without inventing adoption', () => {
  const { card, nodes } = fixture()
  card.questions = [{ id: 'old-environment', question: 'Environment?', answer: { text: 'Production', at: 5 } }]
  card.lifecycle.requirements.submittedAt = 10
  card.lifecycle.stages.overall = { state: 'completed', completedAt: 20 }
  card.lifecycle.receipts = nodes.map((node, index) => {
    node.round = index + 1
    return { receiptId: 'old-' + index, stage: 'development', itemId: node.itemId, round: node.round, result: 'completed', effective: true, planVersion: 1, requirementsVersion: 2, artifact: 'old-evidence-' + index }
  })
  const view = lifecycleView(card, { nodes })
  assert.equal(view.stages.overall.state, 'completed')
  assert.equal(view.nextAction.kind, 'complete')
  assert.deepEqual(evaluateTaskReadiness(card).reasons, ['ANSWER_NOT_APPLIED'])
  assert.equal(card.lifecycle.requirements.questionIds, undefined)
  for (const mutate of [
    value => { value.lifecycle.stages.overall.state = 'pending' },
    value => { value.questions[0].answer.at = 11 },
    value => { value.questions[0].requestId = 'current-request' },
    value => { value.questions.push({ id: 'new-unanswered' }) },
    value => { value.lifecycle.requirements.version = 3 },
    value => { value.plans[0].version = 2 },
    value => { value.lifecycle.receipts[0].voidedAt = 21 },
  ]) {
    const changed = structuredClone(card); mutate(changed)
    assert.notEqual(lifecycleView(changed, { nodes }).stages.overall.state, 'completed')
  }
})
