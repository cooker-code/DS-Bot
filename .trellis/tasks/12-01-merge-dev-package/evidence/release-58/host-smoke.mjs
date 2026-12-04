// Focused real DSH rc.5 service + isolated scripted-model verification. No daily profile.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { modelsFor } from '../../../../../ds-bot/src/client/agent-routes.js'
import { readSplitTeam } from '../../../../../ds-bot/src/host/team-storage/split.js'

const root = fileURLToPath(new URL('../../../../../', import.meta.url))
const home = root + '.dsh-test-release58', base = 'http://127.0.0.1:18658'
const login = readFileSync(home + '/web.log', 'utf8').match(/http:\/\/127\.0\.0\.1:18658\/\?token=[^\s]+/)?.[0]
assert.ok(login, 'isolated bench login announcement')
const response = await fetch(login, { redirect: 'manual' })
const cookie = response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
assert.ok(cookie)
const api = async (endpoint, payload = {}) => {
  const response = await fetch(base + '/api/bot', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ endpoint, payload }) })
  const result = await response.json()
  assert.ok(result.ok, endpoint + ': ' + result.error?.message)
  return result.value
}
const state = () => readSplitTeam(home + '/bot/state')
const until = async check => {
  const deadline = Date.now() + 45_000
  while (Date.now() < deadline) { const value = await check(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 150)) }
  throw Error('focused host flow timed out')
}
const initial = await api('state'), chief = Object.values(state().bots).find(bot => bot.name === 'Chief')
assert.ok(chief)
const model = modelsFor(initial.models).at(-1).ref
await api('update-bot', { id: chief.id, model })
const assistant = await api('create-bot', { name: 'Assistant', model })
const group = await api('create-room', { name: '发布受理验证', members: [chief.id, assistant.id], admin: chief.id, taskManagementEnabled: true })
await api('update-room', { id: group.id, projectAssistantId: assistant.id, taskManagementEnabled: true })
const room = () => state().rooms[group.id]
for (const request of ['增加任务卡默认展示设置 native-intake-reliability A', '新增另一个独立设置项 native-intake-reliability B']) {
  const before = Object.keys(room().projectCards ?? {}).length
  await api('send', { sessionId: group.id, text: request })
  await until(() => Object.values(room().projectCards ?? {}).length === before + 1 &&
    Object.values(room().projectCards).every(card => card.managementHandoff?.status === 'delivered'))
}
const cards = Object.values(room().projectCards)
const binding = (card, purpose) => Object.values(card.taskSessions).find(item => item.purpose === purpose)
assert.equal(new Set(cards.map(card => binding(card, 'reception').sessionId)).size, 2)
assert.equal(new Set(cards.map(card => binding(card, 'coordination').sessionId)).size, 2)
assert.ok(cards.every(card => binding(card, 'reception').sessionId !== room().sessions[chief.id]))
assert.equal(new Set(cards.map(card => card.title)).size, 1)
await api('send', { sessionId: group.id, text: 'why was it not accepted? native-intake-reliability' })
await until(() => room().log.some(line => line.botId === chief.id && line.text?.includes('原需求已受理，管理员专用会话已交给任务助理。')))
assert.equal(Object.keys(room().projectCards).length, 2)
const projection = await api('group-rows', { roomId: group.id, from: 1, to: room().seq })
assert.equal(projection.rows.filter(row => row.kind === 'intake-status' && row.status === 'Sent to the task assistant').length, 2)
const ordinary = await api('create-room', { name: '发布普通群验证', members: [chief.id, assistant.id], admin: chief.id, taskManagementEnabled: false })
await api('update-room', { id: ordinary.id, taskManagementEnabled: false, mode: 'admin' })
const ordinaryRoom = () => state().rooms[ordinary.id]
for (const request of ['Release ordinary message A', 'Release ordinary message B']) {
  const before = ordinaryRoom().seq ?? 0
  await api('send', { sessionId: ordinary.id, text: request })
  await until(() => (ordinaryRoom().log ?? []).some(line => line.seq > before && line.botId === chief.id && line.text))
}
assert.deepEqual(ordinaryRoom().log.filter(line => line.who === 'User').map(line => line.text), ['Release ordinary message A', 'Release ordinary message B'])
assert.equal(Object.keys(ordinaryRoom().projectCards ?? {}).length, 0)
assert.ok(ordinaryRoom().log.every(line => line.who !== 'User' || line.text.trim()))
const output = { mode: 'real DSH 0.2.2-rc.5 with isolated scripted model; no live provider', base, roomId: group.id,
  cards: Object.values(room().projectCards).map(card => ({ taskId: card.id, title: card.title,
    reception: binding(card, 'reception').sessionId, coordination: binding(card, 'coordination').sessionId,
    handoff: card.managementHandoff.status, rounds: card.rounds.length })),
  inquiryCreatedCard: false, statuses: projection.rows.filter(row => row.kind === 'intake-status'),
  ordinary: { userMessages: 2, emptyUserMessages: 0, taskCards: 0 }, browserVerified: false }
writeFileSync(new URL('./host-smoke.json', import.meta.url), JSON.stringify(output, null, 2) + '\n')
console.log(JSON.stringify(output))
