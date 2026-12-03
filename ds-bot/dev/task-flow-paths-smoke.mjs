// Compare the same scripted model and public API paths against isolated versions.
// node dev/task-flow-paths-smoke.mjs <bench-root> <name> <port> <output.json>
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { modelsFor } from '../src/client/agent-routes.js'
import { readSplitTeam } from '../src/host/team-storage/split.js'

const [root, name, port, output] = process.argv.slice(2)
if (!root || !/^[a-z0-9-]+$/.test(name ?? '') || !/^\d+$/.test(port ?? '') || !output) throw new Error('Provide bench root, name, port and output.')
const home = join(root, '.dsh-test-' + name)
const login = readFileSync(join(home, 'web.log'), 'utf8').match(new RegExp('http://127\\.0\\.0\\.1:' + port + '/\\?token=[^\\s]+'))?.[0]
const response = await fetch(login, { redirect: 'manual' })
const cookie = response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
async function api(endpoint, payload = {}) {
  const response = await fetch('http://127.0.0.1:' + port + '/api/bot', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ endpoint, payload }) })
  const result = await response.json()
  if (!result.ok) throw new Error(endpoint + ': ' + result.error?.message)
  return result.value
}
const state = () => readSplitTeam(join(home, 'bot', 'state'))
const logs = () => readFileSync(join(home, 'mock.jsonl'), 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse)
async function until(check, label) {
  const deadline = Date.now() + 90_000
  while (Date.now() < deadline) { const result = check(); if (result) return result; await new Promise(resolve => setTimeout(resolve, 100)) }
  throw new Error('Timed out: ' + label)
}
const initial = await api('state'), model = modelsFor(initial.models).at(-1).ref
const members = {}
for (const name of ['Chief', 'Coder', 'Tester', 'Assistant']) {
  const bot = Object.values(state().bots).find(bot => bot.name === name) ?? await api('create-bot', { name, model })
  await api('update-bot', { id: bot.id, model })
  members[name] = bot
}
const measurements = []
for (const mode of ['na', 'clarify', 'block']) {
  const group = await api('create-room', { name: 'Measured lifecycle ' + mode, members: Object.values(members).map(bot => bot.id), admin: members.Chief.id })
  await api('update-room', { id: group.id, projectAssistantId: members.Assistant.id })
  const bindings = await api('get-task-role-bindings', { roomId: group.id })
  await api('set-task-role-bindings', { roomId: group.id, expectedVersion: bindings.version, testingRequired: false, members: [
    { botId: members.Coder.id, roleIds: ['development'] }, { botId: members.Tester.id, roleIds: ['testing'] }, { botId: members.Assistant.id, roleIds: ['git-integration'] },
  ] })
  const before = logs().length, started = Date.now()
  await api('send', { sessionId: group.id, text: 'Please produce lifecycle evidence. native-task-lifecycle-smoke ' + mode })
  const room = () => state().rooms[group.id]
  const card = await until(() => Object.values(room().projectCards ?? {})[0], 'original task ' + mode)
  const current = () => room().projectCards[card.id]
  let userWaitMs = 0, beforeAnswerRounds
  if (mode === 'clarify') {
    const pending = await until(() => current().questions?.find(question => !question.answer && !question.withdrawnAt), 'pre-publication question')
    beforeAnswerRounds = current().rounds.length
    assert.equal(beforeAnswerRounds, 0)
    const answerStarted = Date.now()
    await api('answer-project-question', { roomId: group.id, taskId: card.id, questionId: pending.id, answer: { custom: 'Production, read-only inspection' } })
    userWaitMs = Date.now() - answerStarted
  }
  await until(() => mode === 'block' ? current().rounds[0]?.planNode?.block : current().lifecycle?.stages?.overall?.state === 'completed', mode + ' saved outcome')
  // Allow the scripted 600ms callbacks and their durable return queues to drain.
  await new Promise(resolve => setTimeout(resolve, 2500))
  const saved = current(), detail = await api('project-task-detail', { roomId: group.id, taskId: card.id })
  const calls = logs().slice(before)
  const taskCalls = calls.flatMap(call => call.out ?? []).filter(block => block.type === 'tool_use' && block.name === 'project_task' && block.input.taskId === card.id)
  assert.equal(taskCalls.filter(call => call.input.action === 'submit_requirements').length, 1, 'Publish the measured contract exactly once')
  const history = await api('project-task-detail', { roomId: group.id, taskId: card.id, interactionsOnly: true })
  const types = {}
  for (const message of history.messages ?? []) types[message.handoffType ?? 'untyped'] = (types[message.handoffType ?? 'untyped'] ?? 0) + 1
  const timing = detail.timing ?? { receivedAt: Math.min(...(saved.intakes ?? []).map(id => room().projectInbox?.find(intake => intake.id === id)?.receivedAt).filter(Number.isFinite)), firstStartedAt: Math.min(...saved.rounds.map(round => round.startedAt).filter(Number.isFinite)) }
  measurements.push({ mode, elapsedMs: Date.now() - started, userAnswerSaveMs: userWaitMs, timing,
    roundCount: saved.rounds.length, beforeAnswerRounds, issueCount: saved.lifecycle.issues.length,
    requirementsPublications: taskCalls.filter(call => call.input.action === 'submit_requirements').length,
    managementReads: taskCalls.filter(call => ['read', 'roles', 'context'].includes(call.input.action)).length,
    modelRequests: calls.length, interactionTypes: types,
    formalResults: Object.values(saved.lifecycle.formalResults ?? {}).map(result => ({ state: result.state, deliveries: Object.keys(result.coordinationDeliveries ?? {}).length })),
    supplementalConsumption: 'unknown; no historical consumption evidence' })
  assert.equal(saved.rounds.length, 1)
}
const result = { mode: 'scripted model, fixed route, 600ms request delay; elapsed includes setup callbacks and a 2500ms drain, excludes manual think time', measurements }
writeFileSync(output, JSON.stringify(result, null, 2))
console.log(JSON.stringify(result))
