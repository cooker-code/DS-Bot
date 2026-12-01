import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'

const repo = resolve(import.meta.dirname, '../../../..')
const require = createRequire(join(repo, 'ds-bot/package.json'))
const { chromium } = require('playwright-core')
const evidence = import.meta.dirname
const fixture = JSON.parse(readFileSync(join(evidence, 'fixture.json'), 'utf8'))
const log = readFileSync(join(repo, '.dsh-test-req-version-1201/web.log'), 'utf8')
const login = log.match(/http:\/\/127\.0\.0\.1:54561\/\?token=[^\s]+/)?.[0]
assert.ok(login, 'isolated bench login URL is available')
const processes = () => execFileSync('ps', ['-axo', 'pid=,ppid=,command='], { encoding: 'utf8' }).split('\n')
  .filter(line => line.includes('ms-playwright/') || line.includes('playwright_chromiumdev_profile'))
  .map(line => line.trim().match(/^(\d+)\s+(\d+)/)).filter(Boolean).map(match => ({ pid: Number(match[1]), ppid: Number(match[2]) }))
const clones = () => readdirSync(tmpdir()).filter(name => name.startsWith('playwright_chromiumdev_profile-')).sort()
const before = { processes: processes(), clones: clones() }
const beforeIds = new Set(before.processes.map(item => item.pid))
const errors = []
const checks = []
let owned = []
let context
let page
const browser = await chromium.launch({ headless: true })
try {
  owned = processes().filter(item => !beforeIds.has(item.pid))
  context = await browser.newContext({ viewport: { width: 1600, height: 1000 }, locale: 'en-US', reducedMotion: 'reduce' })
  page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  const notice = page.getByRole('dialog').getByRole('button', { name: 'Continue', exact: true })
  await page.addLocatorHandler(notice, () => notice.click())
  await page.goto(login)
  await page.locator(`[data-room-id="${fixture.roomId}"]`).click()
  await page.locator(`[data-room-id="${fixture.roomId}"][aria-current="page"]`).waitFor()
  const opener = page.getByRole('button', { name: 'View conversation details', exact: true })
  if (await opener.getAttribute('aria-expanded') !== 'true') await opener.click()
  await page.locator('.bt-panel').waitFor({ timeout: 5000 })
  await page.locator('.bt-task-name', { hasText: 'Investigate missing rows' }).click()
  const detail = page.locator('.bt-project-detail')
  const picker = detail.getByRole('combobox', { name: 'Requirement version' })
  await picker.waitFor()
  const criteria = detail.getByRole('heading', { name: 'Acceptance criteria', exact: true })
  const results = detail.getByRole('heading', { name: 'Acceptance results', exact: true })
  await criteria.waitFor()
  await results.waitFor()
  assert.equal(await picker.inputValue(), '2')
  checks.push('current v3 shows criteria and results')
  await picker.selectOption('0')
  await criteria.waitFor({ state: 'hidden' })
  await results.waitFor({ state: 'hidden' })
  assert.ok(await detail.getByText('Why are there no new rows?', { exact: true }).isVisible())
  assert.equal(await detail.getByRole('button', { name: 'Edit', exact: true }).count(), 0)
  await detail.screenshot({ path: join(evidence, 'requirement-v1.png') })
  checks.push('historical v1 shows original text without criteria, results, or editing')
  await picker.selectOption('1')
  await criteria.waitFor()
  await results.waitFor()
  assert.ok(await detail.getByText('Find the cause of missing rows. Read-only investigation.', { exact: true }).isVisible())
  checks.push('historical v2 restores criteria and results')
  await picker.selectOption('2')
  assert.ok(await detail.getByText('Explain whether rows stopped arriving, the cause, and suggested action.', { exact: true }).isVisible())
  await detail.screenshot({ path: join(evidence, 'requirement-v3.png') })
  checks.push('returning to current v3 restores current text')
  await picker.selectOption('0')
  await page.getByRole('button', { name: 'Back to details', exact: true }).click()
  await page.locator('.bt-task-name', { hasText: 'Original request only' }).click()
  await picker.waitFor()
  assert.equal(await picker.inputValue(), '0')
  assert.equal(await criteria.count(), 0)
  assert.equal(await results.count(), 0)
  checks.push('a new v1-only task hides both acceptance sections')
  await page.getByRole('button', { name: 'Back to details', exact: true }).click()
  await page.locator('.bt-task-name', { hasText: 'Investigate missing rows' }).click()
  await picker.waitFor()
  assert.equal(await picker.inputValue(), '2')
  await criteria.waitFor()
  await results.waitFor()
  checks.push('reopening another task uses its current version')
  assert.deepEqual(errors, [], 'no browser page errors')
} catch (error) {
  if (page) {
    await page.screenshot({ path: join(evidence, 'failure.png') }).catch(() => {})
    writeFileSync(join(evidence, 'failure-text.txt'), await page.locator('body').innerText().catch(() => ''))
  }
  throw error
} finally {
  try { await context?.close() } finally { await browser.close() }
  const after = { processes: processes(), clones: clones() }
  const remaining = after.processes.filter(item => owned.some(value => value.pid === item.pid))
  const newClones = after.clones.filter(name => !before.clones.includes(name))
  writeFileSync(join(evidence, 'ui-verification.json'), JSON.stringify({ scriptPid: process.pid, checks, pageErrors: errors,
    cleanup: { browserPids: owned, remaining, newClones, beforeCloneCount: before.clones.length, afterCloneCount: after.clones.length } }, null, 2) + '\n')
  assert.deepEqual(remaining, [], 'owned browser processes exited')
  assert.deepEqual(newClones, [], 'temporary browser profiles were removed')
}
console.log(JSON.stringify({ checks, pageErrors: errors, browserCleanup: 'passed' }, null, 2))
