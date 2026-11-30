import { appendFileSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createRequire } from 'node:module'

// Candidate-only browser acceptance. The login URL is read locally and never logged.
const require = createRequire(new URL('../../../ds-bot/dev/harness/package.json', import.meta.url))
const { chromium } = require('playwright-core')
const roomId = 'session-dca593e7-1898-43aa-8aa2-db20ea60e8c0'
const candidate = '1d8f4de9'
const output = resolve('.trellis/tasks/11-30-task-lifecycle-role-plugins/evidence/role-ui.log')
const screenshot = resolve('.trellis/tasks/11-30-task-lifecycle-role-plugins/evidence/role-ui.png')
const stamp = message => appendFileSync(output, `[${new Date().toISOString()}] ${message}\n`)
const fail = message => { throw new Error(message) }
const profiles = () => readdirSync(tmpdir()).filter(name => name.startsWith('playwright_chromiumdev_profile-')).sort()
const url = readFileSync('.dsh-test-lifecycle-roles-final/web.log', 'utf8').match(/https?:\/\/\S+/)?.[0]
if (!url) fail('The rc.5 bench URL was not found in its local web.log.')

let browser
let context
const profilesBefore = profiles()
try {
  browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true })
  context = await browser.newContext()
  const page = await context.newPage()
  const pageText = () => page.locator('body').innerText()
  const api = async (endpoint, payload) => page.evaluate(async ({ endpoint, payload }) => {
    const response = await fetch('api/bot', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint, payload }) })
    const result = await response.json()
    if (!result.ok) throw new Error(result.error?.message ?? `API ${endpoint} failed`)
    return result.value
  }, { endpoint, payload })
  const clickIfUnchecked = async (groupName, roleName) => {
    const chip = page.getByRole('group', { name: groupName }).getByRole('checkbox', { name: roleName })
    if (await chip.getAttribute('aria-checked') !== 'true') {
      await chip.click()
      await page.waitForFunction(element => element.getAttribute('aria-checked') === 'true', await chip.elementHandle())
    }
  }

  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 })
  await page.getByRole('button', { name: 'Lifecycle na smoke' }).click()
  await page.getByRole('button', { name: /Please produce the lifecycle evidence document/ }).last().click()
  await page.getByText(/作业生命周期|Task lifecycle/).waitFor()
  const lifecycle = await pageText()
  for (const stage of ['需求', '开发', '测试', 'Git 合并', '整体']) if (!lifecycle.includes(stage)) fail(`Lifecycle stage was not rendered: ${stage}`)
  await page.getByText(/工作项（1）|Work items \(1\)/).click()
  if (!(await pageText()).includes('Lifecycle evidence records')) fail('The task detail did not show the recorded lifecycle evidence.')

  await page.getByRole('button', { name: /返回详情|Back to details/ }).click()
  await page.getByRole('button', { name: /群设置|Group settings/ }).click()
  await page.getByRole('heading', { name: /专业角色|Professional roles/ }).waitFor()
  await clickIfUnchecked(/Chief.*专业角色|Professional roles for Chief/, /开发|Development/)
  await clickIfUnchecked(/Chief.*专业角色|Professional roles for Chief/, /Git 合并|Git integration/)
  await clickIfUnchecked(/Coder.*专业角色|Professional roles for Coder/, /开发|Development/)
  await clickIfUnchecked(/Tester.*专业角色|Professional roles for Tester/, /测试|Testing/)

  const bindings = await api('get-task-role-bindings', { roomId })
  const development = bindings.roles?.development?.members ?? []
  const integration = bindings.roles?.['git-integration']?.members ?? []
  if (development.length < 2 || !integration.some(botId => development.includes(botId))) fail('API readback did not retain two development members and a development plus Git Bot.')
  if (!(bindings.roles?.testing?.members ?? []).length) fail('API readback did not retain testing membership.')
  if (!bindings.adminBotId || bindings.adminBotId === bindings.coordinatorBotId) fail('Special administrator and task assistant appointments are not distinct.')
  if (await page.locator('.bt-gs-member select').first().inputValue() !== 'admin') fail('The special administrator appointment is not rendered.')

  const developmentCard = page.locator('.bt-role-card').filter({ hasText: /开发|Development/ }).first()
  await developmentCard.locator('.bt-role-prompt > summary').click()
  await developmentCard.getByText(/API 协议 v\d+|API protocol v\d+/).waitFor()
  const beforeCatalog = await api('task-role-catalog')
  const oldPrompt = (beforeCatalog.prompts ?? []).filter(prompt => prompt.roleId === 'development' && prompt.active !== false).sort((a, b) => b.version - a.version)[0]
  if (!oldPrompt?.content) fail('The built-in development prompt was not returned by the initial catalog query.')
  await developmentCard.getByRole('button', { name: /编辑默认提示词|Edit default prompt/ }).click()
  const marker = `role-ui-${candidate}-${Date.now()}`
  await developmentCard.locator('textarea.bt-input').fill(`${oldPrompt.content}\n\n${marker}`)
  await developmentCard.getByRole('button', { name: /保存为新提示词版本|Save new prompt version/ }).click()
  await page.waitForFunction(async ({ marker }) => {
    const response = await fetch('api/bot', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: 'task-role-catalog', payload: null }) })
    const result = await response.json()
    return Boolean(result.ok && result.value.prompts?.some(prompt => prompt.roleId === 'development' && prompt.content?.includes(marker)))
  }, { marker })
  await developmentCard.locator('.bt-role-prompt > summary').click()
  await developmentCard.getByText(/提示词历史（|Prompt history \(/).click()
  await developmentCard.getByText(new RegExp(`版本 ${oldPrompt.version + 1}|Version ${oldPrompt.version + 1}`)).first().waitFor()
  await page.screenshot({ path: screenshot, fullPage: true })
  stamp(`PASS ${candidate}: rendered lifecycle/TODO/evidence; saved multi-role bindings with API readback; preserved special appointments; viewed and versioned the default prompt and opened history.`)
} catch (error) {
  stamp(`FAIL ${candidate}: ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
} finally {
  try { if (context) await context.close() } finally { if (browser) await browser.close() }
  const leaked = profiles().filter(name => !profilesBefore.includes(name))
  if (leaked.length) { stamp(`CLEANUP FAIL ${candidate}: newTemporaryProfiles=${leaked.length}.`); process.exitCode = 1 }
  else stamp(`CLEANUP PASS ${candidate}: browser context and browser closed; no new Chrome temporary profile remains.`)
}
