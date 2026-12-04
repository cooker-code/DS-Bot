import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { readSplitTeam } from '../../../../ds-bot/src/host/team-storage/split.js'

const root = fileURLToPath(new URL('../../../../', import.meta.url))
const out = root + '.trellis/tasks/11-30-role-definitions-settings/evidence/'
const home = root + '.dsh-test-role-settings/'
const { roleId, roomId } = JSON.parse(readFileSync(out + 'custom-role-ui.json', 'utf8'))
const login = readFileSync(home + 'web.log', 'utf8').match(/http:\/\/127\.0\.0\.1:3196\/\?token=[^\s]+/)?.[0]
assert.ok(login, 'The owned isolated host must announce a login')
const response = await fetch(login, { redirect: 'manual' })
const cookie = response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
assert.ok(cookie)
async function api(endpoint, payload = {}) {
  const response = await fetch('http://127.0.0.1:3196/api/bot', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ endpoint, payload }) })
  const result = await response.json()
  assert.equal(result.ok, true, endpoint)
  return result.value
}
const catalog = await api('task-role-catalog')
const group = await api('get-task-role-bindings', { roomId })
const role = catalog.roles.find(item => item.id === roleId)
const prompts = catalog.prompts.filter(item => item.roleId === roleId)
const bindings = catalog.apiBindings.filter(item => item.roleId === roleId)
const snapshot = { role, prompts, bindings, members: group.roles[roleId].members }
const sql = readSplitTeam(home + 'bot/state')
assert.deepEqual(sql.roleDefinitions[roleId], role, 'Role definition and tools must be stored in the SQLite catalog')
assert.deepEqual(sql.rolePromptVersions.filter(item => item.roleId === roleId), prompts)
assert.deepEqual(sql.roleApiBindings.filter(item => item.roleId === roleId), bindings)
assert.deepEqual(sql.rooms[roomId].memberRoles.filter(item => item.roleId === roleId).map(item => item.botId), snapshot.members)
assert.equal(role.source, 'user')
assert.equal(role.protocol, 'testing')
assert.ok(role.tools.includes('list_bots'))
assert.match(role.description, /\*\*维护边界\*\*/)
assert.deepEqual(prompts.map(item => item.version), [1, 2])
assert.deepEqual(bindings.map(item => item.version), [1, 2])
assert.ok(bindings.at(-1).actions.includes('record_merge'))
if (process.argv[2] === 'capture') writeFileSync(out + 'custom-role-before-restart.json', JSON.stringify(snapshot, null, 2))
else {
  assert.deepEqual(snapshot, JSON.parse(readFileSync(out + 'custom-role-before-restart.json', 'utf8')), 'Restart must retain the complete role catalog and group assignment')
  const result = { result: 'passed', roleId, name: role.name, definitionVersion: role.version, source: role.source, description: role.description, tools: role.tools, promptVersions: prompts.map(item => item.version), protocolVersions: bindings.map(item => item.version), activeProtocol: role.protocol, actions: bindings.at(-1).actions, stages: bindings.at(-1).stages, members: snapshot.members }
  writeFileSync(out + 'custom-role-restart.json', JSON.stringify(result, null, 2))
}
console.log(JSON.stringify({ result: 'passed', phase: process.argv[2] ?? 'verify', roleId }))
