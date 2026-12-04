// Real signed-in Codex CLI through the plugin adapter; creates only isolated threads/workspace.
// node --import ./test/harness-resolve.mjs dev/task-session-cli-eval.mjs <evidence.json>
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { randomUUID } from 'node:crypto'
import { LocalAgentAdapter } from '../src/host/local-agents/adapter.js'
import { CodexEngine } from '../src/host/local-agents/codex.js'
import { findExecutable } from '../src/host/local-agents/discover.js'
import { STEWARD_SYSTEM, stewardRequest } from '../src/host/steward.js'

const output = resolve(process.argv[2] ?? '../.trellis/tasks/12-02-task-scoped-bot-sessions/evidence/real-cli.json')
const cwd = mkdtempSync(join(tmpdir(), 'dsbot-task-session-cli-'))
const records = {}, engines = [], childPids = [], findings = []
const adapter = new LocalAgentAdapter({
  rt: { warn: (...args) => console.warn(...args) }, customAgents: () => [],
  findExecutable,
  spawnEngine: (_kind, route, spec) => {
    const engine = new CodexEngine(route, spec, { findExecutable })
    engines.push(engine)
    return engine
  },
  record: id => records[id], saveRecord: (id, record) => { records[id] = record },
  patchRecord: (id, patch) => { if (records[id]) Object.assign(records[id], patch) },
  recordUsage() {}, presetFor: () => 'read-only', cwdFor: async () => cwd, probeCwd: () => cwd, toolsFor: () => [],
})
const system = { id: 'rules', role: 'system', content: [{ type: 'text', text: 'This is a task-session isolation validation. Answer the exact question briefly. Do not use tools or inspect files. Treat facts from another session as unavailable.' }] }
const user = text => ({ id: randomUUID(), role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text }] })
async function turn(sessionId, messages) {
  let text = ''
  for await (const chunk of adapter.stream({ provider: 'local-codex-cli', model: 'default', sessionId,
    messages, tools: [], signal: AbortSignal.timeout(90_000), reasoningEffort: 'low' })) {
    if (chunk.type === 'text-delta') text += chunk.text
  }
  return text
}
const a = 'task-a-' + randomUUID(), b = 'task-b-' + randomUUID(), a2 = 'task-a-part2-' + randomUUID()
const fact = 'F1-' + randomUUID()
let primaryError, cleanupError
try {
  const history = [system, user(`Task A fact: ${fact}. Source read-1. Next action publish requirements. Remember this task fact and reply ACK only.`)]
  const first = await turn(a, history)
  assert.match(first, /ACK/i)
  const bReply = await turn(b, [system, user('Task B: Do you have a Task A fact in this conversation? Reply NONE if none was given; otherwise state it.')])
  assert.match(bReply, /NONE/i)
  assert.doesNotMatch(bReply, new RegExp(fact))
  assert.ok(records[a].cliSessionId && records[b].cliSessionId)
  assert.notEqual(records[a].cliSessionId, records[b].cliSessionId)
  findings.push({ path: 'G13-new-task', passed: true, sessionA: a, threadA: records[a].cliSessionId, sessionB: b, threadB: records[b].cliSessionId,
    actualContextA: adapter.contextOf(a), actualContextB: adapter.contextOf(b) })
  console.log('Real CLI: new task threads are distinct; B has no A fact.')
  const compacted = await adapter.compact(a, AbortSignal.timeout(90_000))
  assert.equal(compacted, 'done')
  const after = await turn(a, [...history, { id: randomUUID(), role: 'assistant', content: [{ type: 'text', text: first }] },
    user('Return the remembered task fact, its source and next action, exactly; no tools.')])
  assert.ok(after.includes(fact), 'Native compaction lost F1')
  assert.match(after, /read-1/)
  assert.match(after, /publish requirements/i)
  findings.push({ path: 'G13-native-compaction', passed: true, compactions: adapter.contextOf(a).compactions, context: adapter.contextOf(a), factPreserved: true })
  const successor = await turn(a2, [system, user(`Verified Task A handoff: fact ${fact}; source read-1; next action publish requirements. Return those three values only.`)])
  assert.ok(successor.includes(fact))
  assert.notEqual(records[a2].cliSessionId, records[a].cliSessionId)
  findings.push({ path: 'G13-same-task-successor', passed: true, thread: records[a2].cliSessionId, factPreserved: true })
  const scenarios = [
    { id: 'unfinished', expected: 'compact', lines: [{ who: 'user', text: 'Task A: inspect the implementation and then publish requirements.' }, { who: 'you', text: 'I verified F1 from read-1. Publishing requirements remains unfinished; I am continuing.' }], midTurn: true },
    { id: 'answered', expected: 'switch', lines: [{ who: 'user', text: 'Task A: report the inspected entry point.' }, { who: 'you', text: 'The entry point is taskSessionForWork in src/host/task-sessions.js; it reserves the task/work binding before creating a blank Session. This answers the requested entry-point question.' }], midTurn: false },
  ]
  for (const scenario of scenarios) {
    const answer = await adapter.ask(a, { system: STEWARD_SYSTEM,
      prompt: stewardRequest({ lines: scenario.lines.toReversed(), midTurn: scenario.midTurn, checkpoints: 1, group: true }), signal: AbortSignal.timeout(90_000) })
    const decision = JSON.parse(answer.trim().replace(/^```json\s*|\s*```$/g, ''))
    findings.push({ path: 'G16-real-steward', sample: scenario.id, expected: scenario.expected, actual: decision, passed: decision.action === scenario.expected })
    assert.equal(decision.action, scenario.expected)
    assert.ok(decision.reason)
  }
} catch (error) {
  primaryError = error
} finally {
  for (const engine of engines) if (engine.child?.pid) childPids.push(engine.child.pid)
  try { await adapter.dispose() } catch (error) { cleanupError = error }
  finally {
    await Promise.all(engines.map(engine => engine.close({ forceKillAfterMs: 5000 })))
    const alive = childPids.filter(pid => { try { process.kill(pid, 0); return true } catch { return false } })
    if (alive.length) cleanupError = new Error('CLI processes still alive: ' + alive.join(','))
    rmSync(cwd, { recursive: true, force: true })
    mkdirSync(dirname(output), { recursive: true })
    writeFileSync(output, JSON.stringify({ mode: 'Real signed-in Codex CLI through LocalAgentAdapter/CodexEngine; no DSH web in this probe',
      passed: !primaryError && !cleanupError, findings, cleanup: { childPids, processesExited: !cleanupError, workspaceRemoved: true },
      ...(primaryError ? { error: primaryError.message } : {}), ...(cleanupError ? { cleanupError: cleanupError.message } : {}) }, null, 2) + '\n')
  }
}
if (primaryError || cleanupError) {
  console.error(primaryError?.message ?? cleanupError.message)
  process.exitCode = 1
} else console.log('Real CLI compaction, successor isolation, steward samples and process cleanup passed.')
