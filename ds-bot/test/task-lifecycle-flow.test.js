import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createRuntime } from '../index.js'
import { fakeContext } from './fake-ctx.js'
import { splitTeamStorage } from '../src/host/team-storage/split.js'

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
  const agents = new Map()
  const agent = id => agents.get(id) ?? agents.set(id, { status: 'idle', session: { id, header: undefined, requestHeader() { return this.header } }, calls: [], inbox: { nextStep: [], nextTurn: [], remove: () => false }, followup(message) { this.calls.push(message) }, steer(message) { this.calls.push(message) }, cancel() {} }).get(id)
  const context = () => {
    const next = fakeContext({ services: { workingDirectory: { async set(agent, path) { cwd.set(agent.id, path) }, get(agent) { return cwd.get(agent.id) } } } })
    Object.assign(next, { workspaceRegistry: { get: () => undefined, list: () => [], resolveByPath: async () => undefined, create: async () => ({ id: 'w' }), archiveSession: async () => {} },
      sessions: { flush: async () => {} }, sessionTitle: { rename: async () => {} }, llm: { listProviders: () => [], listModels: async () => [], resolveModelInfo: async () => ({}) },
      sessionController: { resolveAgent: async id => ({ agent: agent(id) }), create: async () => ({ sessionId: 'bg' }), page: async () => ({ records: [], hasMore: false }), selectModel: async () => {} } })
    return next
  }
  let ctx = context()
  let route
  const register = ctx.connection.fetch.register
  ctx.connection.fetch.register = options => { route = options; return register(options) }
  const rt = createRuntime(ctx, { home })
  rt.ledger.append('group-r', { seq: 1, who: 'User', intakeId: 'intake', text: 'Build the report from the supplied source.' })
  await rt.teamTools.find(item => item.name === 'list_bots').execute({}, { agent: { id: 'a' } })
  const tool = async (args, id, source) => JSON.parse(await rt.teamTools.find(item => item.name === 'project_task').execute(args, { agent: { id }, projectContext: source }))
  t.after(async () => {
    // taskLifecycleChanged schedules one follow-up advance after a submit. Let its
    // durable queue drain before disposing the only host that owns this SQLite file.
    await rt.waitForLifecycleIdle?.()
    await ctx.dispose()
    rmSync(home, { recursive: true, force: true })
  })
  const call = async (endpoint, payload) => (await route.fetch(new Request('http://localhost/api/bot', { method: 'POST', body: JSON.stringify({ endpoint, payload }) }))).json()
  return { rt, tool, agent, home, call, async restart() {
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
    nodes: [{ title: 'Write report', ownerId: 'd', stage: 'development', deliveryKind: 'document', instructions: 'Write the report.', deliverable: 'Report', acceptance: 'Source and outcome are present', dependsOn: [] }] }, 'gm', source)
  assert.equal(published.stages.requirements.state, 'completed')
  assert.equal(published.stages.testing.state, 'not_applicable')
  assert.equal(published.stages.integration.state, 'not_applicable')
  assert.equal(published.stages.overall.state, 'pending')
  const current = () => rt.state.rooms.r.projectCards[taskId]
  await eventually(() => current().rounds.length === 1)
  const round = current().rounds[0]
  assert.equal(round.ownerId, 'd')
  await eventually(() => current().lifecycle.deliveries[Object.keys(current().lifecycle.deliveries)[0]]?.state === 'sent')
  // A natural-language final reply is not a formal project receipt. The work stays
  // open until the owner uses project_task submit/block/wait/stop for this round.
  await rt.completeProtocolWork(round.dispatchId, 'The report is complete.')
  assert.ok(rt.state.works[round.dispatchId])
  const execution = { kind: 'bot', role: 'request', roomId: 'r', taskId, exchangeId: round.dispatchId }
  await tool({ action: 'start', taskId, round: 1 }, 'gd', execution)
  await tool({ action: 'submit', taskId, round: 1, result: 'Report cites the supplied source and records its result.' }, 'gd', execution)
  await eventually(() => current().lifecycle.formalResults?.[`formal-result:${round.dispatchId}`]?.state === 'settled')
  const view = await tool({ action: 'read', taskId }, 'gm', source)
  assert.equal(view.stages.development.state, 'completed')
  assert.equal(view.stages.overall.state, 'completed')
  assert.ok(agent('gd').calls.length >= 1)
})

test('an execution API validation failure is persisted and delivered to the task assistant', async t => {
  const { rt, tool, agent } = await host(t)
  const intake = { kind: 'user', role: 'request', roomId: 'r', intakeId: 'intake', intakeSeq: 1 }
  const delegated = await tool({ action: 'delegate', plan: 'Build a report.', classificationReason: 'A report has an observable result.' }, 'ga', intake)
  const taskId = delegated.taskId, card = rt.state.rooms.r.projectCards[taskId]
  const manager = { kind: 'request', role: 'request', roomId: 'r', taskId }
  await tool({ action: 'submit_requirements', taskId, version: 1, expectedRevision: card.lifecycle.revision, requirementsVersion: 2,
    plan: 'Write a report with source evidence.', acceptance: 'The report identifies its source.', analysisSources: ['group intake #1'],
    completionPolicy: { development: { required: true }, testing: { required: false, reason: 'Document task has no test stage.' }, integration: { required: false, reason: 'No Git integration requested.' }, humanAcceptanceRequired: false },
    nodes: [{ title: 'Write report', ownerId: 'd', stage: 'development', deliveryKind: 'document', instructions: 'Write a report.', deliverable: 'Report', acceptance: 'Source is identified', dependsOn: [] }] }, 'gm', manager)
  const current = () => rt.state.rooms.r.projectCards[taskId]
  await eventually(() => current().rounds.length === 1)
  const round = current().rounds[0]
  await eventually(() => current().lifecycle.deliveries[Object.keys(current().lifecycle.deliveries)[0]]?.state === 'sent')
  const execution = { kind: 'bot', role: 'request', roomId: 'r', taskId, exchangeId: round.dispatchId }
  await assert.rejects(tool({ action: 'submit', taskId, round: 1, result: 'Skipped the required start.' }, 'gd', execution), /Confirm the start/)
  await eventually(() => current().lifecycle.issues.some(issue => issue.kind === 'api_validation' && issue.coordinatorId === 'm'))
  await eventually(() => agent('gm').calls.some(message => message.source?.taskId === taskId))
  const issue = current().lifecycle.issues.find(item => item.kind === 'api_validation')
  assert.equal(issue.notification.state, 'delivered')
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
    ] }, 'gm', manager)
  const current = () => rt.state.rooms.r.projectCards[taskId]
  await eventually(() => current().rounds.length === 1)
  const development = current().rounds[0]
  await eventually(() => current().lifecycle.deliveries[Object.keys(current().lifecycle.deliveries)[0]]?.state === 'sent')
  const developer = { kind: 'bot', role: 'request', roomId: 'r', taskId, exchangeId: development.dispatchId }
  await tool({ action: 'start', taskId, round: 1 }, 'gd', developer)
  await tool({ action: 'submit', taskId, round: 1, result: 'Report cites intake #1.' }, 'gd', developer)
  await eventually(() => current().rounds.length === 2)
  const testing = current().rounds[1]
  assert.notEqual(current().lifecycle.stages.testing?.state, 'completed', 'dispatching a test TODO is not a test receipt')
  const tester = { kind: 'bot', role: 'request', roomId: 'r', taskId, exchangeId: testing.dispatchId }
  await eventually(() => Object.values(current().lifecycle.deliveries).some(delivery => delivery.round === 2 && delivery.state === 'sent'))
  await tool({ action: 'start', taskId, round: 2 }, 'gt', tester)
  await tool({ action: 'submit', taskId, round: 2, testVerdict: 'passed', result: 'Source statement agrees with intake #1.', cleanupEvidence: 'No test resources were created.' }, 'gt', tester)
  await eventually(() => current().lifecycle.formalResults?.[`formal-result:${testing.dispatchId}`]?.state === 'settled')
  const view = await tool({ action: 'read', taskId }, 'gm', manager)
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
    ] }, 'gm', manager)
  const current = () => rt.state.rooms.r.projectCards[taskId]
  await eventually(() => current().rounds.length === 1)
  const development = current().rounds[0]
  await eventually(() => Object.values(current().lifecycle.deliveries).some(delivery => delivery.round === 1 && delivery.state === 'sent'))
  const developer = { kind: 'bot', role: 'request', roomId: 'r', taskId, exchangeId: development.dispatchId }
  await tool({ action: 'start', taskId, round: 1 }, 'gd', developer)
  await tool({ action: 'submit', taskId, round: 1, result: 'Report is ready for authorized integration.' }, 'gd', developer)
  await eventually(() => current().rounds.length === 2)
  const view = await tool({ action: 'read', taskId }, 'gm', manager)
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
    nodes: [{ title: 'Write report', ownerId: 'd', stage: 'development', deliveryKind: 'document', instructions: 'Write the report.', deliverable: 'Report', acceptance: 'Report is saved', dependsOn: [] }] }, 'gm', manager)
  const current = () => rt.state.rooms.r.projectCards[taskId]
  await eventually(() => current().rounds.length === 1)
  const round = current().rounds[0]
  await eventually(() => Object.values(current().lifecycle.deliveries).some(delivery => delivery.round === 1 && delivery.state === 'sent'))
  const execution = { kind: 'bot', role: 'request', roomId: 'r', taskId, exchangeId: round.dispatchId }
  await tool({ action: 'start', taskId, round: 1 }, 'gd', execution)
  rt.completeFormalProjectWork = async () => { throw new Error('simulated interruption before formal work settlement') }
  await tool({ action: 'submit', taskId, round: 1, result: 'The saved report receipt.' }, 'gd', execution)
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
    nodes: [{ title: 'Write report', ownerId: 'm', stage: 'development', deliveryKind: 'document', instructions: 'Write the report.', deliverable: 'Report', acceptance: 'Report is saved', dependsOn: [] }] }, 'gm', manager)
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
  assert.match(rt.taskRolePrompt(executionSession), /Development role/)
  assert.doesNotMatch(rt.taskRolePrompt(executionSession), /Coordinator role/)
  await assert.rejects(tool({ action: 'start', taskId, round: 1 }, 'gm', { kind: 'bot', role: 'request', roomId: 'r', taskId, exchangeId: round.dispatchId }), /original formal execution conversation/)
  const managementCalls = agent('gm').calls.length
  const executionCalls = agent(executionSession).calls.length
  await rt.lifecycleTurnEnd('r', taskId, 1)
  assert.equal(agent('gm').calls.length, managementCalls, 'P08 must not enter the manager conversation')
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
    nodes: [{ title: 'Write report', ownerId: 'd', stage: 'development', deliveryKind: 'document', instructions: 'Write the report.', deliverable: 'Report', acceptance: 'Report is saved', dependsOn: [] }] }, 'gm', manager)
  const current = () => rt.state.rooms.r.projectCards[taskId]
  await eventually(() => current().rounds.length === 1)
  const round = current().rounds[0]
  await eventually(() => Object.values(current().lifecycle.deliveries).some(delivery => delivery.state === 'sent'))
  await tool({ action: 'stop', taskId, expectedRevision: current().lifecycle.revision, reason: 'The user cancelled the requested report.' }, 'gm', manager)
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
    nodes: [{ title: 'Write report', ownerId: 'd', stage: 'development', deliveryKind: 'document', instructions: 'Write the report.', deliverable: 'Report', acceptance: 'Report is saved', dependsOn: [] }] }, 'gm', manager)
  const current = () => rt.state.rooms.r.projectCards[taskId]
  await eventually(() => current().rounds.length === 1)
  const round = current().rounds[0]
  await eventually(() => Object.values(current().lifecycle.deliveries).some(delivery => delivery.state === 'sent'))
  const execution = { kind: 'bot', role: 'request', roomId: 'r', taskId, exchangeId: round.dispatchId }
  await tool({ action: 'start', taskId, round: 1 }, 'gd', execution)
  await tool({ action: 'submit', taskId, round: 1, result: 'Final report for user acceptance.' }, 'gd', execution)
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
    nodes: [{ title: 'Write report', ownerId: 'd', stage: 'development', deliveryKind: 'document', instructions: 'Write the report.', deliverable: 'Report', acceptance: 'Report is saved', dependsOn: [] }] }, 'gm', manager)
  const current = () => rt.state.rooms.r.projectCards[taskId]
  await eventually(() => current().rounds.length === 1)
  const round = current().rounds[0]
  await eventually(() => Object.values(current().lifecycle.deliveries).some(delivery => delivery.state === 'sent'))
  const execution = { kind: 'bot', role: 'request', roomId: 'r', taskId, exchangeId: round.dispatchId }
  await tool({ action: 'start', taskId, round: 1 }, 'gd', execution)
  await tool({ action: 'submit', taskId, round: 1, result: 'Approval-ready final report.' }, 'gd', execution)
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
    workspaceReason: 'The isolated feature branch preserves an immutable review candidate.', completionPolicy: { development: { required: true, targetKind: 'commit' }, testing: { required: true, independent: true, targetKind: 'candidate' }, integration: { required: false, reason: 'No merge requested.' }, humanAcceptanceRequired: false }, nodes }, 'gm', manager)
  const current = () => rt.state.rooms.r.projectCards[taskId]
  await eventually(() => current().rounds.length === 1)
  const dev = current().rounds[0], devSource = { kind: 'bot', role: 'request', roomId: 'r', taskId, exchangeId: dev.dispatchId }
  await eventually(() => Object.values(current().lifecycle.deliveries).some(delivery => delivery.round === 1 && delivery.state === 'sent') && rt.state.works[dev.dispatchId])
  await tool({ action: 'start', taskId, round: 1 }, 'gd', devSource)
  writeFileSync(join(repo, 'report.txt'), 'candidate one\n'); git('add', 'report.txt'); git('commit', '-m', 'candidate one')
  const candidate = git('rev-parse', 'HEAD')
  await tool({ action: 'submit', taskId, round: 1, result: 'Candidate ready.', commit: candidate }, 'gd', devSource)
  await eventually(() => current().rounds.length === 2)
  const review = current().rounds[1], reviewSource = { kind: 'bot', role: 'request', roomId: 'r', taskId, exchangeId: review.dispatchId }
  await eventually(() => Object.values(current().lifecycle.deliveries).some(delivery => delivery.round === 2 && delivery.state === 'sent') && rt.state.works[review.dispatchId])
  await tool({ action: 'start', taskId, round: 2 }, 'gt', reviewSource)
  await tool({ action: 'return_for_changes', taskId, round: 2, evidence: 'Candidate omits source date.', feedback: 'Add the source date.' }, 'gt', reviewSource)
  await eventually(() => current().lifecycle.issues.some(issue => issue.kind === 'test_failure'))
  await rt.waitForLifecycleIdle()
  const issue = current().lifecycle.issues.find(item => item.kind === 'test_failure')
  await tool({ action: 'resolve_issue', taskId, expectedRevision: current().lifecycle.revision, issueId: issue.id, decision: 'Developer must produce a new candidate and independent review.', resolved: true, resolutionEvidence: 'Reviewer feedback accepted.' }, 'gm', manager)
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
    nodes: revisedNodes }, 'gm', manager)
  await eventually(() => current().rounds.length === 3)
  const fixed = current().rounds[2], fixedSource = { kind: 'bot', role: 'request', roomId: 'r', taskId, exchangeId: fixed.dispatchId }
  await eventually(() => Object.values(current().lifecycle.deliveries).some(delivery => delivery.round === 3 && delivery.state === 'sent') && rt.state.works[fixed.dispatchId])
  await tool({ action: 'start', taskId, round: 3 }, 'gd', fixedSource)
  assert.ok(current().rounds[2].startedAt, 'the new developer round records its formal execution start')
  writeFileSync(join(repo, 'report.txt'), 'candidate two with source date\n'); git('add', 'report.txt'); git('commit', '-m', 'candidate two')
  const replacement = git('rev-parse', 'HEAD')
  await tool({ action: 'submit', taskId, round: 3, result: 'Corrected candidate ready.', commit: replacement }, 'gd', fixedSource)
  await eventually(() => current().rounds.length === 4)
  const retestDispatchId = current().rounds[3].dispatchId
  await eventually(() => Object.values(current().lifecycle.deliveries).some(delivery => delivery.round === 4 && delivery.state === 'sent') && rt.state.works[retestDispatchId])
  const retestSource = { kind: 'bot', role: 'request', roomId: 'r', taskId, exchangeId: retestDispatchId }
  await tool({ action: 'start', taskId, round: 4 }, 'gt', retestSource)
  const retest = current().rounds[3]
  assert.notEqual(retest.dispatchId, review.dispatchId)
  assert.notEqual(retest.validation.candidates[0], candidate)
  assert.equal(retest.validation.candidates[0], replacement)
  assert.deepEqual(retest.validation.passed, [], 'a new candidate must not reuse checks from its failed predecessor')
  await tool({ action: 'checkpoint', taskId, round: 4, checking: 'Corrected source date', }, 'gt', retestSource)
  await tool({ action: 'checkpoint', taskId, round: 4, passedCheck: 'Corrected source date', checksComplete: true,
    evidence: 'report.txt at the replacement candidate includes the source date.' }, 'gt', retestSource)
  await tool({ action: 'checkpoint', taskId, round: 4, cleanupEvidence: 'Read-only review used the feature checkout and created no test resources.' }, 'gt', retestSource)
  await tool({ action: 'submit', taskId, round: 4, cleanupEvidence: 'Read-only review used the feature checkout and created no test resources.' }, 'gt', retestSource)
  await rt.waitForLifecycleIdle()
  const view = await tool({ action: 'read', taskId }, 'gm', manager)
  assert.equal(view.stages.development.state, 'completed')
  assert.equal(view.stages.testing.state, 'completed')
  assert.equal(view.stages.overall.state, 'completed')
})
