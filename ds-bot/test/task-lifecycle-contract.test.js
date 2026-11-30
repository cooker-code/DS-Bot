import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { createRuntime } from '../index.js'
import { fakeContext } from './fake-ctx.js'
import { splitTeamStorage } from '../src/host/team-storage/split.js'
import { install as installLifecycleProgress } from '../src/host/project-progress.js'
import { beginValidation } from '../src/host/project-validation.js'
import { runsProject } from '../src/host/project-assistant.js'

const seed = () => ({ version: 1, mainBotIds: ['a'], revision: 0, agents: {}, exchanges: [], exchangeTurns: {}, questions: {}, prefs: {}, sections: [], capabilities: { items: {} }, works: {}, requests: {}, views: {}, closedCards: {}, switching: {}, privateArchives: [],
  bots: { a: { id: 'a', name: 'Reception', role: 'Reception', sessionId: 'a', createdAt: 1 }, m: { id: 'm', name: 'Assistant', role: 'Assistant', sessionId: 'm', createdAt: 2 }, d: { id: 'd', name: 'Developer', role: 'Developer', sessionId: 'd', createdAt: 3 } },
  rooms: { r: { id: 'r', name: 'Lifecycle contract', taskManagementEnabled: true, members: ['a', 'm', 'd'], admin: 'a', projectAssistantId: 'm', mode: 'admin', named: true, sessions: { a: 'ga', m: 'gm', d: 'gd' }, log: [], seq: 0, seen: {}, projectCards: {}, projectInbox: [{ id: 'intake', seq: 1, receivedAt: 1, status: 'pending', title: 'Implement lifecycle contract' }],
    taskRoleBindings: { version: 1, roles: {
      reception: { id: 'reception', version: 1, enabled: true, members: ['a'] },
      coordination: { id: 'coordination', version: 1, enabled: true, members: ['m'] },
      development: { id: 'development', version: 1, enabled: true, members: ['d'] },
      testing: { id: 'testing', version: 1, enabled: false, members: [] },
      'git-integration': { id: 'git-integration', version: 1, enabled: true, members: ['m'] },
    }, integrationAuthorizations: [] },
  } } })

const eventually = async (check, timeout = 1200) => {
  const end = Date.now() + timeout
  while (!check() && Date.now() < end) await new Promise(resolve => setTimeout(resolve, 10))
  assert.ok(check(), 'condition not reached')
}

async function host(t, prepareSeed = value => value) {
  const home = mkdtempSync(join(tmpdir(), 'ds-bot-lifecycle-contract-'))
  splitTeamStorage(home).import(prepareSeed(seed()), () => {})
  const agents = new Map()
  const agent = id => agents.get(id) ?? agents.set(id, { status: 'idle', session: { id, requestHeader() {} }, inbox: { nextStep: [], nextTurn: [], remove: () => false }, calls: [], followup(message) { this.calls.push(message) }, steer(message) { this.calls.push(message) }, cancel() {} }).get(id)
  let ctx, rt, route
  const context = () => {
    const next = fakeContext({ services: { workingDirectory: { async set() {}, get() {} } } })
    Object.assign(next, {
      workspaceRegistry: { get: () => undefined, list: () => [], resolveByPath: async () => undefined, create: async () => ({ id: 'w' }), archiveSession: async () => {} },
      sessions: { flush: async () => {} }, sessionTitle: { rename: async () => {} }, llm: { listProviders: () => [], listModels: async () => [], resolveModelInfo: async () => ({}) },
      sessionController: { resolveAgent: async id => ({ agent: agent(id) }), create: async () => ({ sessionId: 'background' }), page: async () => ({ records: [], hasMore: false }), selectModel: async () => {} },
    })
    const register = next.connection.fetch.register
    next.connection.fetch.register = options => { route = options; return register(options) }
    return next
  }
  ctx = context()
  rt = createRuntime(ctx, { home })
  rt.ledger.append('group-r', { seq: 1, who: 'User', intakeId: 'intake', text: 'Implement the requested lifecycle behavior.' })
  await rt.teamTools.find(item => item.name === 'list_bots').execute({}, { agent: { id: 'a' } })
  const tool = async (args, id, source) => JSON.parse(await rt.teamTools.find(item => item.name === 'project_task').execute(args, { agent: { id }, projectContext: source }))
  const call = async (endpoint, payload) => (await route.fetch(new Request('http://localhost/api/bot', { method: 'POST', body: JSON.stringify({ endpoint, payload }) }))).json()
  t.after(async () => {
    await rt.waitForLifecycleIdle?.()
    await ctx.dispose()
    rmSync(home, { recursive: true, force: true })
  })
  return { get rt() { return rt }, tool, call, home, agent, async restart() {
    await ctx.dispose()
    ctx = context()
    rt = createRuntime(ctx, { home })
    await rt.load()
    return rt
  } }
}

async function newCard(fixture, policy, nodes) {
  const { rt, tool } = fixture
  const intake = { kind: 'user', role: 'request', roomId: 'r', intakeId: 'intake', intakeSeq: 1 }
  const delegated = await tool({ action: 'delegate', plan: 'Implement the lifecycle contract.', classificationReason: 'The requested behavior has observable API facts.' }, 'ga', intake)
  const taskId = delegated.taskId
  const manager = { kind: 'request', role: 'request', roomId: 'r', taskId }
  const card = rt.state.rooms.r.projectCards[taskId]
  await tool({ action: 'submit_requirements', taskId, version: 1, expectedRevision: card.lifecycle.revision, requirementsVersion: 2,
    plan: 'Analyze the request, record its acceptance criteria, then perform the complete execution chain.', acceptance: 'Every required stage has a recorded result.', analysisSources: ['group intake #1'], completionPolicy: policy, nodes }, 'gm', manager)
  return { taskId, manager, current: () => rt.state.rooms.r.projectCards[taskId] }
}

const developmentNode = () => ({ title: 'Implement contract', ownerId: 'd', stage: 'development', deliveryKind: 'document', instructions: 'Implement the documented behavior.', deliverable: 'Implementation evidence', acceptance: 'The implementation is recorded', dependsOn: [] })
const integrationNode = () => ({ title: 'Integrate contract', ownerId: 'm', stage: 'integration', deliveryKind: 'other', instructions: 'Integrate only under a saved user grant.', deliverable: 'Integration receipt', acceptance: 'The integration is recorded', dependsOn: [1] })
const gitPolicy = authorizationId => ({ development: { required: true }, testing: { required: false, reason: 'No separate testing role is configured for this contract check.' }, integration: { required: true, repository: '/repo', targetKind: 'local', targetRef: 'main', ...(authorizationId && { authorizationId }) }, humanAcceptanceRequired: true })

const testNode = () => ({ title: 'Review contract', ownerId: 'm', stage: 'testing', deliveryKind: 'document', independentReview: true, workspaceMode: 'none', writePaths: [],
  instructions: 'Review the exact upstream deliverable.', deliverable: 'Independent review evidence', acceptance: 'Every input meets the acceptance criteria.', dependsOn: [1] })
const enableTesting = value => { value.rooms.r.taskRoleBindings.roles.testing = { id: 'testing', version: 1, enabled: true, members: ['m'] }; return value }

test('two configured developers receive distinct work items and TODOs, and both formal results are required', async t => {
  const fixture = await host(t)
  await fixture.rt.setTaskRoleBindings('r', { expectedVersion: fixture.rt.getTaskRoleBindings(fixture.rt.state.rooms.r).version,
    members: [{ botId: 'd', roleIds: ['development', 'git-integration'] }, { botId: 'm', roleIds: ['development'] }] })
  fixture.agent('gm').status = 'idle'
  const policy = { development: { required: true }, testing: { required: false, reason: 'These two documents have no independent test requirement.' }, integration: { required: false, reason: 'No Git changes.' }, humanAcceptanceRequired: false }
  const { taskId, manager, current } = await newCard(fixture, policy, [developmentNode(), { ...developmentNode(), title: 'Write the second document', ownerId: 'm', instructions: 'Write a separate requested document.' }])
  await fixture.rt.waitForLifecycleIdle()
  assert.equal(current().rounds.length, 2)
  const detail = await fixture.tool({ action: 'read', taskId }, 'gm', manager)
  assert.deepEqual(detail.todos.map(todo => todo.ownerId), ['d', 'm'])
  assert.equal(new Set(detail.todos.map(todo => todo.itemId)).size, 2)
  assert.ok(detail.todos.every(todo => todo.status === 'assigned' && todo.round))
  const sessions = current().rounds.map(round => fixture.rt.state.works[round.dispatchId].toSession)
  assert.notEqual(sessions[0], sessions[1])
  assert.notEqual(sessions[1], 'gm')
  fixture.agent('gm').status = 'idle'
  for (const number of [1, 2]) {
    const round = current().rounds[number - 1]
    const execution = { kind: 'bot', role: 'request', roomId: 'r', taskId, exchangeId: round.dispatchId }
    await fixture.tool({ action: 'start', taskId, round: number }, sessions[number - 1], execution)
    await fixture.tool({ action: 'submit', taskId, round: number, result: 'Document ' + number + ' has its requested evidence.' }, sessions[number - 1], execution)
    await fixture.rt.waitForLifecycleIdle()
    if (number === 1) assert.notEqual(current().lifecycle.stages.overall.state, 'completed')
  }
  assert.equal(current().lifecycle.stages.development.state, 'completed')
  assert.equal(current().lifecycle.stages.overall.state, 'completed')
})

test('user role APIs persist multiple roles, immutable prompt adoption, physical SQLite columns and cross-group isolation across restart', async t => {
  const fixture = await host(t, value => {
    value.rooms.second = { ...structuredClone(value.rooms.r), id: 'second', name: 'Second group', sessions: { a: 'sga', m: 'sgm', d: 'sgd' }, projectCards: {}, memberRoles: [], memberRoleVersion: 0 }
    return value
  })
  const { call } = fixture
  let bindings = (await call('get-task-role-bindings', { roomId: 'r' })).value
  assert.equal((await call('set-task-role-bindings', { roomId: 'r', expectedVersion: bindings.version,
    members: [{ botId: 'd', roleIds: ['development', 'git-integration'] }, { botId: 'm', roleIds: ['development', 'testing'] }] })).ok, true)
  assert.equal((await call('get-task-role-bindings', { roomId: 'second' })).value.roles.development.enabled, false)
  const policy = { development: { required: true }, testing: { required: false, reason: 'A document needs no separate tester.' }, integration: { required: false, reason: 'No repository change.' }, humanAcceptanceRequired: false }
  const { taskId, manager, current } = await newCard(fixture, policy, [developmentNode()])
  await fixture.rt.waitForLifecycleIdle()
  const originalPrompt = current().rounds[0].roleSnapshots[0]
  const catalog = (await call('task-role-catalog')).value
  const initial = catalog.prompts.find(prompt => prompt.roleId === 'development' && prompt.version === 1)
  assert.equal(originalPrompt.promptBody, initial.content)
  const updated = await call('update-task-role-prompt', { roleId: 'development', expectedVersion: initial.version, content: 'Use the saved requirement and submit exact evidence. Prompt v2.' })
  assert.equal(updated.ok, true)
  assert.equal(updated.value.version, 2)
  assert.equal(current().rounds[0].roleSnapshots[0].promptBody, initial.content)
  const round = current().rounds[0]
  const execution = { kind: 'bot', role: 'request', roomId: 'r', taskId, exchangeId: round.dispatchId }
  await fixture.tool({ action: 'start', taskId, round: 1 }, 'gd', execution)
  await fixture.tool({ action: 'submit', taskId, round: 1, result: 'The first document is complete.' }, 'gd', execution)
  await fixture.rt.waitForLifecycleIdle()
  await fixture.tool({ action: 'submit_requirements', taskId, version: 2, requirementsVersion: 3, expectedRevision: current().lifecycle.revision,
    plan: 'Add the requested follow-up evidence.', acceptance: 'The follow-up evidence is saved.', analysisSources: ['original task and follow-up'], reason: 'The next requirement adds follow-up evidence.',
    completionPolicy: policy, nodes: [{ ...developmentNode(), instructions: 'Write the follow-up document.' }] }, 'gm', manager)
  await fixture.rt.waitForLifecycleIdle()
  assert.equal(current().rounds.length, 2)
  assert.equal(current().rounds[1].roleSnapshots[0].promptVersion, 2)
  assert.equal(current().rounds[1].roleSnapshots[0].promptBody, updated.value.content)
  assert.equal(current().rounds[0].roleSnapshots[0].promptVersion, 1)
  assert.ok(fixture.rt.taskRolePrompt(current().rounds[1].executionSession).includes(updated.value.content))
  assert.ok(!fixture.rt.taskRolePrompt(current().rounds[1].executionSession).includes(initial.content))
  const catalogDb = new DatabaseSync(join(fixture.home, 'state', 'catalog.sqlite'), { readOnly: true })
  const roomDb = new DatabaseSync(join(fixture.home, 'state', 'rooms', 'id-r', 'room.sqlite'), { readOnly: true })
  try {
    const versions = catalogDb.prepare('SELECT prompt_id, version, body FROM role_prompt_versions WHERE role_id = ? ORDER BY version').all('development')
    assert.deepEqual(versions.map(value => value.version), [1, 2])
    assert.deepEqual(versions.map(value => value.prompt_id), [initial.id, initial.id])
    assert.equal(versions[1].body, updated.value.content)
    const promptChange = catalogDb.prepare('SELECT actor, before_json, after_json FROM role_config_events WHERE entity_type = ?').get('prompt_changed')
    assert.equal(promptChange.actor, 'user')
    assert.equal(JSON.parse(promptChange.before_json).content, initial.content)
    assert.equal(JSON.parse(promptChange.after_json).content, updated.value.content)
    assert.equal(catalogDb.prepare('SELECT count(*) AS n FROM role_api_bindings').get().n, 5)
    assert.equal(roomDb.prepare('SELECT count(*) AS n FROM group_member_roles WHERE bot_id = ?').get('d').n, 2)
    const snapshots = roomDb.prepare('SELECT prompt_id, prompt_version, prompt_body, adopted_at, item_id FROM task_role_snapshots WHERE role_id = ? ORDER BY round_no').all('development')
    assert.deepEqual(snapshots.map(value => value.prompt_version), [1, 2])
    assert.deepEqual(snapshots.map(value => value.prompt_id), [initial.id, initial.id])
    assert.ok(snapshots.every(value => value.adopted_at > 0 && value.item_id))
  } finally { catalogDb.close(); roomDb.close() }
  const before = structuredClone(fixture.rt.state.rolePromptVersions)
  assert.equal((await call('update-task-role-prompt', { roleId: 'development', expectedVersion: 1, content: 'stale prompt edit' })).ok, false)
  assert.deepEqual(fixture.rt.state.rolePromptVersions, before)
  await fixture.restart()
  await fixture.rt.waitForLifecycleIdle()
  bindings = (await fixture.call('get-task-role-bindings', { roomId: 'r' })).value
  assert.deepEqual(bindings.roles.development.members.toSorted(), ['d', 'm'])
  assert.deepEqual(bindings.roles['git-integration'].members, ['d'])
  assert.equal((await fixture.call('get-task-role-bindings', { roomId: 'second' })).value.roles.development.enabled, false)
  const history = (await fixture.call('task-role-history', { roomId: 'r', taskId })).value
  assert.ok(history.snapshots.some(snapshot => snapshot.roleId === 'coordination'))
  assert.deepEqual(history.snapshots.filter(snapshot => snapshot.roleId === 'development').map(snapshot => snapshot.promptVersion), [1, 2])
  const change = history.catalogEvents.find(event => event.kind === 'prompt_changed')
  assert.equal(change.before.content, initial.content)
  assert.equal(change.after.content, updated.value.content)
  assert.equal(change.before.id, change.after.id)
  assert.deepEqual(history.snapshots.filter(snapshot => snapshot.roleId === 'development').map(snapshot => snapshot.promptId), [initial.id, initial.id])
  const restartedCatalog = (await fixture.call('task-role-catalog')).value
  assert.deepEqual(restartedCatalog.prompts.filter(prompt => prompt.roleId === 'development').map(prompt => prompt.id), [initial.id, initial.id])
})

test('a new group administrator can save raw v1 but cannot act as its missing assistant', async t => {
  const fixture = await host(t, value => {
    delete value.rooms.r.projectAssistantId
    value.rooms.r.memberRoles = []
    value.rooms.r.memberRoleVersion = 0
    return value
  })
  const { rt, call } = fixture
  let bindings = (await call('get-task-role-bindings', { roomId: 'r' })).value
  assert.deepEqual(bindings.roles.reception.members, ['a'])
  assert.deepEqual(bindings.roles.coordination.members, [])
  assert.equal(runsProject(rt, rt.state.rooms.r, 'a'), false)
  assert.doesNotMatch(rt.taskRolePrompt('ga'), /Coordinator role/)
  const intake = { kind: 'user', role: 'request', roomId: 'r', intakeId: 'intake', intakeSeq: 1 }
  await rt.teamTools.find(item => item.name === 'project_task').execute({ action: 'reply', acceptWork: true, title: 'Original request',
    message: 'The original request is saved. A distinct task assistant must be appointed.', classificationReason: 'The user requested an independently verifiable document.' }, { agent: { id: 'ga' }, projectContext: intake })
  const card = Object.values(rt.state.rooms.r.projectCards)[0]
  assert.ok(card?.lifecycle)
  assert.equal(card.acceptance, undefined)
  assert.ok(card.lifecycle.issues.some(issue => issue.kind === 'assistant_missing'))
  const manager = { kind: 'request', role: 'request', roomId: 'r', taskId: card.id }
  const args = { action: 'submit_requirements', taskId: card.id, version: 1, requirementsVersion: 2, expectedRevision: card.lifecycle.revision,
    plan: 'The administrator must not analyze this request.', acceptance: 'The distinct assistant analyzes it.', analysisSources: ['raw request'],
    completionPolicy: { development: { required: true }, testing: { required: false, reason: 'No separate test.' }, integration: { required: false, reason: 'No Git.' } }, nodes: [developmentNode()] }
  await assert.rejects(fixture.tool(args, 'ga', manager), /appointed coordinator/)
  assert.equal((await call('update-room', { id: 'r', projectAssistantId: 'a' })).ok, false)
  assert.equal((await call('update-room', { id: 'r', projectAssistantId: 'm' })).ok, true)
  bindings = (await call('get-task-role-bindings', { roomId: 'r' })).value
  assert.deepEqual(bindings.roles.coordination.members, ['m'])
  assert.equal(runsProject(rt, rt.state.rooms.r, 'm'), true)
  assert.equal(runsProject(rt, rt.state.rooms.r, 'a'), false)
  assert.equal(card.lifecycle.requirements, undefined)
})

test('user administrator transfer has one authority and role/Prompt writes roll back memory and SQLite together', async t => {
  const fixture = await host(t)
  const { call, rt } = fixture
  assert.equal((await call('set-task-role-bindings', { roomId: 'r', expectedVersion: rt.getTaskRoleBindings(rt.state.rooms.r).version,
    members: [{ botId: 'd', roleIds: ['development'] }] })).ok, true)
  assert.equal((await call('update-task-role-definition', { roleId: 'development', expectedVersion: 1, name: 'Administrator', description: 'A display label cannot grant group authority.' })).ok, true)
  assert.equal(rt.state.rooms.r.admin, 'a')
  const auditDb = new DatabaseSync(join(fixture.home, 'state', 'catalog.sqlite'), { readOnly: true })
  try {
    const event = auditDb.prepare('SELECT actor, entity_id, before_json, after_json FROM role_config_events WHERE entity_type = ?').get('definition_changed')
    assert.equal(event.actor, 'user')
    assert.equal(event.entity_id, 'development')
    assert.equal(JSON.parse(event.before_json).name, 'Development')
    assert.equal(JSON.parse(event.after_json).name, 'Administrator')
  } finally { auditDb.close() }
  assert.equal((await call('update-room', { id: 'r', admin: 'd' })).ok, true)
  assert.equal(rt.state.rooms.r.admin, 'd')
  assert.deepEqual(rt.getTaskRoleBindings(rt.state.rooms.r).roles.reception.members, ['d'])
  assert.ok(rt.state.rooms.r.roleConfigEvents.some(event => event.kind === 'administrator_changed' && event.before === 'a' && event.after === 'd'))
  const before = structuredClone({ roles: rt.state.roleDefinitions, prompts: rt.state.rolePromptVersions, events: rt.state.roleConfigEvents, room: rt.state.rooms.r })
  const locked = new DatabaseSync(join(fixture.home, 'state', 'catalog.sqlite'))
  try {
    locked.exec('BEGIN IMMEDIATE')
    const prompt = await call('update-task-role-prompt', { roleId: 'development', expectedVersion: 1, content: 'This update must roll back under the writer lock.' })
    assert.equal(prompt.ok, false)
    const transfer = await call('update-room', { id: 'r', admin: 'a' })
    assert.equal(transfer.ok, false)
    assert.deepEqual({ roles: rt.state.roleDefinitions, prompts: rt.state.rolePromptVersions, events: rt.state.roleConfigEvents, room: rt.state.rooms.r }, before)
  } finally { locked.close() }
  await fixture.restart()
  assert.equal(fixture.rt.state.rooms.r.admin, 'd')
  assert.equal((await fixture.call('task-role-catalog')).value.prompts.findLast(prompt => prompt.roleId === 'development').version, 1)
  assert.deepEqual(fixture.rt.getTaskRoleBindings(fixture.rt.state.rooms.r).roles.reception.members, ['d'])
})

test('removing a required test role or disabling its definition preserves the contract and atomically routes a stable work-item issue to the assistant', async t => {
  const fixture = await host(t, enableTesting)
  const policy = { development: { required: true }, testing: { required: true, independent: true }, integration: { required: false, reason: 'No repository change.' }, humanAcceptanceRequired: false }
  const { taskId, current } = await newCard(fixture, policy, [developmentNode(), testNode()])
  const roles = (await fixture.call('get-task-role-bindings', { roomId: 'r' })).value
  const response = await fixture.call('set-task-role-bindings', { roomId: 'r', expectedVersion: roles.version, members: [{ botId: 'd', roleIds: ['development'] }] })
  assert.equal(response.ok, true)
  assert.equal(current().lifecycle.policy.completionPolicy.testing.required, true)
  const issue = current().lifecycle.issues.find(item => item.kind === 'role_removed' && item.stage === 'testing')
  assert.equal(issue.coordinatorId, 'm')
  assert.equal(issue.itemId, '1:2')
  assert.notEqual(current().lifecycle.stages.testing.state, 'not_applicable')
  await fixture.rt.waitForLifecycleIdle()
  const stableRevision = current().lifecycle.revision
  await fixture.rt.taskLifecycleChanged('r', taskId)
  await fixture.rt.waitForLifecycleIdle()
  assert.equal(current().lifecycle.revision, stableRevision, 'the same unavailable role must not cause revision churn on each automatic advance')
  assert.equal(current().lifecycle.issues.find(item => item.id === issue.id).reportCount, 1)
  const before = structuredClone(fixture.rt.state.roleDefinitions)
  assert.equal((await fixture.call('update-task-role-definition', { roleId: 'reception', expectedVersion: 1, enabled: false })).ok, false)
  assert.deepEqual(fixture.rt.state.roleDefinitions, before)
  assert.equal((await fixture.call('update-task-role-definition', { roleId: 'development', expectedVersion: 1, enabled: false })).ok, true)
  assert.equal((await fixture.call('get-task-role-bindings', { roomId: 'r' })).value.roles.development.enabled, false)
  assert.ok(current().lifecycle.issues.some(item => item.kind === 'role_removed' && item.stage === 'development'))
  assert.equal(current().lifecycle.policy.completionPolicy.development.required, true)
  assert.equal(current().id, taskId)
})

test('A08 rejects disconnected tests and uncovered parallel development items', async t => {
  const policy = { ...gitPolicy(), testing: { required: true, independent: true }, integration: { required: false, reason: 'No integration needed.' } }
  for (const [nodes, message] of [
    [[developmentNode(), { ...testNode(), dependsOn: [] }], /Every required test must depend/],
    [[developmentNode(), { ...developmentNode(), title: 'Second delivery' }, testNode()], /must cover every development artifact/],
  ]) {
    const fixture = await host(t, enableTesting)
    await assert.rejects(newCard(fixture, policy, nodes), message)
    assert.ok(Object.values(fixture.rt.state.rooms.r.projectCards).every(card => !card.lifecycle.requirements))
  }
})

test('independent code validation follows immutable inputs through intermediate work', () => {
  const card = { plans: [{ version: 1, nodes: [
    { no: 1, stage: 'development', deliveryKind: 'code', dependsOn: [] },
    { no: 2, stage: 'development', deliveryKind: 'document', dependsOn: [1] },
    { no: 3, stage: 'testing', independentReview: true, writePaths: [], dependsOn: [2] },
  ] }], rounds: [
    { mainReview: { commit: 'fixed-code-candidate' }, planNode: { version: 1, node: 1, inputs: [] } },
    { planNode: { version: 1, node: 2, inputs: [{ round: 1 }] } },
    { planNode: { version: 1, node: 3, inputs: [{ round: 2 }] } },
  ] }
  beginValidation(card, card.rounds[2])
  assert.deepEqual(card.rounds[2].validation, { candidates: ['fixed-code-candidate'], passed: [] })
})

test('only a saved user scope change permits the assistant to retire required stages or user acceptance', async t => {
  for (const retired of ['development', 'testing', 'integration', 'humanAcceptance']) await t.test(retired, async t => {
    const fixture = await host(t, enableTesting)
    const original = { ...gitPolicy(), testing: { required: true, independent: true } }
    const originalNodes = [developmentNode(), testNode(), { ...integrationNode(), dependsOn: [1, 2] }]
    const { taskId, manager, current } = await newCard(fixture, original, originalNodes)
    let nodes = originalNodes, policy = structuredClone(original)
    if (retired === 'development') {
      nodes = []
      for (const stage of ['development', 'testing', 'integration']) policy[stage] = { required: false, reason: 'The user cancelled implementation and delivery.' }
    } else if (retired === 'testing') { nodes = [developmentNode(), integrationNode()]; policy.testing = { required: false, reason: 'The user cancelled independent review.' } }
    else if (retired === 'integration') { nodes = [developmentNode(), testNode()]; policy.integration = { required: false, reason: 'The user only wants the candidate.' } }
    else policy.humanAcceptanceRequired = false
    const revise = extra => fixture.tool({ action: 'submit_requirements', taskId, version: 2, expectedRevision: current().lifecycle.revision, requirementsVersion: 3,
      plan: 'The assistant analyzed the explicit user scope change.', acceptance: 'Only the remaining requested outputs are delivered.', analysisSources: ['saved user scope change'],
      reason: 'The saved user request narrows this task scope.', completionPolicy: policy, nodes, ...extra }, 'gm', manager)
    await assert.rejects(revise({ scopeChangeId: 'invented-user-authority' }), /existing unconsumed user scope change/)
    const edited = await fixture.call('update-project-task-text', { roomId: 'r', taskId, field: 'requirement', previous: current().goal, value: 'The user explicitly cancels ' + retired + ' for this task.' })
    assert.equal(edited.ok, true)
    for (const issue of current().lifecycle.issues.filter(item => item.state !== 'resolved')) await fixture.tool({ action: 'resolve_issue', taskId,
      expectedRevision: current().lifecycle.revision, issueId: issue.id, decision: 'Apply the changed user scope in a new requirement version.', resolved: true,
      resolutionEvidence: 'The user edit is saved on the original task.' }, 'gm', manager)
    const read = await fixture.tool({ action: 'read', taskId }, 'gm', manager)
    const source = read.scopeChanges.find(item => item.kind === 'user_edit')
    assert.ok(source)
    await revise({ scopeChangeId: source.id })
    assert.equal(current().lifecycle.requirements.version, 3)
    const change = current().lifecycle.policyChanges.at(-1)
    assert.equal(change.authority.id, source.id)
    assert.equal(change.authority.kind, 'user_edit')
    assert.equal(change.requirementsVersion, 3)
    assert.equal((await fixture.tool({ action: 'read', taskId }, 'gm', manager)).scopeChanges.length, 0)
  })
})

test('A08 cannot silently lower a previously required development, integration, or user-acceptance stage', async t => {
  const fixture = await host(t)
  const { taskId, manager, current } = await newCard(fixture, gitPolicy(), [developmentNode(), integrationNode()])
  const revise = policy => fixture.tool({ action: 'submit_requirements', taskId, version: 2, expectedRevision: current().lifecycle.revision, requirementsVersion: 3,
    plan: 'A revised analyzed requirement.', acceptance: 'A revised observable acceptance criterion.', analysisSources: ['revision analysis'], completionPolicy: policy, nodes: [developmentNode(), integrationNode()] }, 'gm', manager)

  await assert.rejects(revise({ ...gitPolicy(), development: { required: false, reason: 'model chose to skip development' } }), /requires development/)
  await assert.rejects(revise({ ...gitPolicy(), integration: { required: false, reason: 'model chose to skip integration' } }), /requires integration/)
  await assert.rejects(revise({ ...gitPolicy(), humanAcceptanceRequired: false }), /required user acceptance/)
})

test('Git integration remains unassigned until the user saves a matching grant, then assistant resolution dispatches exactly once', async t => {
  const fixture = await host(t)
  const { rt, tool, call } = fixture
  const { taskId, manager, current } = await newCard(fixture, { ...gitPolicy(), humanAcceptanceRequired: false }, [developmentNode(), integrationNode()])
  await eventually(() => current().rounds.length === 1)
  const development = current().rounds[0]
  const execution = { kind: 'bot', role: 'request', roomId: 'r', taskId, exchangeId: development.dispatchId }
  await tool({ action: 'start', taskId, round: 1 }, 'gd', execution)
  await tool({ action: 'submit', taskId, round: 1, result: 'Development evidence is ready.' }, 'gd', execution)
  await eventually(() => current().lifecycle.stages.development.state === 'completed')
  assert.equal(current().rounds.filter(round => round.lifecycleBinding?.stage === 'integration').length, 0)
  const issue = current().lifecycle.issues.find(item => item.kind === 'integration_permission')
  assert.ok(issue)

  const bindings = await call('get-task-role-bindings', { roomId: 'r' })
  const grant = { repository: '/repo', targetKind: 'local', targetRef: 'main', operations: ['local-merge'] }
  const saved = await call('set-task-role-bindings', { roomId: 'r', expectedVersion: bindings.value.version, integrationAuthorizations: [grant] })
  assert.equal(saved.ok, true)
  const authorizationId = saved.value.integrationAuthorizations[0].id
  await tool({ action: 'resolve_issue', taskId, expectedRevision: current().lifecycle.revision, issueId: issue.id, authorizationId,
    decision: 'The user saved the exact local merge authorization.', resolved: true, resolutionEvidence: 'The user-facing role-binding API persisted the grant.' }, 'gm', manager)
  await rt.waitForLifecycleIdle?.()
  const integrations = current().rounds.filter(round => round.lifecycleBinding?.stage === 'integration')
  assert.equal(integrations.length, 1, JSON.stringify({ rounds: current().rounds, issues: current().lifecycle.issues }))
  await rt.taskLifecycleChanged('r', taskId)
  await rt.waitForLifecycleIdle?.()
  assert.equal(current().rounds.filter(round => round.lifecycleBinding?.stage === 'integration').length, 1)
  assert.equal(current().lifecycle.roleSnapshot.integrationAuthorization.id, authorizationId)
})

test('a user requirement edit makes the current lifecycle stale and blocked until a new A08 submission restores it', async t => {
  const fixture = await host(t)
  const { tool, call } = fixture
  const policy = { development: { required: true }, testing: { required: false, reason: 'No separate testing role is configured.' }, integration: { required: false, reason: 'No Git integration is requested.' }, humanAcceptanceRequired: false }
  const { taskId, manager, current } = await newCard(fixture, policy, [developmentNode()])
  const edited = await call('update-project-task-text', { roomId: 'r', taskId, field: 'requirement', previous: current().goal, value: 'The user changed the required lifecycle behavior.' })
  assert.equal(edited.ok, true)
  assert.equal(current().lifecycle.stages.requirements.state, 'stale')
  assert.notEqual(current().lifecycle.stages.overall.state, 'completed')
  const issue = current().lifecycle.issues.find(item => item.kind === 'requirement_edit')
  assert.ok(issue)
  await tool({ action: 'resolve_issue', taskId, expectedRevision: current().lifecycle.revision, issueId: issue.id,
    decision: 'Re-analyze the changed requirement before new work begins.', resolved: true, resolutionEvidence: 'The changed user text is retained on the original card.' }, 'gm', manager)
  await tool({ action: 'submit_requirements', taskId, version: 2, expectedRevision: current().lifecycle.revision, requirementsVersion: 3,
    plan: 'The assistant analyzed the changed lifecycle behavior.', acceptance: 'The changed behavior has observable stage results.', analysisSources: ['edited user requirement'], reason: 'The user changed the requirement after the first A08 publication.', completionPolicy: policy, nodes: [developmentNode()] }, 'gm', manager)
  assert.equal(current().lifecycle.requirements.version, 3)
  assert.equal(current().lifecycle.stages.requirements.state, 'completed')
  assert.equal(current().lifecycle.pendingRequirementEdit, undefined)
})

test('a returned user review can re-enter analysis after every technical node was accepted and retains the previous decision', async t => {
  const fixture = await host(t)
  const policy = { development: { required: true }, testing: { required: false, reason: 'A document needs no separate tester.' }, integration: { required: false, reason: 'No repository change.' }, humanAcceptanceRequired: true }
  const { taskId, manager, current } = await newCard(fixture, policy, [developmentNode()])
  const submit = async (number, result) => {
    await eventually(() => current().rounds.length === number)
    const round = current().rounds[number - 1]
    const execution = { kind: 'bot', role: 'request', roomId: 'r', taskId, exchangeId: round.dispatchId }
    await fixture.tool({ action: 'start', taskId, round: number }, 'gd', execution)
    await fixture.tool({ action: 'submit', taskId, round: number, result }, 'gd', execution)
    await eventually(() => current().humanReview?.version === number)
  }
  await submit(1, 'Original report is ready.')
  assert.ok(current().rounds[0].planNode.acceptedAt)
  const reviewId = current().humanReview.id
  assert.equal((await fixture.call('project-acceptance', { roomId: 'r', taskId, reviewId, decision: 'return', feedback: 'Explain the source dates in the report.' })).ok, true)
  const issue = current().lifecycle.issues.find(item => item.kind === 'human_return')
  await fixture.tool({ action: 'resolve_issue', taskId, expectedRevision: current().lifecycle.revision, issueId: issue.id, resolved: true,
    decision: 'Revise the original report to address source dates.', resolutionEvidence: 'The requested change is preserved in the user review.' }, 'gm', manager)
  await fixture.tool({ action: 'submit_requirements', taskId, version: 2, requirementsVersion: 3, expectedRevision: current().lifecycle.revision,
    plan: 'The report must explain source dates.', acceptance: 'The user can find source dates in the report.', reason: 'The user returned the original report.', analysisSources: ['user review ' + reviewId],
    completionPolicy: policy, nodes: [{ ...developmentNode(), instructions: 'Add source dates to the report.' }] }, 'gm', manager)
  await submit(2, 'The corrected report includes source dates.')
  assert.equal(current().lifecycle.stages.overall.state, 'pending')
  assert.notEqual(current().humanReview.id, reviewId)
  assert.equal(current().previousReviews.at(-1).id, reviewId)
  assert.equal(current().previousReviews.at(-1).status, 'returned')
  assert.equal(current().previousReviews.at(-1).feedback, 'Explain the source dates in the report.')
  assert.equal((await fixture.call('project-acceptance', { roomId: 'r', taskId, reviewId: current().humanReview.id, decision: 'approve' })).ok, true)
  assert.equal(current().lifecycle.stages.overall.state, 'completed')
})

function legacyRepository(t) {
  const root = mkdtempSync(join(tmpdir(), 'ds-bot-lifecycle-legacy-'))
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim()
  git('init', '-b', 'main'); git('config', 'user.name', 'Lifecycle Contract'); git('config', 'user.email', 'lifecycle@example.test')
  writeFileSync(join(root, 'base.txt'), 'base\n'); git('add', 'base.txt'); git('commit', '-m', 'base')
  git('switch', '-c', 'feature/legacy'); writeFileSync(join(root, 'feature.txt'), 'accepted\n'); git('add', 'feature.txt'); git('commit', '-m', 'accepted legacy delivery')
  const candidate = git('rev-parse', 'HEAD')
  t.after(() => rmSync(root, { recursive: true, force: true }))
  return { root, candidate }
}

function legacyCard(repository, candidate = repository.candidate) {
  return { id: 'legacy-card', title: 'Accepted legacy change', goal: 'The legacy card needs controlled migration.', acceptance: 'The accepted commit remains verifiable.', intakes: [],
    plans: [{ version: 1, at: 1, by: 'm', nodes: [{ no: 1, title: 'Implement legacy change', ownerId: 'd', instructions: 'Implement the accepted legacy change.', deliverable: 'Verified commit', acceptance: 'The commit exists in the repository.', writePaths: ['feature.txt'], dependsOn: [] }] }],
    rounds: [{ ownerId: 'd', dispatchId: 'legacy-dispatch', assignedAt: 1, startedAt: 2, submittedAt: 3, result: 'Accepted legacy implementation.',
      mainReview: { repository: repository.root, branch: 'feature/legacy', commit: candidate },
      planNode: { version: 1, node: 1, acceptedAt: 4, acceptedBy: 'm', artifact: candidate, inputs: [] } }] }
}

const migrationPolicy = { development: { required: true, targetKind: 'commit' }, testing: { required: false, reason: 'The historical card has no independent test node.' }, integration: { required: false, reason: 'The historical card has no integration node.' }, humanAcceptanceRequired: false }

test('A29 reconciles an accepted legacy Git delivery through project_task and preserves its stage/TODO projection across restart', async t => {
  const repository = legacyRepository(t)
  const fixture = await host(t, value => {
    value.rooms.r.projectCards = { 'legacy-card': legacyCard(repository) }
    return value
  })
  const manager = { kind: 'request', role: 'request', roomId: 'r', taskId: 'legacy-card' }
  const migrated = await fixture.tool({ action: 'reconcile_stage', taskId: 'legacy-card', adoptedRounds: [1],
    plan: 'Requirements v2 preserve the accepted Git implementation as verifiable evidence.', acceptance: 'The original accepted commit exists in the recorded repository.',
    analysisSources: ['legacy card and read-only Git proof'], completionPolicy: migrationPolicy }, 'gm', manager)
  assert.equal(migrated.stages.development.state, 'completed')
  assert.equal(migrated.stages.testing.state, 'not_applicable')
  const detail = await fixture.call('project-task-detail', { roomId: 'r', taskId: 'legacy-card' })
  assert.equal(detail.ok, true)
  assert.equal(detail.value.stages.development.state, 'completed')
  assert.equal(detail.value.todos[0].status, 'completed')
  const before = { stages: detail.value.stages, todos: detail.value.todos }
  const resumed = await fixture.restart()
  const restored = resumed.state.rooms.r.projectCards['legacy-card']
  assert.equal(restored.lifecycle.schemaVersion, 1)
  const read = await fixture.tool({ action: 'read', taskId: 'legacy-card' }, 'gm', manager)
  assert.deepEqual({ stages: read.stages, todos: read.todos }, before)
})

test('A29 leaves a legacy card without a verified commit blocked and without a half-created lifecycle', async t => {
  const repository = legacyRepository(t)
  const fixture = await host(t, value => {
    value.rooms.r.projectCards = { 'legacy-card': legacyCard(repository, 'a'.repeat(40)) }
    return value
  })
  const manager = { kind: 'request', role: 'request', roomId: 'r', taskId: 'legacy-card' }
  const result = await fixture.tool({ action: 'reconcile_stage', taskId: 'legacy-card', adoptedRounds: [1],
    plan: 'Requirements v2 cannot adopt unverifiable historical code.', acceptance: 'Only a proven commit may be adopted.',
    analysisSources: ['legacy card and read-only Git proof'], completionPolicy: migrationPolicy }, 'gm', manager)
  assert.equal(result.reconciliation.state, 'blocked')
  assert.equal(fixture.rt.state.rooms.r.projectCards['legacy-card'].lifecycle, undefined)
  assert.match(result.reconciliation.problems.map(item => item.reason).join('\n'), /commit/i)
})

test('recipient pre-step initializes the immutable candidate list for an independent testing round', async () => {
  const candidate = 'a'.repeat(40), events = {}
  const card = { id: 'candidate-card', lifecycle: { schemaVersion: 1 }, plans: [{ version: 1, nodes: [
    { no: 1, title: 'Develop', ownerId: 'd', stage: 'development', deliveryKind: 'code', writePaths: ['feature.txt'], dependsOn: [] },
    { no: 2, title: 'Test', ownerId: 't', stage: 'testing', deliveryKind: 'other', independentReview: true, writePaths: [], dependsOn: [1] },
  ] }], rounds: [
    { ownerId: 'd', dispatchId: 'development-dispatch', mainReview: { commit: candidate }, planNode: { version: 1, node: 1, acceptedAt: 1, inputs: [] } },
    { ownerId: 't', dispatchId: 'testing-dispatch', planNode: { version: 1, node: 2, inputs: [{ node: 1, round: 1 }] } },
  ] }
  const room = { id: 'r', admin: 'm', members: ['m', 'd', 't'], projectCards: { [card.id]: card } }
  const rt = { state: { rooms: { r: room } }, roomOf: id => id === 'r' ? room : undefined, teamTools: [], live: new Map(),
    ctx: { on: (name, listener) => { events[name] = listener } }, selfOf: id => id === 'testing-session' ? 't' : 'm',
    resolveAgent: async id => ({ session: { id } }), save: async ({ mutate }) => mutate(), load: async () => {}, warn() {} }
  installLifecycleProgress(rt)
  rt.registerLifecycleDispatch(card, { roomId: 'r', taskId: card.id, version: 1, node: 2, round: 2, ownerId: 't', managerSession: 'manager-session' })
  await events['agent/pre-step']({ agent: { id: 'testing-session' } }, async () => ({ kind: 'accept', messages: [{ role: 'user', source: { kind: 'bot', roomId: 'r', taskId: card.id, exchangeId: 'testing-dispatch' } }] }))
  assert.equal(typeof card.rounds[1].startedAt, 'number')
  assert.deepEqual(card.rounds[1].validation, { candidates: [candidate], passed: [] })
})


test('the SQLite task status index agrees with the API lifecycle when a saved issue blocks an assigned item', async t => {
  const fixture = await host(t)
  const policy = { development: { required: true }, testing: { required: false, reason: 'Document self-check is sufficient.' }, integration: { required: false, reason: 'No Git deliverable.' }, humanAcceptanceRequired: false }
  const { taskId, manager, current } = await newCard(fixture, policy, [developmentNode()])
  await fixture.rt.waitForLifecycleIdle()
  await fixture.rt.reportTaskIssue('r', taskId, { kind: 'business_input', reason: 'A required source definition is unavailable.', waitingFor: 'Assistant coordination of the missing definition' }, 'system')
  await fixture.rt.taskLifecycleChanged('r', taskId)
  await fixture.rt.waitForLifecycleIdle()
  const detail = await fixture.tool({ action: 'read', taskId }, 'gm', manager)
  assert.equal(detail.status, 'blocked')
  assert.equal(current().lifecycle.issues[0].state, 'open')
  const db = new DatabaseSync(join(fixture.home, 'state', 'rooms', 'id-r', 'room.sqlite'), { readOnly: true })
  try { assert.equal(db.prepare('SELECT status FROM tasks WHERE source_kind = ? AND task_id = ?').get('project', taskId).status, detail.status) }
  finally { db.close() }
})


test('partial legacy migration relinquishes an explicit done status to the lifecycle API and SQLite index across restart', async t => {
  const repository = legacyRepository(t)
  const fixture = await host(t, value => {
    const card = legacyCard(repository)
    card.status = 'done'
    card.plans[0].nodes.push({ no: 2, title: 'Remaining original delivery', ownerId: 'd', instructions: 'Finish the remaining original work.', deliverable: 'Verified additional commit', acceptance: 'The additional original work is verifiable.', writePaths: ['remaining.txt'], dependsOn: [1] })
    value.rooms.r.projectCards = { 'legacy-card': card }
    return value
  })
  const manager = { kind: 'request', role: 'request', roomId: 'r', taskId: 'legacy-card' }
  await fixture.tool({ action: 'reconcile_stage', taskId: 'legacy-card', adoptedRounds: [1],
    plan: 'Preserve the accepted commit and finish the remaining original delivery.', acceptance: 'Both original deliveries have immutable evidence.',
    analysisSources: ['legacy card and read-only Git proof'], completionPolicy: migrationPolicy }, 'gm', manager)
  await fixture.rt.waitForLifecycleIdle()
  await fixture.restart()
  await fixture.rt.waitForLifecycleIdle()
  const current = fixture.rt.state.rooms.r.projectCards['legacy-card']
  assert.equal(Object.hasOwn(current, 'status'), false)
  assert.equal(current.lifecycle.legacyStatus, 'done', 'the old scalar remains historical evidence')
  const detail = await fixture.tool({ action: 'read', taskId: 'legacy-card' }, 'gm', manager)
  assert.notEqual(detail.status, 'done')
  assert.notEqual(detail.stages.overall.state, 'completed')
  const db = new DatabaseSync(join(fixture.home, 'state', 'rooms', 'id-r', 'room.sqlite'), { readOnly: true })
  try { assert.equal(db.prepare('SELECT status FROM tasks WHERE source_kind = ? AND task_id = ?').get('project', 'legacy-card').status, detail.status) }
  finally { db.close() }
})
