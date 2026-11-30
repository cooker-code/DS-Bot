// Verify that a real lifecycle card keeps its task details without the lifecycle panel.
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
  const detail = page.locator('.bt-project-detail')
  await detail.locator('.bt-lifecycle-stop').waitFor({ state: 'visible', timeout: 15_000 })
  await detail.getByRole('heading', { name: /^(Requirement|需求)$/ }).waitFor()
  await detail.getByRole('heading', { name: /^(Acceptance criteria|验收标准)$/ }).waitFor()
  assert.equal(await detail.locator('.bt-task-lifecycle, .bt-lifecycle-stages, .bt-lifecycle-todo-details, .bt-lifecycle-issues, .bt-lifecycle-next-action').count(), 0,
    'task details must not render lifecycle stages, work items, issues, or next action')
  assert.equal(await detail.getByText(/^(Task lifecycle|作业生命周期)$/).count(), 0)
  await detail.getByRole('button', { name: /^(Stop task|停止作业)$/ }).waitFor({ state: 'visible' })
  await detail.screenshot({ path: screenshot })
  assert.ok(existsSync(screenshot), 'task detail screenshot was not written')
  console.log(JSON.stringify({ result: 'passed', taskId, screenshot: true }))
} finally {
  try { await context?.close() } finally { await browser?.close() }
}
