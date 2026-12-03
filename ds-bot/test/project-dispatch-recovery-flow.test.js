import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { test } from 'node:test'
import { createRuntime } from '../index.js'
import { fakeAttachments, fakeContext } from './fake-ctx.js'
import { splitTeamStorage } from '../src/host/team-storage/split.js'
import { taskSession } from './task-session-fixture.js'
import { currentFormalProjectResultId } from '../src/host/project-result-state.js'

const seed = () => ({ version: 1, mainBotIds: ['a'], revision: 0, agents: {}, exchanges: [], exchangeTurns: {}, questions: {}, prefs: {}, sections: [], capabilities: { items: {} }, works: {}, requests: {}, views: {}, closedCards: {}, switching: {}, privateArchives: [],
  bots: { a: { id: 'a', name: 'Chief', sessionId: 'a', createdAt: 1 }, m: { id: 'm', name: 'Assistant', sessionId: 'm', createdAt: 2 }, d: { id: 'd', name: 'Developer', sessionId: 'd', createdAt: 3 }, t: { id: 't', name: 'Tester', sessionId: 't', createdAt: 4 } },
  rooms: { r: { id: 'r', name: 'Recovery', taskManagementEnabled: true, members: ['a', 'm', 'd', 't'], admin: 'a', projectAssistantId: 'm', mode: 'admin', named: true, sessions: { a: 'ga', m: 'gm', d: 'gd', t: 'gt' }, log: [], seq: 0, seen: {}, projectCards: {}, projectInbox: [{ id: 'intake', seq: 1, receivedAt: 1, status: 'pending', title: 'Recover card' }],
    taskRoleBindings: { version: 1, roles: { reception: { id: 'reception', version: 1, enabled: true, members: ['a'] }, coordination: { id: 'coordination', version: 1, enabled: true, members: ['m'] }, development: { id: 'development', version: 1, enabled: true, members: ['d'] }, testing: { id: 'testing', version: 1, enabled: true, members: ['t'] }, 'git-integration': { id: 'git-integration', version: 1, enabled: true, members: ['m'] } }, integrationAuthorizations: [] },
  } } })

async function fixture(t) {
  const home = mkdtempSync(join(tmpdir(), 'ds-bot-recovery-flow-'))
  splitTeamStorage(home).import(seed(), () => {})
  const agents = new Map(), cwd = new Map(), workspaces = new Map()
  const agent = id => agents.get(id) ?? agents.set(id, { status: 'idle', session: { id, requestHeader() { return { cwd: cwd.get(id) } }, deriveMessages() { return [] } }, calls: [], inbox: { nextTurn: [], nextStep: [], remove: () => false }, followup(message) { this.calls.push(message) }, steer(message) { this.calls.push(message) }, cancel() {} }).get(id)
  const ctx = fakeContext({ services: { attachments: fakeAttachments(), workingDirectory: { async set(target, path) { cwd.set(target.id, path) }, get(target) { return cwd.get(target.id) } } } })
  Object.assign(ctx, { workspaceRegistry: { get: id => workspaces.get(id), list: () => [...workspaces.values()], resolveByPath: async path => [...workspaces.values()].find(item => item.path === path), create: async path => { const item = { id: 'w' + workspaces.size, path }; workspaces.set(item.id, item); return item }, archiveSession: async () => {} },
    sessions: { flush: async () => {} }, sessionTitle: { rename: async () => {} }, llm: { listProviders: () => [], listModels: async () => [], resolveModelInfo: async () => ({}) },
    sessionController: { resolveAgent: async id => ({ agent: agent(id) }), create: async request => ({ sessionId: 'task-' + (agents.size + 1), request }), page: async () => ({ records: [], hasMore: false }), selectModel: async () => {} } })
  const rt = createRuntime(ctx, { home })
  rt.ledger.append('group-r', { seq: 1, who: 'User', intakeId: 'intake', text: 'Recover the existing task card.' })
  await rt.teamTools.find(item => item.name === 'list_bots').execute({}, { agent: { id: 'a' } })
  const tool = async (args, id, source) => JSON.parse(await rt.teamTools.find(item => item.name === 'project_task').execute(args, { agent: { id, session: agent(id).session }, projectContext: source }))
  t.after(async () => { await rt.waitForLifecycleIdle?.(); await ctx.dispose(); rmSync(home, { recursive: true, force: true }) })
  const intake = { kind: 'user', role: 'request', roomId: 'r', intakeId: 'intake', intakeSeq: 1 }
  const accepted = await tool({ action: 'delegate', classificationReason: 'The existing task needs a recoverable formal execution.' }, 'ga', intake)
  const taskId = accepted.taskId, manager = { kind: 'request', role: 'request', roomId: 'r', taskId }
  const current = () => rt.state.rooms.r.projectCards[taskId]
  await rt.taskCoordinationSession(rt.state.rooms.r, current(), 'm')
  await tool({ action: 'submit_requirements', taskId, version: 1, expectedRevision: current().lifecycle.revision, requirementsVersion: 2,
    plan: 'Recover and complete the original card.', acceptance: 'The developer submits and an independent tester approves the result.', analysisSources: ['original intake'],
    completionPolicy: { development: { required: true }, testing: { required: true, independent: true }, integration: { required: false, reason: 'No merge required' }, humanAcceptanceRequired: false },
    nodes: [
      { title: 'Implement original card', ownerId: 'd', stage: 'development', deliveryKind: 'document', instructions: 'Implement the original card.', deliverable: 'Result', acceptance: 'Result saved', dependsOn: [] },
      { title: 'Independently verify original card', ownerId: 't', stage: 'testing', deliveryKind: 'other', instructions: 'Verify the result.', deliverable: 'Verification', acceptance: 'Passed verification saved', dependsOn: [1], independentReview: true },
    ] }, taskSession(rt, taskId, 'm', 'coordination'), manager)
  await rt.waitForLifecycleIdle()
  return { rt, tool, agent, taskId, manager, current, ctx }
}

const until = async (predicate, label) => {
  const end = Date.now() + 2000
  while (!predicate() && Date.now() < end) await new Promise(resolve => setTimeout(resolve, 10))
  assert.ok(predicate(), label)
}

test('a real formal model failure records its issue and resumes the same SQLite-backed execution exactly once', async t => {
  const f = await fixture(t)
  const round = f.current().rounds[0], session = taskSession(f.rt, f.taskId, 'd')
  const source = { kind: 'bot', role: 'request', roomId: 'r', taskId: f.taskId, exchangeId: round.dispatchId }
  await f.tool({ action: 'start', taskId: f.taskId, round: 1 }, session, source)
  await f.tool({ action: 'checkpoint', taskId: f.taskId, round: 1, completed: 'Implemented and self-tested existing code.', remaining: 'Finish the original delivery.' }, session, source)
  await f.rt.waitForLifecycleIdle()
  const startReceipt = structuredClone(f.current().rounds[0].startReceipt)
  const callsBefore = f.agent(session).calls.length
  const endedAt = Date.now(), hostSession = f.agent(session).session
  const fire = event => { for (const listener of f.ctx.listeners.get('session/event') ?? []) listener(hostSession, event) }
  fire({ type: 'turn/start', time: endedAt - 1, data: { turn: 7 } })
  f.rt.live.get(session).info = source
  fire({ type: 'turn/end', time: endedAt, data: { turn: 7, reason: { kind: 'error',
    error: { code: 'PI_AI_ERROR', message: 'Our servers are currently overloaded.', providerRetryAfterMs: 180_000 } } } })
  await until(() => f.current().rounds[0].modelFailure?.providerRetryAfterMs === 180_000, 'turn/end failure persisted')
  await until(() => f.current().lifecycle.formalResults[currentFormalProjectResultId(f.current().rounds[0])]?.state === 'settled', 'formal interruption settled')
  await f.rt.runModelFailureRecovery()
  let current = f.current().rounds[0]
  const formalId = currentFormalProjectResultId(current), formal = f.current().lifecycle.formalResults[formalId]
  assert.equal(current.modelRecovery.pending.dueAt, endedAt + 180_000)
  const pendingStored = splitTeamStorage(f.rt.home).read().rooms.r.projectCards[f.taskId].rounds[0]
  assert.equal(pendingStored.modelFailure.providerRetryAfterMs, 180_000)
  assert.equal(pendingStored.modelFailure.blockAt, pendingStored.planNode.block.at)
  assert.equal(pendingStored.modelRecovery.pending.dueAt, endedAt + 180_000)
  assert.equal(formal.state, 'settled')
  assert.equal(formal.issueIds.length, 1)
  const issue = f.current().lifecycle.issues.find(item => item.id === formal.issueIds[0])
  assert.equal(issue.kind, 'execution_interrupted')
  assert.match(issue.waitingFor, /3 minute/)
  assert.equal(issue.notification.viaFormalResultId, formalId)
  current.modelRecovery.pending.dueAt = 0
  await f.rt.save({ required: true })
  await Promise.all([f.rt.runModelFailureRecovery(), f.rt.runModelFailureRecovery()])
  await f.rt.waitForLifecycleIdle()
  current = f.current().rounds[0]
  await until(() => f.agent(session).calls.length === callsBefore + 1, 'continuation actually delivered after concurrent formal settlement')
  assert.equal(f.current().rounds.length, 1)
  assert.deepEqual(current.startReceipt, startReceipt)
  assert.equal(current.planNode.block, undefined)
  assert.equal(current.modelRecovery.attempts.length, 1)
  assert.equal(f.agent(session).calls.length, callsBefore + 1, JSON.stringify({ deliveries: f.current().lifecycle.deliveries,
    issues: f.current().lifecycle.issues, live: f.rt.live.get(session) }))
  assert.match(JSON.stringify(f.agent(session).calls.at(-1)), /系统已核实临时模型失败/)
  assert.match(JSON.stringify(f.agent(session).calls.at(-1)), /不为常规自测反复申请权限/)
  assert.equal(current.executionSession, session)
  const stored = splitTeamStorage(f.rt.home).read().rooms.r.projectCards[f.taskId].rounds[0]
  assert.deepEqual(stored.modelRecovery, current.modelRecovery)
  const continuation = current.planNode.continuations.at(-1)
  await f.tool({ action: 'submit', taskId: f.taskId, round: 1, result: 'Completed the preserved work after model recovery.' }, session,
    { ...source, protocolDeliveryId: continuation.id })
  await f.rt.waitForLifecycleIdle()
  assert.equal(f.current().rounds[0].submittedAt > 0, true)
})

test('an uncertain legacy execution is replaced once, reaches the developer once, then submits and passes independent verification', async t => {
  const f = await fixture(t)
  await until(() => f.current().rounds.length === 1, 'initial round')
  const old = f.current().rounds[0], oldId = old.dispatchId
  const oldDelivery = Object.values(f.current().lifecycle.deliveries).find(item => item.round === 1)
  const room = f.rt.state.rooms.r
  delete f.rt.state.works[oldId]
  for (const sender of room.members) {
    const records = f.rt.ledger.records('pair-' + [sender, 'd'].sort().join('-'))
    for (let index = records.length - 1; index >= 0; index--) if (records[index].id === oldId) records.splice(index, 1)
  }
  f.rt.state.exchanges = f.rt.state.exchanges.filter(entry => entry.id !== oldId)
  for (const key of Object.keys(f.current().taskSessions)) if (f.current().taskSessions[key].botId === 'd') delete f.current().taskSessions[key]
  old.sentAt = undefined; old.startedAt = undefined; old.submittedAt = undefined; delete old.executionSession; delete old.planNode.session; delete old.deliveryReceipt
  oldDelivery.state = 'uncertain'; delete oldDelivery.attempt; delete oldDelivery.sentAt; delete oldDelivery.receipt
  f.rt.state.requests = {
    ['m\0room:r\0' + oldDelivery.id]: { fingerprint: 'legacy-room', outcome: 'uncertain', at: 1, run: 'old' },
    ['m\0project-dispatch:' + f.taskId + '\0' + String(1)]: { fingerprint: 'legacy-dispatch', outcome: 'uncertain', at: 1, run: 'old' },
  }
  f.current().lifecycle.issues = [
    { id: 'old-worktree', openedBy: 'system', kind: 'worktree', round: 1, state: 'waiting', reason: 'workingDirectory unavailable' },
    { id: 'old-delivery', openedBy: 'system', kind: 'delivery', round: 1, evidence: oldDelivery.id, state: 'waiting', reason: 'old outcome unknown' },
  ]
  f.agent('gd').calls.length = 0
  await f.rt.save({ required: true })
  const key = { taskId: f.taskId, version: 1, node: 1, round: 1, ownerId: 'd' }
  const inspection = await f.tool({ ...key, action: 'inspect_recovery' }, taskSession(f.rt, f.taskId, 'm', 'coordination'), f.manager)
  assert.equal(inspection.deliveryState, 'unconfirmed')
  assert.equal(inspection.replacementEligible, true)
  const replace = { ...key, action: 'resume', replaceUnconfirmed: true, inspection: inspection.inspection, reason: 'No old recipient, execution binding, work, queue or ledger receipt exists.',
    issueResolutions: [
      { issueId: 'old-worktree', decision: 'The repaired execution setup is available.', resolutionEvidence: 'replacement inspection' },
      { issueId: 'old-delivery', decision: 'The old execution result remains unknown; retire its authority and replace it once.', resolutionEvidence: 'replacement inspection' },
    ] }
  let captures = 0, registrations = 0
  const capture = f.rt.captureTaskRoleSnapshot, register = f.rt.registerLifecycleDispatch
  f.rt.captureTaskRoleSnapshot = (...args) => { captures++; return capture(...args) }
  f.rt.registerLifecycleDispatch = (...args) => { registrations++; return register(...args) }
  const recover = () => f.tool(replace, taskSession(f.rt, f.taskId, 'm', 'coordination'), f.manager)
  const concurrent = await Promise.all([recover(), recover()])
  assert.equal(concurrent.filter(reply => reply.dispatchRound === 2).length, 1)
  assert.ok(concurrent.every(reply => reply.replacementDispatchRound === 2))
  const first = concurrent.find(reply => reply.dispatchRound === 2)
  assert.equal(first.replacementDispatchRound ?? first.dispatchRound, 2)
  assert.equal(first.dispatchRound, 2)
  assert.equal(captures, 1)
  assert.equal(registrations, 1)
  // The first replacement is fully committed.  A later retry uses the original
  // inspection as an idempotency key and may only return that successor.
  const replay = await f.tool(replace, taskSession(f.rt, f.taskId, 'm', 'coordination'), f.manager)
  assert.equal(replay.replacementDispatchRound ?? replay.dispatchRound, 2)
  assert.equal(replay.dispatchRound, undefined)
  assert.equal(captures, 1)
  assert.equal(registrations, 1)
  await until(() => f.current().rounds.length === 2, 'one replacement round')
  // Exercise the durable boundary, not merely the in-memory mutation.  The
  // replacement must still be the sole successor after loading the SQLite
  // team state that the transaction committed.
  await f.rt.load()
  const replacement = f.current().rounds[1]
  assert.equal(f.current().rounds[0].planNode.supersededBy, 2)
  assert.notEqual(replacement.dispatchId, oldId)
  assert.equal(f.current().lifecycle.deliveries[oldDelivery.id].state, 'superseded')
  assert.equal(f.rt.state.requests['m\0room:r\0' + oldDelivery.id].outcome, 'uncertain')
  assert.equal(f.rt.state.requests['m\0project-dispatch:' + f.taskId + '\0' + String(1)].outcome, 'uncertain')
  await f.rt.flushLifecycleOutbox('r', f.taskId)
  const replacementDelivery = Object.values(f.current().lifecycle.deliveries).find(item => item.round === 2)
  const replacementWork = f.rt.state.works[replacement.dispatchId]
  assert.ok(replacementDelivery?.state === 'sent' && replacementWork?.to === 'd' &&
    replacementWork?.toSession === taskSession(f.rt, f.taskId, 'd', 'execution'),
  'one durable developer handoff: ' + JSON.stringify({ delivery: replacementDelivery, work: replacementWork, binding: taskSession(f.rt, f.taskId, 'd', 'execution'), issues: f.current().lifecycle.issues }))
  assert.equal(Object.values(f.rt.state.works).filter(work => work.dispatchId === replacement.dispatchId).length, 1)
  const stale = { kind: 'bot', role: 'request', roomId: 'r', taskId: f.taskId, exchangeId: oldId }
  await assert.rejects(f.tool({ action: 'start', taskId: f.taskId, round: 1 }, 'gd', stale), /current|superseded|execution/i)
  const developer = { kind: 'bot', role: 'request', roomId: 'r', taskId: f.taskId, exchangeId: replacement.dispatchId }
  const developerSession = taskSession(f.rt, f.taskId, 'd', 'execution')
  await Promise.all([f.tool({ action: 'start', taskId: f.taskId, round: 2 }, developerSession, developer), f.tool({ action: 'start', taskId: f.taskId, round: 2 }, developerSession, developer)])
  assert.equal(f.current().rounds[1].executionSession, developerSession)
  assert.ok(f.current().rounds[1].startedAt)
  assert.deepEqual(Object.keys(f.current().rounds[1].startReceipt).sort(), ['dispatchId', 'sessionId', 'startedAt'])
  assert.equal(f.current().rounds[1].startReceipt.dispatchId, replacement.dispatchId)
  assert.equal(f.current().rounds[1].startReceipt.sessionId, developerSession)
  await f.tool({ action: 'submit', taskId: f.taskId, round: 2, result: 'Original card implementation is complete.' }, developerSession, developer)
  await until(() => f.current().rounds.length === 3, 'testing round')
  const testing = f.current().rounds[2], tester = { kind: 'bot', role: 'request', roomId: 'r', taskId: f.taskId, exchangeId: testing.dispatchId }
  await until(() => f.agent(taskSession(f.rt, f.taskId, 't', 'execution')).calls.filter(message => message.source?.exchangeId === testing.dispatchId).length === 1, 'one tester handoff')
  const testerSession = taskSession(f.rt, f.taskId, 't', 'execution')
  await f.tool({ action: 'start', taskId: f.taskId, round: 3 }, testerSession, tester)
  await f.tool({ action: 'submit', taskId: f.taskId, round: 3, testVerdict: 'passed', cleanupEvidence: 'No test resources were created.', result: 'Independent verification passed.' }, testerSession, tester)
  await f.rt.waitForLifecycleIdle()
  const detail = await f.tool({ action: 'read', taskId: f.taskId }, taskSession(f.rt, f.taskId, 'm', 'coordination'), f.manager)
  assert.equal(detail.stages.development.state, 'completed')
  assert.equal(detail.stages.testing.state, 'completed')
  assert.equal(detail.stages.overall.state, 'completed')
})
