import { appendFileSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(new URL('../../../ds-bot/dev/harness/package.json', import.meta.url))
const { chromium } = require('playwright-core')
const roomId = 'session-fc731c23-0b8c-4c86-b2ae-e73482d67707'
const evidenceDir = '.trellis/tasks/11-30-task-lifecycle-role-plugins/evidence'
const output = resolve(`${evidenceDir}/release-role-ui.log`)
const screenshot = resolve(`${evidenceDir}/release-role-ui-missing-assistant.png`)
const stamp = message => appendFileSync(output, `[${new Date().toISOString()}] ${message}\n`)
const fail = message => { throw new Error(message) }
const profiles = () => readdirSync(tmpdir()).filter(name => name.startsWith('playwright_chromiumdev_profile-')).sort()
const url = readFileSync('.dsh-test-lifecycle-release-final/web.log', 'utf8').match(/https?:\/\/\S+/)?.[0]
if (!url) fail('Missing release bench URL.')

let browser; let context; let removeFixture
const beforeProfiles = profiles()
try {
  browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true })
  context = await browser.newContext()
  const page = await context.newPage()
  const api = async (endpoint, payload) => page.evaluate(async ({ endpoint, payload }) => {
    const response = await fetch('api/bot', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint, payload }) })
    const result = await response.json()
    if (!result.ok) throw new Error(`${endpoint}: ${result.error?.message ?? 'request failed'}`)
    return result.value
  }, { endpoint, payload })

  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 })
  const bindings = await api('get-task-role-bindings', { roomId })
  if (!bindings.adminBotId || !bindings.coordinatorBotId || bindings.adminBotId === bindings.coordinatorBotId) fail('Fixture needs distinct existing administrator and task assistant.')
  const fixtureName = `Release UI no assistant evidence ${Date.now()}`
  const fixture = await api('create-room', { members: [bindings.adminBotId, bindings.coordinatorBotId], admin: bindings.adminBotId, name: fixtureName })
  removeFixture = async () => api('delete-room', { id: fixture.id })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: fixtureName }).click()
  await page.getByRole('button', { name: /群设置|Group settings/ }).click()
  const hint = page.getByText(/需要任务助理|Task assistant required/)
  await hint.waitFor({ state: 'visible' })
  const note = hint.locator('xpath=..')
  const noteText = await note.innerText()
  if (!noteText.includes('管理员接收 v1 需求并对外沟通结果，不负责规划或协调任务工作。')) fail('Visible hint does not explain that the administrator cannot coordinate task work.')
  await note.screenshot({ path: screenshot })
  stamp(`PASS b326e05ea: visible missing-assistant setting note captured; fixture=${fixture.id}.`)
} catch (error) {
  stamp(`FAIL b326e05ea missing-assistant capture: ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
} finally {
  try { if (removeFixture) await removeFixture() } catch (error) { stamp(`FIXTURE CLEANUP FAIL b326e05ea missing-assistant capture: ${error instanceof Error ? error.message : String(error)}`); process.exitCode = 1 }
  try { if (context) await context.close() } finally { if (browser) await browser.close() }
  const leaked = profiles().filter(name => !beforeProfiles.includes(name))
  if (leaked.length) { stamp(`CLEANUP FAIL b326e05ea missing-assistant capture: newTemporaryProfiles=${leaked.length}.`); process.exitCode = 1 }
  else stamp('CLEANUP PASS b326e05ea missing-assistant capture: fixture removed; browser context and browser closed; no new Chrome temporary profile remains.')
}
