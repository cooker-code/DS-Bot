import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { execFileSync } from 'node:child_process'
const { chromium } = await import(pathToFileURL(resolve('ds-bot/node_modules/playwright-core/index.mjs')))
const evidence = resolve('.trellis/tasks/12-03-ae437c35-status-recovery')
const processes = () => execFileSync('ps', ['-axo', 'pid=,args='], { encoding: 'utf8' }).split('\n').filter(line => /playwright_chromiumdev_profile-/.test(line)).map(line => Number(line.trim().split(/\s+/)[0]))
const before = processes()
const login = readFileSync('.dsh-test-recovery1203/web.log', 'utf8').match(/http:\/\/127\.0\.0\.1:3176\/\?token=[^\s]+/)?.[0]
assert.ok(login, 'isolated test login exists')
const browser = await chromium.launch({ headless: true, executablePath: '/Users/blank/Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell' })
let context
try {
  context = await browser.newContext({ viewport: { width: 1320, height: 980 }, locale: 'zh-CN', reducedMotion: 'reduce' })
  const page = await context.newPage()
  await page.goto(login, { waitUntil: 'networkidle' })
  await page.getByText('Measured lifecycle block', { exact: true }).click()
  await page.waitForFunction(() => document.body.innerText.includes('任务') || document.body.innerText.includes('task'))
  await page.locator('.bt-project-row').click()
  await page.locator('.bt-task-execution-status').waitFor()
  const text = await page.locator('.bt-task-execution-status').innerText()
  assert.match(text, /阻塞|Blocked/)
  assert.match(text, /Waiting|等待|permission|条件/)
  await page.waitForFunction(el => {
    for (let node = el; node instanceof Element; node = node.parentElement) {
      const style = getComputedStyle(node)
      if (Number(style.opacity) < 0.99 || style.filter !== 'none') return false
    }
    return true
  }, await page.locator('.bt-task-execution-status').elementHandle(), { timeout: 7000 })
  await page.locator('.bt-task-execution-status').screenshot({ path: evidence + '/ui-blocked-detail.png', animations: 'disabled' })
  await page.setViewportSize({ width: 480, height: 900 })
  await page.waitForFunction(() => !document.querySelector('.bt-task-execution-status'))
  await page.getByRole('button', { name: '查看对话详情' }).click()
  await page.locator('.bt-project-row').click()
  await page.locator('.bt-task-execution-status').waitFor({ state: 'visible' })
  assert.match(await page.locator('.bt-task-execution-status').innerText(), /Source logs require an authorized export/)
  await page.screenshot({ path: evidence + '/ui-mobile.png', animations: 'disabled' })
  writeFileSync(evidence + '/ui-result.json', JSON.stringify({ verified: 'Real isolated DSH task detail shows lifecycle blocker and waiting condition', text }, null, 2))

} finally {
  try { await context?.close() } finally { await browser.close() }
}
const remaining = processes().filter(pid => !before.includes(pid))
assert.deepEqual(remaining, [], 'this browser processes exited')
writeFileSync(evidence + '/ui-cleanup.json', JSON.stringify({ processExited: true, remainingBrowserPids: remaining, usedSystemChrome: false }))
