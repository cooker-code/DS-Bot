import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { splitTeamStorage } from '../src/host/team-storage/split.js'

const guard = () => {}
function fixture(t) {
  const home = mkdtempSync(join(tmpdir(), 'project-lifecycle-storage-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  return { home, storage: splitTeamStorage(home), roomDb: join(home, 'state', 'rooms', 'id-r', 'room.sqlite') }
}
function team() {
  const node = { no: 1, itemId: 'develop', title: 'Build', ownerId: 'dev', instructions: 'Build it', deliverable: 'commit', acceptance: 'tests pass', dependsOn: [],
    stage: 'development', deliveryKind: 'code', lifecycleBinding: { requirementsVersion: 2, planVersion: 1, itemId: 'develop' } }
  const card = { id: 'card', title: 'Lifecycle card', plans: [{ version: 1, by: 'assistant', at: 1, nodes: [node] }],
    rounds: [{ ownerId: 'dev', planNode: { version: 1, node: 1, inputs: [], lifecycleBinding: { itemId: 'develop', requirementsVersion: 2 } } }],
    lifecycle: { schemaVersion: 1, revision: 3, requirements: { version: 2, requirementsV2: 'v2', acceptanceCriteria: 'AC', executionPlan: { version: 1, itemIds: ['develop'] } },
      policy: { completionPolicy: { development: { required: true, targetKind: 'commit' }, testing: { required: false, reason: 'No tester' }, integration: { required: false, reason: 'No Git' } }, humanAcceptanceRequired: false },
      stages: { requirements: { state: 'completed' }, development: { state: 'pending' }, testing: { state: 'not_applicable' }, integration: { state: 'not_applicable' }, overall: { state: 'pending' } },
      issues: [{ id: 'issue-1', state: 'waiting', reason: 'Need candidate', itemId: 'develop' }], deliveries: [{ id: 'delivery-1', state: 'pending', itemId: 'develop' }] },
    roleSnapshot: { coordination: { id: 'coordination', version: 1 }, development: { id: 'development', version: 1 } } }
  return { version: 1, rooms: { r: { id: 'r', projectCards: { card } } } }
}
function baseline() {
  const state = team(), card = state.rooms.r.projectCards.card, node = card.plans[0].nodes[0]
  delete card.lifecycle; delete card.roleSnapshot; delete node.itemId; delete node.stage; delete node.deliveryKind; delete node.lifecycleBinding; delete card.rounds[0].planNode.lifecycleBinding
  return state
}

test('storage diagnosis names each lifecycle extension that current fields encoding loses', t => {
  const source = team()
  const candidates = {
    lifecycle: state => { state.rooms.r.projectCards.card.lifecycle = source.rooms.r.projectCards.card.lifecycle },
    roleSnapshot: state => { state.rooms.r.projectCards.card.roleSnapshot = source.rooms.r.projectCards.card.roleSnapshot },
    nodeItemId: state => { state.rooms.r.projectCards.card.plans[0].nodes[0].itemId = 'develop' },
    nodeStage: state => { state.rooms.r.projectCards.card.plans[0].nodes[0].stage = 'development' },
    nodeDeliveryKind: state => { state.rooms.r.projectCards.card.plans[0].nodes[0].deliveryKind = 'code' },
    nodeLifecycleBinding: state => { state.rooms.r.projectCards.card.plans[0].nodes[0].lifecycleBinding = { requirementsVersion: 2 } },
    roundLifecycleBinding: state => { state.rooms.r.projectCards.card.rounds[0].planNode.lifecycleBinding = { itemId: 'develop' } },
  }
  const lost = []
  for (const [name, add] of Object.entries(candidates)) {
    const { storage } = fixture(t), state = baseline(); add(state)
    try { storage.import(state, guard) } catch { lost.push(name) }
  }
  assert.deepEqual(lost, [], 'fields encoding must preserve: ' + lost.join(', '))
})

test('split group storage round-trips lifecycle, role snapshot, deliveries and unmodelled node facts', t => {
  const { storage } = fixture(t)
  const state = team()
  storage.import(state, guard)
  const loaded = storage.read()
  const card = loaded.rooms.r.projectCards.card
  assert.deepEqual(card.lifecycle, state.rooms.r.projectCards.card.lifecycle)
  assert.deepEqual(card.roleSnapshot, state.rooms.r.projectCards.card.roleSnapshot)
  assert.deepEqual(card.plans[0].nodes[0].lifecycleBinding, { requirementsVersion: 2, planVersion: 1, itemId: 'develop' })
  assert.equal(card.plans[0].nodes[0].stage, 'development')
  assert.equal(card.plans[0].nodes[0].deliveryKind, 'code')
  assert.deepEqual(card.rounds[0].planNode.lifecycleBinding, { itemId: 'develop', requirementsVersion: 2 })
})

test('failed publication leaves persisted lifecycle TODO, issue and delivery facts unchanged; read-only DB rejects writes', t => {
  const { storage, roomDb } = fixture(t)
  const state = team()
  storage.import(state, guard)
  const before = storage.read()
  state.rooms.r.projectCards.card.lifecycle.issues.push({ id: 'issue-2', state: 'open', reason: 'New failure' })
  state.rooms.r.projectCards.card.lifecycle.deliveries[0].state = 'sent'
  state.rooms.r.projectCards.card.plans[0].nodes[0].lifecycleBinding.round = 2
  assert.throws(() => storage.write(state, checkStamp => { if (checkStamp === false) throw new Error('lost ownership') }), /lost ownership/)
  assert.deepEqual(storage.read(), before)
  const db = new DatabaseSync(roomDb, { readOnly: true })
  try {
    assert.throws(() => db.exec("UPDATE tasks SET status='done'"), /readonly|read-only/i)
  } finally { db.close() }
})
