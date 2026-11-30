// Repeatable, opt-in browser check for the group role settings surface.
// Example: DSH_ROLE_UI_URL=http://127.0.0.1:4173 DSH_ROLE_UI_CHROMIUM=/path/to/Chromium \
//   node .trellis/tasks/11-30-task-lifecycle-role-plugins/verify-role-ui.mjs
// It owns only the browser it launches.  Do not point it at a user browser.
import { appendFileSync, existsSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(new URL('../../../ds-bot/package.json', import.meta.url))
const { chromium } = require('playwright-core')
const output = resolve('.trellis/tasks/11-30-task-lifecycle-role-plugins/evidence/role-ui.log')
const url = process.env.DSH_ROLE_UI_URL
const executablePath = process.env.DSH_ROLE_UI_CHROMIUM
const stamp = text => appendFileSync(output, `[${new Date().toISOString()}] ${text}\n`)

if (!url || !executablePath) {
  stamp('SKIPPED: set DSH_ROLE_UI_URL and DSH_ROLE_UI_CHROMIUM for a candidate-specific browser check.')
  process.exitCode = 2
} else {
  let browser
  let context
  let cloneDir
  try {
    browser = await chromium.launch({ executablePath, headless: true })
    context = await browser.newContext()
    const page = await context.newPage()
    await page.goto(url, { waitUntil: 'domcontentloaded' })
    // The candidate setup must navigate to a group settings surface before this
    // script is used.  Semantic selectors keep the check independent of layout.
    await page.getByText('Professional roles', { exact: true }).waitFor()
    await page.getByRole('checkbox', { name: /Professional roles for / }).first().waitFor()
    await page.getByText('Default prompt', { exact: true }).first().click()
    await page.getByText(/API protocol v\d+:/).first().waitFor()
    await page.screenshot({ path: resolve('.trellis/tasks/11-30-task-lifecycle-role-plugins/evidence/role-ui.png'), fullPage: true })
    stamp('PASS: role chips, prompt detail, and API protocol were visible in the candidate UI.')
  } catch (error) {
    stamp(`FAIL: ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  } finally {
    // Context creation can fail after the browser starts; always attempt both closes.
    try {
      if (context) await context.close()
    } finally {
      if (browser) await browser.close()
    }
    // The script does not create a persistent-profile clone.  Keep the explicit
    // guard so a later candidate harness cannot leave one behind unnoticed.
    if (cloneDir && existsSync(cloneDir)) rmSync(cloneDir, { recursive: true, force: true })
    stamp('CLEANUP: owned browser context and browser close completed; no persistent-profile clone was created.')
  }
}
