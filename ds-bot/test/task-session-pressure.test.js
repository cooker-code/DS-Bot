import assert from 'node:assert/strict'
import { test } from 'node:test'
import { install } from '../src/host/parts.js'
import { fakeContext } from './fake-ctx.js'

function fixture({ tokens = 449, after = 100, readOnly = false, compactError, decision = 'compact', summaryPolicy = false, noEngine = false } = {}) {
  const calls = { steward: 0, compact: 0, create: 0 }, services = {}
  const ctx = fakeContext({ services })
  const bot = { id: 'b', name: 'Worker', model: 'mock/m', sessionId: 'daily' }
  const binding = { id: 'binding', botId: 'b', purpose: 'execution', workId: 'dispatch', phase: 'ready', sessionId: 'task', parts: [] }
  const card = { id: 'a', rounds: [] }, room = { id: 'r', name: 'Group', members: ['b'], sessions: { b: 'daily' }, projectCards: { a: card } }
  let generation = 1
  const session = { id: 'task', seq: 1, header: { cwd: '/tmp/team' }, requestHeader: () => ({ config: { provider: 'mock', model: 'm', maxTokens: 100 } }), eventAt: () => undefined,
    deriveMessages: () => [{ id: 'user-' + generation, role: 'user', source: { kind: 'user', taskId: 'a' }, content: [{ type: 'text', text: 'Investigate F1' }] }] }
  if (summaryPolicy) room.contextPolicy = 'summary'
  const agent = { id: 'task', session, status: 'idle', inbox: { nextStep: [], nextTurn: [], prepend(target, message) { this[target === 'next-step' ? 'nextStep' : 'nextTurn'].unshift(message) }, remove() {} } }
  services.tokenMeter = { measure: () => ({ totalTokens: tokens }), estimateMessage: message => JSON.stringify(message.content).length / 3 }
  services.compaction = { summarize() {}, async compactNow() { calls.compact++; if (compactError) throw compactError; tokens = after; return { compactionId: 'cp' } }, async compactIfNeeded() { return this[Symbol.for('ds-bot/compaction')].compactNow() }, async compactRegion() {} }
  ctx.sessions = { flush: async () => {} }
  ctx.workspaceRegistry = { archiveSession: async () => {} }
  ctx.llm = { resolveModelInfo: async () => ({ context: { contextWindow: 1000 }, defaultMaxTokens: 100 }), stream: async function* () {
    calls.steward++
    yield { type: 'block-start', index: 0, blockType: 'text' }
    const text = decision instanceof Error ? '' : JSON.stringify({ action: decision, reason: 'fixture' })
    if (decision instanceof Error) throw decision
    yield { type: 'text-delta', index: 0, text }
    yield { type: 'block-end', index: 0, block: { type: 'text', text } }
    yield { type: 'finish', reason: { kind: 'stop' } }
  } }
  const rt = { ctx, config: { checkRatio: 0.5 }, state: { bots: { b: bot }, rooms: { r: room }, prefs: {}, switching: {}, questions: {}, views: {}, exchanges: [] },
    warn() {}, load: async () => {}, save: async options => { options?.mutate?.() }, readOnly: () => readOnly ? 'reader' : undefined,
    botOf: id => id === 'b' ? bot : undefined, roomOf: id => id === 'r' ? room : undefined, selfOf: id => id === 'task' ? 'b' : undefined,
    chatOf: () => 'daily', isBotSession: id => id === 'task', chatOwners: new Map(), groupOwners: new Map([['task', { botId: 'b', roomId: 'r', taskId: 'a', bindingId: 'binding' }]]), pastOwners: new Map(), roomOwners: new Map(),
    taskSessionOf: id => id === 'task' ? { room, card, binding } : undefined, taskContextVersion: () => 'v1',
    live: new Map(), liveOf: () => ({ joined: [] }), teamTools: [], resolveAgent: async () => agent,
    engineOf: () => 'model', engineOfBot: () => 'model', isLocalAgentRoute: () => false, desiredModel: async () => 'mock/m', desiredEffort: async () => undefined,
    workDirOf: () => '/tmp/team', teamFolder: () => '/tmp/team', isFolder: async () => true,
    ensureCapabilities: async () => {}, renewMemory() {}, tagUsage: messages => messages, groupSessionsOf: () => [],
    eventsBackwards: async function* () {}, createSession: async () => { calls.create++; throw new Error('Unexpected creation without recoverable facts') },
  }
  if (noEngine) delete services.compaction
  install(rt)
  for (const listener of ctx.listeners.get('agent/created') ?? []) listener({ agent })
  const step = ctx.listeners.get('agent/pre-step')[0]
  return { calls, binding, rt, async idle() { for (const listener of ctx.listeners.get('agent/status')) listener({ agent, status: 'idle' }); await new Promise(resolve => setTimeout(resolve, 15)) },
    async step() { let next = 0; await step({ agent, step: 1, messages: [], signal: AbortSignal.timeout(3000) }, async () => { next++; return { kind: 'enter', messages: [] } }); return next },
    async requestError(failure) { let next = 0; const hook = ctx.listeners.get('agent/request-error').at(-1); await hook({ agent, failure, signal: AbortSignal.timeout(3000) }, async () => { next++; return undefined }); return next },
    setTokens(value, newInput = false) { tokens = value; if (newInput) generation++ }, dispose: () => ctx.dispose() }
}

for (const [tokens, expected] of [[449, 0], [450, 1]]) test(`task end-of-turn check at ${tokens} with C=450`, async t => {
  const f = fixture({ tokens }); t.after(f.dispose)
  await f.idle()
  assert.equal(f.calls.steward, expected); assert.equal(f.calls.compact, expected)
  assert.equal(f.calls.create, 0)
})
for (const [tokens, expected] of [[854, 0], [855, 1]]) test(`task pre-step check at ${tokens} with H=855`, async t => {
  const f = fixture({ tokens }); t.after(f.dispose)
  assert.equal(await f.step(), 1)
  assert.equal(f.calls.steward, expected); assert.equal(f.calls.compact, expected)
})
test('growth below C/4 defers another check, exact allowed growth permits it', async t => {
  const f = fixture({ tokens: 450, after: 400 }); t.after(f.dispose)
  await f.idle(); assert.equal(f.calls.compact, 1)
  f.setTokens(512); await f.idle(); assert.equal(f.calls.compact, 1)
  f.setTokens(513); await f.idle(); assert.equal(f.calls.compact, 2)
})
test('a read-only task host does not compact or switch at pressure', async t => {
  const f = fixture({ tokens: 900, readOnly: true }); t.after(f.dispose)
  await f.idle(); await f.step()
  assert.deepEqual(f.calls, { steward: 0, compact: 0, create: 0 })
})
test('failed compaction with no recoverable smaller task input blocks without repeated attempts', async t => {
  const f = fixture({ tokens: 450, compactError: new Error('summary unavailable') }); t.after(f.dispose)
  await f.idle(); await f.idle()
  assert.equal(f.calls.compact, 1); assert.equal(f.calls.create, 0)
  assert.ok(f.binding.contextFailure)
})

for (const [name, options, steward] of [
  ['steward switch', { decision: 'switch' }, 1],
  ['steward failed', { decision: new Error('steward unavailable') }, 1],
  ['no compaction engine', { noEngine: true }, 0],
  ['summary policy bypasses steward', { summaryPolicy: true }, 0],
]) test(`${name} preserves an oversized/unrecoverable task instead of creating a blind successor`, async t => {
  const f = fixture({ tokens: 450, ...options }); t.after(f.dispose)
  await f.idle(); await f.idle()
  assert.equal(f.calls.steward, steward); assert.equal(f.calls.compact, 0); assert.equal(f.calls.create, 0)
  assert.ok(f.binding.contextFailure)
})
test('a checkpoint still at C is not counted as enough room', async t => {
  const f = fixture({ tokens: 450, after: 450 }); t.after(f.dispose)
  await f.idle()
  assert.equal(f.calls.compact, 1)
  assert.ok(f.binding.contextFailure, 'with no recoverable handoff, B6 must report its actual gap')
})
test('crossing H from below permits a check even before C/4 growth', async t => {
  const f = fixture({ tokens: 450, after: 800 }); t.after(f.dispose)
  await f.idle()
  f.setTokens(854, true); await f.idle(); assert.equal(f.calls.compact, 1)
  f.setTokens(855, true); await f.step(); assert.equal(f.calls.compact, 2)
})
for (const [name, failure, blocked] of [
  ['explicit provider window rejection', { code: 'CONTEXT_WINDOW_EXCEEDED', message: 'window exceeded' }, true],
  ['quota rejection', { code: 'INVALID_REQUEST', status: 429, message: 'quota exhausted' }, false],
  ['connection failure', { code: 'NETWORK_ERROR', message: 'connection closed' }, false],
]) test(`${name} only enters task context recovery when appropriate`, async t => {
  const f = fixture({ tokens: 450 }); t.after(f.dispose)
  await f.requestError(failure)
  assert.equal(Boolean(f.binding.contextFailure), blocked)
  assert.equal(f.calls.steward, 0); assert.equal(f.calls.create, 0)
})
