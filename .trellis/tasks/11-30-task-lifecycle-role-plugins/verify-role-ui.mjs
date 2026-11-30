import { appendFileSync, readdirSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(new URL('../../../ds-bot/dev/harness/package.json', import.meta.url))
const { chromium } = require('playwright-core')
const roomId = 'session-fc731c23-0b8c-4c86-b2ae-e73482d67707'
const taskId = '947c31a8-ad5e-40c7-9570-3824ea39350f'
const candidate = 'b326e05ea'
const evidenceDir = '.trellis/tasks/11-30-task-lifecycle-role-plugins/evidence'
const output = resolve(`${evidenceDir}/release-role-ui.log`)
const screenshot = resolve(`${evidenceDir}/release-role-ui.png`)
const lifecycleScreenshot = resolve(`${evidenceDir}/release-role-ui-lifecycle.png`)
const missingAssistantScreenshot = resolve(`${evidenceDir}/release-role-ui-missing-assistant.png`)
const bindingsScreenshot = resolve(`${evidenceDir}/release-role-ui-bindings.png`)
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
  const body = () => page.locator('body').innerText()
  const clickIfUnchecked = async (groupName, roleName) => {
    const chip = page.getByRole('group', { name: groupName }).getByRole('checkbox', { name: roleName })
    if (await chip.getAttribute('aria-checked') !== 'true') {
      await chip.click()
      await page.waitForFunction(element => element.getAttribute('aria-checked') === 'true', await chip.elementHandle())
    }
  }
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 })
  const roomName = 'Lifecycle na smoke'
  const detail = await api('project-task-detail', { roomId, taskId, withResults: true })
  if (!detail.stages) fail('Release fixture task has no lifecycle detail.')
  await page.getByRole('button', { name: roomName }).click()
  await page.getByRole('button', { name: /Please produce the lifecycle evidence document/ }).last().click()
  await page.getByText(/作业生命周期|Task lifecycle/).waitFor()
  const lifecycle = await body()
  for (const stage of ['需求', '开发', '测试', 'Git 合并', '整体']) if (!lifecycle.includes(stage)) fail(`Missing lifecycle stage ${stage}.`)
  await page.getByText(/工作项（1）|Work items \(1\)/).click()
  if (!(await body()).includes('Lifecycle evidence records')) fail('Missing lifecycle evidence.')
  await page.screenshot({ path: lifecycleScreenshot, fullPage: true })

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
  if (development.length < 2 || !integration.some(id => development.includes(id))) fail('Role API readback lost multi-role or dual-development membership.')
  if (!bindings.adminBotId || bindings.adminBotId === bindings.coordinatorBotId) fail('Special appointments are not distinct.')
  await page.getByRole('heading', { name: /专业角色|Professional roles/ }).locator('xpath=..').screenshot({ path: bindingsScreenshot })

  const catalog = await api('task-role-catalog')
  if ((await page.locator('.bt-role-card').count()) !== 5 || catalog.roles?.length !== 5) fail('All five role prompt cards are not rendered.')
  for (let index = 0; index < 5; index++) {
    const role = catalog.roles[index]
    const card = page.locator('.bt-role-card').nth(index)
    await card.locator('.bt-role-prompt > summary').click()
    await card.getByText(/API 协议 v\d+|API protocol v\d+/).waitFor()
    const oldPrompt = (catalog.prompts ?? []).filter(prompt => prompt.roleId === role.id && prompt.active !== false).sort((a, b) => b.version - a.version)[0]
    if (!oldPrompt?.content) fail(`Initial prompt missing for ${role.id}.`)
    await card.getByRole('button', { name: /编辑默认提示词|Edit default prompt/ }).click()
    const marker = `release-role-ui-${role.id}-${Date.now()}`
    await card.locator('textarea.bt-input').fill(`${oldPrompt.content}\n\n${marker}`)
    await card.getByRole('button', { name: /保存为新提示词版本|Save new prompt version/ }).click()
    await page.waitForFunction(async ({ roleId, marker }) => {
      const response = await fetch('api/bot', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: 'task-role-catalog', payload: null }) })
      const result = await response.json()
      return Boolean(result.ok && result.value.prompts?.some(prompt => prompt.roleId === roleId && prompt.content?.includes(marker)))
    }, { roleId: role.id, marker })
    await card.locator('.bt-role-prompt > summary').click()
    await card.getByText(/提示词历史（|Prompt history \(/).click()
    await card.getByText(new RegExp(`版本 ${oldPrompt.version + 1}|Version ${oldPrompt.version + 1}`)).first().waitFor()
    await card.screenshot({ path: resolve(`${evidenceDir}/release-role-ui-prompt-${role.id}.png`) })
  }
  await page.screenshot({ path: screenshot, fullPage: true })

  const fixtureName = `Release UI no assistant ${Date.now()}`
  const missing = await api('create-room', { members: [bindings.adminBotId, bindings.coordinatorBotId], admin: bindings.adminBotId, name: fixtureName })
  removeFixture = async () => api('delete-room', { id: missing.id })
  await page.reload({ waitUntil: 'domcontentloaded' })
  await page.getByRole('button', { name: fixtureName }).click()
  await page.getByRole('button', { name: /群设置|Group settings/ }).click()
  const missingAssistantHint = page.getByText(/需要任务助理|Task assistant required/)
  await missingAssistantHint.waitFor()
  if (!(await body()).includes('管理员接收 v1 需求并对外沟通结果，不负责规划或协调任务工作。')) fail('Missing-assistant UI incorrectly falls back to administrator coordination.')
  await missingAssistantHint.locator('xpath=..').screenshot({ path: missingAssistantScreenshot })
  await removeFixture(); removeFixture = null
  stamp(`PASS ${candidate}: lifecycle/TODO/evidence, role bindings and special appointments, five role prompts with protocol/version/history, and new-group missing-assistant UI verified; screenshots=${lifecycleScreenshot},${screenshot},${missingAssistantScreenshot}.`)
} catch (error) {
  stamp(`FAIL ${candidate}: ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
} finally {
  try { if (removeFixture) await removeFixture() } catch (error) { stamp(`FIXTURE CLEANUP FAIL ${candidate}: ${error instanceof Error ? error.message : String(error)}`); process.exitCode = 1 }
  try { if (context) await context.close() } finally { if (browser) await browser.close() }
  const leaked = profiles().filter(name => !beforeProfiles.includes(name))
  if (leaked.length) { stamp(`CLEANUP FAIL ${candidate}: newTemporaryProfiles=${leaked.length}.`); process.exitCode = 1 }
  else stamp(`CLEANUP PASS ${candidate}: fixture removed; browser context and browser closed; no new Chrome temporary profile remains.`)
}
