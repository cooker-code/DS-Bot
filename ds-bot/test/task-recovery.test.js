import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const { outputFiles } = await build({ entryPoints: [fileURLToPath(new URL('../src/client/task-recovery.js', import.meta.url))],
  bundle: true, format: 'cjs', write: false, external: ['react'] })
const module = { exports: {} }
runInNewContext(outputFiles[0].text, { module, exports: module.exports, require: () => ({ createElement: (type, props, ...children) => ({ type, props, children }) }) })
const { recoveryStatusLabel, TaskRecoveryProgress } = module.exports
const words = node => typeof node === 'string' ? node : Array.isArray(node) ? node.map(words).join(' ') : node?.children?.map(words).join(' ') ?? ''

test('repair work explains a blocked card without claiming the feature started or completed', () => {
  const recovery = { state: 'working', workRef: 'W25', ownerId: 'dev', functionStarted: false, waitingFor: 'Repair installed; runtime reload is still unverified.' }
  assert.match(recoveryStatusLabel({ status: 'blocked', recovery }), /resolution in progress/)
  assert.equal(recoveryStatusLabel({ status: 'active', recovery }), undefined)
  const text = words(TaskRecoveryProgress({ recovery, roster: { byId: { dev: { name: 'Developer' } } } }))
  assert.match(text, /W25.*Developer/)
  assert.match(text, /original task has not started/)
  assert.match(text, /runtime reload is still unverified/)
  assert.match(text, /does not complete/)
})
