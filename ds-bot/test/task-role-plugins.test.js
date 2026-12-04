import assert from 'node:assert/strict'
import test from 'node:test'
import { install, knowledgeSkillsFor, roleBindingsForRoom, snapshotTaskRoles, taskRoleAllows, taskRoleForNode } from '../src/host/task-role-plugins.js'
import { P08_MISSING_FORMAL_RESULT, taskRoleEventContext, taskRolePromptText, DEVELOPMENT_SELF_TEST_POLICY, DEVELOPMENT_GIT_POLICY, PREVIOUS_RECEPTION_PROMPT, PREVIOUS_DEVELOPMENT_PROMPT, PREVIOUS_DEVELOPMENT_SELF_TEST_PROMPT } from '../src/host/task-role-prompts.js'

const room = (overrides = {}) => ({ id: 'room', admin: 'admin', members: ['admin', 'assistant', 'dev', 'tester', 'git'], projectAssistantId: 'assistant', ...overrides })
const policy = (overrides = {}) => ({
  development: { required: true }, testing: { required: false, reason: 'Not selected' }, integration: { required: false, reason: 'No Git' }, ...overrides,
})

test('administrator defaults upgrade once for task reception while preserving edited prompts and prior versions', () => {
  for (const source of ['builtin', 'user']) {
    const original = { id: 'stable-reception', roleId: 'reception', version: 2,
      source, content: PREVIOUS_RECEPTION_PROMPT, active: true, createdAt: 1 }
    const state = { roleDefinitions: {}, rolePromptVersions: [original] }
    const rt = { state, load: async () => {}, save: async ({ mutate }) => mutate() }
    install(rt); rt.ensureTaskRoleCatalog()
    const versions = state.rolePromptVersions.filter(p => p.roleId === 'reception').sort((a, b) => a.version - b.version)
    assert.equal(versions.find(prompt => prompt.version === 2).content, PREVIOUS_RECEPTION_PROMPT)
    assert.equal(versions.at(-1).version, source === 'builtin' ? 3 : 2)
    assert.equal(versions.at(-1).content.includes('newWorkSourceSeq'), source === 'builtin')
    const length = state.rolePromptVersions.length
    rt.ensureTaskRoleCatalog()
    assert.equal(state.rolePromptVersions.length, length)
  }
})

test('development defaults upgrade only exact built-in prompts and retain user instructions and history', () => {
  for (const content of [PREVIOUS_DEVELOPMENT_PROMPT, PREVIOUS_DEVELOPMENT_SELF_TEST_PROMPT]) for (const source of ['builtin', 'user']) {
    const state = { roleDefinitions: {}, rolePromptVersions: [{ id: 'stable-development', roleId: 'development', version: 3,
      source, content, active: true, createdAt: 1 }] }
    const rt = { state, load: async () => {}, save: async ({ mutate }) => mutate() }
    install(rt); rt.ensureTaskRoleCatalog()
    assert.equal(state.rolePromptVersions.find(p => p.roleId === 'development' && p.version === 3).content, content)
    const latest = state.rolePromptVersions.filter(p => p.roleId === 'development').sort((a, b) => a.version - b.version).at(-1)
    assert.equal(latest.content.includes(DEVELOPMENT_GIT_POLICY), source === 'builtin')
    assert.equal(latest.content.includes(DEVELOPMENT_SELF_TEST_POLICY), source === 'builtin' || content === PREVIOUS_DEVELOPMENT_SELF_TEST_PROMPT)
    assert.equal(latest.version, source === 'builtin' ? 4 : 3)
    assert.equal(latest.id, 'stable-development')
    const length = state.rolePromptVersions.length
    rt.ensureTaskRoleCatalog(); assert.equal(state.rolePromptVersions.length, length)
  }
})

test('old development rounds receive current local-commit and self-test scope without changing their snapshots', () => {
  const round = { roleSnapshots: [{ promptBody: PREVIOUS_DEVELOPMENT_PROMPT }] }
  const original = structuredClone(round)
  const context = taskRoleEventContext({ card: { id: 'current' }, role: 'development', round })
  assert.match(context, /代码级检查/)
  assert.match(context, /不为常规自测反复申请权限/)
  assert.match(context, /独立验收交测试角色/)
  assert.ok(context.includes(DEVELOPMENT_GIT_POLICY))
  assert.deepEqual(round, original)
  for (const role of ['testing', 'coordination', 'git-integration'])
    assert.equal(taskRoleEventContext({ card: { id: 'current' }, role, round }).includes(DEVELOPMENT_GIT_POLICY), false)
  const current = { roleSnapshots: [{ promptBody: taskRolePromptText(['development']) }] }
  assert.equal(taskRoleEventContext({ card: { id: 'current' }, role: 'development', round: current }).includes(DEVELOPMENT_GIT_POLICY), false)
  const custom = { roleSnapshots: [{ promptId: 'user-development', promptBody: '此任务的本地提交先交用户确认。' }] }
  assert.equal(taskRoleEventContext({ card: { id: 'current' }, role: 'development', round: custom }).includes(DEVELOPMENT_GIT_POLICY), false)
  assert.ok(taskRoleEventContext({ card: { id: 'legacy' }, role: 'development' }).includes(DEVELOPMENT_GIT_POLICY))
})

test('the known old testing snapshot retains its legacy merge receipt without widening arbitrary interfaces', () => {
  const rt = { state: {}, load: async () => {}, save: async ({ mutate }) => mutate() }
  install(rt)
  const snapshot = { roleId: 'testing', botId: 'tester', protocol: 'testing', apiActions: ['start', 'checkpoint', 'submit', 'return_for_changes', 'block'] }
  const round = { ownerId: 'tester', roleSnapshots: [snapshot] }
  const node = { stage: 'testing', mergeToDev: true }
  assert.doesNotThrow(() => rt.assertTaskRoleAction({}, round, node, 'tester', 'record_merge'))
  assert.throws(() => rt.assertTaskRoleAction({}, round, { ...node, mergeToDev: false }, 'tester', 'record_merge'), /does not allow/)
  assert.throws(() => rt.assertTaskRoleAction({}, { ...round, roleSnapshots: [{ ...snapshot, apiActions: ['start', 'submit'] }] }, node, 'tester', 'record_merge'), /does not allow/)
  assert.equal(snapshot.apiActions.includes('record_merge'), false, 'Stored historical evidence is retained verbatim')
})

test('default bindings put intake and coordination in their configured management roles', () => {
  const bindings = roleBindingsForRoom(room())
  assert.deepEqual(bindings.roles.reception.members, ['admin'])
  assert.deepEqual(bindings.roles.coordination.members, ['assistant'])
  assert.equal(taskRoleAllows({ roles: bindings.roles }, 'development', 'dev'), true)
  assert.equal(bindings.roles.testing.enabled, false)
})

test('an explicit empty professional-role relation does not grant a new group default execution roles', () => {
  const bindings = roleBindingsForRoom(room({ memberRoles: [], memberRoleVersion: 0 }))
  assert.equal(bindings.roles.development.enabled, false)
  assert.equal(bindings.roles['git-integration'].enabled, false)
  assert.equal(bindings.roles.reception.enabled, true)
  assert.equal(bindings.roles.coordination.enabled, true)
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
  assert.match(prompt, /只读取当前相关且已启用的技能/)
  assert.match(prompt, /独立核对指定候选/)
  assert.match(prompt, /resolve_issue/)
  assert.doesNotMatch(prompt, /^## 专业执行$/m)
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
  assert.match(rt.taskRolePrompt('dev-session'), /^## 专业执行$/m)
  assert.doesNotMatch(rt.taskRolePrompt('dev-session'), /^## 独立测试$/m)
  assert.match(rt.taskRolePrompt('test-session'), /^## 独立测试$/m)
  assert.doesNotMatch(rt.taskRolePrompt('test-session'), /^## 专业执行$/m)
})

test('ordinary roles and default prompts are versioned independently from dispatched round snapshots', async () => {
  const configured = room({ taskRoleBindings: { version: 1, roles: roleBindingsForRoom(room()).roles, integrationAuthorizations: [] } })
  const rt = {
    state: { capabilities: { items: {} } }, groupOwners: new Map(), pastOwners: new Map(), roomOf: id => id === configured.id ? configured : undefined,
    botOf: () => undefined, selfOf: () => undefined, load: async () => {}, save: async ({ mutate }) => mutate(),
  }
  install(rt)
  const original = await rt.setTaskRoleBindings('room', { expectedVersion: 1, members: [{ botId: 'dev', roleIds: ['development'] }, { botId: 'git', roleIds: ['git-integration'] }] })
  assert.deepEqual(configured.memberRoles.map(item => [item.botId, item.roleId]), [['dev', 'development'], ['git', 'git-integration']])
  assert.equal(original.roles.development.enabled, true)
  const prompt = await rt.updateTaskRolePrompt({ roleId: 'development', expectedVersion: 1, content: 'version two development instructions' })
  const card = { id: 'card', lifecycle: { policy: policy(), roleSnapshot: snapshotTaskRoles(configured, policy(), [], rt.state) }, rounds: [] }
  const oldRound = {}; card.rounds.push(oldRound)
  const old = rt.captureTaskRoleSnapshot(configured, card, oldRound, 'development', 'dev')
  const newer = await rt.updateTaskRolePrompt({ roleId: 'development', expectedVersion: prompt.version, content: 'version three development instructions' })
  const newRound = {}; card.rounds.push(newRound)
  const next = rt.captureTaskRoleSnapshot(configured, card, newRound, 'development', 'dev')
  assert.equal(old.promptBody, 'version two development instructions')
  assert.equal(next.promptBody, 'version three development instructions')
  assert.equal(old.promptVersion + 1, newer.version)
  assert.equal(prompt.id, newer.id)
  assert.equal(old.promptId, next.promptId)
  assert.equal(new Set(rt.taskRoleCatalog().prompts.filter(item => item.roleId === 'development').map(item => item.id)).size, 1)
  const definition = await rt.updateTaskRoleDefinition({ roleId: 'development', expectedVersion: 1, enabled: false })
  assert.equal(definition.enabled, false)
  assert.equal(roleBindingsForRoom(configured, rt.state).roles.development.enabled, false)
  await assert.rejects(() => rt.updateTaskRoleDefinition({ roleId: 'coordination', expectedVersion: 1, enabled: false }), /ordinary/)
})


test('role tool lists validate, preserve mandatory workflow tools and adopt per dispatched round', async () => {
  const shared = room({ projectCards: {}, sessions: { admin: 'ga', assistant: 'gm', dev: 'gd' } })
  const rt = { state: { rooms: { room: shared } }, groupOwners: new Map([['gd', { roomId: 'room' }], ['ga', { roomId: 'room' }]]), pastOwners: new Map(),
    roomOf: id => id === 'room' ? shared : undefined, selfOf: id => id === 'gd' ? 'dev' : id === 'ga' ? 'admin' : undefined,
    botOf: () => undefined, load: async () => {}, save: async ({ mutate }) => mutate() }
  install(rt)
  await assert.rejects(rt.updateTaskRoleDefinition({ roleId: 'development', expectedVersion: 1, tools: 'read_file' }), /list of tool/)
  await assert.rejects(rt.updateTaskRoleDefinition({ roleId: 'development', expectedVersion: 1, tools: ['bad tool'] }), /tool names/)
  const saved = await rt.updateTaskRoleDefinition({ roleId: 'development', expectedVersion: 1, tools: ['read_file', 'read_file'], description: '' })
  assert.deepEqual(saved.tools, ['read_file'])
  await assert.rejects(rt.updateTaskRoleDefinition({ roleId: 'development', expectedVersion: 1, tools: null }), /current role definition/)
  const described = await rt.updateTaskRoleDefinition({ roleId: 'development', expectedVersion: saved.version, description: 'Shared expertise role' })
  assert.deepEqual(described.tools, ['read_file'])
  const card = { id: 'card', plans: [{ version: 1, nodes: [{ stage: 'development' }] }], rounds: [] }
  shared.projectCards.card = card
  const round = { ownerId: 'dev', executionSession: 'gd', planNode: { version: 1, node: 1 } }
  card.rounds.push(round)
  rt.captureTaskRoleSnapshot(shared, card, round, 'development', 'dev')
  assert.equal(rt.taskRoleToolAllowed('gd', 'read_file'), true)
  assert.equal(rt.taskRoleToolAllowed('gd', 'write_file'), false)
  assert.equal(rt.taskRoleToolAllowed('gd', 'project_task'), true)
  assert.equal(rt.taskRoleToolAllowed('private-chat', 'write_file'), true)
  await rt.updateTaskRoleDefinition({ roleId: 'development', expectedVersion: described.version, tools: null })
  assert.equal(rt.taskRoleToolAllowed('gd', 'write_file'), false)
  assert.deepEqual(round.roleSnapshots[0].tools, ['read_file'])
  round.result = 'Complete'
  const next = { ownerId: 'dev', executionSession: 'gd', planNode: { version: 1, node: 1 } }
  card.rounds.push(next)
  rt.captureTaskRoleSnapshot(shared, card, next, 'development', 'dev')
  assert.equal(rt.taskRoleToolAllowed('gd', 'write_file'), true)
  await rt.updateTaskRoleDefinition({ roleId: 'reception', expectedVersion: 1, tools: [] })
  assert.equal(rt.taskRoleToolAllowed('ga', 'write_file'), false)
  assert.equal(rt.taskRoleToolAllowed('ga', 'message_bot'), true)
  await assert.rejects(rt.updateTaskRoleDefinition({ roleId: 'reception', expectedVersion: 2, tools: [], enabled: false }), /protected/)
})


test('legacy binding versions retain coordinator compatibility until an explicit role save', async () => {
  const configured = room({ projectAssistantId: undefined, taskRoleBindings: { version: 7, roles: {} } })
  const rt = { state: { rooms: { room: configured } }, groupOwners: new Map(), pastOwners: new Map(),
    roomOf: id => id === 'room' ? configured : undefined, selfOf: () => undefined, botOf: () => undefined,
    load: async () => {}, save: async ({ mutate }) => mutate() }
  install(rt)
  const before = rt.getTaskRoleBindings(configured)
  assert.equal(before.version, 7)
  assert.equal(before.requiresTaskAssistant, false)
  assert.equal(before.coordinatorBotId, 'admin')
  const after = await rt.setTaskRoleBindings('room', { expectedVersion: 7, members: [{ botId: 'dev', roleIds: ['development'] }] })
  assert.equal(after.requiresTaskAssistant, true)
  assert.equal(after.coordinatorBotId, undefined)
})

test('custom test roles satisfy independent testing, reject mismatched stages, and version their protocol', async () => {
  const configured = room({ memberRoles: [] })
  const rt = { state: { rooms: { room: configured } }, groupOwners: new Map(), pastOwners: new Map(), roomOf: id => id === 'room' ? configured : undefined,
    selfOf: () => undefined, botOf: () => undefined, load: async () => {}, save: async ({ mutate }) => mutate() }
  install(rt)
  const tester = await rt.createTaskRoleDefinition({ name: 'Independent reviewer', protocol: 'testing', description: '**Independent** review' })
  await rt.setTaskRoleBindings('room', { members: [{ botId: 'dev', roleIds: ['development'] }, { botId: 'tester', roleIds: [tester.id] }] })
  const nodes = [{ stage: 'development', ownerId: 'dev', dependsOn: [] }, { stage: 'testing', roleId: tester.id, ownerId: 'tester', dependsOn: [1] }]
  const snapshot = rt.snapshotTaskRoles(configured, policy({ testing: { required: true } }), nodes)
  assert.equal(snapshot.roles.testing.enabled, false)
  assert.equal(snapshot.roles[tester.id].enabled, true)
  assert.equal(taskRoleForNode(nodes[1]), tester.id)
  assert.throws(() => rt.snapshotTaskRoles(configured, policy(), [{ ...nodes[1], stage: 'development' }]), /does not handle/)
  await rt.setTaskRoleBindings('room', { members: [{ botId: 'dev', roleIds: ['development', tester.id] }] })
  assert.throws(() => rt.snapshotTaskRoles(configured, policy({ testing: { required: true } }), [nodes[0], { ...nodes[1], ownerId: 'dev' }]), /independent/)
  await rt.updateTaskRoleDefinition({ roleId: tester.id, expectedVersion: 1, protocol: 'development' })
  assert.equal(rt.taskRoleCatalog().apiBindings.filter(binding => binding.roleId === tester.id).at(-1).version, 2)
  assert.equal(rt.taskRoleAllows(rt.getTaskRoleBindings(configured), tester.id, 'dev', 'testing'), false)
  await assert.rejects(rt.updateTaskRoleDefinition({ roleId: tester.id, expectedVersion: 2, protocol: 'coordination' }), /supported execution/)
  await assert.rejects(rt.updateTaskRoleDefinition({ roleId: tester.id, expectedVersion: 2, name: 'DeVeLoPmEnT' }), /already exists/)
  await rt.createTaskRoleDefinition({ name: 'Source auditor', protocol: 'development' })
  await assert.rejects(rt.updateTaskRoleDefinition({ roleId: tester.id, expectedVersion: 2, name: 'source AUDITOR' }), /already exists/)
  assert.equal(rt.taskRoleCatalog().roles.find(role => role.id === tester.id).name, 'Independent reviewer')
})
