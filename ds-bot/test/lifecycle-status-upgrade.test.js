import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { advanceLifecycle, lifecycleTaskStatus, lifecycleView, publishRequirements, reportTaskIssue } from '../src/host/project-lifecycle.js'
import { advancePlanLifecycle, lifecyclePlanView } from '../src/host/project-plan.js'
import { splitTeamStorage } from '../src/host/team-storage/split.js'

const guard = () => {}
const planNodes = () => [
  { itemId: 'dev', no: 1, title: 'Implement', stage: 'development', ownerId: 'dev', status: 'completed', round: 1, planVersion: 1, deliveryKind: 'code', instructions: 'Implement the approved answer.', deliverable: 'Commit', acceptance: 'The commit exists.', dependsOn: [] },
  { itemId: 'test', no: 2, title: 'Verify', stage: 'testing', ownerId: 'tester', status: 'completed', round: 2, planVersion: 1, deliveryKind: 'other', instructions: 'Verify the approved answer.', deliverable: 'Verification', acceptance: 'The verification passes.', independentReview: 1, dependsOn: [1] },
]
const policy = ({ humanAcceptanceRequired = false } = {}) => ({
  development: { required: true, targetKind: 'commit' },
  testing: { required: true, independent: true, targetKind: 'candidate' },
  integration: { required: false, reason: 'No integration is required.' },
  humanAcceptanceRequired,
})
const receipt = (stage, itemId, round) => ({ receiptId: `${stage}-${round}`, stage, itemId, round, effective: true,
  result: stage === 'testing' ? 'passed' : 'completed', planVersion: 1, requirementsVersion: 2,
  ...(stage === 'development' ? { targetKind: 'commit' } : { targetKind: 'candidate', independent: true }) })

function card({ adopt = true, humanAcceptanceRequired = false, openIssue = false } = {}) {
  const nodes = planNodes()
  const value = { id: 'card', title: 'Lifecycle card', planItemLinks: { '1:1': 'dev', '1:2': 'test' }, plans: [{ version: 1, at: 1, by: 'assistant', nodes }], rounds: [
    { ownerId: 'dev', dispatchId: 'dispatch-dev', planNode: { version: 1, node: 1, inputs: [], acceptedAt: 20, acceptedBy: 'system:delivery-contract', artifact: 'commit-dev' } },
    { ownerId: 'tester', dispatchId: 'dispatch-test', planNode: { version: 1, node: 2, inputs: [{ node: 1, round: 1 }], acceptedAt: 20, acceptedBy: 'system:delivery-contract', artifact: 'report-test' } },
  ] }
  publishRequirements(value, { create: true, expectedRevision: 0, requirementsVersion: 2, requirementsV2: 'Approved answer is implemented.',
    acceptanceCriteria: 'Development and verification complete.', executionPlan: { version: 1, nodes }, completionPolicy: policy({ humanAcceptanceRequired }) }, 'assistant', { now: 10 })
  value.questions = [{ id: 'scope', question: 'Which scope?', nodes: [1], itemIds: ['dev'], version: 1, answer: { text: 'Approved scope.', by: 'user', at: 11 } }]
  if (adopt) {
    const created = reportTaskIssue(value, { expectedRevision: value.lifecycle.revision, itemId: 'dev', round: 1, reason: 'Record answer adoption.' }, 'assistant', { now: 12 })
    const issue = value.lifecycle.issues.find(item => item.id === created.issue.id)
    issue.decisions = [{ questionIds: ['scope'], requirementsVersion: 2, planVersion: 1, decision: 'Adopt answer.', at: 13, by: 'assistant' }]
    issue.state = 'resolved'; issue.resolutionEvidence = 'The answer is reflected in the execution plan.'
  }
  if (openIssue) reportTaskIssue(value, { expectedRevision: value.lifecycle.revision, itemId: 'test', round: 2, reason: 'Independent evidence needs review.' }, 'tester', { now: 14 })
  advanceLifecycle(value, { nodes, expectedRevision: value.lifecycle.revision, now: 20, receipts: [receipt('development', 'dev', 1), receipt('testing', 'test', 2)] })
  if (adopt && !humanAcceptanceRequired && !openIssue) value.lifecycle.stages.overall = { state: 'pending' }
  return value
}

function fixture(t, value) {
  const home = mkdtempSync(join(tmpdir(), 'lifecycle-status-upgrade-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const storage = splitTeamStorage(home)
  storage.import({ version: 1, revision: 0, bots: {}, rooms: { r: { id: 'r', members: [], projectCards: { card: value } } } }, guard)
  return { storage, roomDb: join(home, 'state', 'rooms', 'id-r', 'room.sqlite') }
}

function row(roomDb) {
  const db = new DatabaseSync(roomDb)
  try { return db.prepare('SELECT task_pk, status, shape_json FROM tasks WHERE task_id = ?').get('card') }
  finally { db.close() }
}
function setRow(roomDb, status, shape) {
  const db = new DatabaseSync(roomDb)
  try { db.prepare('UPDATE tasks SET status = ?, shape_json = ? WHERE task_id = ?').run(status, JSON.stringify(shape), 'card') }
  finally { db.close() }
}
function legacyActive(roomDb) {
  const saved = row(roomDb), shape = JSON.parse(saved.shape_json)
  shape.status = 'reviewPhase'
  setRow(roomDb, 'active', shape)
}
function stateWith(value) { return { version: 1, revision: 0, bots: {}, rooms: { r: { id: 'r', members: [], projectCards: { card: value } } } } }

test('upgrades only the old reviewPhase active cache that .53 derived before answer adoption', t => {
  const source = card(), facts = structuredClone(source.lifecycle)
  const { storage, roomDb } = fixture(t, source)
  assert.equal(lifecyclePlanView(source).stages.overall.state, 'completed')
  assert.equal(lifecycleTaskStatus(source, lifecyclePlanView(source)), 'done')
  assert.equal(row(roomDb).status, 'done')
  const oldProjection = structuredClone(source)
  oldProjection.lifecycle.issues[0].decisions[0].questionIds = undefined
  assert.equal(lifecyclePlanView(oldProjection).stages.overall.state, 'pending')
  assert.equal(lifecycleTaskStatus(oldProjection, lifecyclePlanView(oldProjection)), 'active')
  legacyActive(roomDb)
  const loaded = storage.read().rooms.r.projectCards.card
  assert.deepEqual(loaded.lifecycle, facts)
  assert.equal(lifecycleView(loaded, { nodes: planNodes() }).stages.overall.state, 'completed')
  assert.equal(lifecyclePlanView(loaded).stages.overall.state, 'completed')
  assert.equal(lifecycleTaskStatus(loaded, lifecyclePlanView(loaded)), 'done')
  advancePlanLifecycle(loaded)
  assert.equal(loaded.lifecycle.stages.overall.state, 'completed')
  storage.write(stateWith(loaded), guard)
  const upgraded = row(roomDb)
  assert.equal(upgraded.status, 'done')
  assert.equal(JSON.parse(upgraded.shape_json).status, 'lifecyclePhase')
})

test('does not accept a conflicting lifecyclePhase cache as legacy history', t => {
  const { storage, roomDb } = fixture(t, card())
  const saved = row(roomDb), shape = JSON.parse(saved.shape_json)
  shape.status = 'lifecyclePhase'; setRow(roomDb, 'active', shape)
  assert.throws(() => storage.read(), /Project status conflicts with the saved rounds/)
})

test('rejects a reviewPhase done cache when answer adoption was never recorded', t => {
  const source = card({ adopt: false })
  assert.equal(lifecycleView(source, { nodes: planNodes() }).stages.overall.state, 'pending')
  const { storage, roomDb } = fixture(t, source)
  const saved = row(roomDb), shape = JSON.parse(saved.shape_json)
  shape.status = 'reviewPhase'; setRow(roomDb, 'done', shape)
  assert.throws(() => storage.read(), /Project status conflicts with the saved rounds/)
})

test('legacy cache tolerance cannot complete cards awaiting human acceptance', t => {
  const source = card({ humanAcceptanceRequired: true }), { storage, roomDb } = fixture(t, source)
  legacyActive(roomDb)
  const view = lifecycleView(storage.read().rooms.r.projectCards.card, { nodes: planNodes() })
  assert.equal(view.stages.overall.state, 'pending')
  assert.equal(view.nextAction.kind, 'await_human_acceptance')
})

test('legacy cache tolerance rejects an active cache when an unresolved issue requires blocked', t => {
  const source = card({ openIssue: true }), { storage, roomDb } = fixture(t, source)
  legacyActive(roomDb)
  assert.throws(() => storage.read(), /Project status conflicts with the saved rounds/)
})
