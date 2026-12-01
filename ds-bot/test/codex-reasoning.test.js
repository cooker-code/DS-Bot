import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CodexEngine } from '../src/host/local-agents/codex.js'

function session() {
  const engine = new CodexEngine('test', { name: 'Codex' }, { findExecutable: path => path })
  const events = []
  const thread = engine.threadFor('session')
  thread.threadId = 'thread'
  thread.push = event => events.push(event)
  const notice = (method, params = {}) => engine.onNotice(method, { threadId: 'thread', turnId: 'turn', ...params })
  notice('turn/started', { turn: { id: 'turn' } })
  const item = (id, summary = [], content = [], method = 'item/completed') => notice(method, { item: { id, type: 'reasoning', summary, content } })
  const summary = (delta, summaryIndex = 0, itemId = 'r') => notice('item/reasoning/summaryTextDelta', { itemId, summaryIndex, delta })
  const content = (delta, contentIndex = 0, itemId = 'r') => notice('item/reasoning/textDelta', { itemId, contentIndex, delta })
  return { engine, thread, events, notice, item, summary, content, text: () => events.filter(e => e.type === 'thought').map(e => e.text).join('') }
}

test('Codex forwards summary-only snapshots, with paragraph and item boundaries', () => {
  const s = session()
  s.item('one', ['**First**', 'Paragraph two'])
  s.item('two', ['Last'])
  assert.equal(s.text(), '**First**\n\nParagraph two\n\nLast')
})

test('Codex emits summary chunks immediately, then only the completed tail once', () => {
  const s = session()
  s.item('r', [], [], 'item/started')
  s.summary('**Inspect')
  assert.equal(s.text(), '**Inspect')
  s.summary('ing**')
  s.notice('item/reasoning/summaryPartAdded', { itemId: 'r', summaryIndex: 1 })
  s.summary('Second', 1)
  s.item('r', ['**Inspecting**', 'Second paragraph'])
  s.item('r', ['**Inspecting**', 'Second paragraph'])
  s.summary('late')
  assert.equal(s.text(), '**Inspecting**\n\nSecond paragraph')
})

test('Codex supports raw text streams and legacy item text without concatenating paragraphs', () => {
  const s = session()
  s.content('A')
  s.content('B')
  s.content('C', 1)
  s.item('r', [], ['AB', 'CD'])
  s.notice('item/completed', { item: { id: 'legacy', type: 'reasoning', text: 'Legacy' } })
  assert.equal(s.text(), 'AB\n\nCD\n\nLegacy')
})

test('summary and raw content are alternative representations, never duplicate streams', () => {
  const s = session()
  s.item('snapshot', ['Readable summary'], ['Raw thought'])
  s.summary('Readable ', 0, 'r')
  s.content('Raw thought')
  s.summary('stream')
  s.item('r', ['Readable stream'], ['Raw thought'])
  assert.equal(s.text(), 'Readable summary\n\nReadable stream')
  // If raw content arrived first, keep it stable when a summary arrives later.
  s.content('Content first', 0, 'raw')
  s.summary('Summary later', 0, 'raw')
  s.item('raw', ['Summary later'], ['Content first'])
  assert.equal(s.text(), 'Readable summary\n\nReadable stream\n\nContent first')
})

test('snapshot-only start/completed events do not duplicate text and empty items add nothing', () => {
  const s = session()
  s.item('empty')
  s.item('r', ['Prefix'], [], 'item/started')
  s.item('r', ['Prefix'], [], 'item/started')
  s.item('r', ['Prefix and tail'])
  assert.equal(s.text(), 'Prefix and tail')
})

test('out-of-order section indices wait for the earlier section', () => {
  const s = session()
  s.summary('Second', 1)
  assert.equal(s.text(), '')
  s.summary('First')
  s.item('r', ['First', 'Second'])
  assert.equal(s.text(), 'First\n\nSecond')
})

test('late turns and other threads cannot pollute the current reasoning; completed state is released', () => {
  const s = session()
  s.summary('One')
  s.notice('turn/completed', { turn: { id: 'turn', status: 'completed' } })
  assert.equal(s.thread.reasoning, undefined)
  s.summary('late')
  s.notice('turn/started', { turn: { id: 'next' } })
  s.summary('still late')
  s.notice('item/reasoning/summaryTextDelta', { turnId: 'next', itemId: 'r', summaryIndex: 0, delta: 'Two' })
  s.notice('item/reasoning/summaryTextDelta', { threadId: 'other', turnId: 'next', itemId: 'r', summaryIndex: 0, delta: 'Wrong' })
  assert.deepEqual(s.events.filter(e => e.type === 'thought').map(e => [e.turnId, e.text]), [['turn', 'One'], ['next', 'Two']])
  s.notice('turn/completed', { turn: { id: 'next', status: 'failed', error: { message: 'Test failure' } } })
  assert.equal(s.thread.reasoning, undefined)
})

test('cancel, forgetting a session, and engine close release reasoning buffers', async () => {
  const s = session()
  s.summary('One')
  s.engine.cancel(s.thread)
  assert.equal(s.thread.reasoning, undefined)
  s.summary('After cancellation')
  assert.equal(s.text(), 'One')
  s.engine.activateTurn(s.thread, 'next')
  s.engine.forget('session')
  assert.equal(s.thread.reasoning, undefined)
  assert.equal(s.engine.threads.size, 0)
  const other = s.engine.threadFor('another')
  s.engine.activateTurn(other, 'last')
  await s.engine.close()
  assert.equal(other.reasoning, undefined)
})
