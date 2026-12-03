import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { splitTeamStorage } from '../src/host/team-storage/split.js'

const guard = () => {}
const make = t => {
  const home = mkdtempSync(join(tmpdir(), 'team-role-storage-'))
  t.after(() => rmSync(home, { recursive: true, force: true }))
  return { home, dir: join(home, 'state'), storage: splitTeamStorage(home) }
}
const team = () => ({
  version: 1,
  roleDefinitions: {
    development: { id: 'development', name: 'Development', version: 2, source: 'built-in', enabled: true, protected: false, tools: ['read_file', 'project_task'] },
    testing: { id: 'testing', name: 'Testing', version: 1, enabled: false, protected: true },
  },
  rolePromptVersions: [
    { roleId: 'development', id: 'default', version: 1, content: 'Old prompt', createdBy: 'admin', createdAt: 1 },
    { roleId: 'development', id: 'default', version: 2, content: 'New prompt', createdBy: 'admin', createdAt: 2 },
  ],
  roleApiBindings: [{ roleId: 'development', version: 1, actions: ['project_task submit'], stages: ['development'] }],
  roleConfigEvents: [{ id: 'catalog-event', entityType: 'prompt', entityId: 'development/default', version: 2, actor: 'admin', at: 2 }],
  bots: { admin: { id: 'admin', role: 'unchanged personal label' }, dev: { id: 'dev' }, tester: { id: 'tester' } },
  rooms: {
    a: {
      id: 'a', admin: 'admin', projectAssistantId: 'tester', members: ['admin', 'dev', 'tester'],
      memberRoles: [
        { botId: 'dev', roleId: 'development', enabled: true, assignedBy: 'admin', assignedAt: 3, version: 4 },
        { botId: 'tester', roleId: 'testing', enabled: false, assignedBy: 'admin', assignedAt: 3, version: 4 },
        { botId: 'dev', roleId: 'git-integration', enabled: true, assignedBy: 'admin', assignedAt: 3, version: 4 },
      ],
      roleConfigEvents: [{ id: 'room-event', entityType: 'member-role', entityId: 'dev/development', actor: 'admin', at: 3 }],
      projectCards: { p: { id: 'p', roleSnapshots: [{ id: 'card-snapshot', roleId: 'development', roleVersion: 2, promptId: 'default', promptVersion: 1, promptBody: 'Old prompt', botId: 'dev', stage: 'development', itemId: 'build', adoptedAt: 4 }],
        rounds: [{ ownerId: 'dev', roleSnapshots: [{ id: 'round-snapshot', roleId: 'development', roleVersion: 2, promptId: 'default', promptVersion: 2, promptBody: 'New prompt', botId: 'dev', stage: 'development', itemId: 'build', adoptedAt: 5 }] }] } },
    },
    b: { id: 'b', admin: 'admin', members: ['admin', 'dev'], memberRoles: [{ botId: 'dev', roleId: 'testing', enabled: true, version: 1 }] },
  },
})

test('role directory, prompt history, room assignments and adopted snapshots use separate SQLite tables', t => {
  const { dir, storage } = make(t)
  const value = team()
  storage.import(value, guard)
  assert.deepEqual(storage.read(), value)
  assert.equal(storage.read().roleDefinitions.development.protected, false)
  assert.deepEqual(storage.read().roleDefinitions.development.tools, ['read_file', 'project_task'])
  const catalog = new DatabaseSync(join(dir, 'catalog.sqlite'), { readOnly: true })
  const a = new DatabaseSync(join(dir, 'rooms', 'id-a', 'room.sqlite'), { readOnly: true })
  const b = new DatabaseSync(join(dir, 'rooms', 'id-b', 'room.sqlite'), { readOnly: true })
  try {
    assert.deepEqual(catalog.prepare('SELECT role_id, prompt_id, version, body FROM role_prompt_versions ORDER BY version').all().map(row => ({ ...row })), [
      { role_id: 'development', prompt_id: 'default', version: 1, body: 'Old prompt' },
      { role_id: 'development', prompt_id: 'default', version: 2, body: 'New prompt' },
    ])
    assert.equal(a.prepare('SELECT count(*) AS count FROM group_member_roles').get().count, 3)
    assert.equal(a.prepare('SELECT count(*) AS count FROM task_role_snapshots').get().count, 2)
    assert.equal(b.prepare('SELECT count(*) AS count FROM group_member_roles').get().count, 1)
    assert.equal(a.prepare('SELECT count(*) AS count FROM role_config_events').get().count, 1)
    assert.equal(a.prepare('SELECT admin_bot_id FROM rooms').get().admin_bot_id, 'admin')
  } finally { catalog.close(); a.close(); b.close() }
})

test('a structural room save preserves false, true and absent protected role flags', t => {
  const { storage } = make(t)
  const value = team()
  value.roleDefinitions['git-integration'] = { id: 'git-integration', version: 1, enabled: true }
  storage.import(value, guard)
  value.rooms.c = { id: 'c', members: ['admin', 'dev'], admin: 'admin', memberRoles: [] }
  storage.write(value, guard)
  assert.deepEqual(storage.read(), value)
  assert.equal(storage.read().roleDefinitions.development.protected, false)
  assert.deepEqual(storage.read().roleDefinitions.development.tools, ['read_file', 'project_task'])
  assert.equal(storage.read().roleDefinitions.testing.protected, true)
  assert.equal(Object.hasOwn(storage.read().roleDefinitions['git-integration'], 'protected'), false)
})

test('mixed-role versions, configuration events and adoption arrays keep append order through structural rebuilds', t => {
  const { storage } = make(t)
  const value = team()
  value.rolePromptVersions.reverse()
  value.rolePromptVersions.push({ roleId: 'testing', id: 'test-default', version: 1, content: 'Test prompt' })
  value.roleApiBindings.push({ roleId: 'testing', version: 1, actions: ['submit'], stages: ['testing'] })
  value.roleApiBindings.reverse()
  value.roleConfigEvents = [{ id: 'z-event', actor: 'user' }, { id: 'a-event', actor: 'user' }]
  value.rooms.a.roleConfigEvents = [{ id: 'z-room-event' }, { id: 'a-room-event' }]
  value.rooms.a.memberRoles.reverse()
  value.rooms.a.projectCards.p.roleSnapshots = [{ id: 'z-adoption' }, { id: 'a-adoption' }]
  value.rooms.a.projectCards.p.rounds[0].roleSnapshots = [{ id: 'z-round-adoption' }, { id: 'a-round-adoption' }]
  storage.import(value, guard)
  assert.deepEqual(storage.read(), value)
  value.rolePromptVersions.push({ roleId: 'development', id: 'default', version: 3, content: 'Another appended version' })
  value.rooms.c = { id: 'c', members: [], memberRoles: [] }
  storage.write(value, guard)
  assert.deepEqual(storage.read(), value)
})

test('explicit empty role collections remain present after structural rebuild', t => {
  const { storage } = make(t)
  const value = { version: 1, roleDefinitions: {}, rolePromptVersions: [], roleApiBindings: [], roleConfigEvents: [], bots: {}, rooms: {
    a: { id: 'a', members: [], memberRoles: [], roleConfigEvents: [], projectCards: { p: { id: 'p', roleSnapshots: [], rounds: [{ roleSnapshots: [] }] } } },
  } }
  storage.import(value, guard)
  assert.deepEqual(storage.read(), value)
})

test('old catalog and room versions upgrade on the next guarded write without rewriting historical prompt adoption', t => {
  const { dir, storage } = make(t)
  const value = team()
  storage.import(value, guard)
  const catalog = new DatabaseSync(join(dir, 'catalog.sqlite'))
  const room = new DatabaseSync(join(dir, 'rooms', 'id-a', 'room.sqlite'))
  try {
    catalog.exec('DROP TABLE role_config_events; DROP TABLE role_api_bindings; DROP TABLE role_prompt_versions; DROP TABLE role_definitions; PRAGMA user_version=1')
    room.exec('DROP TABLE task_session_bindings; DROP TABLE task_role_snapshots; DROP TABLE role_config_events; DROP TABLE group_member_roles; PRAGMA user_version=9')
  } finally { catalog.close(); room.close() }
  const before = storage.read()
  assert.equal(before.rooms.a.admin, 'admin')
  value.rolePromptVersions.push({ roleId: 'development', id: 'default', version: 3, content: 'Latest prompt', createdAt: 6 })
  storage.write(value, guard)
  const restored = storage.read()
  assert.equal(restored.rolePromptVersions.at(-1).content, 'Latest prompt')
  assert.equal(restored.rooms.a.projectCards.p.roleSnapshots[0].promptBody, 'Old prompt')
  const afterCatalog = new DatabaseSync(join(dir, 'catalog.sqlite'), { readOnly: true })
  const afterRoom = new DatabaseSync(join(dir, 'rooms', 'id-a', 'room.sqlite'), { readOnly: true })
  try {
    assert.equal(afterCatalog.prepare('PRAGMA user_version').get().user_version, 2)
    assert.equal(afterRoom.prepare('PRAGMA user_version').get().user_version, 12)
    assert.deepEqual(afterRoom.prepare('PRAGMA foreign_key_check').all(), [])
  } finally { afterCatalog.close(); afterRoom.close() }
})

test('legacy task role bindings migrate only ordinary professional memberships', t => {
  const { storage } = make(t)
  const value = {
    version: 1, bots: { admin: { id: 'admin' }, assistant: { id: 'assistant' }, dev: { id: 'dev' } },
    rooms: { r: { id: 'r', admin: 'admin', projectAssistantId: 'assistant', members: ['admin', 'assistant', 'dev'],
      taskRoleBindings: { version: 7, roles: {
        reception: { enabled: true, members: ['dev'] }, coordination: { enabled: true, members: ['dev'] },
        development: { enabled: true, members: ['dev', 'outsider'] }, testing: { enabled: true, members: ['assistant'] },
        'git-integration': { enabled: false, members: ['dev'] },
      } } } },
  }
  storage.import(value, guard)
  const restored = storage.read().rooms.r
  assert.equal(restored.admin, 'admin')
  assert.equal(restored.projectAssistantId, 'assistant')
  assert.deepEqual(restored.memberRoles, [
    { botId: 'dev', roleId: 'development', enabled: true, version: 7 },
    { botId: 'assistant', roleId: 'testing', enabled: true, version: 7 },
  ])
})
