import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Context } from '@deepseek-ai/cordis'
import { inject } from '../src/host/entry.js'
import { inject as pluginInject } from '../plugin.js'

test('loaded plugin entry declares the same required workingDirectory service', () => {
  assert.equal(pluginInject, inject)
  assert.ok(inject.includes('workingDirectory'))
  assert.equal(inject.filter(name => name === 'workingDirectory').length, 1)
})

for (const delayed of [false, true]) {
  test(`entry injection exposes workingDirectory (${delayed ? 'late' : 'ready'} service)`, async () => {
    const root = new Context()
    const directories = new Map()
    const service = {
      async set(agent, path) { directories.set(agent.id, path) },
      get(agent) { return directories.get(agent.id) },
    }
    const activated = Promise.withResolvers()
    let disposed = 0
    let activations = 0
    let injected
    try {
      for (const name of inject.filter(name => name !== 'workingDirectory')) root.provide(name, {})
      if (!delayed) root.provide('workingDirectory', service)
      await root.plugin(Object.assign(ctx => {
        activations++
        injected = ctx.workingDirectory
        activated.resolve()
        return () => { disposed++ }
      }, { inject: pluginInject }))
      if (delayed) {
        assert.equal(activations, 0, 'entry must wait for its required workingDirectory dependency')
        root.provide('workingDirectory', service)
        await activated.promise
      }
      assert.equal(activations, 1)
      assert.ok(injected, 'workingDirectory must be accessible inside the injected plugin context')
      const agent = { id: 'repair-test-session' }
      await injected.set(agent, '/test/isolated-worktree')
      assert.equal(injected.get(agent), '/test/isolated-worktree')
    } finally {
      await root.fiber.dispose()
      directories.clear()
    }
    assert.equal(disposed, 1)
    assert.equal(directories.size, 0)
  })
}
