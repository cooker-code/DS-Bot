// Read-only counterexamples for documentation claims; no team, network or disk writes.
import assert from 'node:assert/strict'
import { linesFor } from '../../../ds-bot/src/host/steward.js'
import { install } from '../../../ds-bot/src/host/models.js'
import { completeRelatedCards } from '../../../ds-bot/src/host/project-plan.js'

const thresholds = linesFor({ window: 1_000_000, reserve: 8_000, checkRatio: 0.8 })
assert.equal(thresholds.check, 380_000)
assert.notEqual(thresholds.check, Math.floor(thresholds.usable * 0.8))

const rt = {
  ctx: {
    llm: {
      listProviders: () => [{ id: 'missing' }, { id: 'ready' }],
      listModels: async () => [{ id: 'model' }],
    },
    get: () => undefined,
  },
  state: { bots: {}, prefs: { defaultBotModel: 'missing/model' } },
  missingKeys: async () => new Set(['missing']),
}
install(rt)
const preferred = await rt.defaultBotModel()
const fallback = await rt.defaultModel()
assert.equal(preferred, 'missing/model')
assert.equal(fallback, 'ready/model')
assert.equal(rt.isUsable(preferred), false)

const related = { parent: { status: 'done' }, child: { parentTaskId: 'parent', status: 'active' } }
assert.equal(completeRelatedCards(related), false)
assert.equal(related.child.status, 'active')

console.log(JSON.stringify({
  scope: 'isolated module calls with fake model catalog; no DSH runtime or real account',
  context: { input: { window: 1_000_000, reserve: 8_000, checkRatio: 0.8 }, actual: thresholds },
  missingKeyDefault: { teamPreferred: rt.state.prefs.defaultBotModel, actualCreateDefault: preferred, usableFallback: fallback, actualCreateDefaultUsable: rt.isUsable(preferred) },
  relatedCompletion: { parent: related.parent.status, child: related.child.status },
}, null, 2))
