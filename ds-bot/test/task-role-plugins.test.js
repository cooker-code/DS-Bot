import assert from 'node:assert/strict'
import test from 'node:test'
import { install, knowledgeSkillsFor, roleBindingsForRoom, snapshotTaskRoles, taskRoleAllows, taskRoleForNode } from '../src/host/task-role-plugins.js'
import { P08_MISSING_FORMAL_RESULT, taskRoleEventContext, taskRolePromptText } from '../src/host/task-role-prompts.js'

const room = (overrides = {}) => ({ id: 'room', admin: 'admin', members: ['admin', 'assistant', 'dev', 'tester', 'git'], projectAssistantId: 'assistant', ...overrides })
const policy = (overrides = {}) => ({
  development: { required: true }, testing: { required: false, reason: 'Not selected' }, integration: { required: false, reason: 'No Git' }, ...overrides,
})

test('default bindings put intake and coordination in their configured management roles', () => {
  const bindings = roleBindingsForRoom(room())
  assert.deepEqual(bindings.roles.reception.members, ['admin'])
  assert.deepEqual(bindings.roles.coordination.members, ['assistant'])
  assert.equal(taskRoleAllows({ roles: bindings.roles }, 'development', 'dev'), true)
  assert.equal(bindings.roles.testing.enabled, false)
})

test('snapshot validates stage owner, freezes required testing and rejects its producer', () => {
  const configured = room({ taskRoleBindings: { version: 3, roles: {
    reception: { enabled: true, members: ['admin'] }, coordination: { enabled: true, members: ['assistant'] },
    development: { enabled: true, members: ['dev'] }, testing: { enabled: true, members: ['tester', 'dev'] },
    'git-integration': { enabled: true, members: ['git'] },
  }, integrationAuthorizations: [] } })
  const nodes = [
    { itemId: 'build', stage: 'development', ownerId: 'dev', dependsOn: [] },
    { itemId: 'test', stage: 'testing', ownerId: 'tester', dependsOn: [1] },
  ]
  const snapshot = snapshotTaskRoles(configured, policy({ testing: { required: true } }), nodes)
  assert.equal(snapshot.version, 3)
  assert.equal(snapshot.testingRequired, true)
  assert.equal(taskRoleAllows(snapshot, 'testing', 'tester'), true)
  assert.throws(() => snapshotTaskRoles(configured, policy({ testing: { required: true } }), [{ ...nodes[0] }, { ...nodes[1], ownerId: 'dev' }]), /independent/)
  assert.throws(() => snapshotTaskRoles(configured, policy(), [{ ...nodes[0], ownerId: 'tester' }]), /not configured/)
})

test('snapshot freezes a referenced user integration authorization but lets independent development start while authorization is pending', () => {
  const authorization = { id: 'user-auth', repository: 'repo', targetKind: 'local', targetRef: 'main', operations: ['merge'], by: 'user' }
  const configured = room({ taskRoleBindings: { ...roleBindingsForRoom(room()), version: 2, integrationAuthorizations: [authorization] } })
  const snapshot = snapshotTaskRoles(configured, policy({ integration: { required: true, authorizationId: 'user-auth' } }), [])
  assert.deepEqual(snapshot.integrationAuthorization, authorization)
  const pending = snapshotTaskRoles(room(), policy({ integration: { required: true } }), [])
  assert.equal(pending.integrationAuthorization, undefined)
  assert.throws(() => snapshotTaskRoles(room(), policy({ integration: { required: true, authorizationId: 'missing' } }), []), /not saved/)
})

test('an invalid appointed assistant does not silently become an administrator coordinator', () => {
  const bindings = roleBindingsForRoom(room({ projectAssistantId: 'missing' }))
  assert.equal(bindings.roles.coordination.enabled, false)
  assert.deepEqual(bindings.roles.coordination.members, [])
})

test('authenticated role binding save keeps an unchanged user authorization and rejects a false coordinator appointment', async () => {
  const authorization = { id: 'user-auth', repository: 'repo', targetKind: 'local', targetRef: 'main', operations: ['merge'], by: 'user' }
  const configured = room({ taskRoleBindings: { ...roleBindingsForRoom(room()), version: 4, integrationAuthorizations: [authorization] } })
  const rt = {
    state: { capabilities: { items: {} } }, groupOwners: new Map(), pastOwners: new Map(),
    roomOf: id => id === configured.id ? configured : undefined, botOf: () => undefined,
    selfOf: () => undefined, load: async () => {},
    save: async ({ mutate }) => { mutate() },
  }
  install(rt)
  const saved = await rt.setTaskRoleBindings('room', { expectedVersion: 4, integrationAuthorizations: [authorization] })
  assert.equal(saved.integrationAuthorizations[0].id, 'user-auth')
  const required = await rt.setTaskRoleBindings('room', { expectedVersion: 5, testingRequired: true })
  assert.equal(required.testingRequired, true)
  assert.throws(() => snapshotTaskRoles(configured, policy(), []), /requires testing/)
  await assert.rejects(() => rt.setTaskRoleBindings('room', { expectedVersion: 6, roles: { coordination: { members: ['dev'] } } }), /appointed coordinator/)
})

test('skill discovery expands only enabled skills and prompts bind operational rules to configured roles', () => {
  const library = {
    guide: { name: 'guide', kind: 'skill', description: 'Project guide' },
    pack: { name: 'pack', kind: 'pack', items: ['guide'] },
    tool: { name: 'tool', kind: 'mcp' },
  }
  assert.deepEqual(knowledgeSkillsFor({ capabilities: ['pack', 'tool'] }, library), [{ name: 'guide', description: 'Project guide' }])
  assert.equal(taskRoleForNode({ stage: 'integration' }), 'git-integration')
  const prompt = taskRolePromptText(['coordination', 'testing'])
  assert.match(prompt, /Formal task protocol/)
  assert.match(prompt, /Load only relevant enabled skills/)
  assert.match(prompt, /independently of its producer/)
  assert.match(prompt, /resolve_issue/)
  assert.doesNotMatch(prompt, /Development role/)
  assert.match(P08_MISSING_FORMAL_RESULT, /no formal result/)
  assert.match(taskRoleEventContext({ card: { id: 'task-1', lifecycle: { requirements: { version: 2 } } }, node: { itemId: 'build', stage: 'development', workDir: '/tmp/work' }, round: { number: 1 }, role: 'development', returnTo: 'the coordinator' }), /Task context \(host supplied\)/)
})

test('execution role prompt is resolved from its own card when two cards reuse a plan version', () => {
  const shared = room({ projectCards: {
    develop: { plans: [{ version: 1, nodes: [{ stage: 'development' }] }], rounds: [{ ownerId: 'dev', executionSession: 'dev-session', planNode: { version: 1, node: 1 } }] },
    test: { plans: [{ version: 1, nodes: [{ stage: 'testing' }] }], rounds: [{ ownerId: 'tester', executionSession: 'test-session', planNode: { version: 1, node: 1 } }] },
  } })
  const rt = { state: { capabilities: { items: {} } }, groupOwners: new Map([['dev-session', { roomId: 'room' }], ['test-session', { roomId: 'room' }]]),
    pastOwners: new Map(), roomOf: id => id === 'room' ? shared : undefined, selfOf: id => id === 'dev-session' ? 'dev' : id === 'test-session' ? 'tester' : undefined,
    botOf: () => undefined, load: async () => {}, save: async ({ mutate }) => mutate() }
  install(rt)
  assert.match(rt.taskRolePrompt('dev-session'), /Development role/)
  assert.doesNotMatch(rt.taskRolePrompt('dev-session'), /Testing role/)
  assert.match(rt.taskRolePrompt('test-session'), /Testing role/)
  assert.doesNotMatch(rt.taskRolePrompt('test-session'), /Development role/)
})
