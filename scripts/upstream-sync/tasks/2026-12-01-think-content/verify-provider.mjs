// Controlled public Responses replay; no credentials, daily sessions, or inference I/O.
// DSH_HARNESS must point to the project's npm test harness with DSH 0.2.2-rc.5.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire, registerHooks } from 'node:module'
import { resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { turnReasoning } from '../../../../ds-bot/src/client/turn-reasoning.js'

const root = fileURLToPath(new URL('../../../../', import.meta.url))
assert.ok(process.env.DSH_HARNESS, 'Set DSH_HARNESS to the public npm test dependencies')
const dependencies = resolve(process.env.DSH_HARNESS, 'node_modules')
const dshPackage = resolve(dependencies, '@deepseek-ai/dsh-llm-pi-ai')
const piPackage = resolve(dependencies, '@earendil-works/pi-ai')
const dshVersion = JSON.parse(readFileSync(resolve(dshPackage, 'package.json'), 'utf8')).version
const piVersion = JSON.parse(readFileSync(resolve(piPackage, 'package.json'), 'utf8')).version
assert.equal(dshVersion, '0.2.2-rc.5')
assert.equal(piVersion, '1.7.0')
const require = createRequire(resolve(root, 'ds-bot/package.json'))
const { transformSync } = require('esbuild')
const sourcePrefix = pathToFileURL(resolve(dshPackage, 'src')).href + '/'
// These public ./src/* exports are TypeScript. Transform only this test package;
// never load the installed desktop app or alter any dependency files.
registerHooks({
  load(url, context, nextLoad) {
    if (!url.startsWith(sourcePrefix) || !url.endsWith('.ts')) return nextLoad(url, context)
    return {
      format: 'module', shortCircuit: true,
      source: transformSync(readFileSync(fileURLToPath(url), 'utf8'), { loader: 'ts', format: 'esm', target: 'node24' }).code,
    }
  },
})
const { processResponsesStream } = await import(pathToFileURL(resolve(piPackage, 'dist/api/openai-responses-shared.js')).href)
const { toStreamChunks } = await import(pathToFileURL(resolve(dshPackage, 'src/stream.ts')).href)
const iterable = async function* (items) { yield* items }
const model = {
  api: 'openai-codex-responses', provider: 'openai-codex', id: 'synthetic-model',
  contextWindow: 128000,
  cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
}
const cases = [
  { name: 'streamed-paragraphs', parts: ['**标题一**\n\nBODY_START 正文第一段。\n\n第二段 BODY_END。'], streamed: true },
  { name: 'completion-only-paragraphs', parts: ['**完成快照**\n\nFINAL_BODY_START 正文只在完成事件返回。 FINAL_BODY_END'], streamed: false },
  { name: 'multiple-summary-parts', parts: ['**分段一**\n\n第一段正文。', '**分段二**\n\n第二段正文。'], streamed: true },
  { name: 'headings-only', parts: ['**标题一**', '**标题二**', '**标题三**'], streamed: true },
]
const results = []
for (const fixture of cases) {
  const summary = fixture.parts.map(text => ({ type: 'summary_text', text }))
  const item = { id: 'rs_synthetic', type: 'reasoning', summary, content: null }
  const events = [{ type: 'response.output_item.added', output_index: 0, item: { ...item, summary: [] } }]
  if (fixture.streamed) {
    for (const [summary_index, text] of fixture.parts.entries()) {
      const split = Math.floor(text.length / 2)
      for (const delta of [text.slice(0, split), text.slice(split)]) {
        events.push({ type: 'response.reasoning_summary_text.delta', output_index: 0, summary_index, delta })
      }
      events.push({ type: 'response.reasoning_summary_part.done', output_index: 0, summary_index, part: summary[summary_index] })
    }
  }
  events.push({ type: 'response.output_item.done', output_index: 0, item })
  events.push({ type: 'response.completed', response: { id: 'resp_synthetic', status: 'completed', output: [item] } })
  const message = {
    role: 'assistant', ...model, model: model.id, content: [], stopReason: 'stop', timestamp: 0,
    usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { ...model.cost, total: 0 } },
  }
  const piEvents = []
  await processResponsesStream(iterable(events), message, { push: event => piEvents.push(structuredClone(event)) }, model)
  piEvents.push({ type: 'done', reason: 'stop', message })
  const chunks = []
  for await (const chunk of toStreamChunks(iterable(piEvents), model.contextWindow)) chunks.push(chunk)
  assert.equal(chunks.at(-1).reason.kind, 'stop')
  const blocks = chunks.filter(chunk => chunk.type === 'block-end' && chunk.block.type === 'reasoning')
    .map(chunk => ({ kind: 'reasoning', text: chunk.block.text }))
  const step = { step: 1, turn: 1, status: 'done', blocks }
  const expected = fixture.parts.join('\n\n')
  const actual = turnReasoning([step], step)
  assert.equal(actual, expected, fixture.name)
  const streamed = chunks.filter(chunk => chunk.type === 'reasoning-delta').map(chunk => chunk.text).join('')
  if (fixture.streamed) assert.equal(streamed, expected + '\n\n', fixture.name + ' deltas')
  results.push({ name: fixture.name, pass: true, receivedCharacters: expected.length,
    aggregatedCharacters: actual.length, reasoningDeltaCount: chunks.filter(chunk => chunk.type === 'reasoning-delta').length })
}
const result = { scope: 'controlled replay of the provider parser, DSH chunk conversion and DS Bot aggregation; no session persistence or daily inference I/O', dshVersion, piVersion, results }
writeFileSync(new URL('evidence/provider-replay-results.json', import.meta.url), JSON.stringify(result, null, 2) + '\n')
console.log(JSON.stringify(result, null, 2))
