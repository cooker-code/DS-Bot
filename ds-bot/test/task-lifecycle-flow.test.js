import { taskSession } from './task-session-fixture.js'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { LoopbackMcp } from '../src/host/local-agents/mcp.js'
import { once } from 'node:events'
import { createRuntime } from '../index.js'
import { fakeAttachments, fakeContext } from './fake-ctx.js'
import { splitTeamStorage, readSplitTeam } from '../src/host/team-storage/split.js'

const seed = () => ({ version: 1, mainBotIds: ['a'], revision: 0, agents: {}, exchanges: [], exchangeTurns: {}, questions: {}, prefs: {}, sections: [], capabilities: { items: {} }, works: {}, requests: {}, views: {}, closedCards: {}, switching: {}, privateArchives: [],
  bots: { a: { id: 'a', name: 'Chief', role: 'Boss', sessionId: 'a', createdAt: 1 }, m: { id: 'm', name: 'Assistant', role: 'Assistant', sessionId: 'm', createdAt: 2 }, d: { id: 'd', name: 'Developer', role: 'Developer', sessionId: 'd', createdAt: 3 }, t: { id: 't', name: 'Tester', role: 'Tester', sessionId: 't', createdAt: 4 } },
  rooms: { r: { id: 'r', name: 'Lifecycle', taskManagementEnabled: true, members: ['a', 'm', 'd', 't'], admin: 'a', projectAssistantId: 'm', mode: 'admin', named: true, sessions: { a: 'ga', m: 'gm', d: 'gd', t: 'gt' }, log: [], seq: 0, seen: {}, projectCards: {}, projectInbox: [{ id: 'intake', seq: 1, receivedAt: 1, status: 'pending', title: 'Build report' }],
    taskRoleBindings: { version: 1, roles: {
      reception: { id: 'reception', version: 1, enabled: true, members: ['a'] },
      coordination: { id: 'coordination', version: 1, enabled: true, members: ['m'] },
      development: { id: 'development', version: 1, enabled: true, members: ['d'] },
      testing: { id: 'testing', version: 1, enabled: true, members: ['t'] },
      'git-integration': { id: 'git-integration', version: 1, enabled: true, members: ['m'] },
    }, integrationAuthorizations: [{ id: 'local-merge', repository: '/isolated/repo', targetKind: 'local', targetRef: 'main', operations: ['local-merge'], by: 'user' }] },
  } } })

async function host(t) {
  const home = mkdtempSync(join(tmpdir(), 'ds-bot-lifecycle-flow-'))
  try { splitTeamStorage(home).import(seed(), () => {}) }
  catch (error) { throw new Error(`fixture SQLite import failed [${error?.code ?? error?.name}]: ${error?.message}\n${error?.stack}`) }
  const cwd = new Map()
  const attachments = fakeAttachments()
  const workspaces = new Map()
  let createdSessions = 0
  const agents = new Map()
  const agent = id => agents.get(id) ?? agents.set(id, { status: 'idle', session: { id, header: undefined, requestHeader() { return this.header }, deriveMessages() { return [] } }, calls: [], inbox: { nextStep: [], nextTurn: [], remove: () => false }, followup(message) { this.calls.push(message) }, steer(message) { this.calls.push(message) }, cancel() {} }).get(id)
  const context = () => {
    const next = fakeContext({ services: { attachments, workingDirectory: { async set(agent, path) { cwd.set(agent.id, path) }, get(agent) { return cwd.get(agent.id) } } } })
    Object.assign(next, { workspaceRegistry: { get: id => workspaces.get(id), list: () => [...workspaces.values()], resolveByPath: async path => [...workspaces.values()].find(item => item.path === path), create: async path => { const item = { id: 'w' + workspaces.size, path }; workspaces.set(item.id, item); return item }, archiveSession: async () => {} },
      sessions: { flush: async () => {} }, sessionTitle: { rename: async () => {} }, llm: { listProviders: () => [], listModels: async () => [], resolveModelInfo: async () => ({}) },
      sessionController: { resolveAgent: async id => ({ agent: agent(id) }), create: async request => { const sessionId = 'task-' + ++createdSessions; agent(sessionId).session.header = { cwd: request.cwd ?? workspaces.get(request.workspaceId)?.path }; return { sessionId } }, page: async () => ({ records: [], hasMore: false }), selectModel: async () => {} } })
    return next
  }
  let ctx = context()
  let route
  const register = ctx.connection.fetch.register
  ctx.connection.fetch.register = options => { route = options; return register(options) }
  const rt = createRuntime(ctx, { home })
  rt.ledger.append('group-r', { seq: 1, who: 'User', intakeId: 'intake', text: 'Build the report from the supplied source.' })
  await rt.teamTools.find(item => item.name === 'list_bots').execute({}, { agent: { id: 'a' } })
  const tool = async (args, id, source) => {
    const result = JSON.parse(await rt.teamTools.find(item => item.name === 'project_task').execute(args, { agent: { id, session: agent(id).session }, projectContext: source }))
    if (args.action === 'delegate' && result.taskId) {
      const room = rt.state.rooms.r, card = room.projectCards[result.taskId]
      await rt.taskCoordinationSession(room, card, room.projectAssistantId)
    }
    return result
  }
  t.after(async () => {
    // taskLifecycleChanged schedules one follow-up advance after a submit. Let its
    // durable queue drain before disposing the only host that owns this SQLite file.
    await rt.waitForLifecycleIdle?.()
    await ctx.dispose()
    rmSync(home, { recursive: true, force: true })
  })
  const call = async (endpoint, payload) => (await route.fetch(new Request('http://localhost/api/bot', { method: 'POST', body: JSON.stringify({ endpoint, payload }) }))).json()
  return { rt, tool, agent, home, call, setWorkingDirectory(id, path) { cwd.set(id, path); agent(id).session.header = { cwd: path } }, async restart() {
    await ctx.dispose()
    ctx = context()
    const resumed = createRuntime(ctx, { home })
    await resumed.load()
    return resumed
  } }
}

const eventually = async (check, timeout = 1000) => {
  const end = Date.now() + timeout
  while (!check() && Date.now() < end) await new Promise(resolve => setTimeout(resolve, 10))
  assert.ok(check(), 'condition not reached')
}

test('v1 reception delegates analysis; A08 publishes v2 and durable execution policy without pretending acceptance exists', async t => {
  const { rt, tool, agent } = await host(t)
  const intake = { kind: 'user', role: 'request', roomId: 'r', intakeId: 'intake', intakeSeq: 1 }
  const delegated = await tool({ action: 'delegate', plan: 'Build the report from the supplied source.', classificationReason: 'A verifiable report is delivered.' }, 'ga', intake)
  const taskId = delegated.taskId
  const card = rt.state.rooms.r.projectCards[taskId]
  assert.equal(card.lifecycle.schemaVersion, 1)
  assert.equal(card.acceptance, undefined)
  const source = { kind: 'request', role: 'request', roomId: 'r', taskId }
  const published = await tool({ action: 'submit_requirements', taskId, version: 1, expectedRevision: card.lifecycle.revision, requirementsVersion: 2,
    plan: 'Produce the report and preserve the source evidence.', acceptance: 'The report lists the source and observed result.', analysisSources: ['group intake #1'],
    completionPolicy: { development: { required: true }, testing: { required: false, reason: 'No independent test role required for this document.' }, integration: { required: false, reason: 'No Git integration requested.' }, humanAcceptanceRequired: false },
    nodes: [{ title: 'Write report', ownerId: 'd', stage: 'development', deliveryKind: 'document', instructions: 'Write the report.', deliverable: 'Report', acceptance: 'Source and outcome are present', dependsOn: [] }] }, taskSession(rt, taskId, 'm', 'coordination'), source)
  assert.equal(published.stages.requirements.state, 'completed')
  assert.equal(published.stages.testing.state, 'not_applicable')
  assert.equal(published.stages.integration.state, 'not_applicable')
  assert.equal(published.stages.overall.state, 'pending')
  const current = () => rt.state.rooms.r.projectCards[taskId]
  await eventually(() => current().rounds.length === 1)
  const round = current().rounds[0]
  assert.equal(round.ownerId, 'd')
  await eventually(() => current().lifecycle.deliveries[Object.keys(current().lifecycle.deliveries)[0]]?.state === 'sent')
  assert.deepEqual(round.deliveryReceipt && {
    dispatchId: round.deliveryReceipt.dispatchId,
    sessionId: round.deliveryReceipt.sessionId,
    basis: round.deliveryReceipt.basis,
  }, {
    dispatchId: round.dispatchId,
    sessionId: taskSession(rt, taskId, 'd', 'execution'),
    basis: 'session_flush',
  })
  assert.equal(typeof round.deliveryReceipt.receivedAt, 'number')
  assert.equal(typeof round.deliveryReceipt.confirmedAt, 'number')
  assert.equal(agent(taskSession(rt, taskId, 'd', 'execution')).calls.length, 1)
  // A natural-language final reply is not a formal project receipt. The work stays
  // open until the owner uses project_task submit/block/wait/stop for this round.
  await rt.completeProtocolWork(round.dispatchId, 'The report is complete.')
  assert.ok(rt.state.works[round.dispatchId])
  const execution = { kind: 'bot', role: 'request', roomId: 'r', taskId, exchangeId: round.dispatchId }
  await tool({ action: 'start', taskId, round: 1 }, taskSession(rt, taskId, 'd', 'execution'), execution)
  await tool({ action: 'submit', taskId, round: 1, result: 'Report cites the supplied source and records its result.' }, taskSession(rt, taskId, 'd', 'execution'), execution)
  await eventually(() => current().lifecycle.formalResults?.[`formal-result:${round.dispatchId}`]?.state === 'settled')
  const view = await tool({ action: 'read', taskId }, taskSession(rt, taskId, 'm', 'coordination'), source)
  assert.equal(view.stages.development.state, 'completed')
  assert.equal(view.stages.overall.state, 'completed')
  assert.ok(agent(taskSession(rt, taskId, 'd', 'execution')).calls.length >= 1)
})

test('a rejected execution input stays local without creating a coordinator issue', async t => {
  const { rt, tool, agent } = await host(t)
  const intake = { kind: 'user', role: 'request', roomId: 'r', intakeId: 'intake', intakeSeq: 1 }
  const delegated = await tool({ action: 'delegate', plan: 'Build a report.', classificationReason: 'A report has an observable result.' }, 'ga', intake)
  const taskId = delegated.taskId, card = rt.state.rooms.r.projectCards[taskId]
  const manager = { kind: 'request', role: 'request', roomId: 'r', taskId }
  await tool({ action: 'submit_requirements', taskId, version: 1, expectedRevision: card.lifecycle.revision, requirementsVersion: 2,
    plan: 'Write a report with source evidence.', acceptance: 'The report identifies its source.', analysisSources: ['group intake #1'],
    completionPolicy: { development: { required: true }, testing: { required: false, reason: 'Document task has no test stage.' }, integration: { required: false, reason: 'No Git integration requested.' }, humanAcceptanceRequired: false },
    nodes: [{ title: 'Write report', ownerId: 'd', stage: 'development', deliveryKind: 'document', instructions: 'Write a report.', deliverable: 'Report', acceptance: 'Source is identified', dependsOn: [] }] }, taskSession(rt, taskId, 'm', 'coordination'), manager)
  const current = () => rt.state.rooms.r.projectCards[taskId]
  await eventually(() => current().rounds.length === 1)
  const round = current().rounds[0]
  await eventually(() => current().lifecycle.deliveries[Object.keys(current().lifecycle.deliveries)[0]]?.state === 'sent')
  const execution = { kind: 'bot', role: 'request', roomId: 'r', taskId, exchangeId: round.dispatchId }
  const before = agent(taskSession(rt, taskId, 'm', 'coordination')).calls.length
  await assert.rejects(tool({ action: 'submit', taskId, round: 1, result: 'Skipped the required start.' }, taskSession(rt, taskId, 'd', 'execution'), execution), error => error.code === 'TASK_INPUT_INVALID' && error.commitState === 'not_saved')
  await rt.waitForLifecycleIdle()
  assert.equal(current().lifecycle.issues.length, 0)
  assert.equal(agent(taskSession(rt, taskId, 'm', 'coordination')).calls.length, before)

})

test('independent testing is a separate submitted TODO and only its own receipt completes testing', async t => {
  const { rt, tool } = await host(t)
  const intake = { kind: 'user', role: 'request', roomId: 'r', intakeId: 'intake', intakeSeq: 1 }
  const delegated = await tool({ action: 'delegate', plan: 'Write and independently check a report.', classificationReason: 'The report has a checkable source.' }, 'ga', intake)
  const taskId = delegated.taskId, card = rt.state.rooms.r.projectCards[taskId]
  const manager = { kind: 'request', role: 'request', roomId: 'r', taskId }
  await tool({ action: 'submit_requirements', taskId, version: 1, expectedRevision: card.lifecycle.revision, requirementsVersion: 2,
    plan: 'Write a report then independently check its source statement.', acceptance: 'The source statement is checked by a different Bot.', analysisSources: ['group intake #1'],
    completionPolicy: { development: { required: true }, testing: { required: true, independent: true }, integration: { required: false, reason: 'No Git integration requested.' }, humanAcceptanceRequired: false },
    nodes: [
      { title: 'Write report', ownerId: 'd', stage: 'development', deliveryKind: 'document', instructions: 'Write the report.', deliverable: 'Report', acceptance: 'Source is stated', dependsOn: [], workspaceMode: 'none' },
      { title: 'Check report', ownerId: 't', stage: 'testing', deliveryKind: 'other', instructions: 'Independently check the source statement.', deliverable: 'Test receipt', acceptance: 'A passed check and cleanup evidence are saved', dependsOn: [1], independentReview: true, workspaceMode: 'none' },
    ] }, taskSession(rt, taskId, 'm', 'coordination'), manager)
  const current = () => rt.state.rooms.r.projectCards[taskId]
  await eventually(() => current().rounds.length === 1)
  const development = current().rounds[0]
  await eventually(() => current().lifecycle.deliveries[Object.keys(current().lifecycle.deliveries)[0]]?.state === 'sent')
  const developer = { kind: 'bot', role: 'request', roomId: 'r', taskId, exchangeId: development.dispatchId }
  await tool({ action: 'start', taskId, round: 1 }, taskSession(rt, taskId, 'd', 'execution'), developer)
  await tool({ action: 'submit', taskId, round: 1, result: 'Report cites intake #1.' }, taskSession(rt, taskId, 'd', 'execution'), developer)
  await eventually(() => current().rounds.length === 2)
  const testing = current().rounds[1]
  assert.notEqual(current().lifecycle.stages.testing?.state, 'completed', 'dispatching a test TODO is not a test receipt')
  const tester = { kind: 'bot', role: 'request', roomId: 'r', taskId, exchangeId: testing.dispatchId }
  await eventually(() => Object.values(current().lifecycle.deliveries).some(delivery => delivery.round === 2 && delivery.state === 'sent'))
  await tool({ action: 'start', taskId, round: 2 }, taskSession(rt, taskId, 't', 'execution'), tester)
  await tool({ action: 'submit', taskId, round: 2, testVerdict: 'passed', result: 'Source statement agrees with intake #1.', cleanupEvidence: 'No test resources were created.' }, taskSession(rt, taskId, 't', 'execution'), tester)
  await eventually(() => current().lifecycle.formalResults?.[`formal-result:${testing.dispatchId}`]?.state === 'settled')
  const view = await tool({ action: 'read', taskId }, taskSession(rt, taskId, 'm', 'coordination'), manager)
  assert.equal(view.stages.development.state, 'completed')
  assert.equal(view.stages.testing.state, 'completed')
  assert.equal(view.stages.overall.state, 'completed')
})

test('when testing is not applicable, development releases Git work but an unmerged task is not overall complete', async t => {
  const { rt, tool } = await host(t)
  const intake = { kind: 'user', role: 'request', roomId: 'r', intakeId: 'intake', intakeSeq: 1 }
  const delegated = await tool({ action: 'delegate', plan: 'Prepare a report for an authorized local merge.', classificationReason: 'The integration receipt remains required.' }, 'ga', intake)
  const taskId = delegated.taskId, card = rt.state.rooms.r.projectCards[taskId]
  const manager = { kind: 'request', role: 'request', roomId: 'r', taskId }
  await tool({ action: 'submit_requirements', taskId, version: 1, expectedRevision: card.lifecycle.revision, requirementsVersion: 2,
    plan: 'Write a report and integrate it only with the saved local authorization.', acceptance: 'Integration is recorded only after an actual merge.', analysisSources: ['group intake #1'],
    completionPolicy: { development: { required: true }, testing: { required: false, reason: 'No testing role is needed for this report.' }, integration: { required: true, targetKind: 'local', targetRef: 'main', repository: '/isolated/repo', authorizationId: 'local-merge' }, humanAcceptanceRequired: false },
    nodes: [
      { title: 'Write report', ownerId: 'd', stage: 'development', deliveryKind: 'document', instructions: 'Write the report.', deliverable: 'Report', acceptance: 'Report is complete', dependsOn: [] },
      { title: 'Merge report', ownerId: 'm', stage: 'integration', deliveryKind: 'other', instructions: 'Perform the authorized local merge.', deliverable: 'Merge receipt', acceptance: 'Actual merge is recorded', dependsOn: [1] },
    ] }, taskSession(rt, taskId, 'm', 'coordination'), manager)
  const current = () => rt.state.rooms.r.projectCards[taskId]
  await eventually(() => current().rounds.length === 1)
  const development = current().rounds[0]
  await eventually(() => Object.values(current().lifecycle.deliveries).some(delivery => delivery.round === 1 && delivery.state === 'sent'))
  const developer = { kind: 'bot', role: 'request', roomId: 'r', taskId, exchangeId: development.dispatchId }
  await tool({ action: 'start', taskId, round: 1 }, taskSession(rt, taskId, 'd', 'execution'), developer)
  await tool({ action: 'submit', taskId, round: 1, result: 'Report is ready for authorized integration.' }, taskSession(rt, taskId, 'd', 'execution'), developer)
  await eventually(() => current().rounds.length === 2)
  const view = await tool({ action: 'read', taskId }, taskSession(rt, taskId, 'm', 'coordination'), manager)
  assert.equal(view.stages.testing.state, 'not_applicable')
  assert.equal(view.stages.development.state, 'completed')
  assert.notEqual(view.stages.integration.state, 'completed')
  assert.equal(view.stages.overall.state, 'pending')
})

test('a saved submit is recovered after restart before its formal root work can be settled', async t => {
  const fixture = await host(t)
  const { rt, tool } = fixture
  const intake = { kind: 'user', role: 'request', roomId: 'r', intakeId: 'intake', intakeSeq: 1 }
  const delegated = await tool({ action: 'delegate', plan: 'Write a recoverable report.', classificationReason: 'The report is a durable deliverable.' }, 'ga', intake)
  const taskId = delegated.taskId, card = rt.state.rooms.r.projectCards[taskId]
  const manager = { kind: 'request', role: 'request', roomId: 'r', taskId }
  await tool({ action: 'submit_requirements', taskId, version: 1, expectedRevision: card.lifecycle.revision, requirementsVersion: 2,
    plan: 'Write a report and save its result before closing its work.', acceptance: 'The report receipt survives restart.', analysisSources: ['group intake #1'],
    completionPolicy: { development: { required: true }, testing: { required: false, reason: 'No testing role is needed.' }, integration: { required: false, reason: 'No Git integration requested.' }, humanAcceptanceRequired: false },
    nodes: [{ title: 'Write report', ownerId: 'd', stage: 'development', deliveryKind: 'document', instructions: 'Write the report.', deliverable: 'Report', acceptance: 'Report is saved', dependsOn: [] }] }, taskSession(rt, taskId, 'm', 'coordination'), manager)
  const current = () => rt.state.rooms.r.projectCards[taskId]
  await eventually(() => current().rounds.length === 1)
  const round = current().rounds[0]
  await eventually(() => Object.values(current().lifecycle.deliveries).some(delivery => delivery.round === 1 && delivery.state === 'sent'))
  const execution = { kind: 'bot', role: 'request', roomId: 'r', taskId, exchangeId: round.dispatchId }
  await tool({ action: 'start', taskId, round: 1 }, taskSession(rt, taskId, 'd', 'execution'), execution)
  rt.completeFormalProjectWork = async () => { throw new Error('simulated interruption before formal work settlement') }
  await tool({ action: 'submit', taskId, round: 1, result: 'The saved report receipt.' }, taskSession(rt, taskId, 'd', 'execution'), execution)
  assert.equal(current().lifecycle.formalResults[`formal-result:${round.dispatchId}`].state, 'pending')
  assert.ok(rt.state.works[round.dispatchId], 'the root work remains open until the saved result is settled')
  const resumed = await fixture.restart()
  await resumed.flushLifecycleOutbox('r', taskId)
  const recovered = resumed.state.rooms.r.projectCards[taskId]
  assert.equal(recovered.lifecycle.formalResults[`formal-result:${round.dispatchId}`].state, 'settled')
  assert.equal(resumed.state.works[round.dispatchId], undefined)
})

test('a coordinator who also develops receives lifecycle execution in an independent session even while its management session is idle', async t => {
  const { rt, tool, agent } = await host(t)
  await rt.setTaskRoleBindings('r', { expectedVersion: rt.getTaskRoleBindings(rt.state.rooms.r).version,
    members: [{ botId: 'm', roleIds: ['development', 'git-integration'] }, { botId: 't', roleIds: ['testing'] }] })
  agent('gm').status = 'idle'
  const intake = { kind: 'user', role: 'request', roomId: 'r', intakeId: 'intake', intakeSeq: 1 }
  const delegated = await tool({ action: 'delegate', plan: 'Have the coordinator write a report in a separate execution context.', classificationReason: 'The report remains independently executed.' }, 'ga', intake)
  const taskId = delegated.taskId, card = rt.state.rooms.r.projectCards[taskId]
  const manager = { kind: 'request', role: 'request', roomId: 'r', taskId }
  await tool({ action: 'submit_requirements', taskId, version: 1, expectedRevision: card.lifecycle.revision, requirementsVersion: 2,
    plan: 'The coordinator writes the report only in its execution session.', acceptance: 'The execution session differs from management.', analysisSources: ['group intake #1'],
    completionPolicy: { development: { required: true }, testing: { required: false, reason: 'No testing role is needed.' }, integration: { required: false, reason: 'No Git integration requested.' }, humanAcceptanceRequired: false },
    nodes: [{ title: 'Write report', ownerId: 'm', stage: 'development', deliveryKind: 'document', instructions: 'Write the report.', deliverable: 'Report', acceptance: 'Report is saved', dependsOn: [] }] }, taskSession(rt, taskId, 'm', 'coordination'), manager)
  const current = () => rt.state.rooms.r.projectCards[taskId]
  await eventually(() => current().rounds.length === 1)
  try {
    await eventually(() => Object.values(current().lifecycle.deliveries).some(delivery => delivery.state === 'sent'))
  } catch (error) {
    throw new Error('same-Bot lifecycle dispatch did not reach an independent session: ' + JSON.stringify({
      deliveries: current().lifecycle.deliveries, issues: current().lifecycle.issues, round: current().rounds[0],
    }), { cause: error })
  }
  const round = current().rounds[0]
  const executionSession = rt.state.works[round.dispatchId].toSession
  assert.notEqual(executionSession, 'gm')
  assert.match(rt.taskRolePrompt(executionSession), /^## 专业执行$/m)
  assert.doesNotMatch(rt.taskRolePrompt(executionSession), /^## 任务助理$/m)
  await assert.rejects(tool({ action: 'start', taskId, round: 1 }, 'gm', { kind: 'bot', role: 'request', roomId: 'r', taskId, exchangeId: round.dispatchId }), /original formal execution conversation/)
  const managementCalls = agent(taskSession(rt, taskId, 'm', 'coordination')).calls.length
  const executionCalls = agent(executionSession).calls.length
  await rt.lifecycleTurnEnd('r', taskId, 1)
  assert.equal(agent(taskSession(rt, taskId, 'm', 'coordination')).calls.length, managementCalls, 'P08 must not enter the manager conversation')
  assert.ok(agent(executionSession).calls.length > executionCalls, 'P08 returns to the original formal execution conversation')
})

test('stop cancels the formal execution work and records verified terminal lifecycle state', async t => {
  const { rt, tool } = await host(t)
  const intake = { kind: 'user', role: 'request', roomId: 'r', intakeId: 'intake', intakeSeq: 1 }
  const delegated = await tool({ action: 'delegate', plan: 'Write a report that the user cancels.', classificationReason: 'Cancellation must stop assigned work.' }, 'ga', intake)
  const taskId = delegated.taskId, card = rt.state.rooms.r.projectCards[taskId]
  const manager = { kind: 'request', role: 'request', roomId: 'r', taskId }
  await tool({ action: 'submit_requirements', taskId, version: 1, expectedRevision: card.lifecycle.revision, requirementsVersion: 2,
    plan: 'Write the report.', acceptance: 'The report is saved.', analysisSources: ['group intake #1'],
    completionPolicy: { development: { required: true }, testing: { required: false, reason: 'No testing role is needed.' }, integration: { required: false, reason: 'No Git integration requested.' }, humanAcceptanceRequired: false },
    nodes: [{ title: 'Write report', ownerId: 'd', stage: 'development', deliveryKind: 'document', instructions: 'Write the report.', deliverable: 'Report', acceptance: 'Report is saved', dependsOn: [] }] }, taskSession(rt, taskId, 'm', 'coordination'), manager)
  const current = () => rt.state.rooms.r.projectCards[taskId]
  await eventually(() => current().rounds.length === 1)
  const round = current().rounds[0]
  await eventually(() => Object.values(current().lifecycle.deliveries).some(delivery => delivery.state === 'sent'))
  await tool({ action: 'stop', taskId, expectedRevision: current().lifecycle.revision, reason: 'The user cancelled the requested report.' }, taskSession(rt, taskId, 'm', 'coordination'), manager)
  assert.equal(current().lifecycle.terminal.kind, 'stopped')
  assert.equal(current().lifecycle.stopVerification.state, 'verified')
  assert.equal(rt.state.works[round.dispatchId], undefined)
  assert.equal(rt.state.works['closed:' + round.dispatchId].protocolReceipt.status, 'cancelled')
})

test('A21 requires and records the user final-acceptance decision after execution receipts', async t => {
  const { rt, tool, call } = await host(t)
  const intake = { kind: 'user', role: 'request', roomId: 'r', intakeId: 'intake', intakeSeq: 1 }
  const delegated = await tool({ action: 'delegate', plan: 'Write a report requiring user sign-off.', classificationReason: 'User acceptance is required.' }, 'ga', intake)
  const taskId = delegated.taskId, card = rt.state.rooms.r.projectCards[taskId]
  const manager = { kind: 'request', role: 'request', roomId: 'r', taskId }
  await tool({ action: 'submit_requirements', taskId, version: 1, expectedRevision: card.lifecycle.revision, requirementsVersion: 2,
    plan: 'Write a report and request the user final decision.', acceptance: 'The user approves the final report.', analysisSources: ['group intake #1'],
    completionPolicy: { development: { required: true }, testing: { required: false, reason: 'No testing role is needed.' }, integration: { required: false, reason: 'No Git integration requested.' }, humanAcceptanceRequired: true },
    nodes: [{ title: 'Write report', ownerId: 'd', stage: 'development', deliveryKind: 'document', instructions: 'Write the report.', deliverable: 'Report', acceptance: 'Report is saved', dependsOn: [] }] }, taskSession(rt, taskId, 'm', 'coordination'), manager)
  const current = () => rt.state.rooms.r.projectCards[taskId]
  await eventually(() => current().rounds.length === 1)
  const round = current().rounds[0]
  await eventually(() => Object.values(current().lifecycle.deliveries).some(delivery => delivery.state === 'sent'))
  const execution = { kind: 'bot', role: 'request', roomId: 'r', taskId, exchangeId: round.dispatchId }
  await tool({ action: 'start', taskId, round: 1 }, taskSession(rt, taskId, 'd', 'execution'), execution)
  await tool({ action: 'submit', taskId, round: 1, result: 'Final report for user acceptance.' }, taskSession(rt, taskId, 'd', 'execution'), execution)
  await eventually(() => current().humanReview?.status === 'pending')
  const reviewId = current().humanReview.id
  const rejected = await call('project-acceptance', { roomId: 'r', taskId, reviewId, decision: 'return', feedback: 'Please add the missing source date.' })
  assert.equal(rejected.ok, true)
  assert.equal(current().humanReview.status, 'returned')
  assert.equal(current().lifecycle.stages.overall.state, 'blocked')
})

test('A21 approval adds the acceptance receipt and completes the lifecycle', async t => {
  const { rt, tool, call } = await host(t)
  const intake = { kind: 'user', role: 'request', roomId: 'r', intakeId: 'intake', intakeSeq: 1 }
  const delegated = await tool({ action: 'delegate', plan: 'Write a report for final approval.', classificationReason: 'User acceptance is required.' }, 'ga', intake)
  const taskId = delegated.taskId, card = rt.state.rooms.r.projectCards[taskId]
  const manager = { kind: 'request', role: 'request', roomId: 'r', taskId }
  await tool({ action: 'submit_requirements', taskId, version: 1, expectedRevision: card.lifecycle.revision, requirementsVersion: 2,
    plan: 'Write an approval-ready report.', acceptance: 'The user approves the report.', analysisSources: ['group intake #1'],
    completionPolicy: { development: { required: true }, testing: { required: false, reason: 'No testing role is needed.' }, integration: { required: false, reason: 'No Git integration requested.' }, humanAcceptanceRequired: true },
    nodes: [{ title: 'Write report', ownerId: 'd', stage: 'development', deliveryKind: 'document', instructions: 'Write the report.', deliverable: 'Report', acceptance: 'Report is saved', dependsOn: [] }] }, taskSession(rt, taskId, 'm', 'coordination'), manager)
  const current = () => rt.state.rooms.r.projectCards[taskId]
  await eventually(() => current().rounds.length === 1)
  const round = current().rounds[0]
  await eventually(() => Object.values(current().lifecycle.deliveries).some(delivery => delivery.state === 'sent'))
  const execution = { kind: 'bot', role: 'request', roomId: 'r', taskId, exchangeId: round.dispatchId }
  await tool({ action: 'start', taskId, round: 1 }, taskSession(rt, taskId, 'd', 'execution'), execution)
  await tool({ action: 'submit', taskId, round: 1, result: 'Approval-ready final report.' }, taskSession(rt, taskId, 'd', 'execution'), execution)
  await eventually(() => current().humanReview?.status === 'pending')
  const approved = await call('project-acceptance', { roomId: 'r', taskId, reviewId: current().humanReview.id, decision: 'approve' })
  assert.equal(approved.ok, true)
  await eventually(() => current().lifecycle.stages.overall.state === 'completed')
  assert.equal(current().humanReview.status, 'approved')
  assert.ok(current().lifecycle.receipts.some(receipt => receipt.stage === 'acceptance' && receipt.effective === true))
})

test('a failed independent Git review blocks its candidate before assistant recovery can create a new round', async t => {
  const fixture = await host(t), { rt, tool, agent } = fixture
  const repo = mkdtempSync(join(tmpdir(), 'ds-bot-lifecycle-git-'))
  t.after(() => rmSync(repo, { recursive: true, force: true }))
  const git = (...args) => execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim()
  git('init', '-b', 'main'); git('config', 'user.name', 'Lifecycle Test'); git('config', 'user.email', 'lifecycle@example.test')
  writeFileSync(join(repo, 'report.txt'), 'base\n'); git('add', 'report.txt'); git('commit', '-m', 'base')
  git('checkout', '-b', 'feature/report')
  rt.state.rooms.r.workDir = repo
  for (const id of ['ga', 'gm', 'gd', 'gt']) agent(id).session.header = { cwd: repo }
  await tool({ action: 'prepare_worktree', workRef: 'feature/report', baseRef: 'main', reason: 'Use the isolated feature candidate for independent review.' }, 'gm', { kind: 'request', role: 'request', roomId: 'r' })
  const intake = { kind: 'user', role: 'request', roomId: 'r', intakeId: 'intake', intakeSeq: 1 }
  const delegated = await tool({ action: 'delegate', plan: 'Implement and independently review a Git report.', classificationReason: 'A reviewed Git candidate is required.' }, 'ga', intake)
  const taskId = delegated.taskId, manager = { kind: 'request', role: 'request', roomId: 'r', taskId }
  await rt.waitForLifecycleIdle()
  const card = rt.state.rooms.r.projectCards[taskId]
  const nodes = [
    { title: 'Implement report', ownerId: 'd', stage: 'development', deliveryKind: 'code', instructions: 'Change report.', deliverable: 'Commit', acceptance: 'Commit changes report', dependsOn: [], workspaceMode: 'current', workspaceReason: 'The isolated feature branch preserves an immutable review candidate.', repository: repo, workRef: 'feature/report', baseRef: 'main', writePaths: ['report.txt'] },
    { title: 'Review candidate', ownerId: 't', stage: 'testing', deliveryKind: 'other', instructions: 'Review candidate.', deliverable: 'Review', acceptance: 'Independent result', dependsOn: [1], independentReview: true, workspaceMode: 'current', workspaceReason: 'Review the immutable candidate in the same feature checkout without editing it.', repository: repo, workRef: 'feature/report', baseRef: 'main', writePaths: [] },
  ]
  await tool({ action: 'submit_requirements', taskId, version: 1, expectedRevision: card.lifecycle.revision, requirementsVersion: 2,
    plan: 'Implement then independently review the Git candidate.', acceptance: 'Independent reviewer passes it.', analysisSources: ['isolated Git repository'],
    workspaceReason: 'The isolated feature branch preserves an immutable review candidate.', completionPolicy: { development: { required: true, targetKind: 'commit' }, testing: { required: true, independent: true, targetKind: 'candidate' }, integration: { required: false, reason: 'No merge requested.' }, humanAcceptanceRequired: false }, nodes }, taskSession(rt, taskId, 'm', 'coordination'), manager)
  const current = () => rt.state.rooms.r.projectCards[taskId]
  await eventually(() => current().rounds.length === 1)
  const dev = current().rounds[0], devSource = { kind: 'bot', role: 'request', roomId: 'r', taskId, exchangeId: dev.dispatchId }
  await eventually(() => Object.values(current().lifecycle.deliveries).some(delivery => delivery.round === 1 && delivery.state === 'sent') && rt.state.works[dev.dispatchId])
  await tool({ action: 'start', taskId, round: 1 }, taskSession(rt, taskId, 'd', 'execution'), devSource)
  writeFileSync(join(repo, 'report.txt'), 'candidate one\n'); git('add', 'report.txt'); git('commit', '-m', 'candidate one')
  const candidate = git('rev-parse', 'HEAD')
  await tool({ action: 'submit', taskId, round: 1, result: 'Candidate ready.', commit: candidate }, taskSession(rt, taskId, 'd', 'execution'), devSource)
  await eventually(() => current().rounds.length === 2)
  const review = current().rounds[1], reviewSource = { kind: 'bot', role: 'request', roomId: 'r', taskId, exchangeId: review.dispatchId }
  await eventually(() => Object.values(current().lifecycle.deliveries).some(delivery => delivery.round === 2 && delivery.state === 'sent') && rt.state.works[review.dispatchId])
  await tool({ action: 'start', taskId, round: 2 }, taskSession(rt, taskId, 't', 'execution'), reviewSource)
  await tool({ action: 'return_for_changes', taskId, round: 2, evidence: 'Candidate omits source date.', feedback: 'Add the source date.' }, taskSession(rt, taskId, 't', 'execution'), reviewSource)
  await eventually(() => current().lifecycle.issues.some(issue => issue.kind === 'test_failure'))
  await rt.waitForLifecycleIdle()
  const issue = current().lifecycle.issues.find(item => item.kind === 'test_failure')
  await tool({ action: 'resolve_issue', taskId, expectedRevision: current().lifecycle.revision, issueId: issue.id, decision: 'Developer must produce a new candidate and independent review.', resolved: true, resolutionEvidence: 'Reviewer feedback accepted.' }, taskSession(rt, taskId, 'm', 'coordination'), manager)
  assert.equal(current().rounds[1].planNode.feedback, 'Add the source date.')
  assert.equal(current().rounds[1].validation.candidates[0], candidate)
  const [developmentItemId, testingItemId] = current().lifecycle.requirements.executionPlan.itemIds
  const revisedNodes = [
    { ...nodes[0], itemId: developmentItemId, instructions: 'Add the missing source date to the report.' },
    { ...nodes[1], itemId: testingItemId },
  ]
  await tool({ action: 'submit_requirements', taskId, version: 2, expectedRevision: current().lifecycle.revision, requirementsVersion: 3,
    plan: 'Implement the source date correction, then independently review the new Git candidate.', acceptance: 'An independent reviewer passes the corrected candidate.', analysisSources: ['isolated Git repository', 'independent review feedback'],
    reason: 'Address the independent review feedback with a new candidate and retest.',
    workspaceReason: 'The isolated feature branch preserves each immutable review candidate.',
    completionPolicy: { development: { required: true, targetKind: 'commit' }, testing: { required: true, independent: true, targetKind: 'candidate' }, integration: { required: false, reason: 'No merge requested.' }, humanAcceptanceRequired: false },
    nodes: revisedNodes }, taskSession(rt, taskId, 'm', 'coordination'), manager)
  await eventually(() => current().rounds.length === 3)
  const fixed = current().rounds[2], fixedSource = { kind: 'bot', role: 'request', roomId: 'r', taskId, exchangeId: fixed.dispatchId }
  await eventually(() => Object.values(current().lifecycle.deliveries).some(delivery => delivery.round === 3 && delivery.state === 'sent') && rt.state.works[fixed.dispatchId])
  await tool({ action: 'start', taskId, round: 3 }, taskSession(rt, taskId, 'd', 'execution'), fixedSource)
  assert.ok(current().rounds[2].startedAt, 'the new developer round records its formal execution start')
  writeFileSync(join(repo, 'report.txt'), 'candidate two with source date\n'); git('add', 'report.txt'); git('commit', '-m', 'candidate two')
  const replacement = git('rev-parse', 'HEAD')
  await tool({ action: 'submit', taskId, round: 3, result: 'Corrected candidate ready.', commit: replacement }, taskSession(rt, taskId, 'd', 'execution'), fixedSource)
  await eventually(() => current().rounds.length === 4)
  const retestDispatchId = current().rounds[3].dispatchId
  await eventually(() => Object.values(current().lifecycle.deliveries).some(delivery => delivery.round === 4 && delivery.state === 'sent') && rt.state.works[retestDispatchId])
  const retestSource = { kind: 'bot', role: 'request', roomId: 'r', taskId, exchangeId: retestDispatchId }
  await tool({ action: 'start', taskId, round: 4 }, taskSession(rt, taskId, 't', 'execution'), retestSource)
  const retest = current().rounds[3]
  assert.notEqual(retest.dispatchId, review.dispatchId)
  assert.notEqual(retest.validation.candidates[0], candidate)
  assert.equal(retest.validation.candidates[0], replacement)
  assert.deepEqual(retest.validation.passed, [], 'a new candidate must not reuse checks from its failed predecessor')
  await tool({ action: 'checkpoint', taskId, round: 4, checking: 'Corrected source date', }, taskSession(rt, taskId, 't', 'execution'), retestSource)
  await tool({ action: 'checkpoint', taskId, round: 4, passedCheck: 'Corrected source date', checksComplete: true,
    evidence: 'report.txt at the replacement candidate includes the source date.' }, taskSession(rt, taskId, 't', 'execution'), retestSource)
  await tool({ action: 'checkpoint', taskId, round: 4, cleanupEvidence: 'Read-only review used the feature checkout and created no test resources.' }, taskSession(rt, taskId, 't', 'execution'), retestSource)
  await tool({ action: 'submit', taskId, round: 4, cleanupEvidence: 'Read-only review used the feature checkout and created no test resources.' }, taskSession(rt, taskId, 't', 'execution'), retestSource)
  await rt.waitForLifecycleIdle()
  const view = await tool({ action: 'read', taskId }, taskSession(rt, taskId, 'm', 'coordination'), manager)
  assert.equal(view.stages.development.state, 'completed')
  assert.equal(view.stages.testing.state, 'completed')
  assert.equal(view.stages.overall.state, 'completed')
})

async function investigation(t, { publish = true } = {}) {
  const fixture = await host(t)
  const intake = { kind: 'user', role: 'request', roomId: 'r', intakeId: 'intake', intakeSeq: 1 }
  const accepted = await fixture.tool({ action: 'delegate', classificationReason: 'Read-only investigation with evidence.' }, 'ga', intake)
  const taskId = accepted.taskId, manager = { kind: 'request', role: 'request', roomId: 'r', taskId }
  const current = () => fixture.rt.state.rooms.r.projectCards[taskId]
  const contract = () => ({ action: 'submit_requirements', taskId, version: 1, expectedRevision: current().lifecycle.revision,
    requirementsVersion: 2, plan: 'Investigate the selected source using read-only evidence.', acceptance: 'Return observed evidence and precise waiting conditions.', analysisSources: ['Original group requirement'],
    completionPolicy: { development: { required: true }, testing: { required: false, reason: 'Read-only source investigation' }, integration: { required: false, reason: 'No repository mutation' }, humanAcceptanceRequired: false },
    nodes: [{ title: 'Investigate', ownerId: 'd', stage: 'development', deliveryKind: 'investigation', instructions: 'Read the source.', deliverable: 'Observed evidence', acceptance: 'Source and evidence identified', dependsOn: [] }] })
  if (publish) {
    await fixture.tool(contract(), taskSession(fixture.rt, taskId, 'm', 'coordination'), manager)
    await fixture.rt.waitForLifecycleIdle()
  }
  const execution = () => ({ kind: 'bot', role: 'request', roomId: 'r', taskId, exchangeId: current().rounds[0].dispatchId })
  return { ...fixture, taskId, manager, current, contract, execution }
}

test('critical questions gate publication, native ask_user saves the original card, and adoption resumes once without a second user turn', async t => {
  const f = await investigation(t, { publish: false })
  const ask = f.rt.teamTools.find(tool => tool.name === 'ask_user')
  await ask.execute({ question: 'Which source environment?', options: [], allowCustom: true }, { agent: { id: taskSession(f.rt, f.taskId, 'm', 'coordination') }, callId: 'environment-question', projectContext: f.manager })
  const question = f.current().questions[0]
  assert.equal(question.askedBy, 'm')
  await assert.rejects(f.tool(f.contract(), taskSession(f.rt, f.taskId, 'm', 'coordination'), f.manager), error => error.code === 'TASK_NOT_READY')
  await f.rt.waitForLifecycleIdle()
  assert.equal(f.current().rounds.length, 0)
  assert.equal(f.current().lifecycle.issues.length, 0)
  const before = f.agent(taskSession(f.rt, f.taskId, 'm', 'coordination')).calls.length
  await f.rt.answerProjectQuestion({ roomId: 'r', taskId: f.taskId, questionId: question.id, answer: { custom: 'Production, read-only inspection' } })
  await f.tool({ ...f.contract(), questionIds: [question.id] }, taskSession(f.rt, f.taskId, 'm', 'coordination'), f.manager)
  await f.rt.waitForLifecycleIdle()
  assert.equal(f.current().rounds.length, 1)
  assert.deepEqual(f.current().lifecycle.requirements.questionIds, [question.id])
  assert.equal(f.agent(taskSession(f.rt, f.taskId, 'm', 'coordination')).calls.length, before + 1, 'the saved clarification answer resumes the same task once')
  const read = await f.tool({ action: 'read' }, taskSession(f.rt, f.taskId, 'd', 'execution'), f.execution())
  assert.equal(read.toolContract.round, 1)
  assert.equal(read.toolContract.checkpoint.mode, 'ordinary')
})

test('one formal block combines its issue and result; a replacement assistant receives unresolved facts once', async t => {
  const f = await investigation(t)
  await f.tool({ action: 'start' }, taskSession(f.rt, f.taskId, 'd', 'execution'), f.execution())
  const block = { action: 'block', reason: 'HTTP403 on the source logs', evidence: 'Read-only request returned HTTP403', waitingFor: 'Authorized read-only export' }
  await f.tool(block, taskSession(f.rt, f.taskId, 'd', 'execution'), f.execution())
  await f.rt.waitForLifecycleIdle()
  const round = f.current().rounds[0]
  const returns = id => f.agent(id).calls.filter(message => message.source?.protocolReturn === round.dispatchId)
  assert.equal(returns(taskSession(f.rt, f.taskId, 'm', 'coordination')).length, 1)
  assert.equal(f.current().lifecycle.issues.length, 1)
  const formal = Object.values(f.current().lifecycle.formalResults)[0]
  assert.deepEqual(formal.issueIds, [f.current().lifecycle.issues[0].id])
  assert.ok(returns(taskSession(f.rt, f.taskId, 'm', 'coordination'))[0].content[0].text.includes('HTTP403'))
  assert.equal(f.agent(taskSession(f.rt, f.taskId, 'm', 'coordination')).calls.filter(message => message.content?.some(part => part.text?.includes('Task problem for its coordinator'))).length, 0)
  f.rt.state.rooms.r.projectAssistantId = 't'
  await f.rt.save({ required: true })
  await f.rt.recoverProjectHandoffs()
  await f.rt.waitForLifecycleIdle()
  assert.equal(returns(taskSession(f.rt, f.taskId, 't', 'coordination')).length, 1)
  await f.rt.recoverProjectHandoffs()
  await f.rt.waitForLifecycleIdle()
  assert.equal(returns(taskSession(f.rt, f.taskId, 't', 'coordination')).length, 1)
  assert.equal(f.current().rounds.length, 1)
})

test('supplements target the original execution without opening another work or result obligation', async t => {
  const f = await investigation(t)
  const send = f.rt.teamTools.find(tool => tool.name === 'message_bot')
  const before = f.rt.protocolWorksView().map(work => work.id)
  const args = { to: 'Developer', taskId: f.taskId, request_id: 'keep-evidence', message: 'Continue the same investigation; keep existing evidence.' }
  await send.execute(args, { agent: { id: taskSession(f.rt, f.taskId, 'm', 'coordination') }, projectContext: f.manager })
  await send.execute(args, { agent: { id: taskSession(f.rt, f.taskId, 'm', 'coordination') }, projectContext: f.manager })
  assert.deepEqual(f.rt.protocolWorksView().map(work => work.id), before)
  assert.equal(f.agent(taskSession(f.rt, f.taskId, 'd', 'execution')).calls.filter(message => message.source?.handoffType === 'Execution supplement').length, 1)
  await f.tool({ action: 'start' }, taskSession(f.rt, f.taskId, 'd', 'execution'), f.execution())
  await f.tool({ action: 'submit', result: 'Source evidence captured.' }, taskSession(f.rt, f.taskId, 'd', 'execution'), f.execution())
  await f.rt.waitForLifecycleIdle()
  assert.equal(f.agent(taskSession(f.rt, f.taskId, 'm', 'coordination')).calls.filter(message => message.source?.handoffType === 'Result return').length, 0, 'completed task keeps the formal result without waking its closed coordinator')
  assert.equal(Object.keys(f.rt.state.workOutbox ?? {}).length, 0)
  assert.equal(Object.values(f.current().lifecycle.formalResults)[0].state, 'settled')
})

test('a saved block with notification failure remains saved and only its delivery is recovered', async t => {
  const f = await investigation(t)
  await f.tool({ action: 'start' }, taskSession(f.rt, f.taskId, 'd', 'execution'), f.execution())
  const flush = f.rt.flushLifecycleOutbox
  f.rt.flushLifecycleOutbox = async () => { throw new Error('Simulated notification transport outage') }
  const result = await f.tool({ action: 'block', reason: 'Missing logs', evidence: 'No readable log source', waitingFor: 'Read-only export' }, taskSession(f.rt, f.taskId, 'd', 'execution'), f.execution())
  assert.equal(result.commitState, 'saved')
  assert.equal(result.delivery, 'pending')
  assert.equal(f.current().rounds.length, 1)
  assert.equal(f.current().lifecycle.issues.length, 1)
  f.rt.flushLifecycleOutbox = flush
  await f.rt.flushLifecycleOutbox('r', f.taskId)
  assert.equal(f.agent(taskSession(f.rt, f.taskId, 'm', 'coordination')).calls.filter(message => message.source?.handoffType === 'Result return').length, 1)
})

test('parallel execution reads are bound to their own round contract rather than the last round', async t => {
  const f = await investigation(t)
  f.current().rounds.push({ ownerId: 't', dispatchId: 'parallel-validation', validation: { passed: [] }, planNode: { version: 1, node: 1 } })
  const ordinary = await f.tool({ action: 'read' }, taskSession(f.rt, f.taskId, 'd', 'execution'), f.execution())
  const validation = await f.tool({ action: 'read' }, taskSession(f.rt, f.taskId, 't', 'coordination'), { ...f.execution(), exchangeId: 'parallel-validation' })
  assert.equal(ordinary.toolContract.checkpoint.mode, 'ordinary')
  assert.equal(ordinary.toolContract.round, 1)
  assert.equal(validation.toolContract.checkpoint.mode, 'independent_validation')
  assert.equal(validation.toolContract.round, 2)
  const management = await f.tool({ action: 'read', taskId: f.taskId }, taskSession(f.rt, f.taskId, 'm', 'coordination'), f.manager)
  assert.equal(management.toolContract.checkpoint, undefined)
  assert.equal(management.toolContract.rounds.length, 2)
})

test('replacement contract and old issue resolution are committed together without dispatching the old plan', async t => {
  const f = await investigation(t)
  await f.tool({ action: 'start' }, taskSession(f.rt, f.taskId, 'd', 'execution'), f.execution())
  await f.tool({ action: 'block', reason: 'Original log endpoint is unavailable', evidence: 'HTTP403', waitingFor: 'A readable source' }, taskSession(f.rt, f.taskId, 'd', 'execution'), f.execution())
  await f.rt.waitForLifecycleIdle()
  const issue = f.current().lifecycle.issues[0]
  const replacement = { ...f.contract(), version: 2, requirementsVersion: 3, reason: 'Read the exported log instead',
    nodes: f.contract().nodes.map(node => ({ ...node, instructions: 'Inspect the authorized read-only exported log.' })) }
  await assert.rejects(f.tool(replacement, taskSession(f.rt, f.taskId, 'm', 'coordination'), f.manager), error => error.code === 'TASK_NOT_READY')
  const observed = [], dispatch = f.rt.dispatchLifecycleReady
  f.rt.dispatchLifecycleReady = async (...args) => {
    observed.push({ requirementsVersion: f.current().lifecycle.requirements.version, issueState: f.current().lifecycle.issues[0].state })
    return dispatch(...args)
  }
  await f.tool({ ...replacement, expectedRevision: f.current().lifecycle.revision,
    issueResolutions: [{ issueId: issue.id, decision: 'Use the verified authorized export in the replacement plan', resolutionEvidence: 'Read-only export is present and readable' }] }, taskSession(f.rt, f.taskId, 'm', 'coordination'), f.manager)
  await f.rt.waitForLifecycleIdle()
  assert.ok(observed.length)
  assert.ok(observed.every(item => item.requirementsVersion === 3 && item.issueState === 'resolved'))
  assert.equal(f.current().lifecycle.requirements.version, 3)
  assert.equal(f.current().rounds[0].planNode.block.reason, 'Original log endpoint is unavailable')
})

test('queued blockers are discarded after resolution and cannot replay after a later outbox recovery', async t => {
  const f = await investigation(t)
  await f.tool({ action: 'start' }, taskSession(f.rt, f.taskId, 'd', 'execution'), f.execution())
  const deliver = f.rt.deliver
  f.rt.deliver = async args => { if (args.handoffType === 'Result return') throw new Error('Coordinator session unavailable'); return deliver(args) }
  const saved = await f.tool({ action: 'block', reason: 'Read-only logs unavailable', evidence: 'HTTP403', waitingFor: 'A readable export' }, taskSession(f.rt, f.taskId, 'd', 'execution'), f.execution())
  await f.rt.waitForLifecycleIdle()
  assert.equal(saved.commitState, 'saved')
  assert.equal(saved.delivery, 'pending')
  assert.ok(Object.values(f.rt.state.workOutbox).some(item => item.formalCoordination))
  const issue = f.current().lifecycle.issues[0]
  await f.tool({ action: 'resolve_issue', issueId: issue.id, expectedRevision: f.current().lifecycle.revision,
    decision: 'The export is now verified', resolved: true, resolutionEvidence: 'Read-only export request succeeded' }, taskSession(f.rt, f.taskId, 'm', 'coordination'), f.manager)
  await f.rt.waitForLifecycleIdle()
  f.rt.deliver = deliver
  await f.rt.flushLifecycleOutbox('r', f.taskId)
  assert.equal(f.agent(taskSession(f.rt, f.taskId, 'm', 'coordination')).calls.filter(message => message.source?.handoffType === 'Result return').length, 0)
  assert.equal(Object.values(f.rt.state.workOutbox).filter(item => item.formalCoordination).length, 0)
})

test('a result already in the inbox is not delivered twice when saving its coordination receipt fails', async t => {
  const f = await investigation(t)
  await f.tool({ action: 'start' }, taskSession(f.rt, f.taskId, 'd', 'execution'), f.execution())
  const assistant = f.agent(taskSession(f.rt, f.taskId, 'm', 'coordination')), followup = assistant.followup.bind(assistant)
  assistant.followup = message => { followup(message); assistant.inbox.nextTurn.push(message) }
  const save = f.rt.save, deliver = f.rt.deliver
  let failReceipt = false, failed = false
  f.rt.deliver = async args => { const value = await deliver(args); if (args.handoffType === 'Result return' && !failed) failReceipt = true; return value }
  f.rt.save = async options => {
    if (failReceipt) { failReceipt = false; failed = true; throw new Error('Receipt persistence interrupted') }
    return save(options)
  }
  await f.tool({ action: 'block', reason: 'Need original logs', evidence: 'HTTP403', waitingFor: 'Read-only export' }, taskSession(f.rt, f.taskId, 'd', 'execution'), f.execution())
  await f.rt.waitForLifecycleIdle()
  f.rt.save = save; f.rt.deliver = deliver
  await f.rt.flushLifecycleOutbox('r', f.taskId)
  await f.rt.flushLifecycleOutbox('r', f.taskId)
  assert.equal(failed, true)
  assert.equal(assistant.calls.filter(message => message.source?.handoffType === 'Result return').length, 1)
  const formal = Object.values(f.current().lifecycle.formalResults)[0]
  assert.ok(formal.coordinationDeliveries.m.deliveredAt)
})


test('the actual CLI tools/list retains both checkpoint contracts and clarification identities', async t => {
  const f = await investigation(t)
  const definition = f.rt.teamTools.find(tool => tool.name === 'project_task')
  const server = new LoopbackMcp(() => [definition], async () => ({ text: 'Unused' }))
  await server.listen()
  try {
    const response = await fetch(server.url, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + server.token }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) })
    const schema = (await response.json()).result.tools[0].inputSchema
    for (const key of ['completed', 'remaining', 'checking', 'passedCheck', 'checksComplete', 'cleanupEvidence', 'questionRequestId', 'questionOperation', 'questionIds', 'issueResolutions']) assert.ok(schema.properties[key], key)
    assert.match(schema.properties.checking.description, /Independent validation/)
    assert.match(schema.properties.completed.description, /Ordinary checkpoint/)
  } finally { const closed = once(server.server, 'close'); server.close(); await closed }
})

test('an executor can save a real block while the assistant is unavailable and the later appointee receives it once', async t => {
  const f = await investigation(t)
  await f.tool({ action: 'start' }, taskSession(f.rt, f.taskId, 'd', 'execution'), f.execution())
  f.rt.state.rooms.r.projectAssistantId = 'not-a-member'
  await f.rt.save({ required: true })
  const saved = await f.tool({ action: 'block', reason: 'Original logs need a read-only export', evidence: 'HTTP403', waitingFor: 'An authorized export' }, taskSession(f.rt, f.taskId, 'd', 'execution'), f.execution())
  assert.equal(saved.commitState, 'saved')
  assert.equal(saved.delivery, 'pending')
  assert.equal(f.agent(taskSession(f.rt, f.taskId, 'm', 'coordination')).calls.filter(message => message.source?.handoffType === 'Result return').length, 0)
  f.rt.state.rooms.r.projectAssistantId = 't'
  await f.rt.save({ required: true })
  await f.rt.recoverProjectHandoffs()
  await f.rt.waitForLifecycleIdle()
  assert.equal(f.agent(taskSession(f.rt, f.taskId, 't', 'coordination')).calls.filter(message => message.source?.handoffType === 'Result return').length, 1)
  assert.equal(f.current().lifecycle.issues.find(issue => issue.kind === 'assistant_missing').state, 'resolved')
})

test('a persisted result outbox survives restart and follows the new legal assistant once', async t => {
  const f = await investigation(t)
  await f.tool({ action: 'start' }, taskSession(f.rt, f.taskId, 'd', 'execution'), f.execution())
  const deliver = f.rt.deliver
  f.rt.deliver = async args => { if (args.handoffType === 'Result return') throw new Error('Coordinator is temporarily unavailable'); return deliver(args) }
  await f.tool({ action: 'block', reason: 'Need source logs', evidence: 'HTTP403', waitingFor: 'Read-only export' }, taskSession(f.rt, f.taskId, 'd', 'execution'), f.execution())
  await f.rt.waitForLifecycleIdle()
  assert.ok(Object.values(readSplitTeam(join(f.home, 'state')).workOutbox).some(item => item.formalCoordination))
  f.rt.state.rooms.r.projectAssistantId = 't'
  await f.rt.save({ required: true })
  const resumed = await f.restart()
  await eventually(() => f.agent(taskSession(resumed, f.taskId, 't', 'coordination')).calls.some(message => message.source?.handoffType === 'Result return'))
  await resumed.waitForLifecycleIdle()
  await resumed.flushLifecycleOutbox('r', f.taskId)
  await resumed.recoverProjectHandoffs()
  await resumed.waitForLifecycleIdle()
  assert.equal(f.agent(taskSession(resumed, f.taskId, 'm', 'coordination')).calls.filter(message => message.source?.handoffType === 'Result return').length, 0)
  assert.equal(f.agent(taskSession(resumed, f.taskId, 't', 'coordination')).calls.filter(message => message.source?.handoffType === 'Result return').length, 1)
})

test('a supplement cannot arrive after its original execution closes during attachment preparation', async t => {
  const f = await investigation(t)
  await f.tool({ action: 'start' }, taskSession(f.rt, f.taskId, 'd', 'execution'), f.execution())
  const attach = f.rt.attachLong
  let closed = false
  f.rt.attachLong = async (...args) => {
    const value = await attach(...args)
    if (!closed && String(args[0]).includes('Late execution supplement')) {
      closed = true
      await f.tool({ action: 'block', reason: 'Needs logs', evidence: 'HTTP403', waitingFor: 'Read-only export' }, taskSession(f.rt, f.taskId, 'd', 'execution'), f.execution())
    }
    return value
  }
  const send = f.rt.teamTools.find(tool => tool.name === 'message_bot')
  await assert.rejects(send.execute({ to: 'Developer', taskId: f.taskId, request_id: 'late-supplement', message: 'Late execution supplement' }, { agent: { id: taskSession(f.rt, f.taskId, 'm', 'coordination') }, projectContext: f.manager }), /destination|changed|valid/i)
  assert.equal(closed, true)
  assert.equal(f.agent(taskSession(f.rt, f.taskId, 'd', 'execution')).calls.filter(message => message.source?.handoffType === 'Execution supplement').length, 0)
})

test('known context and configuration refusals are not_saved without creating internal-fault issues', async t => {
  const f = await investigation(t)
  await assert.rejects(f.tool({ action: 'read', roomId: 'another-room' }, taskSession(f.rt, f.taskId, 'd', 'execution'), f.execution()), error => error.code === 'GROUP_CONTEXT_MISMATCH' && error.phase === 'input' && error.commitState === 'not_saved')
  f.rt.state.rooms.r.projectAssistantId = 'not-a-member'
  await f.rt.save({ required: true })
  await assert.rejects(f.tool(f.contract(), taskSession(f.rt, f.taskId, 'm', 'coordination'), f.manager), error => error.code === 'TASK_ASSISTANT_INVALID' && error.commitState === 'not_saved')
  assert.equal(f.current().lifecycle.issues.some(issue => issue.kind === 'internal_fault'), false)
})

test('same recovery request replays its existing successor and changed recovery content is rejected', async t => {
  const f = await investigation(t)
  const folder = mkdtempSync(join(tmpdir(), 'ds-flow-recovery-folder-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  f.setWorkingDirectory(taskSession(f.rt, f.taskId, 'd', 'execution'), folder)
  await f.tool({ action: 'start' }, taskSession(f.rt, f.taskId, 'd', 'execution'), f.execution())
  await f.tool({ action: 'checkpoint', completed: 'Read existing metadata', remaining: 'Check the exported logs', artifact: 'metadata-evidence-v1' }, taskSession(f.rt, f.taskId, 'd', 'execution'), f.execution())
  await f.tool({ action: 'block', reason: 'Logs unavailable', evidence: 'HTTP403', waitingFor: 'Readable export' }, taskSession(f.rt, f.taskId, 'd', 'execution'), f.execution())
  await f.rt.waitForLifecycleIdle()
  const issue = f.current().lifecycle.issues[0]
  await f.tool({ action: 'resolve_issue', issueId: issue.id, expectedRevision: f.current().lifecycle.revision,
    decision: 'Read-only export is ready', resolved: true, resolutionEvidence: 'Read-only exported logs are available' }, taskSession(f.rt, f.taskId, 'm', 'coordination'), f.manager)
  const key = { version: 1, node: 1, round: 1, ownerId: 'd' }
  const inspection = await f.tool({ ...key, action: 'inspect_recovery' }, taskSession(f.rt, f.taskId, 'm', 'coordination'), f.manager)
  const args = { ...key, action: 'resume', artifact: 'metadata-evidence-v1', reason: 'Export is readable', eligibility: 'Original qualified investigator',
    worktreeReview: 'The original evidence folder is preserved', inspection: inspection.inspection }
  const resumed = await f.tool(args, taskSession(f.rt, f.taskId, 'm', 'coordination'), f.manager)
  const replay = await f.tool(args, taskSession(f.rt, f.taskId, 'm', 'coordination'), f.manager)
  assert.equal(resumed.dispatchRound, 2)
  assert.equal(replay.dispatchRound, 2)
  assert.equal(f.current().rounds.length, 2)
  await assert.rejects(f.tool({ ...args, reason: 'A different recovery decision' }, taskSession(f.rt, f.taskId, 'm', 'coordination'), f.manager), /different recovery decision/)
})

test('a new assistant inherits a resolved blocker whose original round still needs recovery', async t => {
  const f = await investigation(t)
  const folder = mkdtempSync(join(tmpdir(), 'ds-flow-recovery-transfer-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  f.setWorkingDirectory(taskSession(f.rt, f.taskId, 'd', 'execution'), folder)
  await f.tool({ action: 'start' }, taskSession(f.rt, f.taskId, 'd', 'execution'), f.execution())
  await f.tool({ action: 'checkpoint', completed: 'Read existing metadata', remaining: 'Check export', artifact: 'metadata-evidence-v1' }, taskSession(f.rt, f.taskId, 'd', 'execution'), f.execution())
  await f.tool({ action: 'block', reason: 'Logs need an export', evidence: 'HTTP403', waitingFor: 'Read-only export' }, taskSession(f.rt, f.taskId, 'd', 'execution'), f.execution())
  await f.rt.waitForLifecycleIdle()
  const issue = f.current().lifecycle.issues[0]
  await f.tool({ action: 'resolve_issue', issueId: issue.id, expectedRevision: f.current().lifecycle.revision,
    decision: 'The export is ready', resolved: true, resolutionEvidence: 'Read-only export is available' }, taskSession(f.rt, f.taskId, 'm', 'coordination'), f.manager)
  await f.rt.waitForLifecycleIdle()
  f.rt.state.rooms.r.projectAssistantId = 't'
  await f.rt.save({ required: true })
  await f.rt.recoverProjectHandoffs()
  await f.rt.waitForLifecycleIdle()
  const received = () => f.agent(taskSession(f.rt, f.taskId, 't', 'coordination')).calls.filter(message => message.source?.handoffType === 'Result return')
  assert.equal(received().length, 1)
  assert.match(received()[0].content[0].text, /original blocked round still requires/)
  assert.match(received()[0].content[0].text, /Read-only export is available/)
  await f.rt.recoverProjectHandoffs()
  await f.rt.waitForLifecycleIdle()
  assert.equal(received().length, 1)
  assert.equal(f.current().rounds.length, 1)
  const key = { version: 1, node: 1, round: 1, ownerId: 'd' }
  const inspection = await f.tool({ ...key, action: 'inspect_recovery' }, taskSession(f.rt, f.taskId, 't', 'coordination'), f.manager)
  await f.tool({ ...key, action: 'resume', artifact: 'metadata-evidence-v1', reason: 'Read the available export', eligibility: 'Original qualified investigator',
    worktreeReview: 'Original evidence is preserved', inspection: inspection.inspection }, taskSession(f.rt, f.taskId, 't', 'coordination'), f.manager)
  f.rt.state.rooms.r.projectAssistantId = 'm'
  await f.rt.save({ required: true })
  await f.rt.recoverProjectHandoffs()
  await f.rt.waitForLifecycleIdle()
  assert.equal(received().length, 1)
  assert.equal(f.current().rounds.length, 2)
})

test('a pre-upgrade pending formal result keeps its original caller return after restart', async t => {
  const f = await investigation(t)
  await f.tool({ action: 'start' }, taskSession(f.rt, f.taskId, 'd', 'execution'), f.execution())
  await f.rt.waitForLifecycleIdle()
  f.rt.flushLifecycleOutbox = async () => { throw new Error('Simulate shutdown after business save') }
  await f.tool({ action: 'block', reason: 'Read-only export needed', evidence: 'HTTP403', waitingFor: 'Export' }, taskSession(f.rt, f.taskId, 'd', 'execution'), f.execution())
  const formal = Object.values(f.current().lifecycle.formalResults)[0]
  delete formal.coordinationVersion
  // Recreate the original pre-upgrade caller route, rather than a new scoped appointment.
  for (const entry of Object.values(f.rt.state.works)) if (entry.protocol && entry.taskId === f.taskId) { entry.callerSession = 'gm'; entry.fromPart = 'gm' }
  delete formal.issueIds
  delete f.current().lifecycle.issues[0].notification.viaFormalResultId
  f.rt.state.rooms.r.projectAssistantId = 't'
  await f.rt.save({ required: true })
  const resumed = await f.restart()
  await eventually(() => f.agent('gm').calls.some(message => message.source?.protocolReturn === formal.dispatchId))
  await resumed.waitForLifecycleIdle()
  await resumed.flushLifecycleOutbox('r', f.taskId)
  await resumed.recoverProjectHandoffs()
  await resumed.waitForLifecycleIdle()
  const returns = id => f.agent(id).calls.filter(message => message.source?.protocolReturn === formal.dispatchId)
  assert.equal(returns('gm').length, 1)
  assert.equal(returns(taskSession(resumed, f.taskId, 't', 'coordination')).length, 0)
  assert.equal(Object.values(resumed.state.workOutbox).some(item => item.formalCoordination), false)
})

test('block snapshots readable evidence and rejects missing attachments before saving any blocker', async t => {
  const f = await investigation(t)
  const folder = mkdtempSync(join(tmpdir(), 'ds-flow-block-evidence-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  f.setWorkingDirectory(taskSession(f.rt, f.taskId, 'd', 'execution'), folder)
  writeFileSync(join(folder, 'evidence.md'), '# Read-only evidence\nHTTP403 from source logs\n')
  await f.tool({ action: 'start' }, taskSession(f.rt, f.taskId, 'd', 'execution'), f.execution())
  const args = { action: 'block', reason: 'Export needed', evidence: 'HTTP403', waitingFor: 'Read-only export' }
  await assert.rejects(f.tool({ ...args, resultFiles: ['missing.md'] }, taskSession(f.rt, f.taskId, 'd', 'execution'), f.execution()), error => error.commitState === 'not_saved')
  assert.equal(f.current().lifecycle.issues.length, 0)
  assert.equal(f.current().rounds[0].planNode.block, undefined)
  await f.tool({ ...args, resultFiles: ['evidence.md'] }, taskSession(f.rt, f.taskId, 'd', 'execution'), f.execution())
  const file = f.current().rounds[0].resultFiles[0]
  const detail = await f.call('project-task-detail', { roomId: 'r', taskId: f.taskId, documentId: file.ref.attachmentId })
  assert.equal(detail.value, '# Read-only evidence\nHTTP403 from source logs\n')
  assert.ok(f.current().rounds[0].planNode.block)
  assert.equal(f.current().lifecycle.issues.length, 1)
})

test('a completed historical answer survives storage and a new assistant scan without adoption or a new wake', async t => {
  const f = await investigation(t, { publish: false })
  await f.tool({ action: 'clarify', questionRequestId: 'legacy-fixture', questions: [{ question: 'Which environment?' }] }, taskSession(f.rt, f.taskId, 'm', 'coordination'), f.manager)
  const question = f.current().questions[0]
  await f.rt.answerProjectQuestion({ roomId: 'r', taskId: f.taskId, questionId: question.id, answer: { custom: 'Production' } })
  await f.tool({ ...f.contract(), questionIds: [question.id] }, taskSession(f.rt, f.taskId, 'm', 'coordination'), f.manager)
  await f.rt.waitForLifecycleIdle()
  await f.tool({ action: 'start' }, taskSession(f.rt, f.taskId, 'd', 'execution'), f.execution())
  await f.tool({ action: 'submit', result: 'Source evidence verified' }, taskSession(f.rt, f.taskId, 'd', 'execution'), f.execution())
  await f.rt.waitForLifecycleIdle()
  delete f.current().questions[0].requestId
  delete f.current().questionRequests
  delete f.current().lifecycle.requirements.questionIds
  f.rt.state.rooms.r.projectAssistantId = 't'
  await f.rt.save({ required: true })
  const saved = readSplitTeam(join(f.home, 'state')).rooms.r.projectCards[f.taskId]
  assert.equal(saved.lifecycle.stages.overall.state, 'completed')
  assert.equal(saved.lifecycle.requirements.questionIds, undefined)
  const resumed = await f.restart()
  await resumed.recoverProjectHandoffs()
  await resumed.waitForLifecycleIdle()
  assert.equal(f.agent(taskSession(resumed, f.taskId, 't', 'coordination')).calls.length, 0)
  assert.equal(resumed.state.rooms.r.projectCards[f.taskId].rounds.length, 1)
})
