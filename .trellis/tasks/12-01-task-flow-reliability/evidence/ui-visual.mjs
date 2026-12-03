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

const group = Object.values(state().rooms).find(room => room.name === 'Measured lifecycle na')
const card = Object.values(group.projectCards)[0]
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
  await page.locator('.bt-task-name').filter({ hasText: card.title }).first().click()
  const detail = page.locator('.bt-project-detail')
  const elapsed = detail.locator('.bt-task-execution-status > small')
  assert.equal(await elapsed.evaluate(element => getComputedStyle(element).display), 'block')
  const help = detail.getByRole('button', { name: 'About task handoffs' })
  await help.click()
  await page.getByRole('tooltip').waitFor({ state: 'visible' })
  await page.screenshot({ path: join(evidence, '02-handoff-help.png') })
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'View conversation details', exact: true }).click()
  const mobileRow = page.locator('.bt-task-name').filter({ hasText: card.title }).first()
  await Promise.race([detail.waitFor({ state: 'visible' }), mobileRow.waitFor({ state: 'visible' })])
  if (!await detail.isVisible()) await mobileRow.click()
  await help.tap()
  await page.getByRole('tooltip').waitFor({ state: 'visible' })
  await page.screenshot({ path: join(evidence, '03-mobile-help.png') })
  await page.keyboard.press('Escape')
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
  await detail.screenshot({ path: join(evidence, '04-dark.png') })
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
const result = { result: primaryError ? 'failed' : 'passed', elapsedOnSeparateLine: !primaryError, themeAndMobile: !primaryError, cleanup: { browserPid: pid, browserExited: exited, leftoverProfiles: leftovers } }
writeFileSync(join(evidence, 'ui-visual-result.json'), JSON.stringify(result, null, 2))
if (primaryError || cleanupErrors.length || !exited || leftovers.length) throw new AggregateError([primaryError, ...cleanupErrors].filter(Boolean), 'Visual verification or cleanup failed')
console.log(JSON.stringify(result))
