import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { createRuntime } from '../index.js'
import { taskSession } from './task-session-fixture.js'
import { fakeContext } from './fake-ctx.js'
import { splitTeamStorage } from '../src/host/team-storage/split.js'
import { stopProjectTask } from '../src/host/project-stop.js'

const seed = () => ({ version: 1, mainBotIds: ['a'], revision: 0, agents: {}, exchanges: [], exchangeTurns: {}, questions: {}, prefs: {}, sections: [], capabilities: { items: {} }, works: {}, requests: {}, views: {}, closedCards: {}, switching: {}, privateArchives: [],
  bots: { a: { id: 'a', name: 'Reception', role: 'Reception', sessionId: 'a', createdAt: 1 }, m: { id: 'm', name: 'Assistant', role: 'Assistant', sessionId: 'm', createdAt: 2 }, d: { id: 'd', name: 'Developer', role: 'Developer', sessionId: 'd', createdAt: 3 } },
  rooms: { r: { id: 'r', name: 'Stop service', taskManagementEnabled: true, members: ['a', 'm', 'd'], admin: 'a', projectAssistantId: 'm', mode: 'admin', named: true, sessions: { a: 'ga', m: 'gm', d: 'gd' }, log: [], seq: 0, seen: {}, projectCards: {}, projectInbox: [{ id: 'intake', seq: 1, receivedAt: 1, status: 'pending', title: 'Stop a task' }],
    taskRoleBindings: { version: 1, roles: {
      reception: { id: 'reception', version: 1, enabled: true, members: ['a'] }, coordination: { id: 'coordination', version: 1, enabled: true, members: ['m'] },
      development: { id: 'development', version: 1, enabled: true, members: ['d'] }, testing: { id: 'testing', version: 1, enabled: false, members: [] },
      'git-integration': { id: 'git-integration', version: 1, enabled: true, members: ['m'] },
    }, integrationAuthorizations: [] },
  } } })

const eventually = async (check, timeout = 1200) => {
  const end = Date.now() + timeout
  while (!check() && Date.now() < end) await new Promise(resolve => setTimeout(resolve, 10))
  assert.ok(check(), 'condition not reached')
}

async function host(t) {
  const home = mkdtempSync(join(tmpdir(), 'ds-bot-project-stop-'))
  splitTeamStorage(home).import(seed(), () => {})
  const workspaces = new Map()
  let createdSessions = 0
  const agents = new Map()
  const agent = id => agents.get(id) ?? agents.set(id, { status: 'idle', session: { id, requestHeader() {}, deriveMessages() { return [] } }, inbox: { nextStep: [], nextTurn: [], remove: () => false },
    cancelCalls: [], followup() {}, steer() {}, cancel(args) { this.cancelCalls.push(args) }, async whenIdle() {} }).get(id)
  const ctx = fakeContext({ services: { workingDirectory: { async set() {}, get() {} } } })
  Object.assign(ctx, { workspaceRegistry: { get: id => workspaces.get(id), list: () => [...workspaces.values()], resolveByPath: async path => [...workspaces.values()].find(item => item.path === path), create: async path => { const item = { id: 'w' + workspaces.size, path }; workspaces.set(item.id, item); return item }, archiveSession: async () => {} },
    sessions: { flush: async () => {} }, sessionTitle: { rename: async () => {} }, llm: { listProviders: () => [], listModels: async () => [], resolveModelInfo: async () => ({}) },
    sessionController: { resolveAgent: async id => ({ agent: agent(id) }), create: async request => { const sessionId = 'task-' + ++createdSessions; agent(sessionId).session.header = { cwd: request.cwd ?? workspaces.get(request.workspaceId)?.path }; return { sessionId } }, page: async () => ({ records: [], hasMore: false }), selectModel: async () => {} } })
  let route
  const register = ctx.connection.fetch.register
  ctx.connection.fetch.register = options => { route = options; return register(options) }
  const rt = createRuntime(ctx, { home })
  rt.ledger.append('group-r', { seq: 1, who: 'User', intakeId: 'intake', text: 'Stop the requested report.' })
  await rt.teamTools.find(item => item.name === 'list_bots').execute({}, { agent: { id: 'a' } })
  const tool = async (args, id, source) => {
    const result = JSON.parse(await rt.teamTools.find(item => item.name === 'project_task').execute(args, { agent: { id, session: agent(id).session }, projectContext: source }))
    if (args.action === 'delegate' && result.taskId) {
      const room = rt.state.rooms.r, card = room.projectCards[result.taskId]
      await rt.taskCoordinationSession(room, card, room.projectAssistantId)
    }
    return result
  }
  t.after(async () => { await rt.waitForLifecycleIdle?.(); await ctx.dispose(); rmSync(home, { recursive: true, force: true }) })
  const call = async (endpoint, payload) => (await route.fetch(new Request('http://localhost/api/bot', { method: 'POST', body: JSON.stringify({ endpoint, payload }) }))).json()
  return { rt, agent, tool, call, home }
}

async function dispatchedCard(fixture) {
  const { rt, tool } = fixture
  const intake = { kind: 'user', role: 'request', roomId: 'r', intakeId: 'intake', intakeSeq: 1 }
  const delegated = await tool({ action: 'delegate', plan: 'Write the report that may be stopped.', classificationReason: 'A report has saved evidence.' }, 'ga', intake)
  const taskId = delegated.taskId, card = rt.state.rooms.r.projectCards[taskId]
  const manager = { kind: 'request', role: 'request', roomId: 'r', taskId }
  await tool({ action: 'submit_requirements', taskId, version: 1, expectedRevision: card.lifecycle.revision, requirementsVersion: 2,
    plan: 'Write the requested report.', acceptance: 'The report is saved.', analysisSources: ['group intake #1'],
    completionPolicy: { development: { required: true }, testing: { required: false, reason: 'No independent testing is needed.' }, integration: { required: false, reason: 'No Git integration is requested.' }, humanAcceptanceRequired: false },
    nodes: [{ title: 'Write report', ownerId: 'd', stage: 'development', deliveryKind: 'document', instructions: 'Write the report.', deliverable: 'Report', acceptance: 'The report is saved.', dependsOn: [] }] }, taskSession(rt, taskId, 'm', 'coordination'), manager)
  const current = () => rt.state.rooms.r.projectCards[taskId]
  await eventually(() => current().rounds.length === 1 && Boolean(rt.state.works[current().rounds[0].dispatchId]))
  await rt.waitForLifecycleIdle()
  return { taskId, current }
}

test('A27 user stop cancels only its real work, records queued delivery cancellation, and re-verifies an active execution without an assistant', async t => {
  const fixture = await host(t), { rt, agent, tool } = fixture
  const { taskId, current } = await dispatchedCard(fixture)
  const round = current().rounds[0]
  const execution = { kind: 'bot', role: 'request', roomId: 'r', taskId, exchangeId: round.dispatchId }
  await tool({ action: 'start', taskId, round: 1 }, taskSession(rt, taskId, 'd'), execution)
  await rt.waitForLifecycleIdle()
  await rt.save({ required: true, mutate() { current().lifecycle.deliveries.queued = { id: 'queued', state: 'pending', taskId, round: 1, dispatchId: round.dispatchId }; return undefined } })
  // The authenticated user does not depend on a currently usable assistant.
  rt.state.rooms.r.projectAssistantId = 'missing'; rt.state.rooms.r.unresolvedTaskAssistant = true
  agent(taskSession(rt, taskId, 'd')).status = 'running'
  const first = await stopProjectTask(rt, rt.state.rooms.r, { taskId, expectedRevision: current().lifecycle.revision, reason: 'The user stopped this report.' }, 'user')
  assert.equal(first.idempotent, false)
  assert.equal(current().lifecycle.terminal.kind, 'stopped')
  assert.equal(current().lifecycle.deliveries.queued.state, 'cancelled')
  assert.equal(rt.state.works[round.dispatchId], undefined)
  assert.equal(rt.state.works['closed:' + round.dispatchId].protocolReceipt.status, 'cancelled')
  assert.equal(first.stopVerification.state, 'unconfirmed')
  assert.deepEqual(first.stopVerification.activeSessions, [taskSession(rt, taskId, 'd')])

  agent(taskSession(rt, taskId, 'd')).status = 'idle'
  const repeated = await stopProjectTask(rt, rt.state.rooms.r, { taskId, reason: 'The user stopped this report.' }, 'user')
  assert.equal(repeated.idempotent, true)
  assert.equal(repeated.stopVerification.state, 'verified')
  assert.deepEqual(repeated.stopVerification.activeSessions, [])
})

test('A27 rejects deleted cards and a different terminal decision instead of reviving them', async t => {
  const fixture = await host(t), { rt } = fixture
  const { taskId, current } = await dispatchedCard(fixture)
  current().deletedAt = Date.now()
  await assert.rejects(stopProjectTask(rt, rt.state.rooms.r, { taskId, expectedRevision: current().lifecycle.revision, reason: 'Stop it.' }, 'user'), /deleted task/)
  delete current().deletedAt
  await stopProjectTask(rt, rt.state.rooms.r, { taskId, expectedRevision: current().lifecycle.revision, reason: 'First stop.' }, 'user')
  await assert.rejects(stopProjectTask(rt, rt.state.rooms.r, { taskId, reason: 'Other reason.' }, 'user'), /different terminal decision/)
})

test('A27 user HTTP stop works while the appointed assistant is unavailable and returns the canonical task detail', async t => {
  const fixture = await host(t), { rt, call } = fixture
  const { taskId, current } = await dispatchedCard(fixture)
  rt.state.rooms.r.projectAssistantId = 'missing'; rt.state.rooms.r.unresolvedTaskAssistant = true
  const response = await call('stop-project-task', { roomId: 'r', taskId, expectedRevision: current().lifecycle.revision, reason: 'The user stopped this report through the task detail.' })
  assert.equal(response.ok, true)
  assert.equal(response.value.terminal.kind, 'stopped')
  assert.equal(response.value.status, 'cancelled')
  assert.equal(rt.state.works[current().rounds[0].dispatchId], undefined)
})

test('A27 stops bound sessions even after their work closed or round was superseded, without cancelling a shared room session', async t => {
  const fixture = await host(t), { rt, agent } = fixture
  const { taskId, current } = await dispatchedCard(fixture)
  const round = current().rounds[0]
  // Simulate a receipt that closed the formal work while its independent
  // execution part did not actually exit yet.
  round.result = 'The formal result was saved before the execution part ended.'
  round.executionSession = 'late-submitted-session'; round.planNode.session = 'late-submitted-session'
  agent('late-submitted-session').status = 'running'
  agent('late-submitted-session').cancel = function (args) { this.cancelCalls.push(args); this.status = 'idle' }
  await rt.cancelDelegatedWork(round.dispatchId, 'Formal work already closed.')
  await rt.waitForLifecycleIdle?.()

  const superseded = { ...structuredClone(round), dispatchId: 'superseded-dispatch', result: undefined, executionSession: 'superseded-session',
    planNode: { ...structuredClone(round.planNode), session: 'superseded-session', supersededBy: 3 } }
  current().rounds.push(superseded)
  agent('superseded-session').status = 'running'
  agent('superseded-session').cancel = function (args) { this.cancelCalls.push(args); this.status = 'idle' }
  // gd is the current room member Session. Its live context proves another
  // task, so this card must never send it a cancellation hook.
  current().rounds.push({ executionSession: 'gd', planNode: { session: 'gd' } })
  agent('gd').status = 'running'
  rt.live.set('gd', { turn: 1, info: { taskId: 'other-task', exchangeId: 'other-dispatch' } })

  const stopped = await stopProjectTask(rt, rt.state.rooms.r, { taskId, expectedRevision: current().lifecycle.revision, reason: 'Stop all bound execution parts.' }, 'user')
  assert.equal(agent('late-submitted-session').cancelCalls.length, 1)
  assert.equal(agent('superseded-session').cancelCalls.length, 1)
  assert.equal(agent('gd').cancelCalls.length, 0)
  assert.deepEqual(stopped.stopVerification.activeSessions, ['gd'])
  assert.equal(stopped.stopVerification.state, 'unconfirmed')
  rt.live.delete('gd')
})

test('A27 cancels a shared group session only when its live source proves this stopped task and formal round', async t => {
  const fixture = await host(t), { rt, agent } = fixture
  const { taskId, current } = await dispatchedCard(fixture)
  const round = current().rounds[0]
  await rt.cancelDelegatedWork(round.dispatchId, 'Formal work closed before the Session stopped.')
  await rt.waitForLifecycleIdle()
  round.result = 'Submitted before session exit.'
  round.executionSession = 'gd'; round.planNode.session = 'gd'
  agent('gd').status = 'running'
  agent('gd').cancel = function (args) { this.cancelCalls.push(args); this.status = 'idle'; rt.live.delete('gd') }
  rt.live.set('gd', { turn: 1, info: { taskId, exchangeId: round.dispatchId } })

  const stopped = await stopProjectTask(rt, rt.state.rooms.r, { taskId, expectedRevision: current().lifecycle.revision, reason: 'Stop the still-running submitted group session.' }, 'user')
  assert.equal(agent('gd').cancelCalls.length, 1)
  assert.equal(stopped.stopVerification.state, 'verified')
  assert.deepEqual(stopped.stopVerification.activeSessions, [])
})

test('A27 rolls back both the in-memory card and SQLite transaction if its first terminal save is locked', async t => {
  const fixture = await host(t), { rt, home } = fixture
  const { taskId, current } = await dispatchedCard(fixture)
  const before = structuredClone(current())
  const locked = new DatabaseSync(join(home, 'state', 'rooms', 'id-r', 'room.sqlite'))
  try {
    locked.exec('BEGIN IMMEDIATE')
    await assert.rejects(stopProjectTask(rt, rt.state.rooms.r, { taskId, expectedRevision: current().lifecycle.revision, reason: 'This save is deliberately locked.' }, 'user'), /locked|busy/i)
    assert.deepEqual(current(), before)
    assert.deepEqual(splitTeamStorage(home).read().rooms.r.projectCards[taskId], before)
  } finally { locked.close() }
})
