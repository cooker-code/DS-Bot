// Run against an isolated rc.5 bench:
//   node dev/task-lifecycle-smoke.mjs <name> <web-port> [test|na]
// The scenario starts with a real group message and lets the scripted model use
// project_task.  It does not write lifecycle state through an operator endpoint.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { modelsFor } from '../src/client/agent-routes.js'
import { readSplitTeam } from '../src/host/team-storage/split.js'

const [name, port, mode = 'test'] = process.argv.slice(2)
if (!/^[a-z0-9-]+$/.test(name ?? '') || !/^\d+$/.test(port ?? '') || !['test', 'na'].includes(mode))
  throw new Error('Usage: task-lifecycle-smoke.mjs <isolated-name> <web-port> [test|na]')
const home = join(dirname(dirname(dirname(fileURLToPath(import.meta.url)))), '.dsh-test-' + name)
const base = 'http://127.0.0.1:' + port
const login = readFileSync(join(home, 'web.log'), 'utf8').match(new RegExp(`http://127\\.0\\.0\\.1:${port}/\\?token=[^\\s]+`))?.[0]
if (!login) throw new Error('No login announcement for the isolated bench.')
const loginResponse = await fetch(login, { redirect: 'manual' })
const cookie = loginResponse.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
if (!cookie) throw new Error('The isolated bench did not issue a session.')
async function api(endpoint, payload = {}) {
  const response = await fetch(base + '/api/bot', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ endpoint, payload }) })
  const result = await response.json()
  if (!result.ok) throw new Error(endpoint + ': ' + result.error?.message)
  return result.value
}
const state = () => readSplitTeam(join(home, 'bot', 'state'))
async function until(check, label) {
  const deadline = Date.now() + 90_000
  while (Date.now() < deadline) { const value = check(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 250)) }
  throw new Error('Timed out waiting for ' + label)
}

const initial = await api('state')
const chief = Object.values(state().bots).find(bot => bot.name === 'Chief')
const model = modelsFor(initial.models).at(-1).ref
await api('update-bot', { id: chief.id, model })
const [coder, tester, assistant] = await Promise.all(['Coder', 'Tester', 'Assistant'].map(name => api('create-bot', { name, model })))
const group = await api('create-room', { name: 'Lifecycle ' + mode + ' smoke', members: [chief.id, coder.id, tester.id, assistant.id], admin: chief.id })
await api('update-room', { id: group.id, projectAssistantId: assistant.id })
const bindings = await api('get-task-role-bindings', { roomId: group.id })
await api('set-task-role-bindings', { roomId: group.id, expectedVersion: bindings.version, roles: {
  reception: { enabled: true, members: [chief.id] }, coordination: { enabled: true, members: [assistant.id] },
  development: { enabled: true, members: [coder.id] }, testing: { enabled: true, members: [tester.id] },
  'git-integration': { enabled: true, members: [assistant.id] },
}, testingRequired: false })
await api('send', { sessionId: group.id, text: 'Please produce the lifecycle evidence document. native-task-lifecycle-smoke ' + mode })
const room = () => state().rooms[group.id]
const card = await until(() => Object.values(room().projectCards ?? {}).find(item => item.lifecycle?.requirements?.version === 2), 'requirements v2 publication')
const final = await until(() => {
  const current = room().projectCards[card.id]
  return current?.lifecycle?.stages?.overall?.state === 'completed' && current
}, 'all lifecycle stages')
const detail = await api('project-task-detail', { roomId: group.id, taskId: card.id })
assert.equal(detail.stages.requirements.state, 'completed')
assert.equal(detail.stages.development.state, 'completed')
assert.equal(detail.stages.integration.state, 'not_applicable')
assert.equal(detail.stages.overall.state, 'completed')
if (mode === 'test') {
  assert.equal(detail.stages.testing.state, 'completed')
  assert.equal(detail.todos.length, 2)
  assert.equal(detail.todos[1].ownerId, tester.id)
  assert.equal(detail.todos[1].status, 'completed')
} else {
  assert.equal(detail.stages.testing.state, 'not_applicable')
  assert.match(detail.stages.testing.reason, /N\/A fixture/)
  assert.equal(detail.todos.length, 1)
}
assert.equal(final.lifecycle.terminal, undefined)
console.log(JSON.stringify({ result: 'passed', mode, roomId: group.id, taskId: card.id,
  stages: detail.stages, todos: detail.todos.map(({ itemId, ownerId, status, round }) => ({ itemId, ownerId, status, round })) }))
