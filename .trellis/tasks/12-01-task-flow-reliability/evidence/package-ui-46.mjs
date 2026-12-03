// Real DSH web and plugin APIs with the scripted model; no lifecycle state injection.
// node dev/task-flow-reliability-smoke.mjs <isolated-name> <web-port> <evidence-dir>
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { modelsFor } from "/Users/blank/wangliang/gitcode/DS-Bot/ds-bot/src/client/agent-routes.js"
import { readSplitTeam } from "/Users/blank/wangliang/gitcode/DS-Bot/ds-bot/src/host/team-storage/split.js"

const [name, port, output] = process.argv.slice(2)
if (!/^[a-z0-9-]+$/.test(name ?? '') || !/^\d+$/.test(port ?? '') || !output) throw new Error('Provide an isolated bench name, port and evidence directory.')
const root = "/Users/blank/wangliang/gitcode/DS-Bot"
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
const initial = await api('state'), chief = Object.values(state().bots).find(bot => bot.name === 'Chief')
const model = modelsFor(initial.models).at(-1).ref
await api('update-bot', { id: chief.id, model })
const [coder, tester, assistant] = await Promise.all(['Coder', 'Tester', 'Assistant'].map(name => Object.values(state().bots).find(bot => bot.name === name) ?? api('create-bot', { name, model })))
const group = await api('create-room', { name: 'Packed reliability ' + Date.now(), members: [chief.id, coder.id, tester.id, assistant.id], admin: chief.id })
await api('update-room', { id: group.id, projectAssistantId: assistant.id })
const roles = await api('get-task-role-bindings', { roomId: group.id })
await api('set-task-role-bindings', { roomId: group.id, expectedVersion: roles.version, testingRequired: false,
  members: [{ botId: coder.id, roleIds: ['development'] }, { botId: tester.id, roleIds: ['testing'] }, { botId: assistant.id, roleIds: ['git-integration'] }] })
await api('send', { sessionId: group.id, text: 'Please produce lifecycle evidence. native-task-lifecycle-smoke clarify' })
const room = () => state().rooms[group.id]
const card = await until(() => Object.values(room().projectCards ?? {}).find(card => card.questions?.some(question => !question.answer && !question.withdrawnAt)), 'pre-publication question')
assert.equal(card.rounds.length, 0)
assert.equal(card.lifecycle.requirements, undefined)
assert.equal(card.lifecycle.issues.length, 0)

const require = createRequire(join(root, 'ds-bot', 'dev', 'harness', 'package.json'))
const { chromium } = require('playwright-core')
const profiles = () => readdirSync(tmpdir()).filter(name => name.startsWith('playwright_chromiumdev_profile-'))
const beforeProfiles = new Set(profiles())
let browserServer, browser, context, browserPid, result, primaryError
const cleanupErrors = []
try {
  browserServer = await chromium.launchServer({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true })
  browserPid = browserServer.process().pid
  browser = await chromium.connect(browserServer.wsEndpoint())
  context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US', hasTouch: true })
  const page = await context.newPage()
  await page.goto(login, { waitUntil: 'networkidle' })
  await page.getByText(group.name, { exact: true }).first().click()
  const dock = page.locator('.bt-q-dock').filter({ hasText: 'Which environment should be investigated?' })
  await dock.waitFor({ state: 'visible' })
  const draft = 'Production, read-only source inspection'
  await dock.locator('textarea').fill(draft)
  await dock.screenshot({ path: join(evidence, '01-question.png') })
  await dock.getByRole('button', { name: /Dismiss question|收起问题|关闭问题/ }).click()
  await page.locator('.bt-q-dock button').filter({ hasText: /questions need your answer|个问题/ }).click()
  await dock.locator('textarea').waitFor()
  assert.equal(await dock.locator('textarea').inputValue(), draft)
  await dock.locator('button[type=submit]').click()
  const completed = await until(() => room().projectCards[card.id]?.lifecycle?.stages?.overall?.state === 'completed' && room().projectCards[card.id], 'answer adoption and execution')
  assert.equal(completed.rounds.length, 1)
  assert.deepEqual(completed.lifecycle.requirements.questionIds, [card.questions[0].id])
  assert.equal(completed.lifecycle.issues.length, 0)
  await page.locator('.bt-task-name').filter({ hasText: card.title }).first().click()
  const detail = page.locator('.bt-project-detail')
  const help = detail.getByRole('button', { name: /About task handoffs|作业交接类型说明/ })
  await help.waitFor({ state: 'visible' })
  const tooltip = page.getByRole('tooltip').filter({ hasText: /Execution supplement|执行补充/ })
  await help.focus()
  if (!await tooltip.isVisible()) await help.press('Enter')
  await tooltip.waitFor({ state: 'visible' })
  for (const type of ['Execution supplement', 'Silent note', 'User question', 'User answer']) assert.ok((await tooltip.innerText()).includes(type))
  await page.screenshot({ path: join(evidence, '02-handoff-help.png') })
  await page.keyboard.press('Escape')
  await tooltip.waitFor({ state: 'hidden' })
  assert.equal(await detail.isVisible(), true)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'View conversation details', exact: true }).click()
  const mobileRow = page.locator('.bt-task-name').filter({ hasText: card.title }).first()
  await Promise.race([detail.waitFor({ state: 'visible' }), mobileRow.waitFor({ state: 'visible' })])
  if (!await detail.isVisible()) await mobileRow.click()
  await help.tap()
  await tooltip.waitFor({ state: 'visible' })
  const bounds = await tooltip.boundingBox()
  assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 390)
  await page.screenshot({ path: join(evidence, '03-mobile-help.png') })
  await page.keyboard.press('Escape')
  const darkPage = await context.newPage()
  await darkPage.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
  await darkPage.goto(login, { waitUntil: 'networkidle' })
  await darkPage.getByText(group.name, { exact: true }).first().click()
  await darkPage.locator('.bt-task-name').filter({ hasText: card.title }).first().click()
  await darkPage.locator('.bt-project-detail').screenshot({ path: join(evidence, '04-dark.png') })
  const full = await api('project-task-detail', { roomId: group.id, taskId: card.id })
  const history = await api('project-task-detail', { roomId: group.id, taskId: card.id, interactionsOnly: true })
  for (const type of ['Dispatch', 'User question', 'User answer', 'Result return']) assert.ok(history.messages.some(message => message.handoffType === type), type)
  const logs = readFileSync(join(taskHome, 'mock.jsonl'), 'utf8').trim().split('\n').map(line => JSON.parse(line))
  const schema = logs.findLast(record => record.taskContract)?.taskContract
  assert.ok(schema, 'The native provider must receive a recorded task schema')
  for (const field of ['completed', 'remaining', 'checking', 'passedCheck', 'cleanupEvidence', 'questionOperation', 'questionRequestId', 'questionIds', 'issueResolutions']) assert.ok(schema.properties[field], field)
  writeFileSync(join(evidence, 'native-task-schema.json'), JSON.stringify(schema, null, 2))
  result = { result: 'passed', mode: 'scripted model through real DSH 0.2.2-rc.5 and public plugin APIs', roomId: group.id, taskId: card.id,
    roundCount: completed.rounds.length, issueCount: completed.lifecycle.issues.length, timing: full.timing,
    draftPreserved: true, helpKeyboard: true, helpMobile: true, historyAvailable: Boolean(history), screenshots: 4 }
} catch (error) { primaryError = error } finally {
  try { await context?.close() } catch (error) { cleanupErrors.push(error) } finally {
    try { await browser?.close() } catch (error) { cleanupErrors.push(error) } finally {
      try { await browserServer?.close() } catch (error) { cleanupErrors.push(error) }
    }
  }
}
const leftoverProfiles = profiles().filter(name => !beforeProfiles.has(name))
let browserExited = true
if (browserPid) try { process.kill(browserPid, 0); browserExited = false } catch (error) { if (error.code !== 'ESRCH') throw error }
const cleanup = { browserPid, browserExited, temporaryProfilesRemoved: leftoverProfiles.length === 0, leftoverProfiles, errors: cleanupErrors.map(error => error.message) }
writeFileSync(join(evidence, 'ui-cleanup.json'), JSON.stringify(cleanup, null, 2))
try { assert.equal(browserExited, true); assert.deepEqual(leftoverProfiles, []) } catch (error) { cleanupErrors.push(error) }
if (primaryError || cleanupErrors.length) throw new AggregateError([primaryError, ...cleanupErrors].filter(Boolean), 'UI verification or cleanup failed')
result.cleanup = cleanup
writeFileSync(join(evidence, 'ui-result.json'), JSON.stringify(result, null, 2))
console.log(JSON.stringify(result))
