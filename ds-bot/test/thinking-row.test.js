import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import { build } from 'esbuild'

const require = createRequire(join(process.env.DSH_HARNESS ?? fileURLToPath(new URL('../dev/harness/', import.meta.url)), 'package.json'))
const { JSDOM } = require('jsdom')
const React = require('react')
const { act } = React
const dom = new JSDOM('<!doctype html><body><div id="root"></div></body>')
const saved = new Map()
for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, navigator: dom.window.navigator, IS_REACT_ACT_ENVIRONMENT: true })) {
  saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key))
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value })
}
const { createRoot } = require('react-dom/client')
const root = createRoot(document.getElementById('root'))
const mdCalls = []
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL('../src/client/cells.js', import.meta.url))],
  bundle: true, platform: 'node', format: 'cjs', write: false,
  external: ['react', 'react-dom', '@deepseek-ai/dsh-client-ui-primitives'],
})
const module = { exports: {} }
const resizeCallbacks = new Set()
class ResizeObserver {
  constructor(callback) { this.callback = callback; resizeCallbacks.add(callback) }
  observe() {}
  disconnect() { resizeCallbacks.delete(this.callback) }
}
runInNewContext(outputFiles[0].text, {
  module, exports: module.exports, window, document, Intl, Date, TextEncoder, setTimeout, clearTimeout, ResizeObserver,
  require: name => name === '@deepseek-ai/dsh-client-ui-primitives'
    ? { MarkdownText: props => { mdCalls.push(props); return React.createElement('div', { className: 'md_markdown' }, props.text) } }
    : require(name),
})
const { ThinkingRow } = module.exports
const render = props => act(async () => { root.render(React.createElement(ThinkingRow, props)); await new Promise(resolve => setTimeout(resolve, 0)) })
const click = element => act(async () => { element.click(); await new Promise(resolve => setTimeout(resolve, 0)) })
const scroll = (box, top) => act(() => { box.scrollTop = top; box.dispatchEvent(new window.Event('scroll')) })
const find = selector => document.querySelector(selector)
const sample = '**START**\n\n' + 'A complete paragraph.\n\n'.repeat(35) + '**END**'
const props = { text: sample, viewKey: 'thinking-ui:1', live: true }

// jsdom has no layout engine; fix the scroll geometry. Real CSS sizing and
// Markdown rendering are checked separately in the isolated DSH Web browser.
let contentHeight = 900
function geometry(box) {
  Object.defineProperty(box, 'clientHeight', { configurable: true, get: () => box.hasAttribute('data-full') ? contentHeight : Math.min(contentHeight, 140) })
  Object.defineProperty(box, 'scrollHeight', { configurable: true, get: () => contentHeight })
}

after(async () => {
  await act(() => root.unmount())
  dom.window.close()
  for (const [key, descriptor] of saved) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor)
    else delete globalThis[key]
  }
})

test('thinking expands to the complete Markdown source and restores compact mode', async () => {
  await render(props)
  assert.equal(find('details').open, false)
  assert.equal(find('.md_markdown'), null)
  geometry(find('.bt-think-text'))
  await click(find('summary'))
  assert.equal(mdCalls.at(-1).text, sample)
  assert.equal(mdCalls.at(-1).streaming, true)
  const box = find('.bt-think-text')
  assert.equal(box.scrollTop, 900)
  assert.equal(find('.bt-think-more').textContent, 'Show full thinking')
  await click(find('.bt-think-more'))
  assert.equal(box.hasAttribute('data-full'), true)
  assert.equal(box.scrollTop, 0)
  assert.equal(box.hasAttribute('data-fade'), false)
  assert.equal(find('.bt-think-more').getAttribute('aria-expanded'), 'true')
  assert.ok(find('.md_markdown').textContent.startsWith('**START**'))
  assert.ok(find('.md_markdown').textContent.endsWith('**END**'))
  await render({ ...props, text: sample + '\n\nNew tail' })
  assert.equal(box.scrollTop, 0)
  await click(find('.bt-think-more'))
  assert.equal(box.hasAttribute('data-full'), false)
  assert.equal(find('.bt-think-more').getAttribute('aria-expanded'), 'false')
})

test('compact live thinking follows the tail until the reader scrolls up', async () => {
  const box = find('.bt-think-text')
  scroll(box, 760)
  await render({ ...props, text: sample + '\nA' })
  assert.equal(box.scrollTop, 900)
  scroll(box, 100)
  await render({ ...props, text: sample + '\nB' })
  assert.equal(box.scrollTop, 100)
  assert.equal(box.getAttribute('data-fade'), 'both')
})

test('full view survives step remounts within a turn, with no clipping or tail jump', async () => {
  await click(find('.bt-think-more'))
  await act(() => root.render(null))
  await render({ ...props, live: false })
  const box = find('.bt-think-text')
  assert.equal(find('details').open, true)
  assert.equal(box.hasAttribute('data-full'), true)
  assert.equal(box.hasAttribute('data-fade'), false)
  assert.equal(box.scrollTop, 0)
  assert.equal(mdCalls.at(-1).streaming, false)
})

test('a different turn remains folded and settled opening starts from the beginning', async () => {
  await act(() => root.render(null))
  await render({ ...props, viewKey: 'thinking-ui:2', live: false })
  const box = find('.bt-think-text')
  geometry(box)
  assert.equal(find('details').open, false)
  assert.equal(box.hasAttribute('data-full'), false)
  await click(find('summary'))
  assert.equal(box.scrollTop, 0)
  await click(find('summary'))
  assert.equal(find('details').open, false)
})

test('a narrower layout reveals the full-view control when previously short thinking overflows', async () => {
  await act(() => root.render(null))
  contentHeight = 100
  await render({ text: 'A paragraph', viewKey: 'thinking-ui:3', live: false })
  geometry(find('.bt-think-text'))
  await click(find('summary'))
  assert.equal(find('.bt-think-more'), null)
  contentHeight = 400
  await act(() => { for (const callback of resizeCallbacks) callback() })
  assert.equal(find('.bt-think-more').textContent, 'Show full thinking')
  await click(find('.bt-think-more'))
  assert.equal(find('.bt-think-text').hasAttribute('data-full'), true)
})
