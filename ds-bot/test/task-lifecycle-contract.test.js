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
  return { get rt() { return rt }, tool, call, home, async restart() {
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
