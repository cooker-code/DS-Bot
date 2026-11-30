import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { createRuntime } from '../index.js'
import { fakeContext } from './fake-ctx.js'
import { install as installRoster } from '../src/host/roster.js'
import { install as installRoles, roleBindingsForRoom } from '../src/host/task-role-plugins.js'
import { reportTaskIssue } from '../src/host/project-lifecycle.js'
import { splitTeamStorage } from '../src/host/team-storage/split.js'

const state = () => ({ version: 1, revision: 0, mainBotIds: ['admin'], bots: {
  admin: { id: 'admin', name: 'Admin' }, assistant: { id: 'assistant', name: 'Assistant' }, developer: { id: 'developer', name: 'Developer' }, tester: { id: 'tester', name: 'Tester' },
}, rooms: { room: { id: 'room', name: 'Role test', named: true, mode: 'admin', admin: 'admin', projectAssistantId: 'assistant', members: ['admin', 'assistant', 'developer', 'tester'],
  memberRoles: [{ botId: 'developer', roleId: 'development', enabled: true, version: 3 }, { botId: 'tester', roleId: 'testing', enabled: true, version: 3 }], memberRoleVersion: 3,
  taskRoleBindings: { version: 3, testingRequired: true, integrationAuthorizations: [] }, projectCards: { task: { id: 'task', rounds: [], plans: [{ version: 1, at: 1, by: 'assistant', nodes: [
    { no: 1, title: 'Implement', ownerId: 'developer', stage: 'development', deliveryKind: 'document', instructions: 'Implement.', deliverable: 'Implementation evidence', acceptance: 'Implementation saved', dependsOn: [] },
    { no: 2, title: 'Test', ownerId: 'tester', stage: 'testing', deliveryKind: 'document', independentReview: true, instructions: 'Test.', deliverable: 'Test evidence', acceptance: 'Test saved', dependsOn: [1] },
  ] }], planItemLinks: { '1:1': '1:1', '1:2': '1:2' }, lifecycle: { schemaVersion: 1, stages: { overall: { state: 'pending' } }, issues: [] } } },
} } })

function host(t) {
  const home = mkdtempSync(join(tmpdir(), 'ds-bot-role-membership-'))
  const storage = splitTeamStorage(home), saved = state()
  // This fixture's card is deliberately minimal for the role-issue boundary;
  // persist the membership contract through the real split storage separately.
  const storageState = () => ({ ...saved, rooms: { room: { ...saved.rooms.room, projectCards: {} } } })
  storage.import(storageState(), () => {})
  const rt = { state: saved, groupOwners: new Map(), pastOwners: new Map(), roomOf: id => saved.rooms[id], botOf: id => saved.bots[id],
    isMain: id => id === 'admin', isAdminOf: (room, id) => room.admin === id, checkNoPrivate: () => {}, findRooms: () => [], own: (object, key) => Object.hasOwn(object ?? {}, key) ? object[key] : undefined,
    cleanRoomPermission: value => value, privateClash: async () => undefined, dropGroupSession: () => {}, taskLifecycleChanged: async (roomId, taskId) => { rt.changed.push([roomId, taskId]) }, changed: [],
    projectLifecycleView: card => ({ todos: card.plans.at(-1).nodes.map(node => ({ itemId: `1:${node.no}`, round: node.no, status: 'pending' })) }),
    recordLifecycleIssue(room, card, args, actor) { const result = reportTaskIssue(card, args, actor); const issue = card.lifecycle.issues.find(item => item.id === result.issue.id); issue.coordinatorId = room.projectAssistantId; issue.notification = { state: 'pending' }; return result },
    ctx: { effect: () => {}, workspaceRegistry: { archiveSession: async () => {} }, sessionTitle: { rename: async () => {} } }, defaults: {},
  }
  rt.save = async ({ mutate } = {}) => {
    const undo = mutate?.()
    try { storage.write(storageState(), () => {}) }
    catch (error) { undo?.(); throw error }
  }
  installRoles(rt)
  installRoster(rt)
  t.after(() => rmSync(home, { recursive: true, force: true }))
  return { rt, storage }
}

test('removing a member disables its professional roles in the same SQLite save, keeps required testing and routes the issue to the appointed assistant', async t => {
  const { rt, storage } = host(t)
  await rt.updateRoom('room', { remove: ['tester'] })
  const room = rt.state.rooms.room
  assert.deepEqual(room.members, ['admin', 'assistant', 'developer'])
  assert.equal(room.memberRoles.find(item => item.botId === 'tester' && item.roleId === 'testing').enabled, false)
  assert.equal(room.memberRoleVersion, 4)
  assert.equal(room.taskRoleBindings.version, 4)
  assert.equal(room.projectCards.task.lifecycle.issues[0].kind, 'role_removed')
  assert.equal(room.projectCards.task.lifecycle.issues[0].coordinatorId, 'assistant')
  assert.equal(room.projectCards.task.lifecycle.issues[0].stage, 'testing')
  assert.equal(rt.changed[0][1], 'task')
  const restarted = storage.read().rooms.room
  assert.equal(restarted.memberRoles.find(item => item.botId === 'tester' && item.roleId === 'testing').enabled, false)
  const db = new DatabaseSync(join(storage.path, '..', 'rooms', 'id-room', 'room.sqlite'), { readOnly: true })
  try {
    const event = db.prepare("SELECT version, before_json, after_json FROM role_config_events WHERE entity_type = 'member-role'").get()
    assert.equal(event.version, 4)
    assert.ok(Array.isArray(JSON.parse(event.before_json)))
    assert.ok(Array.isArray(JSON.parse(event.after_json)))
  } finally { db.close() }
  restarted.members.push('tester')
  assert.equal(roleBindingsForRoom(restarted).roles.testing.enabled, false, 'rejoining must not restore an explicit professional role')
})

test('a failed membership save restores members, role records, versions and lifecycle issues together', async t => {
  const { rt, storage } = host(t)
  const before = structuredClone(rt.state.rooms.room)
  const write = storage.write
  storage.write = () => { throw new Error('locked') }
  try { await assert.rejects(rt.updateRoom('room', { remove: ['tester'], notice: 'This entire combined update must roll back.', permission: 'strict' }), /locked/) }
  finally { storage.write = write }
  assert.deepEqual(rt.state.rooms.room, before)
})

test('a combined member and folder request validates the folder before changing any membership', async t => {
  const { rt, storage } = host(t)
  const before = structuredClone(rt.state.rooms.room)
  rt.cleanWorkDir = async () => { throw new Error('The folder is unavailable.') }
  await assert.rejects(rt.updateRoom('room', { remove: ['tester'], workDir: '/unavailable' }), /folder is unavailable/)
  assert.deepEqual(rt.state.rooms.room, before)
  assert.ok(storage.read().rooms.room.members.includes('tester'))
})

test('combined membership and other configuration is persisted with one atomic write', async t => {
  const { rt, storage } = host(t)
  const write = storage.write.bind(storage)
  let writes = 0
  storage.write = (...args) => { writes++; return write(...args) }
  await rt.updateRoom('room', { remove: ['tester'], notice: 'Updated in the same transaction.', permission: 'strict' })
  assert.equal(writes, 1)
  const restored = storage.read().rooms.room
  assert.equal(restored.notice, 'Updated in the same transaction.')
  assert.equal(restored.permission, 'strict')
  assert.equal(restored.members.includes('tester'), false)
  assert.equal(restored.memberRoles.find(record => record.botId === 'tester').enabled, false)
})

test('the update-room API persists a lifecycle role removal and disabled membership across restart', async () => {
  const home = mkdtempSync(join(tmpdir(), 'ds-bot-role-membership-runtime-'))
  const value = state()
  const room = value.rooms.room
  room.id = 'r'; delete value.rooms.room; value.rooms.r = room
  room.name = 'Runtime'; room.taskManagementEnabled = true; room.sessions = { admin: 'ga', assistant: 'gm', developer: 'gd', tester: 'gt' }
  room.projectInbox = [{ id: 'intake', seq: 1, receivedAt: 1, status: 'pending', title: 'Test membership removal' }]
  room.projectCards = {}; value.mainBotIds = ['admin']; value.bots.admin.sessionId = 'admin'; value.bots.assistant.sessionId = 'assistant'; value.bots.developer.sessionId = 'developer'; value.bots.tester.sessionId = 'tester'
  const storage = splitTeamStorage(home); storage.import(value, () => {})
  const agents = new Map(), agent = id => agents.get(id) ?? agents.set(id, { status: 'idle', session: { id, requestHeader() {} }, inbox: { nextStep: [], nextTurn: [], remove: () => false }, calls: [], followup(message) { this.calls.push(message) }, steer(message) { this.calls.push(message) }, cancel() {} }).get(id)
  let ctx, rt, route
  const boot = () => {
    ctx = fakeContext({ services: { workingDirectory: { async set() {}, get() {} } } })
    Object.assign(ctx, { workspaceRegistry: { get: () => undefined, list: () => [], resolveByPath: async () => undefined, create: async () => ({ id: 'w' }), archiveSession: async () => {} }, sessions: { flush: async () => {} }, sessionTitle: { rename: async () => {} }, llm: { listProviders: () => [], listModels: async () => [], resolveModelInfo: async () => ({}) }, sessionController: { resolveAgent: async id => ({ agent: agent(id) }), create: async () => ({ sessionId: 'background' }), page: async () => ({ records: [], hasMore: false }), selectModel: async () => {} } })
    const register = ctx.connection.fetch.register; ctx.connection.fetch.register = options => { route = options; return register(options) }
    rt = createRuntime(ctx, { home })
  }
  const call = async (endpoint, payload) => (await route.fetch(new Request('http://localhost/api/bot', { method: 'POST', body: JSON.stringify({ endpoint, payload }) }))).json()
  try {
    boot(); rt.ledger.append('group-r', { seq: 1, who: 'User', intakeId: 'intake', text: 'Test member removal.' })
    await rt.teamTools.find(item => item.name === 'list_bots').execute({}, { agent: { id: 'admin' } })
    const project = async (args, id, source) => JSON.parse(await rt.teamTools.find(item => item.name === 'project_task').execute(args, { agent: { id }, projectContext: source }))
    const intake = { kind: 'user', role: 'request', roomId: 'r', intakeId: 'intake', intakeSeq: 1 }
    const delegated = await project({ action: 'delegate', plan: 'Test role removal.', classificationReason: 'A durable test contract is required.' }, 'ga', intake)
    const card = rt.state.rooms.r.projectCards[delegated.taskId], manager = { kind: 'request', role: 'request', roomId: 'r', taskId: delegated.taskId }
    await project({ action: 'submit_requirements', taskId: delegated.taskId, version: 1, expectedRevision: card.lifecycle.revision, requirementsVersion: 2, plan: 'Develop then independently test.', acceptance: 'Testing remains required.', analysisSources: ['group intake #1'], completionPolicy: { development: { required: true }, testing: { required: true, independent: true }, integration: { required: false, reason: 'No Git work.' }, humanAcceptanceRequired: false }, nodes: [
      { title: 'Develop', ownerId: 'developer', stage: 'development', deliveryKind: 'document', instructions: 'Develop.', deliverable: 'Development result', acceptance: 'Saved', dependsOn: [] },
      { title: 'Test', ownerId: 'tester', stage: 'testing', deliveryKind: 'document', independentReview: true, instructions: 'Test.', deliverable: 'Testing result', acceptance: 'Saved', dependsOn: [1] },
    ] }, 'gm', manager)
    await rt.waitForLifecycleIdle()
    const locked = new DatabaseSync(join(home, 'state', 'catalog.sqlite'))
    const originalNotice = rt.state.rooms.r.notice
    try {
      locked.exec('BEGIN IMMEDIATE')
      const failed = await call('update-room', { id: 'r', remove: ['tester'], notice: 'This request must not partly succeed.' })
      assert.equal(failed.ok, false)
      assert.ok(rt.state.rooms.r.members.includes('tester'))
      assert.equal(rt.state.rooms.r.notice, originalNotice)
      assert.equal(rt.getTaskRoleBindings(rt.state.rooms.r).roles.testing.enabled, true)
      assert.ok(rt.state.rooms.r.sessions.tester)
    } finally { locked.close() }
    const removed = await call('update-room', { id: 'r', remove: ['tester'], notice: 'The member and this notice changed together.' })
    assert.equal(removed.ok, true)
    const db = new DatabaseSync(join(home, 'state', 'rooms', 'id-r', 'room.sqlite'), { readOnly: true })
    try {
      assert.equal(db.prepare("SELECT enabled FROM group_member_roles WHERE bot_id = 'tester' AND role_id = 'testing'").get().enabled, 0)
      assert.equal(db.prepare("SELECT count(*) AS count FROM tasks WHERE extra_json LIKE '%role_removed%'").get().count, 1)
      assert.equal(JSON.parse(db.prepare('SELECT sessions_json FROM rooms').get().sessions_json).tester, undefined)
      assert.equal(db.prepare('SELECT notice FROM rooms').get().notice, 'The member and this notice changed together.')
    } finally { db.close() }
    await rt.waitForLifecycleIdle?.(); await ctx.dispose(); boot(); await rt.load()
    const restored = rt.state.rooms.r
    assert.equal(restored.projectCards[delegated.taskId].lifecycle.issues.some(issue => issue.kind === 'role_removed'), true)
    assert.equal((await call('update-room', { id: 'r', add: ['tester'] })).ok, true)
    assert.equal(rt.getTaskRoleBindings(rt.state.rooms.r).roles.testing.enabled, false)
  } finally { await rt?.waitForLifecycleIdle?.(); await ctx?.dispose(); rmSync(home, { recursive: true, force: true }) }
})

test('removing a member from a pre-role group preserves the remaining legacy execution roles across restart', async t => {
  const { rt, storage } = host(t)
  const room = rt.state.rooms.room
  delete room.memberRoles
  delete room.memberRoleVersion
  delete room.taskRoleBindings
  room.projectCards = {}
  await rt.updateRoom('room', { remove: ['tester'] })
  const restored = storage.read().rooms.room
  for (const role of ['development', 'git-integration']) {
    assert.deepEqual(roleBindingsForRoom(restored).roles[role].members, ['admin', 'assistant', 'developer'])
  }
  restored.members.push('tester')
  assert.equal(roleBindingsForRoom(restored).roles.development.members.includes('tester'), false)
  assert.deepEqual(roleBindingsForRoom(restored).roles.testing.members, [])
})
