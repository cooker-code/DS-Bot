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
