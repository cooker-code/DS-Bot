// Existing main/lifecycle smoke on the task-session candidate; owns and cleans its bench.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { createServer } from 'node:net'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const run = promisify(execFile), plugin = dirname(dirname(fileURLToPath(import.meta.url))), root = dirname(plugin)
const evidence = resolve(process.argv[2]), name = 'task-main-' + Date.now(), home = join(root, '.dsh-test-' + name), pids = [], checks = []
let ports, error, cleanupError
const delay = ms => new Promise(resolve => setTimeout(resolve, ms))
async function freePort() { const server = createServer(); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); const port = server.address().port; await new Promise(resolve => server.close(resolve)); return port }
const bench = action => run(join(plugin, 'dev/bench.sh'), [name, ...ports.map(String), action], { cwd: plugin, timeout: 55000, env: { ...process.env, DSH_HARNESS: join(plugin, 'dev/harness'), DSH_CLI: join(plugin, 'dev/harness/node_modules/.bin/dsh'), CONTEXT_WINDOW: '140000', CHECK_RATIO: '0.45', MOCK_CAPTURE_INPUTS: '0' }, maxBuffer: 2 ** 20 })
mkdirSync(evidence, { recursive: true })
try {
  ports = [await freePort(), await freePort()]
  await bench('start')
  for (const kind of ['web', 'mock']) pids.push(Number(readFileSync(join(home, kind + '.pid'), 'utf8')))
  for (const [script, args, label] of [
    ['dev/smoke.mjs', [name, String(ports[0])], 'main-smoke'],
    ['dev/task-flow-paths-smoke.mjs', [root, name, String(ports[0]), join(evidence, 'lifecycle-host.json')], 'lifecycle-host'],
  ].filter(([, , label]) => !process.argv[3] || label === process.argv[3])) {
    console.log('Running ' + label)
    try { const { stdout, stderr } = await run(process.execPath, [script, ...args], { cwd: plugin, timeout: 600000, maxBuffer: 4 * 2 ** 20 }); writeFileSync(join(evidence, label + '.log'), stdout + stderr); checks.push({ label, passed: true }) }
    catch (caught) { writeFileSync(join(evidence, label + '.log'), (caught.stdout ?? '') + (caught.stderr ?? '')); checks.push({ label, passed: false, error: caught.message.split('\n')[0] }); throw caught }
  }
} catch (caught) { error = caught; console.error(caught.message.split('\n')[0]) }
finally {
  if (ports) {
    for (const kind of ['web', 'mock']) if (existsSync(join(home, kind + '.pid'))) { const pid = Number(readFileSync(join(home, kind + '.pid'), 'utf8')); if (!pids.includes(pid)) pids.push(pid) }
    try { await bench('stop') } catch (caught) { cleanupError = caught }
  }
  const alivePids = () => pids.filter(pid => { try { process.kill(pid, 0); return true } catch { return false } })
  const deadline = Date.now() + 10000
  while (alivePids().length && Date.now() < deadline) await delay(100)
  if (alivePids().length) cleanupError = new Error('Owned bench processes remain')
  if (!cleanupError && !error) rmSync(home, { recursive: true, force: true })
  writeFileSync(join(evidence, 'main-host-summary.json'), JSON.stringify({ mode: 'Real isolated DSH rc.5 host with scripted model', passed: !error && !cleanupError, home, ports, checks, cleanup: { pids, processesExited: !cleanupError, benchRemoved: !cleanupError && !error }, ...(error ? { error: error.message.split('\n')[0] } : {}), ...(cleanupError ? { cleanupError: cleanupError.message } : {}) }, null, 2) + '\n')
}
if (error || cleanupError) process.exitCode = 1
