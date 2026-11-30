// Inspect the rendered lifecycle panel for the real isolated smoke card.
// Usage: node dev/task-lifecycle-ui-smoke.mjs <name> <web-port> <task-id> <evidence.png>
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const [name, port, taskId, screenshot] = process.argv.slice(2)
if (!/^[a-z0-9-]+$/.test(name ?? '') || !/^\d+$/.test(port ?? '') || !/^[0-9a-f-]{36}$/.test(taskId ?? '') || !screenshot)
  throw new Error('Usage: task-lifecycle-ui-smoke.mjs <name> <web-port> <task-id> <evidence.png>')
const home = join(dirname(dirname(dirname(fileURLToPath(import.meta.url)))), '.dsh-test-' + name)
const log = readFileSync(join(home, 'web.log'), 'utf8')
const harnessRequire = createRequire(join(dirname(fileURLToPath(import.meta.url)), 'harness', 'package.json'))
const { chromium } = harnessRequire('playwright-core')
const login = log.match(new RegExp(`http://127\\.0\\.0\\.1:${port}/\\?token=[^\\s]+`))?.[0]
if (!login) throw new Error('No isolated web login URL.')
let browser
let context
try {
  browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true })
  context = await browser.newContext()
  const page = await context.newPage()
  await page.goto(login, { waitUntil: 'networkidle' })
  const card = page.locator(`[data-task-id="${taskId}"]`).first()
  if (await card.count()) await card.click()
  else {
    const row = page.getByText(/Lifecycle na smoke/).first()
    await row.click()
    await page.locator('.bt-task-name').filter({ hasText: 'Please produce the lifecycle evidence document' }).click()
  }
  const lifecycle = page.locator('.bt-task-lifecycle')
  await lifecycle.waitFor({ state: 'visible', timeout: 15_000 })
  const stages = lifecycle.locator('.bt-lifecycle-stages > li')
  await assert.doesNotReject(async () => stages.nth(4).waitFor({ state: 'visible' }))
  assert.equal(await stages.count(), 5, 'the task detail must render five lifecycle stages')
  await lifecycle.locator('.bt-lifecycle-todo-details > summary').click()
  const todos = lifecycle.locator('.bt-lifecycle-todos > li')
  await todos.first().waitFor({ state: 'visible' })
  assert.equal(await todos.count(), 1, 'the N/A route has one formal work item')
  await todos.first().locator('.bt-lifecycle-evidence').waitFor({ state: 'visible' })
  await lifecycle.screenshot({ path: screenshot })
  assert.ok(existsSync(screenshot), 'lifecycle screenshot was not written')
  console.log(JSON.stringify({ result: 'passed', taskId, screenshot: true }))
} finally {
  try { await context?.close() } finally { await browser?.close() }
}
