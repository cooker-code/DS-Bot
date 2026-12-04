import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { test } from 'node:test'
import { createRuntime } from '../index.js'
import { fakeAttachments, fakeContext } from './fake-ctx.js'
import { splitTeamStorage } from '../src/host/team-storage/split.js'
import { taskSession } from './task-session-fixture.js'

const seed = () => ({ version: 1, mainBotIds: ['a'], revision: 0, agents: {}, exchanges: [], exchangeTurns: {}, questions: {}, prefs: {}, sections: [], capabilities: { items: {} }, works: {}, requests: {}, views: {}, closedCards: {}, switching: {}, privateArchives: [],
  bots: { a: { id: 'a', name: 'Chief', sessionId: 'a', createdAt: 1 }, m: { id: 'm', name: 'Assistant', sessionId: 'm', createdAt: 2 }, d: { id: 'd', name: 'Developer', sessionId: 'd', createdAt: 3 }, t: { id: 't', name: 'Tester', sessionId: 't', createdAt: 4 } },
  rooms: { r: { id: 'r', name: 'Continue original round', taskManagementEnabled: true, members: ['a', 'm', 'd', 't'], admin: 'a', projectAssistantId: 'm', mode: 'admin', named: true, sessions: { a: 'ga', m: 'gm', d: 'gd', t: 'gt' }, log: [], seq: 0, seen: {}, projectCards: {}, projectInbox: [{ id: 'intake', seq: 1, receivedAt: 1, status: 'pending', title: 'Continue task' }],
    taskRoleBindings: { version: 1, roles: { reception: { id: 'reception', version: 1, enabled: true, members: ['a'] }, coordination: { id: 'coordination', version: 1, enabled: true, members: ['m'] }, development: { id: 'development', version: 1, enabled: true, members: ['d'] }, testing: { id: 'testing', version: 1, enabled: true, members: ['t'] }, 'git-integration': { id: 'git-integration', version: 1, enabled: true, members: ['m'] } }, integrationAuthorizations: [] },
  } } })

const eventually = async (predicate, label) => {
  const end = Date.now() + 2000
  while (!predicate() && Date.now() < end) await new Promise(resolve => setTimeout(resolve, 10))
  assert.ok(predicate(), label)
}

async function fixture(t) {
  const home = mkdtempSync(join(tmpdir(), 'ds-bot-continue-flow-'))
  splitTeamStorage(home).import(seed(), () => {})
  const agents = new Map(), cwd = new Map(), workspaces = new Map()
  const agent = id => agents.get(id) ?? agents.set(id, { status: 'idle', session: { id, requestHeader() { return { cwd: cwd.get(id) } }, deriveMessages() { return [] } }, calls: [], inbox: { nextTurn: [], nextStep: [], remove: () => false }, followup(message) { this.calls.push(message) }, steer(message) { this.calls.push(message) }, cancel() {} }).get(id)
  const ctx = fakeContext({ services: { attachments: fakeAttachments(), workingDirectory: { async set(target, path) { cwd.set(target.id, path) }, get(target) { return cwd.get(target.id) } } } })
  Object.assign(ctx, { workspaceRegistry: { get: id => workspaces.get(id), list: () => [...workspaces.values()], resolveByPath: async path => [...workspaces.values()].find(item => item.path === path), create: async path => { const item = { id: 'w' + workspaces.size, path }; workspaces.set(item.id, item); return item }, archiveSession: async () => {} },
    sessions: { flush: async () => {} }, sessionTitle: { rename: async () => {} }, llm: { listProviders: () => [], listModels: async () => [], resolveModelInfo: async () => ({}) },
    sessionController: { resolveAgent: async id => ({ agent: agent(id) }), create: async request => ({ sessionId: 'task-' + (agents.size + 1), request }), page: async () => ({ records: [], hasMore: false }), selectModel: async () => {} } })
  const rt = createRuntime(ctx, { home })
  rt.ledger.append('group-r', { seq: 1, who: 'User', intakeId: 'intake', text: 'Continue the original formal task after its context is repaired.' })
  await rt.teamTools.find(item => item.name === 'list_bots').execute({}, { agent: { id: 'a' } })
  const tool = async (args, id, source) => JSON.parse(await rt.teamTools.find(item => item.name === 'project_task').execute(args, { agent: { id, session: agent(id).session }, projectContext: source }))
  t.after(async () => { await rt.waitForLifecycleIdle?.(); await ctx.dispose(); rmSync(home, { recursive: true, force: true }) })
  const intake = { kind: 'user', role: 'request', roomId: 'r', intakeId: 'intake', intakeSeq: 1 }
  const accepted = await tool({ action: 'delegate', classificationReason: 'The formal task must survive a resolved context interruption.' }, 'ga', intake)
  const taskId = accepted.taskId, manager = { kind: 'request', role: 'request', roomId: 'r', taskId }
  const current = () => rt.state.rooms.r.projectCards[taskId]
  await rt.taskCoordinationSession(rt.state.rooms.r, current(), 'm')
  await tool({ action: 'submit_requirements', taskId, version: 1, expectedRevision: current().lifecycle.revision, requirementsVersion: 2,
    plan: 'Keep the original execution and independently verify its saved result.', acceptance: 'The original developer session submits once after context recovery and the independent tester passes.', analysisSources: ['original intake'],
    completionPolicy: { development: { required: true }, testing: { required: true, independent: true }, integration: { required: false, reason: 'No merge required' }, humanAcceptanceRequired: false },
    nodes: [
      { title: 'Continue original development', ownerId: 'd', stage: 'development', deliveryKind: 'document', instructions: 'Continue the saved original work.', deliverable: 'Result', acceptance: 'Saved result', dependsOn: [] },
      { title: 'Independently verify continuation', ownerId: 't', stage: 'testing', deliveryKind: 'other', instructions: 'Verify the original developer result.', deliverable: 'Verification', acceptance: 'Passed verification', dependsOn: [1], independentReview: true },
    ] }, taskSession(rt, taskId, 'm', 'coordination'), manager)
  await rt.waitForLifecycleIdle()
  return { rt, tool, taskId, manager, current, agent, cwd, home }
}

test('continues an already-started original developer round after a saved task-context recovery, then independently verifies it', async t => {
  const f = await fixture(t)
  await eventually(() => f.current().rounds.length === 1 && f.rt.state.works[f.current().rounds[0].dispatchId], 'initial developer delivery')
  const developerSession = taskSession(f.rt, f.taskId, 'd', 'execution')
  f.cwd.set(developerSession, f.home)
  const development = f.current().rounds[0]
  const developerMessage = f.agent(developerSession).calls.find(message => message.source?.exchangeId === development.dispatchId)
  assert.ok(developerMessage?.source, 'the developer starts from the actual delivered formal handoff source')
  const developer = developerMessage.source
  await f.tool({ action: 'start', taskId: f.taskId, round: 1 }, developerSession, developer)
  await f.tool({ action: 'checkpoint', taskId: f.taskId, round: 1, completed: 'The original requirement was reviewed and the task-card naming change is prepared.', remaining: 'Apply the saved context decision, then submit the original result.' }, developerSession, developer)
  await f.tool({ action: 'block', taskId: f.taskId, round: 1, reason: 'The task session lacks the required original context.', evidence: 'The developer cannot safely distinguish the original requirement from a newer request.', waitingFor: 'The task assistant must verify and save the original task context.' }, developerSession, developer)
  await f.rt.waitForLifecycleIdle()
  // Match the existing real-card shape: the binding-context diagnostic is
  // task-scoped (no synthetic round), while the formal block itself has the
  // ordinary execution issue recorded on its original round.
  await f.rt.reportTaskIssue('r', f.taskId, { kind: 'task_context', stage: 'development', itemId: '1:1', reason: 'The execution binding needs its original context restored.', evidence: f.current().rounds[0].sessionBindingId, waitingFor: 'Coordinator confirmation of original context' }, 'system')
  const blocked = f.current().rounds[0]
  const originalStartReceipt = structuredClone(blocked.startReceipt)
  const blockResultId = 'formal-result:' + blocked.dispatchId
  assert.ok(blocked.startedAt)
  assert.equal(blocked.executionSession, developerSession)
  assert.ok(blocked.planNode.block)
  assert.ok(f.current().lifecycle.formalResults?.[blockResultId], 'the original block has a durable formal settlement record')
  const contextIssue = f.current().lifecycle.issues.find(issue => issue.kind === 'task_context' && issue.state !== 'resolved')
  assert.ok(contextIssue)
  const executionIssue = f.current().lifecycle.issues.find(issue => issue.state !== 'resolved' && issue.round === 1 && issue.kind === 'execution')
  assert.ok(executionIssue, 'the original formal block keeps its ordinary execution issue')
  const blockedIssues = [contextIssue, executionIssue]
  assert.ok(f.current().lifecycle.formalResults[blockResultId].issueIds?.includes(executionIssue.id),
    'the immutable formal block receipt references its original execution issue')
  const recoveryKey = { taskId: f.taskId, version: 1, node: 1, round: 1, ownerId: 'd' }
  assert.equal(f.rt.selfOf(taskSession(f.rt, f.taskId, 'm', 'coordination')), 'm', 'the recovery request runs as the appointed task assistant')
  const inspection = await f.tool({ ...recoveryKey, action: 'inspect_recovery', continueStarted: true }, taskSession(f.rt, f.taskId, 'm', 'coordination'), f.manager)
  assert.equal(inspection.round, 1)
  const deliveredBeforeContinuation = f.agent(developerSession).calls.length
  const resumed = await f.tool({ ...recoveryKey, action: 'resume', continueStarted: true, inspection: inspection.inspection,
    reason: 'The coordinator verified that this execution is the original task and its saved checkpoint remains applicable.',
    issueResolutions: blockedIssues.map(issue => ({ issueId: issue.id,
      decision: issue.id === contextIssue.id ? 'Original task context was checked against the saved intake and plan.' : 'The formal block was reviewed together with its saved checkpoint and original execution session.',
      resolutionEvidence: 'The original intake and v2 requirement identify the same developer node, checkpoint and execution Session.' })) }, taskSession(f.rt, f.taskId, 'm', 'coordination'), f.manager)
  assert.equal(resumed.continuedRound, 1)
  assert.equal(f.current().rounds.length, 1, 'continuation never creates a new development round')
  assert.equal(f.current().rounds[0].executionSession, developerSession)
  assert.equal(f.current().rounds[0].planNode.session, developerSession)
  assert.deepEqual(f.current().rounds[0].startReceipt, originalStartReceipt, 'continuation preserves the one original start receipt')
  assert.equal(f.current().rounds[0].planNode.block, undefined)
  assert.equal(f.current().lifecycle.issues.find(issue => issue.id === contextIssue.id).state, 'resolved')
  assert.ok(f.current().lifecycle.formalResults[blockResultId], 'recovery retains the original formal block trace')
  // A retry after the transaction is durable is an acknowledgement of the
  // same continuation, never a second recovery decision or an extra handoff.
  const replay = await f.tool({ ...recoveryKey, action: 'resume', continueStarted: true, inspection: inspection.inspection,
    reason: 'The coordinator verified that this execution is the original task and its saved checkpoint remains applicable.',
    issueResolutions: blockedIssues.map(issue => ({ issueId: issue.id,
      decision: issue.id === contextIssue.id ? 'Original task context was checked against the saved intake and plan.' : 'The formal block was reviewed together with its saved checkpoint and original execution session.',
      resolutionEvidence: 'The original intake and v2 requirement identify the same developer node, checkpoint and execution Session.' })) }, taskSession(f.rt, f.taskId, 'm', 'coordination'), f.manager)
  assert.equal(replay.continuationId, resumed.continuationId, 'restart/retry keeps the same durable continuation identity')
  assert.equal(f.current().rounds.length, 1)
  assert.equal(f.current().rounds[0].planNode.continuations.length, 1)
  await eventually(() => f.agent(developerSession).calls.length > deliveredBeforeContinuation, 'saved continuation delivery')
  const continuation = f.agent(developerSession).calls.at(-1).source
  assert.equal(continuation.exchangeId, development.dispatchId, 'continuation remains under the original formal round')
  assert.ok(continuation.protocolDeliveryId, 'continuation has its own durable delivery identity')
  await assert.rejects(f.tool({ action: 'checkpoint', taskId: f.taskId, round: 1,
    completed: 'A stale formal input tried to overwrite the continuation.', remaining: 'Never accept this.' }, developerSession, developer),
  error => error.code === 'TASK_CONTEXT_CONFLICT')

  // The same original developer can save a second real blocker after the
  // first continuation.  It stays on round 1 and must get a separate formal
  // receipt and continuation rather than another development dispatch.
  await f.tool({ action: 'checkpoint', taskId: f.taskId, round: 1,
    completed: 'The original task resumed and the cancellation guard was investigated.',
    remaining: 'Continue the original task after the second saved blocker is reviewed.' }, developerSession, continuation)
  await f.tool({ action: 'block', taskId: f.taskId, round: 1,
    reason: 'The second saved execution checkpoint needs coordinator review.',
    evidence: 'The original developer needs confirmation that the later checkpoint remains in scope.',
    waitingFor: 'The task assistant must review the latest checkpoint and formal block.' }, developerSession, continuation)
  await f.rt.waitForLifecycleIdle()
  const secondBlocked = f.current().rounds[0]
  const secondBlockResultId = 'formal-result:' + development.dispatchId + ':continuation:' + continuation.protocolDeliveryId
  assert.equal(f.current().rounds.length, 1, 'the second blocker never creates another development round')
  assert.equal(secondBlocked.executionSession, developerSession)
  assert.deepEqual(secondBlocked.startReceipt, originalStartReceipt)
  assert.ok(secondBlocked.planNode.block, 'the later block is saved on the original plan node')
  assert.equal(f.current().lifecycle.formalResults[secondBlockResultId]?.state, 'settled',
    'the second blocker has its own settled formal result')
  const secondBlockIssues = f.current().lifecycle.formalResults[secondBlockResultId].issueIds
    .map(id => f.current().lifecycle.issues.find(issue => issue.id === id))
  assert.equal(secondBlockIssues.length, 1)
  assert.equal(secondBlockIssues[0]?.kind, 'execution')
  assert.equal(secondBlockIssues[0]?.state, 'open')

  const secondInspection = await f.tool({ ...recoveryKey, action: 'inspect_recovery', continueStarted: true }, taskSession(f.rt, f.taskId, 'm', 'coordination'), f.manager)
  const secondReason = 'The coordinator verified the latest original checkpoint and second formal block in the same execution Session.'
  const deliveredBeforeSecondContinuation = f.agent(developerSession).calls.length
  const resumedAgain = await f.tool({ ...recoveryKey, action: 'resume', continueStarted: true, inspection: secondInspection.inspection,
    reason: secondReason,
    issueResolutions: secondBlockIssues.map(issue => ({ issueId: issue.id, decision: 'The latest formal block was reviewed with its latest checkpoint.',
      resolutionEvidence: 'The original dispatch, single start receipt, original execution Session and second checkpoint still match.' })) }, taskSession(f.rt, f.taskId, 'm', 'coordination'), f.manager)
  assert.equal(resumedAgain.continuedRound, 1)
  assert.equal(f.current().rounds.length, 1)
  assert.equal(f.current().rounds[0].planNode.continuations.length, 2)
  await eventually(() => f.agent(developerSession).calls.length > deliveredBeforeSecondContinuation, 'second continuation delivery')
  const secondContinuation = f.agent(developerSession).calls.at(-1).source
  assert.equal(secondContinuation.exchangeId, development.dispatchId)
  assert.notEqual(secondContinuation.protocolDeliveryId, continuation.protocolDeliveryId)
  assert.match(JSON.stringify(f.agent(developerSession).calls.at(-1)), new RegExp(secondReason))

  await f.tool({ action: 'submit', taskId: f.taskId, round: 1, result: 'The original developer continued twice in its original execution session and completed the task-card change.' }, developerSession, secondContinuation)
  await eventually(() => f.current().rounds.length === 2, 'independent test dispatch')
  await f.rt.waitForLifecycleIdle()
  const testing = f.current().rounds[1], testerSession = taskSession(f.rt, f.taskId, 't', 'execution')
  await eventually(() => f.agent(testerSession).calls.some(message => message.source?.exchangeId === testing.dispatchId),
    'independent tester delivery: ' + JSON.stringify({ testerSession, binding: Object.values(f.current().taskSessions).filter(item => item.botId === 't'), deliveries: f.current().lifecycle.deliveries, calls: f.agent(testerSession).calls.map(message => message.source) }))
  const tester = f.agent(testerSession).calls.find(message => message.source?.exchangeId === testing.dispatchId)?.source
  assert.ok(tester, 'the independent tester receives the lifecycle dispatch through its actual execution session')
  await f.tool({ action: 'start', taskId: f.taskId, round: 2 }, testerSession, tester)
  await f.tool({ action: 'submit', taskId: f.taskId, round: 2, testVerdict: 'passed', cleanupEvidence: 'No independent-test resources were created.', result: 'Independent verification of the continued original result passed.' }, testerSession, tester)
  await f.rt.waitForLifecycleIdle()
  assert.equal(f.current().lifecycle.formalResults[blockResultId].state, 'settled', 'the original block receipt remains settled')
  assert.equal(f.current().lifecycle.formalResults[secondBlockResultId].state, 'settled', 'the second block receipt remains settled')
  assert.equal(f.current().lifecycle.formalResults['formal-result:' + development.dispatchId + ':continuation:' + secondContinuation.protocolDeliveryId]?.state, 'settled',
    'the twice-continued developer submission has a separate settled formal result')
  const detail = await f.tool({ action: 'read', taskId: f.taskId }, taskSession(f.rt, f.taskId, 'm', 'coordination'), f.manager)
  assert.equal(detail.stages.development.state, 'completed')
  assert.equal(detail.stages.testing.state, 'completed')
  assert.equal(detail.stages.overall.state, 'completed')
})
