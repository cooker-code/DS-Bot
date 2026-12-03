// Isolated public DSH rc.5 host and scripted provider; capture actual model requests.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createServer } from 'node:net'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID, createHash } from 'node:crypto'
import { readSplitTeam } from '../src/host/team-storage/split.js'
const run = promisify(execFile), plugin = dirname(dirname(fileURLToPath(import.meta.url))), root = dirname(plugin)
const output = resolve(process.argv[2] ?? join(root, '.trellis/tasks/12-02-task-scoped-bot-sessions/evidence/task-session-host.json'))
const name = 'task-sessions-' + Date.now(), home = join(root, '.dsh-test-' + name)
const workspace = mkdtempSync(join(tmpdir(), 'dsbot-task-source-')), findings = [], pids = []
let webPort, mockPort, started = false, error, cleanupError, cookie
const delay = ms => new Promise(resolve => setTimeout(resolve, ms))
async function freePort() { const server = createServer(); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port; await new Promise(resolve => server.close(resolve)); return port }
async function until(check, label, timeout = 90_000) { const end = Date.now() + timeout; while (Date.now() < end) { const value = await check(); if (value) return value; await delay(100) } throw new Error('Timed out: ' + label) }
const state = () => readSplitTeam(join(home, 'bot/state'))
const logs = () => existsSync(join(home, 'mock.jsonl')) ? readFileSync(join(home, 'mock.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse) : []
async function api(endpoint, payload = {}) { const response = await fetch(`http://127.0.0.1:${webPort}/api/bot`, { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ endpoint, payload }) }); const result = await response.json(); if (!result.ok) throw new Error(endpoint + ': ' + result.error?.message); return result.value }
const bench = action => run(join(plugin, 'dev/bench.sh'), [name, String(webPort), String(mockPort), action], { cwd: plugin, timeout: 55_000, env: { ...process.env, DSH_HARNESS: join(plugin, 'dev/harness'), DSH_CLI: join(plugin, 'dev/harness/node_modules/.bin/dsh'), MOCK_CAPTURE_INPUTS: '1', CONTEXT_WINDOW: '120000', CHECK_RATIO: '0.5', MOCK_SUMMARY_DELAY_MS: '1600' }, maxBuffer: 1024 * 1024 })
try {
  assert.equal(existsSync(home), false)
  webPort = await freePort(); mockPort = await freePort(); started = true
  await bench('start')
  for (const kind of ['web', 'mock']) pids.push(Number(readFileSync(join(home, kind + '.pid'), 'utf8')))
  const login = readFileSync(join(home, 'web.log'), 'utf8').match(new RegExp(`http://127\\.0\\.0\\.1:${webPort}/\\?token=[^\\s]+`))?.[0]
  assert.ok(login)
  const response = await fetch(login, { redirect: 'manual' }); cookie = response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
  const initial = await api('state'), model = initial.models.find(item => item.ref.endsWith('/deepseek-flash'))?.ref
  assert.ok(model, 'Use the declared image-capable fixture route for original-image validation')
  const chief = Object.values(state().bots).find(bot => bot.name === 'Chief') ?? await api('create-bot', { name: 'Chief', model })
  await api('update-bot', { id: chief.id, model })
  const assistant = await api('create-bot', { name: 'Assistant', model })
  const group = await api('create-room', { name: 'Task Session isolation', members: [chief.id, assistant.id], admin: chief.id })
  await api('update-room', { id: group.id, projectAssistantId: assistant.id, workDir: workspace })
  const room = () => state().rooms[group.id], cards = {}, facts = {}, sessions = {}
  await api('send', { sessionId: group.id, text: '群里的 Bot 各自负责什么？ related-decision-smoke: 保留卡片与历史，只停止本任务执行。' })
  const contextSeq = await until(async () => (await api('group-search', { roomId: group.id, query: 'related-decision-smoke' })).results.find(row => row.who === 'User' || !row.botId)?.seq, 'original public context source')
  for (const label of ['A', 'B']) {
    facts[label] = `TASK_${label}_F1=${randomUUID()}`
    const file = join(workspace, `source-${label}.txt`); writeFileSync(file, facts[label] + '\nsource read-1; next action publish requirements\n')
    const prior = new Set(Object.keys(room().projectCards ?? {}))
    const image = label === 'A' ? await api('stage-image', { mediaType: 'image/png', data: 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGOwSdmCFTEMLQkAGLdVAYL+T7QAAAAASUVORK5CYII=' }) : undefined
    await api('send', { sessionId: group.id, text: `task-session-isolation-smoke ${label} isolation-source=${file}` + (label === 'A' ? ` related-source-seq=${contextSeq}` : ''), ...(image && { images: [image.id] }) })
    cards[label] = await until(() => Object.keys(room().projectCards ?? {}).find(id => !prior.has(id)), 'new task ' + label)
    sessions[label] = await until(() => Object.values(room().projectCards[cards[label]].taskSessions ?? {}).find(binding => binding.purpose === 'coordination')?.sessionId, 'coordination session ' + label)
    await until(() => logs().some(call => call.session === sessions[label] && call.requestKind === 'normal' && JSON.stringify(call.input).includes(facts[label])), 'actual read result ' + label)
    console.log(`Task ${label}: dedicated Session and actual read result captured.`)
  }
  assert.notEqual(sessions.A, sessions.B)
  const firstA = logs().find(call => call.session === sessions.A && call.requestKind === 'normal')
  assert.ok(firstA.images > 0, 'the blank task Session must receive the original image')
  assert.ok(JSON.stringify(firstA.input.messages).includes('保留卡片与历史，只停止本任务执行。'), 'explicitly selected original context must reach A')
  const firstB = logs().find(call => call.session === sessions.B && call.requestKind === 'normal')
  assert.ok(!JSON.stringify(firstB.input.messages).includes('related-decision-smoke'), 'B must not inherit A related history')
  findings.push({ paths: ['G01'], scope: 'Original image plus explicit prior public decision', taskId: cards.A, sourceSeq: contextSeq, initialRequest: firstA.id, images: firstA.images, unrelatedBExcluded: true })
  const binding = label => Object.values(room().projectCards[cards[label]].taskSessions).find(item => item.purpose === 'coordination')
  findings.push({ paths: ['G01'], cards, sessions, distinct: true })
  for (let phase = 1; phase <= 2; phase++) {
    const oldCheckpoint = binding('A').checkpoint?.compactionId, before = logs().length
    await api('send', { sessionId: binding('A').sessionId, text: `task-session-isolation-smoke A phase=${phase} 阶段未完\n` + 'A investigation padding. '.repeat(7500) })
    await until(() => logs().slice(before).some(call => call.requestKind === 'checkpoint'), 'summary request ' + phase)
    if (phase === 2) await api('send', { sessionId: binding('A').sessionId, text: 'task-session-isolation-smoke A phase=late-input-2 阶段未完' })
    await until(() => binding('A').checkpoint?.compactionId && binding('A').checkpoint.compactionId !== oldCheckpoint, 'trusted checkpoint ' + phase)
    await api('send', { sessionId: binding('A').sessionId, text: `task-session-isolation-smoke A phase=proof-${phase} 阶段未完` })
    const proof = await until(() => logs().slice(before).find(call => call.session === binding('A').sessionId && call.requestKind === 'normal' && JSON.stringify(call.input.messages).includes(`phase=proof-${phase}`)), 'actual next request ' + phase)
    const actual = JSON.stringify(proof.input.messages)
    assert.ok(actual.includes(facts.A)); assert.ok(actual.includes('read-1')); assert.ok(actual.includes('publish requirements')); assert.ok(!actual.includes(facts.B))
    if (phase === 2) assert.equal(proof.input.messages.filter(message => message.role === 'user' && JSON.stringify(message.content).includes('phase=late-input-2')).length, 1, 'input arriving during compression remains present once')
    const summaries = logs().slice(before).filter(call => call.requestKind === 'checkpoint')
    assert.ok(summaries.length > 0); assert.ok(summaries.every(call => !JSON.stringify(call.input.messages).includes(facts.B)))
    findings.push({ paths: phase === 1 ? ['G07'] : ['G07', 'G14'], phase, checkpoint: (({ sources, ...checkpoint }) => ({ ...checkpoint, sources: sources.map(({ id, source }) => ({ id, kind: source?.kind, taskId: source?.taskId, originalInputId: source?.originalInputId })) }))(binding('A').checkpoint), nextRequest: proof.id, sourceFactPreserved: true, summaryExcludesB: true })
    console.log(`Task A: checkpoint ${phase}, F1/source/next preserved in actual model request.`)
  }
  const beforeSwitch = binding('A').sessionId, switchBefore = logs().length
  await api('send', { sessionId: beforeSwitch, text: 'task-session-isolation-smoke A phase=finished\n' + 'Finished evidence padding. '.repeat(7500) })
  await until(() => binding('A').sessionId !== beforeSwitch && !binding('A').transition, 'same-task successor')
  await api('send', { sessionId: binding('A').sessionId, text: 'task-session-isolation-smoke A phase=successor-proof' })
  const successor = await until(() => logs().slice(switchBefore).find(call => call.session === binding('A').sessionId && call.requestKind === 'normal' && JSON.stringify(call.input.messages).includes('phase=successor-proof')), 'successor actual model request')
  assert.ok(JSON.stringify(successor.input.messages).includes(facts.A)); assert.ok(!JSON.stringify(successor.input.messages).includes(facts.B)); assert.equal(binding('B').sessionId, sessions.B)
  findings.push({ paths: ['G06', 'G10'], previous: beforeSwitch, successor: binding('A').sessionId, unchangedB: sessions.B, requestId: successor.id, factPreserved: true })
  const nativeModel = (await api('state')).models.find(item => item.ref.startsWith('local-codex-cli/'))
  assert.ok(nativeModel, 'The real Codex CLI route is required for this validation')
  const native = await api('create-bot', { name: 'NativeAssistant', model: nativeModel.ref })
  await api('update-bot', { id: native.id, instructions: 'Isolated validation: read only the isolation-source file named in the original requirement and reply with its content once. Do not plan, dispatch, publish requirements, change task stages, or use other tools. Preserve the original card.' })
  const nativeGroup = await api('create-room', { name: 'Actual CLI task sessions', members: [chief.id, native.id], admin: chief.id })
  await api('update-room', { id: nativeGroup.id, projectAssistantId: native.id, workDir: workspace })
  const nativeRoom = () => state().rooms[nativeGroup.id], nativeSessions = []
  for (const label of ['C', 'D']) {
    const file = join(workspace, `source-${label}.txt`); writeFileSync(file, `NATIVE_${label}_FACT=${randomUUID()}\n`)
    const prior = new Set(Object.keys(nativeRoom().projectCards ?? {}))
    await api('send', { sessionId: nativeGroup.id, text: `task-session-isolation-smoke ${label} isolation-source=${file} Read the file only and return its content once.` })
    const taskId = await until(() => Object.keys(nativeRoom().projectCards ?? {}).find(id => !prior.has(id)), 'native task ' + label)
    const sessionId = await until(() => Object.values(nativeRoom().projectCards[taskId].taskSessions ?? {}).find(item => item.purpose === 'coordination')?.sessionId, 'native DSH Session ' + label)
    const record = await until(() => { const record = state().localAgents?.sessions?.[sessionId]; return record?.cliSessionId && record?.context ? record : undefined }, 'actual CLI thread and context ' + label, 120_000)
    nativeSessions.push({ taskId, sessionId, threadId: record.cliSessionId, context: record.context, compactions: record.compactions ?? 0 })
    console.log(`Native CLI task ${label}: actual DSH Session-to-thread mapping captured.`)
  }
  assert.notEqual(nativeSessions[0].sessionId, nativeSessions[1].sessionId)
  assert.notEqual(nativeSessions[0].threadId, nativeSessions[1].threadId)
  findings.push({ paths: ['G01', 'G13'], mode: 'Real DSH Web task allocation to real signed-in Codex CLI', sessions: nativeSessions, distinct: true })
} catch (caught) { error = caught; console.error(caught.stack) }
finally {
  if (started) {
    for (const kind of ['web', 'mock']) if (existsSync(join(home, kind + '.pid'))) { const pid = Number(readFileSync(join(home, kind + '.pid'), 'utf8')); if (!pids.includes(pid)) pids.push(pid) }
    try {
      const { stdout } = await run('ps', ['-axo', 'pid,ppid'])
      const rows = stdout.trim().split('\n').slice(1).map(line => line.trim().split(/\s+/).map(Number))
      for (let changed = true; changed;) { changed = false; for (const [pid, parent] of rows) if (pids.includes(parent) && !pids.includes(pid)) { pids.push(pid); changed = true } }
    } catch {}
    try { await bench('stop') } catch (caught) { cleanupError = caught }
  }
  const alivePids = () => pids.filter(pid => { try { process.kill(pid, 0); return true } catch { return false } })
  const cleanupDeadline = Date.now() + 10_000
  while (alivePids().length && Date.now() < cleanupDeadline) await delay(100)
  const alive = alivePids()
  if (alive.length) cleanupError = new Error('Owned processes remain: ' + alive.join(','))
  rmSync(workspace, { recursive: true, force: true }); mkdirSync(dirname(output), { recursive: true })
  const requests = logs().filter(call => call.input && ['normal', 'checkpoint', 'handoff', 'steward'].includes(call.requestKind)).map(call => ({
    id: call.id, kind: call.requestKind, sessionId: call.session, tokens: call.tokens,
    sha256: createHash('sha256').update(JSON.stringify(call.input.messages)).digest('hex'),
    messages: call.input.messages.map(message => JSON.parse(JSON.stringify(message), (key, value) => typeof value === 'string' && value.length > 20000 ? value.slice(0, 2500) + '\n[validation padding trimmed; original digest above]\n' + value.slice(-1000) : value)),
  }))
  writeFileSync(output.replace(/\.json$/, '.requests.json'), JSON.stringify(requests, null, 2) + '\n')
  if (!cleanupError) rmSync(home, { recursive: true, force: true })
  writeFileSync(output, JSON.stringify({ mode: 'Isolated public DSH rc.5 host, scripted provider; actual request capture', passed: !error && !cleanupError, home, ports: { webPort, mockPort }, findings, cleanup: { pids, processesExited: !cleanupError, workspaceRemoved: true }, ...(error ? { error: error.message } : {}), ...(cleanupError ? { cleanupError: cleanupError.message } : {}) }, null, 2) + '\n')
}
if (error || cleanupError) process.exitCode = 1
