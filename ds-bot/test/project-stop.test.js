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


test('administrator stop uses its task reception session, preserves saved bindings and does not grant planning', async t => {
  const fixture = await host(t), { rt, tool } = fixture
  const { taskId, current } = await dispatchedCard(fixture)
  const source = { kind: 'request', role: 'request', roomId: 'r', taskId }
  const room = rt.state.rooms.r
  // Persisted old binding is derived, never overwritten or widened globally.
  room.taskRoleBindings.roles.reception.apiBinding = { version: 1, actions: ['reply'], stages: [] }
  const binding = structuredClone(room.taskRoleBindings)
  const args = { action: 'stop', taskId, expectedRevision: current().lifecycle.revision, reason: 'Administrator cancelled this card.' }
  await assert.rejects(tool(args, 'gd', source), /administrator|coordinator|role|session/i)
  await assert.rejects(tool(args, 'a', source), /group|session|role/i)
  await assert.rejects(tool(args, 'ga', source), /management session/i)
  await assert.rejects(tool(args, 'ga', { ...source, taskId: 'another-card' }), /task|card/i)
  await assert.rejects(tool({ action: 'submit_requirements', taskId }, 'ga', source), /coordinator|role|revision/i)
  room.projectAssistantId = 'missing'; room.unresolvedTaskAssistant = true
  const stopped = await tool({ ...args, expectedRevision: current().lifecycle.revision }, taskSession(rt, taskId, 'a', 'reception'), source)
  assert.equal(stopped.status, 'cancelled')
  assert.equal(current().lifecycle.terminal.by, 'a')
  assert.deepEqual(room.taskRoleBindings, binding)
  const detail = await tool({ action: 'read', taskId }, 'ga', source)
  assert.equal(detail.rounds.length, 1)
})

test('legacy formal stop retains evidence, stops exact execution, blocks dispatch/resume/takeover/handoff and leaves another card usable', async t => {
  const { rt, tool, agent, call, home } = await host(t)
  const room = rt.state.rooms.r
  room.projectCards.legacy = { id: 'legacy', title: 'Historical card', goal: 'Keep history', intakes: [], rounds: [
    { ownerId: 'd', assignedAt: 1, dispatchId: 'legacy-work', executionSession: 'legacy-execution', plan: 'Original plan', result: 'Existing evidence' },
  ], plans: [{ version: 1, by: 'm', at: 1, nodes: [] }] }
  room.projectCards.other = { id: 'other', title: 'Other', goal: 'Other card', acceptance: 'Notes exist', intakes: [], rounds: [], plans: [] }
  agent('legacy-execution').status = 'running'
  agent('legacy-execution').cancel = function(args) { this.cancelCalls.push(args); this.status = 'idle' }
  const pendingHandoff = { status: 'pending', documentKey: 'legacy-document', evidence: 'Keep handoff history' }
  room.projectCards.legacy.managementHandoff = pendingHandoff
  const original = structuredClone(room.projectCards.legacy.rounds)
  const source = { kind: 'request', role: 'request', roomId: 'r', taskId: 'legacy' }
  await tool({ action: 'stop', taskId: 'legacy', reason: 'Stop historical work.' }, 'ga', source)
  assert.equal(agent('legacy-execution').cancelCalls.length, 1)
  assert.equal(room.projectCards.legacy.lifecycle, undefined)
  assert.notEqual(room.projectCards.legacy.managementHandoff, pendingHandoff, 'retire in-flight destination identity')
  assert.equal(room.projectCards.legacy.managementHandoff.status, 'cancelled')
  assert.equal(room.projectCards.legacy.managementHandoff.evidence, 'Keep handoff history')
  assert.equal(room.projectCards.legacy.cancelledAt, room.projectCards.legacy.cancellation.at)
  assert.equal(room.projectCards.legacy.stopVerification.state, 'verified')
  assert.deepEqual(room.projectCards.legacy.rounds, original)
  for (const action of ['dispatch', 'resume', 'takeover', 'handoff', 'plan', 'assign']) {
    await assert.rejects(tool({ action, taskId: 'legacy', version: 1, node: 1, round: 1, ownerId: 'd', plan: 'Late mutation' }, 'gm', source), /stopped/)
  }
  const detail = await call('project-task-detail', { roomId: 'r', taskId: 'legacy' })
  assert.equal(detail.value.status, 'cancelled')
  assert.deepEqual(detail.value.rounds, original)
  await tool({ action: 'plan', taskId: 'other', version: 1, nodes: [{ title: 'Unrelated work', ownerId: 'd', deliveryKind: 'other', instructions: 'Continue unrelated work', deliverable: 'Notes', acceptance: 'Notes exist', dependsOn: [] }] }, 'gm', { ...source, taskId: 'other' })
  await tool({ action: 'dispatch', taskId: 'other', version: 1, node: 1 }, 'gm', { ...source, taskId: 'other' })
  assert.equal(room.projectCards.other.rounds.length, 1)
  assert.equal(room.projectCards.legacy.rounds.length, 1)
  const reloaded = splitTeamStorage(home).read().rooms.r.projectCards.legacy
  assert.equal(reloaded.cancellation.by, 'a')
  assert.deepEqual(reloaded.rounds, original)
})

test('board lifecycle cancellation uses real shutdown, keeps other cards and reports unknown agent status honestly', async t => {
  const fixture = await host(t), { rt, call, agent } = fixture
  const { taskId, current } = await dispatchedCard(fixture)
  current().rounds[0].executionSession = 'unknown-status'
  agent('unknown-status').status = undefined
  const room = rt.state.rooms.r
  room.projectCards.unrelated = { id: 'unrelated', title: 'Keep', rounds: [], intakes: [] }
  const response = await call('task-delete', { roomId: 'r', items: [{ kind: 'project', id: taskId }] })
  assert.equal(response.ok, true, response.error?.message)
  assert.equal(current().lifecycle.terminal.kind, 'stopped')
  assert.equal(current().lifecycle.stopVerification.state, 'unconfirmed')
  assert.ok(room.projectCards.unrelated)
  assert.equal(rt.state.works[current().rounds[0].dispatchId], undefined)
  const count = current().rounds.length
  await rt.taskLifecycleChanged('r', taskId); await rt.waitForLifecycleIdle()
  assert.equal(current().rounds.length, count)
})
