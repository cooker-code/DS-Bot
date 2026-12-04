// Read-only UI verification of the isolated host smoke. No daily browser profile.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, existsSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
const require = createRequire(new URL('../../../../../ds-bot/package.json', import.meta.url))
const { chromium } = require('playwright-core')
const root = fileURLToPath(new URL('../../../../../', import.meta.url)), base = 'http://127.0.0.1:18658'
const home = root + '.dsh-test-release58'
const login = readFileSync(home + '/web.log', 'utf8').match(/http:\/\/127\.0\.0\.1:18658\/\?token=[^\s]+/)[0]
const response = await fetch(login, { redirect: 'manual' })
const cookies = response.headers.getSetCookie().map(value => { const [pair] = value.split(';'), at = pair.indexOf('='); return { name: pair.slice(0, at), value: pair.slice(at + 1), url: base } })
const profiles = () => readdirSync(tmpdir()).filter(name => name.startsWith('playwright_chromiumdev_profile-'))
const processes = () => execFileSync('ps', ['-axo', 'pid=,ppid=,command='], { encoding: 'utf8' }).split('\n').map(line => {
  const match = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line)
  return match ? { pid: Number(match[1]), parent: Number(match[2]), command: match[3] } : undefined
}).filter(Boolean)
const priorProfiles = new Set(profiles()), report = { mode: 'isolated real UI, scripted model; fresh headless Chrome; screenshots attached; no GIF' }
let browser, context, ownedProfiles = [], ownedPids = []
try {
  browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true })
  ownedProfiles = profiles().filter(name => !priorProfiles.has(name))
  context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'zh-CN' })
  await context.addCookies(cookies)
  const page = await context.newPage(), errors = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.getByText('发布受理验证', { exact: true }).first().click({ timeout: 20_000 })
  const statuses = page.getByRole('status').filter({ hasText: /已交给任务助理|Sent to the task assistant/ })
  await statuses.first().waitFor({ timeout: 20_000 })
  assert.equal(await statuses.count(), 2)
  const answer = page.getByText('已受理这条原始需求，随后在本任务专用会话交接。', { exact: true })
  assert.equal(await answer.count(), 2)
  assert.equal(await page.getByText('原需求已受理，管理员专用会话已交给任务助理。', { exact: true }).count(), 1)
  report.wide = { statuses: 2, completeAnswers: 2, inquiryAnswer: 1 }
  await page.emulateMedia({ colorScheme: 'light' })
  const light = await statuses.first().evaluate(node => getComputedStyle(node).color)
  await page.screenshot({ path: fileURLToPath(new URL('./intake-light.png', import.meta.url)), fullPage: true })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.waitForFunction(previous => {
    const row = [...document.querySelectorAll('[role="status"]')].find(node => /已交给任务助理|Sent to the task assistant/.test(node.textContent))
    return row && getComputedStyle(row).color !== previous
  }, light, { timeout: 5000 })
  const dark = await statuses.first().evaluate(node => getComputedStyle(node).color)
  await page.screenshot({ path: fileURLToPath(new URL('./intake-dark.png', import.meta.url)), fullPage: true })
  assert.notEqual(dark, light)
  report.themes = { light, dark, statusRows: await statuses.count(), mode: 'system color-scheme, application default theme' }
  await page.setViewportSize({ width: 390, height: 844 })
  assert.equal(await statuses.count(), 2)
  for (const row of await statuses.all()) {
    const box = await row.boundingBox()
    assert.ok(box && box.width > 0 && box.x >= 0 && box.x + box.width <= 391, 'status fits narrow viewport')
  }
  report.narrow = { width: 390, statusRowsFit: true }
  await page.screenshot({ path: fileURLToPath(new URL('./intake-narrow.png', import.meta.url)), fullPage: true })
  report.errors = errors
  assert.deepEqual(errors, [])
  report.result = 'passed'
} catch (error) {
  report.result = 'failed'
  report.error = error.message
  if (context?.pages()[0]) {
    const page = context.pages()[0]
    report.visibleText = (await page.locator('body').innerText().catch(() => '')).slice(-6000)
    report.buttons = await page.getByRole('button').allTextContents().catch(() => [])
  }
  process.exitCode = 1
} finally {
  ownedPids = processes().filter(row => ownedProfiles.some(name => row.command.includes(name))).map(row => row.pid)
  try { await context?.close() } finally { await browser?.close() }
  const remaining = new Set(processes().map(row => row.pid))
  report.cleanup = { ownedProfiles, remainingProfiles: ownedProfiles.filter(name => existsSync(tmpdir() + '/' + name)),
    ownedPids, remainingPids: ownedPids.filter(pid => remaining.has(pid)) }
  if (report.cleanup.remainingProfiles.length || report.cleanup.remainingPids.length) process.exitCode = 1
  writeFileSync(new URL('./browser-check.json', import.meta.url), JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify(report))
}
