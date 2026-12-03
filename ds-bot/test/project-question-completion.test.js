import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import test from 'node:test'
import { advanceLifecycle, lifecycleView, publishRequirements, reportTaskIssue } from '../src/host/project-lifecycle.js'
import { evaluateTaskReadiness } from '../src/host/project-question-state.js'
import { publicProjectQuestions, questionBlocksNode } from '../src/host/project-questions.js'
import { splitTeamStorage } from '../src/host/team-storage/split.js'

const planNodes = () => [
  { itemId: 'dev', no: 1, title: 'Implement', stage: 'development', ownerId: 'dev', status: 'completed', round: 1, planVersion: 1, deliveryKind: 'code', instructions: 'Implement the saved answer.', deliverable: 'Commit', acceptance: 'The commit exists.', dependsOn: [] },
  { itemId: 'test', no: 2, title: 'Verify', stage: 'testing', ownerId: 'tester', status: 'completed', round: 2, planVersion: 1, deliveryKind: 'other', instructions: 'Independently verify the saved answer.', deliverable: 'Verification', acceptance: 'The verification passes.', dependsOn: [1] },
]

const policy = {
  development: { required: true, targetKind: 'commit' },
  testing: { required: true, independent: true, targetKind: 'candidate' },
  integration: { required: false, reason: 'No integration is required.' },
  humanAcceptanceRequired: false,
}

const receipt = (stage, itemId, round) => ({
  receiptId: stage + '-' + round, stage, itemId, round, effective: true,
  result: stage === 'testing' ? 'passed' : 'completed', planVersion: 1, requirementsVersion: 2,
  ...(stage === 'development' ? { targetKind: 'commit' } : { targetKind: 'candidate', independent: true }),
})

function card() {
  const nodes = planNodes()
  const task = { id: 'question-completion', planItemLinks: { '1:1': 'dev', '1:2': 'test' }, plans: [{ version: 1, at: 1, by: 'assistant', nodes }], rounds: [] }
  publishRequirements(task, {
    create: true, expectedRevision: 0, requirementsVersion: 2, requirementsV2: 'Answer is incorporated.',
    acceptanceCriteria: 'Development and independent verification are complete.',
    executionPlan: { version: 1, nodes }, completionPolicy: policy,
  }, 'assistant', { now: 10 })
  task.questions = [{ id: 'scope', question: 'Which scope?', nodes: [1], itemIds: ['dev'], version: 1,
    answer: { text: 'The saved scope.', by: 'user', at: 11 } }]
  return task
}

function adoptAnswer(task, { requirementsVersion = 2, planVersion = 1, resolved = true } = {}) {
  const opened = reportTaskIssue(task, { expectedRevision: task.lifecycle.revision, itemId: 'dev', round: 1,
    reason: 'The answered scope needs a recorded adoption.' }, 'assistant', { now: 12 })
  const issue = task.lifecycle.issues.find(item => item.id === opened.issue.id)
  issue.decisions = [{ questionIds: ['scope'], requirementsVersion, planVersion, decision: 'Adopt the user answer.', at: 13, by: 'assistant' }]
  if (resolved) {
    issue.state = 'resolved'
    issue.resolutionEvidence = 'Requirement and plan reviewed.'
  }
  return issue
}

function complete(task) {
  return advanceLifecycle(task, { nodes: planNodes(), expectedRevision: task.lifecycle.revision, now: 20,
    receipts: [receipt('development', 'dev', 1), receipt('testing', 'test', 2)] })
}

test('a resolved adopted answer completes the lifecycle and stays applied across SQLite round-trip', t => {
  const task = card()
  adoptAnswer(task)
  const view = complete(task)
  assert.equal(questionBlocksNode(task, 1), false)
  assert.equal(publicProjectQuestions(task)[0].handling, 'applied')
  assert.equal(view.stages.development.state, 'completed')
  assert.equal(view.stages.testing.state, 'completed')
  assert.equal(view.stages.overall.state, 'completed')
  assert.equal(view.nextAction.kind, 'complete')

  const home = mkdtempSync(join(tmpdir(), 'ds-question-completion-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const storage = splitTeamStorage(home)
  storage.import({ version: 1, revision: 0, bots: {}, rooms: { r: { id: 'r', members: [], projectCards: { [task.id]: task } } } }, () => {})
  const restored = storage.read().rooms.r.projectCards[task.id]
  const afterRestart = lifecycleView(restored, { nodes: planNodes(), now: 21 })
  assert.equal(publicProjectQuestions(restored)[0].handling, 'applied')
  assert.equal(afterRestart.stages.overall.state, 'completed')
})

test('an independent unresolved issue still blocks completion without invalidating an adopted question', () => {
  const task = card()
  adoptAnswer(task)
  const open = reportTaskIssue(task, { expectedRevision: task.lifecycle.revision, itemId: 'test', round: 2,
    reason: 'Independent evidence still needs review.' }, 'tester', { now: 14 })
  const view = complete(task)
  assert.equal(questionBlocksNode(task, 1), false)
  assert.equal(publicProjectQuestions(task)[0].handling, 'applied')
  assert.deepEqual(evaluateTaskReadiness(task).reasons, ['BLOCKED_BY_ISSUE'])
  assert.equal(view.stages.overall.state, 'blocked')
  assert.deepEqual(view.nextAction, { kind: 'assistant_resolution', issueId: open.issue.id })
})

test('an adopted answer and completed delivery evidence still wait for required human acceptance', () => {
  const task = card()
  task.lifecycle.policy.humanAcceptanceRequired = true
  adoptAnswer(task)
  const view = complete(task)
  assert.equal(questionBlocksNode(task, 1), false)
  assert.equal(publicProjectQuestions(task)[0].handling, 'applied')
  assert.equal(view.stages.development.state, 'completed')
  assert.equal(view.stages.testing.state, 'completed')
  assert.equal(view.stages.overall.state, 'pending')
  assert.deepEqual(view.nextAction, { kind: 'await_human_acceptance' })
})

test('unadopted and version-stale answers remain blocking', () => {
  for (const mutate of [
    () => {},
    task => adoptAnswer(task, { requirementsVersion: 1 }),
    task => adoptAnswer(task, { planVersion: 0 }),
  ]) {
    const task = card()
    mutate(task)
    const view = complete(task)
    assert.equal(questionBlocksNode(task, 1), true)
    assert.equal(publicProjectQuestions(task)[0].handling, 'answer_not_applied')
    assert.ok(evaluateTaskReadiness(task).reasons.includes('ANSWER_NOT_APPLIED'))
    assert.equal(view.stages.overall.state, 'pending')
    assert.equal(view.nextAction.kind, 'apply_user_answer')
  }
})
