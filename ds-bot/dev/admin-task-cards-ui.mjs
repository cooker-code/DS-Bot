// Isolated browser smoke of the real TaskBoard, with in-memory action fixtures.
// Reuse installed public dependencies; never connects to the daily DSH profile.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { existsSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'

const dependencies = createRequire(resolve(process.env.DS_BOT_DEPENDENCIES))
const react = createRequire(resolve(process.env.DS_BOT_REACT))
const { build } = dependencies('esbuild')
const { chromium } = dependencies('playwright-core')
const output = resolve(process.argv[2])
const entry = `
import { createElement as h, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { TaskBoard, TASK_CSS } from './src/client/task-board.js'
import { installLocale, t } from './src/client/i18n.js'
const dictionaries = {}
installLocale({ register(ns, lang, dict) { dictionaries[lang] = dict }, getLocale: () => ({ active: 'zh' }), bind: () => (key, params) => (dictionaries.zh?.[key] ?? key).replace(/\\{(\\w+)\\}/g, (m, k) => params?.[k] ?? m) })
window.calls = []; window.opened = []
const seed = { id: 'isolated-fixture', taskManagementEnabled: true, projectCards: [
 { taskId: 'project', title: '核验管理员取消', status: 'active', updatedAt: 3 },
 { taskId: 'done', title: '已完成保留', status: 'done', updatedAt: 2 },
 { taskId: 'uncertain', title: '尚未核实的执行', status: 'cancelled', stopVerification: { state: 'unconfirmed' }, updatedAt: 1 }
], tasks: { member: { id: 'member', botId: 'dev', goal: '成员任务卡', status: 'active', startedAt: 1 } } }
function App() {
 const [room, setRoom] = useState(seed), [statuses, onStatusesChange] = useState(null)
 const actions = { async deleteTasks(id, items) { window.calls.push({ id, items }); setRoom(previous => ({ ...previous, projectCards: previous.projectCards.map(card => items.some(item => item.kind === 'project' && item.id === card.taskId) ? { ...card, status: 'cancelled', stopVerification: { state: 'verified' } } : card) })) } }
 return h(TaskBoard, { room, roster: { byId: {} }, actions, statuses, onStatusesChange, onOpen: id => window.opened.push(id) })
}
document.head.appendChild(Object.assign(document.createElement('style'), { textContent: TASK_CSS }))
createRoot(document.getElementById('root')).render(h(App))
`
const bundle = await build({ stdin: { contents: entry, resolveDir: process.cwd(), sourcefile: 'admin-task-cards-fixture.js' }, bundle: true, write: false,
  nodePaths: [dirname(dirname(react.resolve('react/package.json'))), dirname(dirname(dependencies.resolve('esbuild/package.json')))], define: { 'process.env.NODE_ENV': '"production"' } })
const profiles = () => readdirSync(tmpdir()).filter(name => name.startsWith('playwright_chromiumdev_profile-'))
const beforeProfiles = new Set(profiles())
const beforeProcesses = execFileSync('ps', ['-axo', 'pid=,command='], { encoding: 'utf8' })
let browser, context
try {
  browser = await chromium.launch({ executablePath: process.env.CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true })
  context = await browser.newContext({ viewport: { width: 480, height: 740 } })
  const page = await context.newPage()
  const errors = []; page.on('pageerror', error => errors.push(error.message))
  await page.setContent('<html lang="zh"><style>:root{--bt-main:#fff;--bt-ink:#202124;--bt-ink-2:#5f6368;--bt-line:#dadce0;--bt-accent:#4263eb;--bt-hover:#f1f3f5}body{font:14px system-ui;margin:24px;background:#fff;color:#202124}button{font:inherit}svg{width:16px;height:16px}</style><div id="root"></div></html>')
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  await page.getByRole('button', { name: '按任务卡状态筛选' }).waitFor()
  assert.equal(await page.getByText('停止尚未确认', { exact: true }).count(), 1)
  await page.getByRole('button', { name: '编辑', exact: true }).click()
  assert.equal(await page.getByRole('checkbox', { name: '选择 已完成保留' }).isDisabled(), true)
  await page.getByRole('checkbox', { name: '选择 核验管理员取消' }).check()
  await page.getByRole('button', { name: '取消任务卡（1）', exact: true }).click()
  const dialog = page.getByRole('alertdialog')
  assert.match(await dialog.innerText(), /历史.*证据/)
  await dialog.getByRole('button', { name: '确认', exact: true }).click()
  await page.getByText('任务已停止并完成核验', { exact: true }).waitFor()
  assert.deepEqual(await page.evaluate(() => window.calls), [{ id: 'isolated-fixture', items: [{ kind: 'project', id: 'project' }] }])
  await page.getByText('核验管理员取消', { exact: true }).click()
  assert.deepEqual(await page.evaluate(() => window.opened), ['project'])
  await page.getByRole('button', { name: '按任务卡状态筛选' }).click()
  await page.getByRole('menuitemcheckbox', { name: '已取消', exact: true }).click()
  assert.equal(await page.getByText('核验管理员取消', { exact: true }).count(), 0)
  await page.getByRole('menuitemcheckbox', { name: '已取消', exact: true }).click()
  await page.keyboard.press('Escape')
  await page.screenshot({ path: output })
  assert.equal(await page.locator('body').evaluate(el => el.scrollWidth <= window.innerWidth), true)
  assert.deepEqual(errors, [])
  console.log(JSON.stringify({ checks: 'passed', screenshot: output, scope: 'real TaskBoard with isolated mock actions, no daily profile' }))
} finally {
  try { await context?.close() } finally { await browser?.close() }
  const leakedProfiles = profiles().filter(name => !beforeProfiles.has(name))
  const processes = execFileSync('ps', ['-axo', 'pid=,command='], { encoding: 'utf8' })
  const beforePids = new Set(beforeProcesses.split('\n').map(line => line.trim().split(/\s+/)[0]))
  const leakedProcesses = processes.split('\n').filter(line => /playwright_chromiumdev_profile-/.test(line) && !beforePids.has(line.trim().split(/\s+/)[0]))
  assert.deepEqual(leakedProfiles, [], 'owned Chrome profiles must be removed')
  assert.deepEqual(leakedProcesses, [], 'owned Chrome processes must exit')
  console.log(JSON.stringify({ cleanup: 'verified', connected: browser?.isConnected() ?? false, profileDirectories: leakedProfiles.length, browserProcesses: leakedProcesses.length, screenshotExists: existsSync(output) }))
}
