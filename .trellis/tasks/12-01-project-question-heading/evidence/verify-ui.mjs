import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const repo = resolve(import.meta.dirname, '../../../..')
const require = createRequire(join(repo, 'ds-bot/package.json'))
const { build } = require('esbuild')
const { chromium } = require('playwright-core')
const dependencyDir = process.argv[2]
assert.ok(dependencyDir, 'provide the temporary React dependency directory')
const reactRequire = createRequire(join(dependencyDir, 'package.json'))
const client = join(repo, 'ds-bot/src/client')
const { outputFiles } = await build({
  stdin: { contents: `
    import { createElement as h, useSyncExternalStore } from 'react'
    import { createRoot } from 'react-dom/client'
    import { ProjectQuestionDock, focusProjectQuestion } from './project-questions.js'
    import { createSource } from './sources.js'
    import { SHELL_CSS, CONVERSATION_CSS } from './styles.js'
    import { TASK_CSS } from './task-board.js'
    import { installLocale, DICTIONARY } from './i18n.js'
    installLocale({ register() {}, bind: () => (key, params) => (DICTIONARY.zh[key] ?? key).replace(/\\{(\\w+)\\}/g, (match, name) => params?.[name] ?? match) })
    const style = document.createElement('style')
    style.textContent = SHELL_CSS + CONVERSATION_CSS + TASK_CSS
    document.head.append(style)
    const cards = [
      { taskId: 'capability', title: 'Bot能力列表显示说明', questions: [
        { id: 'binding', question: '请在本群角色设置中给 DSH 测试工程师绑定现有 Testing（testing）角色，可以这样处理吗？', detail: '当前该成员只有 development；保留既有代码与测试。配置保存后继续原卡。', options: [{ label: '绑定 DSH 测试工程师', description: '保存角色绑定后，继续原候选独立验收。' }, { label: '先暂停正式验收', description: '保留实现和证据。' }] },
        { id: 'scope', question: '请补充验收范围', options: [] },
      ] },
      { taskId: 'other', title: '第二项任务', questions: [{ id: 'other-question', question: '第二项任务的验收环境是什么？', options: [] }] },
    ]
    const source = createSource({ generation: 0, roomsById: { current: { id: 'room', admin: 'chief', projectCards: cards } }, byId: { chief: { name: '小圈' } }, prefs: {} })
    const useRoster = select => select(useSyncExternalStore(source.subscribe, source.getSnapshot))
    function App() {
      const roster = useRoster(value => value)
      return h(ProjectQuestionDock, { key: roster.generation, sessionId: 'current', useRoster })
    }
    window.fixture = {
      reset(long = false) {
        const nextCards = structuredClone(cards)
        if (long) nextCards[0].title = '超长任务标题用于检查窄屏换行'.repeat(6)
        source.set({ ...source.getSnapshot(), generation: source.getSnapshot().generation + 1, roomsById: { current: { id: 'room', admin: 'chief', projectCards: nextCards } } })
      },
      focus(taskId) { focusProjectQuestion('room', taskId) },
    }
    createRoot(document.getElementById('root')).render(h(App))
  `, resolveDir: client, sourcefile: 'project-question-ui-fixture.js' },
  bundle: true, write: false, platform: 'browser', format: 'iife',
  alias: { react: reactRequire.resolve('react'), 'react-dom/client': reactRequire.resolve('react-dom/client'), 'react-dom': reactRequire.resolve('react-dom') },
  define: { 'process.env.NODE_ENV': '"production"' },
})
const html = '<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:16px;box-sizing:border-box;background:var(--bt-main);color:var(--bt-ink);font-family:system-ui}#root{max-width:960px;margin:auto}.bt-q-dock{position:relative}</style><body data-ds-dark-theme data-bt-effects="off"><main id="root"></main>'
const processes = () => execFileSync('ps', ['-axo', 'pid=,ppid=,command='], { encoding: 'utf8' }).split('\n')
  .filter(line => line.includes('ms-playwright/') || line.includes('playwright_chromiumdev_profile'))
  .map(line => line.trim().match(/^(\d+)\s+(\d+)/)).filter(Boolean).map(match => ({ pid: Number(match[1]), ppid: Number(match[2]) }))
const clones = () => readdirSync(tmpdir()).filter(name => name.startsWith('playwright_chromiumdev_profile-')).sort()
const before = { processes: processes(), clones: clones() }
const checks = [], requests = [], errors = []
let refuseNext = false
let owned = [], context
const browser = await chromium.launch({ headless: true })
try {
  owned = processes().filter(item => !before.processes.some(prior => prior.pid === item.pid))
  context = await browser.newContext({ viewport: { width: 1040, height: 680 }, reducedMotion: 'reduce' })
  await context.route('http://question-check.invalid/**', async route => {
    if (new URL(route.request().url()).pathname === '/api/bot') {
      requests.push(route.request().postDataJSON())
      if (refuseNext) {
        refuseNext = false
        await route.fulfill({ json: { ok: false, error: { code: 'bot/invalid', message: 'The first task answer could not be saved.' } } })
      } else await route.fulfill({ json: { ok: true, value: { saved: true, delivered: false } } })
    } else await route.fulfill({ contentType: 'text/html', body: html })
  })
  const page = await context.newPage()
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('http://question-check.invalid/')
  await page.addScriptTag({ content: outputFiles[0].text })
  const title = page.locator('.bt-project-question-title')
  await title.waitFor()
  assert.equal(await title.innerText(), 'Bot能力列表显示说明')
  assert.equal(await page.getByRole('combobox').count(), 0)
  assert.equal(await page.locator('select').count(), 0)
  await page.locator('.bt-q-dock').screenshot({ path: join(import.meta.dirname, 'question-heading-wide.png') })
  checks.push('wide view shows a plain task title and no dropdown')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => window.fixture.reset(true))
  await page.waitForFunction(() => document.querySelector('.bt-project-question-title')?.textContent.startsWith('超长'))
  const titleBox = await title.boundingBox()
  const countBox = await page.locator('.bt-project-question-head').first().locator('span').nth(1).boundingBox()
  assert.ok(titleBox.height > 20, 'long title wraps')
  assert.ok(titleBox.x + titleBox.width <= countBox.x + 1 || titleBox.y + titleBox.height <= countBox.y + 1, 'title and count do not overlap')
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true)
  await page.locator('.bt-q-dock').screenshot({ path: join(import.meta.dirname, 'question-heading-narrow.png') })
  checks.push('390px view wraps a long title without overlap or horizontal overflow')
  await page.evaluate(() => window.fixture.reset())
  await page.evaluate(() => window.fixture.focus('other'))
  await page.getByText('第二项任务的验收环境是什么？', { exact: true }).waitFor()
  await page.evaluate(() => window.fixture.focus('capability'))
  await page.getByText('绑定 DSH 测试工程师', { exact: true }).waitFor()
  checks.push('the task-detail focus entry still selects the requested task')
  await page.locator('.bt-q-x').click()
  await page.getByText(/3.*问题.*回答/).click()
  const choice = page.getByRole('button', { name: /绑定 DSH 测试工程师/ })
  await choice.focus()
  await page.keyboard.press('Space')
  await page.getByText('请补充验收范围', { exact: true }).waitFor()
  await page.getByRole('textbox').fill('宽屏、窄屏和键盘操作')
  await page.getByRole('textbox').press('Enter')
  await page.getByText('第二项任务的验收环境是什么？', { exact: true }).waitFor()
  assert.equal(await title.innerText(), '第二项任务')
  await page.getByRole('textbox').fill('隔离测试环境')
  await page.getByRole('textbox').press('Enter')
  await page.getByRole('status').waitFor()
  assert.equal(requests.length, 3)
  assert.deepEqual(requests.map(item => [item.endpoint, item.payload.taskId, item.payload.questionId]), [
    ['answer-project-question', 'capability', 'binding'],
    ['answer-project-question', 'capability', 'scope'],
    ['answer-project-question', 'other', 'other-question'],
  ])
  assert.deepEqual(requests[0].payload.answer.selected, ['绑定 DSH 测试工程师'])
  assert.equal(requests[1].payload.answer.custom, '宽屏、窄屏和键盘操作')
  checks.push('dismiss/reopen, keyboard choice and free text preserve the original task/question IDs and advance across tasks')
  await page.evaluate(() => window.fixture.reset())
  refuseNext = true
  await page.getByRole('button', { name: /绑定 DSH 测试工程师/ }).click()
  await page.getByRole('alert').waitFor()
  assert.equal(await page.getByRole('alert').innerText(), 'The first task answer could not be saved.')
  await page.evaluate(() => window.fixture.focus('other'))
  await page.getByText('第二项任务的验收环境是什么？', { exact: true }).waitFor()
  assert.equal(await page.getByRole('alert').count(), 0)
  checks.push('focusing another task clears the previous task answer error')
  assert.deepEqual(errors, [])
} finally {
  try { await context?.close() } finally { await browser.close() }
  const after = { processes: processes(), clones: clones() }
  const remaining = after.processes.filter(item => owned.some(value => value.pid === item.pid))
  const newClones = after.clones.filter(name => !before.clones.includes(name))
  writeFileSync(join(import.meta.dirname, 'ui-verification.json'), JSON.stringify({ scriptPid: process.pid, checks, pageErrors: errors, requestCount: requests.length, scope: 'actual React components and production CSS; HTTP answer response is isolated test data', cleanup: { owned, remaining, newClones } }, null, 2) + '\n')
  assert.deepEqual(remaining, [], 'owned browser processes exited')
  assert.deepEqual(newClones, [], 'temporary browser profiles removed')
}
console.log(JSON.stringify({ checks, requests: requests.length, pageErrors: errors, cleanup: 'passed' }, null, 2))
