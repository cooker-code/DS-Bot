// Verifies the actual tarball through public DSH plugin and HTTP APIs.
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createConnection } from 'node:net'
import { mkdtempSync, readFileSync, writeFileSync, openSync, closeSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const evidence = dirname(fileURLToPath(import.meta.url))
const manifest = JSON.parse(readFileSync(join(evidence, 'package-source-47.json')))
const home = mkdtempSync(join(tmpdir(), 'dsbot-package47-'))
const env = { ...process.env, DSH_HOME: home }
const delay = ms => new Promise(resolve => setTimeout(resolve, ms))
const result = { package: manifest.package, npmVersion: manifest.npmVersion, home, passed: false }
const alive = pid => { try { process.kill(pid, 0); return true } catch { return false } }
const processRows = () => execFileSync('ps', ['-axo', 'pid,ppid,pgid'], { encoding: 'utf8' }).trim().split('\n').slice(1).map(line => line.trim().split(/\s+/).map(Number))
const listening = port => new Promise(resolve => {
  const socket = createConnection({ host: '127.0.0.1', port })
  socket.once('connect', () => { socket.destroy(); resolve(true) })
  socket.once('error', () => resolve(false))
})
let host, fd, port, failure
const pids = new Set()
try {
  await new Promise((resolve, reject) => {
    const log = openSync(join(home, 'install.log'), 'w')
    const child = spawn('dsh', ['plugin', '--profile', 'web', '--config.registry=https://registry.npmjs.org/', 'add', manifest.package], { env, stdio: ['ignore', log, log] })
    const timer = setTimeout(() => { child.kill('SIGTERM'); reject(new Error('Isolated installation timed out')) }, 180_000)
    child.once('error', reject)
    child.once('exit', code => { clearTimeout(timer); closeSync(log); code === 0 ? resolve() : reject(new Error('Isolated installation exited ' + code)) })
  })
  const installed = join(home, 'profiles/web/node_modules/ds-bot')
  assert.equal(JSON.parse(readFileSync(join(installed, 'package.json'))).version, manifest.npmVersion)
  const differences = Object.entries(manifest.files).filter(([file, digest]) => !existsSync(join(installed, file)) || createHash('sha256').update(readFileSync(join(installed, file))).digest('hex') !== digest).map(([file]) => file)
  assert.deepEqual(differences, [])
  result.installedFiles = Object.keys(manifest.files).length
  fd = openSync(join(home, 'host.log'), 'w')
  host = spawn('dsh', ['web', '--no-open', '--port', '0'], { env, detached: true, stdio: ['ignore', fd, fd] })
  host.on('error', error => { failure = error })
  pids.add(host.pid)
  let login
  const deadline = Date.now() + 60_000
  while (!login && Date.now() < deadline) {
    if (failure) throw failure
    assert.ok(host.exitCode === null, 'Isolated host exited before startup')
    login = readFileSync(join(home, 'host.log'), 'utf8').match(/http:\/\/127\.0\.0\.1:(\d+)\/\?token=[^\s]+/)?.[0]
    if (!login) await delay(150)
  }
  assert.ok(login, 'Isolated host must announce its login URL')
  port = Number(new URL(login).port)
  const response = await fetch(login, { redirect: 'manual', signal: AbortSignal.timeout(10_000) })
  const cookie = response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
  assert.ok(cookie)
  const stateResponse = await fetch(`http://127.0.0.1:${port}/api/bot`, { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: 'state', payload: {} }), signal: AbortSignal.timeout(15_000) })
  const state = await stateResponse.json()
  assert.equal(state.ok, true, 'Packaged host must mount DS Bot state endpoint')
  assert.ok(state.value && typeof state.value === 'object')
  result.runtime = { publicDshVersion: execFileSync('dsh', ['--version'], { encoding: 'utf8' }).trim(), stateEndpoint: true, port, modelInvocations: 0 }
  result.passed = true
  console.log('Actual tarball: isolated installation, all files and host API passed.')
} catch (error) {
  failure = error
  result.error = error.message
  console.error(error.message)
} finally {
  if (host?.pid) {
    try {
      const rows = processRows()
      for (let changed = true; changed;) {
        changed = false
        for (const [pid, ppid, pgid] of rows) if ((pgid === host.pid || pids.has(ppid)) && !pids.has(pid)) { pids.add(pid); changed = true }
      }
      try { process.kill(-host.pid, 'SIGTERM') } catch {}
      const deadline = Date.now() + 10_000
      while ([...pids].some(alive) && Date.now() < deadline) await delay(100)
      if ([...pids].some(alive)) {
        try { process.kill(-host.pid, 'SIGKILL') } catch {}
        await delay(500)
      }
    } catch (error) { result.cleanupError = error.message }
  }
  if (fd !== undefined) closeSync(fd)
  const sanitize = value => value.replace(/([?&]token=)[^\s]+/g, '$1[redacted]')
  for (const kind of ['install', 'host']) if (existsSync(join(home, kind + '.log'))) writeFileSync(join(evidence, 'package-' + kind + '-47.log'), sanitize(readFileSync(join(home, kind + '.log'), 'utf8')))
  const remaining = [...pids].filter(alive)
  const portOpen = port ? await listening(port) : false
  result.cleanup = { pids: [...pids], remaining, portClosed: !portOpen, isolatedHomeRemoved: false }
  if (!remaining.length && !portOpen) { rmSync(home, { recursive: true, force: true }); result.cleanup.isolatedHomeRemoved = !existsSync(home) }
  result.passed = result.passed && !result.cleanupError && !remaining.length && !portOpen && result.cleanup.isolatedHomeRemoved
  writeFileSync(join(evidence, 'package-runtime-47.json'), JSON.stringify(result, null, 2) + '\n')
}
if (!result.passed) process.exitCode = 1
