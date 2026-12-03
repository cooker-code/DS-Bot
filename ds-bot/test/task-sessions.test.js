import assert from 'node:assert/strict'
import { test } from 'node:test'
import { install, taskSessionEntries } from '../src/host/task-sessions.js'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { splitTeamStorage } from '../src/host/team-storage/split.js'

function fixture() {
  const room = { id: 'r', members: ['admin', 'bot'], admin: 'admin', projectAssistantId: 'bot', sessions: { bot: 'mixed' },
    projectCards: { a: { id: 'a', rounds: [] }, b: { id: 'b', rounds: [] } } }
  const created = [], archived = []
  let createError, saveError
  const rt = { state: { rooms: { r: room }, works: {} }, groupOwners: new Map(), pastOwners: new Map(),
    ctx: { effect() {}, workspaceRegistry: { archiveSession: async id => archived.push(id) } },
    readOnly: () => undefined, roomOf: id => id === 'r' ? room : undefined,
    botOf: id => room.members.includes(id) ? { id, name: id } : undefined,
    memberSession: async () => 'mixed', resolveAgent: async () => ({ session: { id: 'mixed' } }),
    makeWorkPart: async () => { if (createError) throw createError; const freshId = 'new-' + (created.length + 1); created.push(freshId); return { freshId } },
    ensureCapabilities: async () => {}, indexSessions() {}, warn() {},
    save: async ({ mutate } = {}) => { const undo = mutate?.(); if (saveError) { const error = saveError; saveError = undefined; undo?.(); throw error } },
  }
  install(rt)
  const input = { roomId: 'r', taskId: 'a', botId: 'bot', purpose: 'coordination', workId: 'appointment-a' }
  return { rt, room, created, archived, input, failCreate: error => { createError = error }, failSave: error => { saveError = error } }
}

test('new formal tasks never inherit the group member session, even when idle', async () => {
  const f = fixture()
  const a = await f.rt.taskSessionForWork(f.input)
  const b = await f.rt.taskSessionForWork({ ...f.input, taskId: 'b', workId: 'appointment-b' })
  assert.notEqual(a.sessionId, 'mixed')
  assert.notEqual(a.sessionId, b.sessionId)
  assert.equal(f.room.sessions.bot, 'mixed')
  assert.equal([...taskSessionEntries(f.rt.state)].length, 2)
})

test('concurrent deliveries and later supplements reuse one durable work binding', async () => {
  const f = fixture()
  const bindings = await Promise.all(Array.from({ length: 4 }, () => f.rt.taskSessionForWork(f.input)))
  assert.equal(new Set(bindings.map(binding => binding.id)).size, 1)
  assert.equal(f.created.length, 1)
  assert.equal((await f.rt.taskSessionForWork(f.input)).sessionId, bindings[0].sessionId)
})

test('an uncertain creation cannot start another physical session or execution', async () => {
  const f = fixture()
  f.failCreate(new Error('creation acknowledgement lost'))
  await assert.rejects(f.rt.taskSessionForWork(f.input), /creation acknowledgement lost/)
  f.failCreate(undefined)
  await assert.rejects(f.rt.taskSessionForWork(f.input), /unknown|uncertain/i)
  assert.equal(f.created.length, 0)
})

test('closed coordination work stays closed and a new appointment has a new identity', async () => {
  const f = fixture()
  const old = await f.rt.taskSessionForWork(f.input)
  old.phase = 'closed'
  await assert.rejects(f.rt.taskSessionForWork(f.input), /closed|current/i)
  const current = await f.rt.taskSessionForWork({ ...f.input, workId: 'appointment-next' })
  assert.notEqual(old.sessionId, current.sessionId)
})

test('invalid membership and stopped tasks are rejected before creating sessions', async () => {
  const f = fixture()
  await assert.rejects(f.rt.taskSessionForWork({ ...f.input, botId: 'outsider' }))
  f.room.projectCards.a.cancelledAt = 1
  await assert.rejects(f.rt.taskSessionForWork(f.input))
  assert.equal(f.created.length, 0)
})

test('reloading a ready binding continues it without allocating again', async () => {
  const first = fixture()
  const binding = await first.rt.taskSessionForWork(first.input)
  const second = fixture()
  second.room.projectCards.a.taskSessions = structuredClone(first.room.projectCards.a.taskSessions)
  assert.equal((await second.rt.taskSessionForWork(second.input)).sessionId, binding.sessionId)
  assert.equal(second.created.length, 0)
})

test('task supplements addressed through the group coordinator resolve to the exact task', async () => {
  const f = fixture()
  f.rt.groupOwners.set('mixed', { roomId: 'r', botId: 'bot' })
  const a = await f.rt.taskSessionForWork(f.input)
  const b = await f.rt.taskSessionForWork({ ...f.input, taskId: 'b', workId: 'appointment-b' })
  assert.equal(f.rt.taskSessionDestination('mixed', 'a', 'bot'), a.sessionId)
  assert.equal(f.rt.taskSessionDestination('mixed', 'b', 'bot'), b.sessionId)
  assert.throws(() => f.rt.taskSessionDestination(a.sessionId, 'b', 'bot'), /different task/)
})

test('related context keeps explicit public source references without importing group history', async () => {
  const f = fixture()
  const lines = new Map([[10, { seq: 10, who: 'User', text: 'Keep task cards and history', intakeId: 'earlier' }], [11, { seq: 11, who: 'User', text: 'Unrelated task B' }]])
  f.rt.ledger = { record: (book, seq) => book === 'group-r' ? lines.get(seq) : undefined }
  f.room.projectCards.a.contextRefs = f.rt.resolveTaskContextSources(f.room, [10])
  const binding = await f.rt.taskSessionForWork(f.input)
  assert.deepEqual(binding.contextRefs, [{ roomId: 'r', seq: 10, sourceIntakeId: 'earlier' }])
  assert.deepEqual(f.rt.taskRelatedContext(f.room, f.room.projectCards.a), [lines.get(10)])
  assert.throws(() => f.rt.resolveTaskContextSources(f.room, [999]), /unavailable/)
})

test('a switch keeps one work identity and publishes its successor only after preparation', async () => {
  const f = fixture(), binding = await f.rt.taskSessionForWork(f.input)
  const first = binding.sessionId, job = { carry: [{ id: 'pending-1' }] }
  await f.rt.beginTaskSessionSwitch(first, job)
  assert.equal(binding.sessionId, first)
  assert.deepEqual(binding.transition.pendingInputIds, ['pending-1'])
  assert.throws(() => f.rt.taskSessionDestination(first, 'a', 'bot'), /uncertain/)
  await f.rt.prepareTaskSessionSuccessor(first, 'next-part')
  await f.rt.commitTaskSessionSwitch(first, 'next-part', { sessionId: first, endedAt: 2 })
  await f.rt.finishTaskSessionSwitch('next-part')
  assert.equal(binding.workId, f.input.workId)
  assert.equal(binding.phase, 'ready')
  assert.equal(f.rt.taskSessionDestination(first, 'a', 'bot'), 'next-part')
  assert.equal(binding.parts[0].sessionId, first)
  assert.equal(binding.transition, undefined)
})

test('an interrupted switch cannot silently allocate a second successor', async () => {
  const f = fixture(), binding = await f.rt.taskSessionForWork(f.input)
  const job = { carry: [] }
  await f.rt.beginTaskSessionSwitch(binding.sessionId, job)
  await assert.rejects(f.rt.beginTaskSessionSwitch(binding.sessionId, job), /uncertain/)
  assert.equal(f.created.length, 1)
})

test('task bindings, checkpoint drafts and prepared successors survive the real split storage', async t => {
  const f = fixture(), binding = await f.rt.taskSessionForWork(f.input)
  binding.checkpoint = { compactionId: 'cp', text: 'F1 read-1 next action', unknown: { preserve: true } }
  binding.checkpointDraft = { text: 'draft', previousCheckpointId: 'cp' }
  binding.transition = { operationId: 'op', fromSessionId: binding.sessionId, toSessionId: 'next', state: 'prepared' }
  binding.extension = { preserve: true }
  const home = mkdtempSync(join(tmpdir(), 'task-sessions-storage-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const storage = splitTeamStorage(home)
  const team = { version: 1, rooms: { r: f.room }, bots: {} }
  storage.import(team, () => {})
  const restored = storage.read()
  assert.deepEqual(restored.rooms.r.projectCards.a.taskSessions, f.room.projectCards.a.taskSessions)
  restored.rooms.r.projectCards.a.taskSessions[binding.id].transition.state = 'unknown'
  await storage.write(restored, () => {})
  assert.equal(storage.read().rooms.r.projectCards.a.taskSessions[binding.id].transition.state, 'unknown')
})

test('a scoped coordination appointment denies its former group manager', async () => {
  const f = fixture()
  assert.equal(f.rt.taskManagerSession('mixed', f.room, 'a', 'bot'), true)
  const binding = await f.rt.taskSessionForWork(f.input)
  assert.equal(f.rt.taskManagerSession('mixed', f.room, 'a', 'bot'), false)
  assert.equal(f.rt.taskManagerSession(binding.sessionId, f.room, 'a', 'bot'), true)
  assert.equal(f.rt.taskManagerSession(binding.sessionId, f.room, 'b', 'bot'), false)
})

test('concurrent first notices to a replacement coordinator reserve one new appointment', async () => {
  const f = fixture(), card = f.room.projectCards.a
  card.managementHandoff = { toId: 'previous', sessionRouting: 'task_binding', sessionBindingId: 'previous-binding' }
  const sessions = await Promise.all(Array.from({ length: 4 }, () => f.rt.taskCoordinationSession(f.room, card, 'bot')))
  assert.equal(new Set(sessions).size, 1)
  assert.equal(f.created.length, 1)
  const first = Object.values(card.taskSessions)[0]
  first.phase = 'closed'
  const next = await f.rt.taskCoordinationSession(f.room, card, 'bot')
  assert.notEqual(next, first.sessionId)
})

test('saved missing execution and coordination bindings never allocate replacements', async () => {
  const f = fixture(), card = f.room.projectCards.a
  card.rounds.push({ dispatchId: 'dispatch-1', ownerId: 'bot', sessionRouting: 'task_binding', sessionBindingId: 'lost' })
  await assert.rejects(f.rt.taskSessionForWork({ ...f.input, purpose: 'execution', workId: 'dispatch-1' }), /missing|mismatched/)
  card.managementHandoff = { toId: 'bot', sessionRouting: 'task_binding', sessionBindingId: 'lost' }
  await assert.rejects(f.rt.taskCoordinationSession(f.room, card, 'bot'), /missing/)
  assert.equal(f.created.length, 0)
})

test('queued allocation attaches the binding to the current round object', async () => {
  const f = fixture(), card = f.room.projectCards.a
  const detached = { dispatchId: 'execution-1', ownerId: 'bot', sessionRouting: 'task_binding' }
  card.rounds = [detached]
  let release
  const gate = new Promise(resolve => { release = resolve }), save = f.rt.save
  let first = true
  f.rt.save = async options => { if (first) { first = false; await gate } return save(options) }
  const allocation = f.rt.taskSessionForWork({ ...f.input, purpose: 'execution', workId: 'execution-1' })
  const replacement = { ...detached }; card.rounds = [replacement]; release()
  const binding = await allocation
  assert.equal(replacement.sessionBindingId, binding.id)
  assert.equal(detached.sessionBindingId, undefined)
})

test('creation cannot publish ready after its round loses the reserved binding reference', async () => {
  const f = fixture(), card = f.room.projectCards.a
  card.rounds = [{ dispatchId: 'execution-1', ownerId: 'bot', sessionRouting: 'task_binding' }]
  let release, entered
  const gate = new Promise(resolve => { release = resolve }), started = new Promise(resolve => { entered = resolve })
  f.rt.makeWorkPart = async () => { entered(); await gate; return { freshId: 'unused-fresh' } }
  const allocation = f.rt.taskSessionForWork({ ...f.input, purpose: 'execution', workId: 'execution-1' })
  await started
  card.rounds = [{ dispatchId: 'execution-1', ownerId: 'bot', sessionRouting: 'task_binding' }]; release()
  await assert.rejects(allocation, /no longer current/)
  assert.deepEqual(f.archived, ['unused-fresh'])
  assert.equal(Object.values(card.taskSessions)[0].phase, 'unknown')
})

for (const corruption of ['wrong-purpose', 'wrong-bot', 'closed', 'wrong-appointment']) test(`handoff ${corruption} cannot resolve through another coordination binding`, async () => {
  const f = fixture(), card = f.room.projectCards.a, binding = await f.rt.taskSessionForWork(f.input)
  card.managementHandoff = { toId: 'bot', sessionRouting: 'task_binding', sessionBindingId: binding.id }
  if (corruption === 'wrong-purpose') binding.purpose = 'execution'
  if (corruption === 'wrong-bot') binding.botId = 'admin'
  if (corruption === 'closed') binding.phase = 'closed'
  if (corruption === 'wrong-appointment') { card.taskSessions.other = { ...binding, id: 'other', workId: 'other-work' }; card.managementHandoff.sessionBindingId = 'other' }
  await assert.rejects(f.rt.taskCoordinationSession(f.room, card, 'bot'), /mismatch|Conflicting/)
  assert.equal(f.created.length, 1)
})

test('legacy binding omission and explicit null survive split storage exactly', t => {
  const f = fixture(), home = mkdtempSync(join(tmpdir(), 'task-binding-shape-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  f.room.projectCards.a.taskSessions = { sparse: { id: 'sparse', botId: 'bot', purpose: 'coordination', workId: 'old', phase: 'unknown', createdAt: 1, sessionId: null, arbitrary: null } }
  const storage = splitTeamStorage(home), team = { version: 1, rooms: { r: f.room }, bots: {} }
  storage.import(team, () => {})
  assert.deepEqual(storage.read().rooms.r.projectCards.a.taskSessions, f.room.projectCards.a.taskSessions)
})

test('an invalid physical creation response cannot claim or archive another conversation', async () => {
  const f = fixture()
  f.rt.pastOwners.set('known-past', { botId: 'admin' })
  f.rt.makeWorkPart = async () => ({ freshId: 'known-past' })
  await assert.rejects(f.rt.taskSessionForWork(f.input), /existing conversation/)
  assert.deepEqual(f.archived, [])
  assert.equal(Object.values(f.room.projectCards.a.taskSessions)[0].phase, 'unknown')
})
