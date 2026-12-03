// Real DSH web and plugin APIs with the scripted model; no lifecycle state injection.
// node dev/task-flow-reliability-smoke.mjs <isolated-name> <web-port> <evidence-dir>
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { modelsFor } from '/Users/blank/wangliang/gitcode/DS-Bot/ds-bot/src/client/agent-routes.js'
import { readSplitTeam } from '/Users/blank/wangliang/gitcode/DS-Bot/ds-bot/src/host/team-storage/split.js'

const [name, port, output] = process.argv.slice(2)
if (!/^[a-z0-9-]+$/.test(name ?? '') || !/^\d+$/.test(port ?? '') || !output) throw new Error('Provide an isolated bench name, port and evidence directory.')
const root = '/Users/blank/wangliang/gitcode/DS-Bot'
const taskHome = join(root, '.dsh-test-' + name), evidence = resolve(output)
mkdirSync(evidence, { recursive: true })
const log = readFileSync(join(taskHome, 'web.log'), 'utf8')
const login = log.match(new RegExp('http://127\\.0\\.0\\.1:' + port + '/\\?token=[^\\s]+'))?.[0]
if (!login) throw new Error('The isolated bench has no login announcement.')
const response = await fetch(login, { redirect: 'manual' })
const cookie = response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
async function api(endpoint, payload = {}) {
  const response = await fetch('http://127.0.0.1:' + port + '/api/bot', { method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify({ endpoint, payload }) })
  const result = await response.json()
  if (!result.ok) throw new Error(endpoint + ': ' + result.error?.message)
  return result.value
}
const state = () => readSplitTeam(join(taskHome, 'bot', 'state'))
async function until(check, label) {
  const deadline = Date.now() + 90_000
  while (Date.now() < deadline) { const value = await check(); if (value) return value; await new Promise(resolve => setTimeout(resolve, 100)) }
  throw new Error('Timed out waiting for ' + label)
}

const source = Object.values(state().rooms).find(room => room.name === 'Measured lifecycle clarify')
const group = await api('create-room', { name: 'Extra UI ' + Date.now(), members: source.members, admin: source.admin })
await api('update-room', { id: group.id, projectAssistantId: source.projectAssistantId })
const bindings = await api('get-task-role-bindings', { roomId: group.id })
const member = name => source.members.find(id => state().bots[id].name === name)
await api('set-task-role-bindings', { roomId: group.id, expectedVersion: bindings.version, testingRequired: false, members: [
  { botId: member('Coder'), roleIds: ['development'] }, { botId: member('Tester'), roleIds: ['testing'] }, { botId: member('Assistant'), roleIds: ['git-integration'] },
] })
const oldIds = new Set(Object.keys(group.projectCards ?? {}))
await api('send', { sessionId: group.id, text: 'Please produce lifecycle evidence. native-task-lifecycle-smoke clarify additional-A' })
const room = () => state().rooms[group.id]
const first = await until(() => Object.values(room().projectCards ?? {}).find(card => !oldIds.has(card.id) && card.questions?.some(question => !question.answer)), 'first additional question')
const require = createRequire(join(root, 'ds-bot', 'dev', 'harness', 'package.json'))
const { chromium } = require('playwright-core')
const profiles = () => readdirSync(tmpdir()).filter(name => name.startsWith('playwright_chromiumdev_profile-'))
const originalProfiles = new Set(profiles())
let server, browser, context, pid, primaryError
const cleanupErrors = []
try {
  server = await chromium.launchServer({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true })
  pid = server.process().pid; browser = await chromium.connect(server.wsEndpoint())
  context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US', hasTouch: true })
  const page = await context.newPage(); await page.goto(login, { waitUntil: 'networkidle' })
  await page.getByText(group.name, { exact: true }).first().click()
  await page.setViewportSize({ width: 390, height: 844 })
  const dock = page.locator('.bt-q-dock').filter({ hasText: 'Which environment should be investigated?' })
  await dock.locator('textarea').fill('Production, preserve the first draft')
  await dock.getByRole('button', { name: /Dismiss question|收起问题|关闭问题/ }).click()
  const known = new Set(Object.keys(room().projectCards))
  await api('send', { sessionId: group.id, text: 'Please produce lifecycle evidence. native-task-lifecycle-smoke clarify additional-B' })
  const second = await until(() => Object.values(room().projectCards ?? {}).find(card => !known.has(card.id) && card.questions?.some(question => !question.answer)), 'new question while hidden')
  await dock.locator('textarea').waitFor({ state: 'visible' })
  assert.equal(await dock.locator('textarea').inputValue(), 'Production, preserve the first draft')
  await page.screenshot({ path: join(evidence, '05-new-question-mobile.png') })
  const rejectAnswer = async route => {
    const body = route.request().postDataJSON()
    if (body?.endpoint === 'answer-project-question') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: false, error: { message: 'Controlled answer save rejection', code: 'bot/invalid' } }) })
    return route.continue()
  }
  await page.route('**/api/bot', rejectAnswer)
  await dock.locator('button[type=submit]').click()
  await dock.getByRole('alert').filter({ hasText: 'Controlled answer save rejection' }).waitFor({ state: 'visible' })
  assert.equal(Boolean(room().projectCards[first.id].questions[0].answer), false)
  await page.screenshot({ path: join(evidence, '06-save-rejection.png') })
  await page.unroute('**/api/bot', rejectAnswer)
  await dock.locator('button[type=submit]').click()
  await until(() => room().projectCards[first.id].lifecycle.stages.overall.state === 'completed', 'first additional completion')
  await dock.locator('textarea').fill('Production, second question answer')
  await dock.locator('button[type=submit]').focus()
  await page.keyboard.press('Enter')
  await until(() => room().projectCards[second.id].lifecycle.stages.overall.state === 'completed', 'keyboard answer completion')
} catch (error) { primaryError = error } finally {
  try { await context?.close() } catch (error) { cleanupErrors.push(error) } finally {
    try { await browser?.close() } catch (error) { cleanupErrors.push(error) } finally {
      try { await server?.close() } catch (error) { cleanupErrors.push(error) }
    }
  }
}
let exited = true
if (pid) try { process.kill(pid, 0); exited = false } catch (error) { if (error.code !== 'ESRCH') cleanupErrors.push(error) }
const leftovers = profiles().filter(name => !originalProfiles.has(name))
const result = { result: primaryError ? 'failed' : 'passed', newQuestionReopens: !primaryError, previousDraftPreserved: !primaryError, saveFailureVisible: !primaryError, keyboardSubmit: !primaryError, narrowScreen: 390, cleanup: { browserPid: pid, browserExited: exited, leftoverProfiles: leftovers } }
writeFileSync(join(evidence, 'ui-extra-result.json'), JSON.stringify(result, null, 2))
if (primaryError || cleanupErrors.length || !exited || leftovers.length) throw new AggregateError([primaryError, ...cleanupErrors].filter(Boolean), 'Extra UI verification or cleanup failed')
console.log(JSON.stringify(result))
