import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { createRuntime } from '../index.js'
import { fakeContext } from './fake-ctx.js'
import { splitTeamStorage } from '../src/host/team-storage/split.js'

const seed = () => ({ version: 1, mainBotIds: ['a'], revision: 0, agents: {}, exchanges: [], exchangeTurns: {}, questions: {}, prefs: {}, sections: [], capabilities: { items: {} }, works: {}, requests: {}, views: {}, closedCards: {}, switching: {}, privateArchives: [],
  bots: { a: { id: 'a', name: 'Reception', role: 'Reception', sessionId: 'a', createdAt: 1 }, m: { id: 'm', name: 'Assistant', role: 'Assistant', sessionId: 'm', createdAt: 2 }, d: { id: 'd', name: 'Developer', role: 'Developer', sessionId: 'd', createdAt: 3 }, t: { id: 't', name: 'Tester', role: 'Tester', sessionId: 't', createdAt: 4 } },
  rooms: { r: { id: 'r', name: 'Git lifecycle', taskManagementEnabled: true, members: ['a', 'm', 'd', 't'], admin: 'a', projectAssistantId: 'm', mode: 'admin', named: true, sessions: { a: 'ga', m: 'gm', d: 'gd', t: 'gt' }, log: [], seq: 0, seen: {}, projectCards: {}, projectInbox: [{ id: 'intake', seq: 1, receivedAt: 1, status: 'pending', title: 'Merge a reviewed Git change' }],
    taskRoleBindings: { version: 1, roles: {
      reception: { id: 'reception', version: 1, enabled: true, members: ['a'] }, coordination: { id: 'coordination', version: 1, enabled: true, members: ['m'] },
      development: { id: 'development', version: 1, enabled: true, members: ['d'] }, testing: { id: 'testing', version: 1, enabled: false, members: [] },
      'git-integration': { id: 'git-integration', version: 1, enabled: true, members: ['m'] },
    }, integrationAuthorizations: [] },
  } } })

const eventually = async (check, timeout = 1800) => {
  const end = Date.now() + timeout
  while (!check() && Date.now() < end) await new Promise(resolve => setTimeout(resolve, 10))
  assert.ok(check(), 'condition not reached')
}

async function host(t) {
  const home = mkdtempSync(join(tmpdir(), 'ds-bot-lifecycle-git-flow-'))
  splitTeamStorage(home).import(seed(), () => {})
  const agents = new Map(), cwd = new Map()
  const agent = id => agents.get(id) ?? agents.set(id, { status: 'idle', session: { id, header: undefined, requestHeader() { return this.header } }, inbox: { nextStep: [], nextTurn: [], remove: () => false }, calls: [], followup(message) { this.calls.push(message) }, steer(message) { this.calls.push(message) }, cancel() {} }).get(id)
  const ctx = fakeContext({ services: { workingDirectory: { async set(value, path) { cwd.set(value.id, path) }, get(value) { return cwd.get(value.id) } } } })
  Object.assign(ctx, { workspaceRegistry: { get: () => undefined, list: () => [], resolveByPath: async () => undefined, create: async () => ({ id: 'w' }), archiveSession: async () => {} },
    sessions: { flush: async () => {} }, sessionTitle: { rename: async () => {} }, llm: { listProviders: () => [], listModels: async () => [], resolveModelInfo: async () => ({}) },
    sessionController: { resolveAgent: async id => ({ agent: agent(id) }), create: async () => ({ sessionId: 'background' }), page: async () => ({ records: [], hasMore: false }), selectModel: async () => {} } })
  let route
  const register = ctx.connection.fetch.register
  ctx.connection.fetch.register = options => { route = options; return register(options) }
  const rt = createRuntime(ctx, { home })
  rt.ledger.append('group-r', { seq: 1, who: 'User', intakeId: 'intake', text: 'Implement, independently test, and merge the reviewed change.' })
  await rt.teamTools.find(item => item.name === 'list_bots').execute({}, { agent: { id: 'a' } })
  const tool = async (args, id, source) => JSON.parse(await rt.teamTools.find(item => item.name === 'project_task').execute(args, { agent: { id }, projectContext: source }))
  const call = async (endpoint, payload) => (await route.fetch(new Request('http://localhost/api/bot', { method: 'POST', body: JSON.stringify({ endpoint, payload }) }))).json()
  t.after(async () => { await rt.waitForLifecycleIdle?.(); await ctx.dispose(); rmSync(home, { recursive: true, force: true }) })
  return { rt, tool, call, agent, home }
}

for (const customIntegration of [false, true]) test(`V03 drives requirements, code, independent test and authorized Git integration (${customIntegration ? 'custom role' : 'built-in role'})`, async t => {
  const fixture = await host(t), { rt, tool, call, agent, home } = fixture
  const repository = mkdtempSync(join(tmpdir(), 'ds-bot-v03-git-'))
  t.after(() => rmSync(repository, { recursive: true, force: true }))
  const git = (...args) => execFileSync('git', args, { cwd: repository, encoding: 'utf8' }).trim()
  git('init', '-b', 'main'); git('config', 'user.name', 'V03 Test'); git('config', 'user.email', 'v03@example.test')
  writeFileSync(join(repository, 'report.txt'), 'base\n'); writeFileSync(join(repository, '.gitignore'), '.worktrees/\n'); git('add', 'report.txt', '.gitignore'); git('commit', '-m', 'base')
  const base = git('rev-parse', 'HEAD')
  rt.state.rooms.r.workDir = repository
  for (const id of ['ga', 'gm', 'gd', 'gt']) agent(id).session.header = { cwd: repository }

  const branches = await tool({ action: 'prepare_worktree', workRef: 'feature/v03-flow', baseRef: 'main', reason: 'Develop the isolated candidate without moving the authorized target checkout.' }, 'gm', { kind: 'request', role: 'request', roomId: 'r' })
  const feature = branches.branches.find(item => item.branch === 'feature/v03-flow')
  assert.ok(feature?.workDir, 'prepare_worktree creates the feature checkout through the runtime API')
  assert.equal(git('branch', '--show-current'), 'main')
  // The host fixture reports each execution session's current DSH folder. Development
  // and review are bound to the prepared feature worktree; the coordinator remains
  // in the clean main checkout for the later local integration.
  agent('gd').session.header = { cwd: feature.workDir }
  agent('gt').session.header = { cwd: feature.workDir }

  const intake = { kind: 'user', role: 'request', roomId: 'r', intakeId: 'intake', intakeSeq: 1 }
  const delegated = await tool({ action: 'delegate', plan: 'Implement, independently test, and merge the reviewed change.', classificationReason: 'The complete Git lifecycle has independently checkable facts.' }, 'ga', intake)
  const taskId = delegated.taskId, manager = { kind: 'request', role: 'request', roomId: 'r', taskId }
  const integrationRole = customIntegration ? (await call('create-task-role-definition', { name: 'Release integrator', protocol: 'git-integration' })).value.id : 'git-integration'
  const bindings = await call('get-task-role-bindings', { roomId: 'r' })
  assert.equal(bindings.ok, true)
  const saved = await call('set-task-role-bindings', { roomId: 'r', expectedVersion: bindings.value.version,
    members: [{ botId: 'd', roleIds: ['development'] }, { botId: 't', roleIds: ['testing'] }, { botId: 'm', roleIds: [integrationRole] }],
    integrationAuthorizations: [{ repository, targetKind: 'local', targetRef: 'main', operations: ['local-merge'] }] })
  assert.equal(saved.ok, true)
  const authorizationId = saved.value.integrationAuthorizations[0].id
  const card = rt.state.rooms.r.projectCards[taskId]
  const nodes = [
    { title: 'Implement Git change', ownerId: 'd', stage: 'development', deliveryKind: 'code', instructions: 'Change report.txt and commit it on the feature branch.', deliverable: 'Verified Git commit', acceptance: 'The candidate commit changes report.txt', dependsOn: [], workspaceMode: 'worktree', repository, workRef: 'feature/v03-flow', baseRef: 'main', writePaths: ['report.txt'], workspaceReason: 'The feature worktree isolates development from main.' },
    { title: 'Independently test candidate', ownerId: 't', stage: 'testing', deliveryKind: 'other', instructions: 'Read and test the fixed feature candidate without editing it.', deliverable: 'Independent passing review', acceptance: 'A non-author records named checks and cleanup evidence', dependsOn: [1], independentReview: true, workspaceMode: 'worktree', repository, workRef: 'feature/v03-flow', baseRef: 'main', writePaths: [], workspaceReason: 'The tester reads the exact feature candidate in the same isolated checkout.' },
    { title: 'Merge approved candidate', ownerId: 'm', stage: 'integration', roleId: integrationRole, deliveryKind: 'other', instructions: 'Merge only the tested candidate using the saved user authorization.', deliverable: 'Actual local merge receipt', acceptance: 'The candidate becomes an ancestor of main', dependsOn: [2], workspaceMode: 'none' },
  ]
  await tool({ action: 'submit_requirements', taskId, version: 1, expectedRevision: card.lifecycle.revision, requirementsVersion: 2,
    plan: 'Use the prepared feature worktree, independently test its fixed commit, then merge it into main under the user grant.', acceptance: 'All five lifecycle stages have receipts, the feature commit is merged into main, and the user accepts the actual merge result.', analysisSources: ['original group intake', 'prepared local Git repository'], completionPolicy: { development: { required: true, targetKind: 'commit' }, testing: { required: true, independent: true, targetKind: 'candidate' }, integration: { required: true, repository, targetKind: 'local', targetRef: 'main', authorizationId }, humanAcceptanceRequired: true }, nodes }, 'gm', manager)
  const current = () => rt.state.rooms.r.projectCards[taskId]
  await eventually(() => current().rounds.length === 1)
  assert.equal(current().rounds[0].lifecycleBinding.stage, 'development')
  assert.equal(current().rounds[0].startedAt, undefined, 'dispatch alone cannot start development')
  await eventually(() => Object.values(current().lifecycle.deliveries).some(item => item.round === 1 && item.state === 'sent') && rt.state.works[current().rounds[0].dispatchId])
  const development = current().rounds[0], developmentSource = { kind: 'bot', role: 'request', roomId: 'r', taskId, exchangeId: development.dispatchId }
  await tool({ action: 'start', taskId, round: 1 }, 'gd', developmentSource)
  writeFileSync(join(feature.workDir, 'report.txt'), 'candidate verified by V03\n'); git('-C', feature.workDir, 'add', 'report.txt'); git('-C', feature.workDir, 'commit', '-m', 'v03 candidate')
  const candidate = git('-C', feature.workDir, 'rev-parse', 'HEAD')
  await tool({ action: 'submit', taskId, round: 1, result: 'The feature candidate is ready for independent testing.', commit: candidate }, 'gd', developmentSource)

  await eventually(() => current().rounds.length === 2)
  const testing = current().rounds[1], testingSource = { kind: 'bot', role: 'request', roomId: 'r', taskId, exchangeId: testing.dispatchId }
  assert.equal(testing.ownerId, 't')
  await eventually(() => Object.values(current().lifecycle.deliveries).some(item => item.round === 2 && item.state === 'sent') && rt.state.works[testing.dispatchId])
  await tool({ action: 'start', taskId, round: 2 }, 'gt', testingSource)
  assert.deepEqual(current().rounds[1].validation.candidates, [candidate])
  await tool({ action: 'checkpoint', taskId, round: 2, checking: 'candidate contains the reviewed report line' }, 'gt', testingSource)
  await tool({ action: 'checkpoint', taskId, round: 2, passedCheck: 'candidate contains the reviewed report line', checksComplete: true, evidence: 'git show confirms report.txt contains the V03 candidate text.' }, 'gt', testingSource)
  await tool({ action: 'checkpoint', taskId, round: 2, cleanupEvidence: 'The read-only tester created no resources and left the feature worktree clean.' }, 'gt', testingSource)
  await tool({ action: 'submit', taskId, round: 2, cleanupEvidence: 'The read-only tester created no resources and left the feature worktree clean.' }, 'gt', testingSource)

  await eventually(() => current().rounds.length === 3)
  const integration = current().rounds[2], integrationSource = { kind: 'bot', role: 'request', roomId: 'r', taskId, exchangeId: integration.dispatchId }
  assert.equal(integration.roleSnapshots[0].roleId, integrationRole)
  assert.equal(integration.ownerId, 'm'); assert.equal(integration.workspace?.workspaceMode, undefined)
  await eventually(() => Object.values(current().lifecycle.deliveries).some(item => item.round === 3 && item.state === 'sent') && rt.state.works[integration.dispatchId])
  assert.equal(git('branch', '--show-current'), 'main'); assert.equal(git('status', '--porcelain'), '')
  const integrationSession = rt.state.works[integration.dispatchId].toSession
  assert.notEqual(integrationSession, 'gm', 'Git execution does not reuse the assistant management session')
  assert.match(rt.taskRolePrompt(integrationSession), /Git integration role/)
  assert.doesNotMatch(rt.taskRolePrompt(integrationSession), /Coordinator role/)
  await tool({ action: 'start', taskId, round: 3 }, integrationSession, integrationSource)
  await assert.rejects(tool({ action: 'checkpoint', taskId, round: 3, checkpoint: 'This is not a Git integration action.' }, integrationSession, integrationSource), /work protocol does not allow project_task checkpoint/)
  await rt.waitForLifecycleIdle()
  const protocolIssue = current().lifecycle.issues.find(issue => issue.state !== 'resolved' && issue.reason.includes('work protocol'))
  assert.ok(protocolIssue, 'The invalid execution action is reported to the coordinator')
  await tool({ action: 'resolve_issue', taskId, expectedRevision: current().lifecycle.revision, issueId: protocolIssue.id, decision: 'The unsupported checkpoint did not execute; continue with the integration protocol.', resolved: true, resolutionEvidence: 'The rejected action is recorded; the existing integration round remains active.' }, 'gm', manager)
  await tool({ action: 'integrate', taskId, round: 3, expectedTargetCommit: base, authorized: true }, integrationSession, integrationSource)
  await rt.waitForLifecycleIdle()
  await new Promise(resolve => setTimeout(resolve, 100))
  assert.equal(current().lifecycle.stages.integration.state, 'completed', JSON.stringify({ stages: current().lifecycle.stages, receipts: current().lifecycle.receipts, operation: current().lifecycle.integrationOperations, round: current().rounds[2] }))
  const mergeCommit = current().lifecycle.integrationOperations[0].mergeCommit
  assert.notEqual(mergeCommit, candidate)
  assert.equal(current().humanReview?.status, 'pending')
  assert.equal(current().humanReview?.artifact, mergeCommit)
  assert.equal(current().lifecycle.stages.overall.state, 'pending')

  const approved = await call('project-acceptance', { roomId: 'r', taskId, reviewId: current().humanReview.id, decision: 'approve' })
  assert.equal(approved.ok, true)
  await eventually(() => current().lifecycle.stages.overall.state === 'completed')

  const view = await tool({ action: 'read', taskId }, 'gm', manager)
  for (const name of ['requirements', 'development', 'testing', 'integration', 'overall']) assert.equal(view.stages[name].state, 'completed', name + ' is completed by the real chain')
  assert.equal(git('merge-base', '--is-ancestor', candidate, 'main'), '')
  assert.notEqual(git('rev-parse', 'main'), base)
  assert.equal(git('status', '--porcelain'), '')
  assert.ok(view.todos.every(item => item.status === 'completed' && item.receiptIds?.length && item.evidence?.length), JSON.stringify(view.todos))
  assert.equal(current().lifecycle.integrationOperations[0].authorizationId, authorizationId)
  assert.equal(current().lifecycle.integrationOperations[0].candidate, candidate)
  assert.equal(current().lifecycle.integrationOperations[0].mergeCommit, mergeCommit)
  const acceptance = current().lifecycle.receipts.find(item => item.stage === 'acceptance' && item.effective)
  assert.equal(acceptance?.artifact, mergeCommit)
  const notifications = Object.values(current().lifecycle.notifications ?? {}).filter(item => item.kind === 'completed')
  assert.equal(notifications.length, 1, 'A23 creates exactly one durable completion notification')
  await eventually(() => Object.values(current().lifecycle.notifications ?? {}).filter(item => item.kind === 'completed').every(item => item.state === 'delivered'))

  const db = new DatabaseSync(join(home, 'state', 'rooms', 'id-r', 'room.sqlite'), { readOnly: true })
  try {
    const savedTask = db.prepare("SELECT extra_json FROM tasks WHERE source_kind = 'project' AND task_id = ?").get(taskId)
    assert.match(savedTask.extra_json, /integrationOperations/)
    assert.match(savedTask.extra_json, new RegExp(candidate))
  } finally { db.close() }
})
