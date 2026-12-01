import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const repo = '/Users/blank/wangliang/gitcode/DS-Bot'
const require = createRequire(join(repo, 'ds-bot/package.json'))
const { chromium } = require('playwright-core')
const evidence = import.meta.dirname
const log = readFileSync(join(repo, '.dsh-test-cap-desc-1201/web.log'), 'utf8')
const login = log.match(/http:\/\/127\.0\.0\.1:54371\/\?token=[^\s]+/)?.[0]
assert.ok(login, 'isolated bench login URL is available')
const description = '仅在需要分析任务进度时读取详细指引；汇总当前阶段、积压原因、负责人和可追溯证据。不会因为启用此技能就自动分析每条消息。完整说明末尾。'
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
  context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'en-US' })
  page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  const notice = page.getByRole('dialog').getByRole('button', { name: 'Continue', exact: true })
  await page.addLocatorHandler(notice, () => notice.click())
  await page.goto(login)
  const api = async (endpoint, payload = {}) => {
    const response = await context.request.post('http://127.0.0.1:54371/api/bot', { data: { endpoint, payload } })
    const result = await response.json()
    assert.equal(result.ok, true, `${endpoint}: ${JSON.stringify(result.error)}`)
    return result.value
  }
  const state = await api('state')
  const bot = state.bots.find(item => item.name === 'Capability demo') ?? await api('create-bot', { name: 'Capability demo', role: 'Demo' })
  for (const item of [
    { name: 'progress-guide', kind: 'skill', description, content: 'BODY_MARKER_ONLY_ON_DEMAND. Use this skill only for task progress analysis.' },
    { name: 'empty-guide', kind: 'skill', description: '', content: 'This skill has no description.' },
    { name: 'pending-connector', kind: 'mcp', description: '连接外部服务前，需要先在共享能力中批准。', transport: 'stdio', command: 'node', args: ['-e', 'process.exit(0)'] },
  ]) await api('capability-save', item)
  await api('bot-capability', { botId: bot.id, name: 'progress-guide', attached: false })
  await api('bot-capability', { botId: bot.id, name: 'pending-connector', attached: true })
  await page.reload()
  const row = page.locator(`.bt-row[data-bot-id="${bot.id}"]`).first()
  await row.waitFor({ timeout: 30_000 })
  await row.click({ button: 'right' })
  await page.getByRole('menuitem', { name: 'Edit Bot', exact: true }).click()
  await page.locator('.bt-settings').waitFor()
  const capability = page.locator('.bt-set-row', { has: page.getByRole('switch', { name: 'progress-guide', exact: true }) })
  const text = capability.locator('.bt-capability-description')
  await text.scrollIntoViewIfNeeded()
  assert.equal(await text.innerText(), description)
  assert.equal(await text.evaluate(node => node.scrollWidth > node.clientWidth), true, 'long description is truncated')
  checks.push('description appears below the name and long text truncates')
  const switchControl = capability.getByRole('switch')
  await text.hover()
  const tooltip = page.getByRole('tooltip')
  await tooltip.waitFor({ timeout: 5_000 })
  assert.equal(await tooltip.innerText(), description)
  assert.equal(await switchControl.getAttribute('aria-checked'), 'false')
  await page.screenshot({ path: join(evidence, 'description-hover.png') })
  checks.push('hover shows the full description without enabling the skill')
  await page.mouse.move(10, 10)
  await tooltip.waitFor({ state: 'hidden' })
  await switchControl.focus()
  await page.keyboard.press('Shift+Tab')
  assert.equal(await text.evaluate(node => node === document.activeElement), true)
  await tooltip.waitFor({ timeout: 5_000 })
  assert.equal(await tooltip.innerText(), description)
  checks.push('keyboard focus shows the full description')
  await switchControl.focus()
  await switchControl.press('Space')
  await page.waitForFunction(name => document.querySelector(`button[role="switch"][aria-label="${name}"]`)?.getAttribute('aria-checked') === 'true', 'progress-guide')
  assert.ok((await api('state')).bots.find(item => item.id === bot.id).capabilities.includes('progress-guide'))
  checks.push('the existing capability switch still saves its binding')
  const pending = page.locator('.bt-set-row', { has: page.getByRole('switch', { name: 'pending-connector', exact: true }) })
  await pending.locator('.bt-capability-status').waitFor()
  assert.equal(await pending.locator('.bt-capability-description').innerText(), '连接外部服务前，需要先在共享能力中批准。')
  assert.match(await pending.locator('.bt-capability-status').innerText(), /Needs approval|Could not connect|Connecting/)
  checks.push('description and connection status remain separate')
  const empty = page.locator('.bt-set-row', { has: page.getByRole('switch', { name: 'empty-guide', exact: true }) })
  assert.equal(await empty.locator('.bt-capability-description').count(), 0)
  checks.push('empty descriptions add no fabricated copy')
  await page.setViewportSize({ width: 760, height: 900 })
  await text.scrollIntoViewIfNeeded()
  const textBox = await text.boundingBox()
  const switchBox = await switchControl.boundingBox()
  assert.ok(textBox.x + textBox.width <= switchBox.x, 'description does not overlap switch in narrow settings')
  await page.screenshot({ path: join(evidence, 'description-narrow.png') })
  checks.push('narrow settings preserve the switch without text overlap')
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
  writeFileSync(join(evidence, 'ui-verification.json'), JSON.stringify({ scriptPid: process.pid, checks, pageErrors: errors, cleanup: { browserPids: owned, remaining, newClones, beforeCloneCount: before.clones.length, afterCloneCount: after.clones.length } }, null, 2) + '\n')
  assert.deepEqual(remaining, [], 'owned browser processes exited')
  assert.deepEqual(newClones, [], 'temporary browser profiles were removed')
}
console.log(JSON.stringify({ checks, pageErrors: errors, browserCleanup: 'passed' }, null, 2))
