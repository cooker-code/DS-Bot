import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import { build } from 'esbuild'
import { createSource } from '../src/client/sources.js'

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL('../src/client/task-reply.js', import.meta.url))],
  bundle: true, format: 'cjs', platform: 'browser', write: false, logLevel: 'silent', external: ['react'],
})
const room = { id: 'room', name: 'Data', projectCards: [
  { taskId: 'task-first', title: 'A long task title that wraps instead of stretching the controls' },
  { taskId: 'task-second', title: 'Another task' },
] }

function bench() {
  const hooks = []
  let cursor = 0
  let closed = 0
  const requests = []
  const react = {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat(Infinity) }),
    useState: initial => {
      const index = cursor++
      if (!(index in hooks)) hooks[index] = typeof initial === 'function' ? initial() : initial
      return [hooks[index], next => { hooks[index] = typeof next === 'function' ? next(hooks[index]) : next }]
    },
    useRef: current => { const index = cursor++; return hooks[index] ??= { current } },
    useId: () => 'task-update',
    useLayoutEffect() {},
  }
  const module = { exports: {} }
  runInNewContext(outputFiles[0].text, { module, exports: module.exports, require: () => react,
    crypto: { randomUUID }, requestAnimationFrame: callback => callback(),
    fetch: (path, init) => new Promise(resolve => { requests.push({ path, body: JSON.parse(init.body), resolve }) }),
  })
  let nodes
  const render = () => {
    cursor = 0
    nodes = []
    const walk = node => {
      if (!node || typeof node !== 'object') return
      nodes.push(node)
      node.children?.forEach(walk)
    }
    walk(module.exports.TaskReply({ room, close: () => { closed++ } }))
  }
  const find = match => nodes.find(match)
  const element = type => find(node => node.type === type)
  const button = label => find(node => node.type === 'button' && node.children.includes(label))
  const change = (type, value) => { element(type).props.onChange({ target: { value } }); render() }
  const submit = () => element('form').props.onSubmit({ preventDefault() {} })
  const key = (key, extra = {}) => element('form').props.onKeyDown({
    key, nativeEvent: {}, preventDefault() {}, stopPropagation() {}, ...extra,
  })
  render()
  return { ...module.exports, render, find, element, button, change, submit, key, requests, closed: () => closed }
}

test('task reply owns only its session composer and yields to host interactions', () => {
  const { installTaskReplyComposer } = bench()
  const ui = createSource({ taskReply: null })
  const entries = new Set()
  let registrations = 0
  const stop = installTaskReplyComposer({ ui, priority: -100, inject: () => ({}),
    shadow: (name, options, component) => {
      registrations++
      const entry = { name, options, component }
      entries.add(entry)
      return () => entries.delete(entry)
    },
  })
  assert.equal(entries.size, 0)
  const reply = { sessionId: 'room-part-2' }
  ui.set({ taskReply: reply })
  const [entry] = entries
  assert.equal(entry.name, 'conversation.composer')
  assert.equal(entry.options.select({ sessionId: 'room-part-2' }), reply)
  assert.equal(entry.options.select({ sessionId: 'another-group' }), null)
  assert.equal(entry.options.select({ sessionId: 'room-part-2', pendingInteraction: { kind: 'question' } }), null)
  assert.equal(entry.options.select({ sessionId: 'room-part-2', pendingInteraction: { kind: 'approval' } }), null)
  ui.set(state => ({ ...state, menu: 'elsewhere' }))
  assert.equal(registrations, 1)
  ui.set({ taskReply: null })
  assert.equal(entries.size, 0)
  ui.set({ taskReply: reply })
  stop()
  assert.equal(entries.size, 0)
  ui.set({ taskReply: { sessionId: 'room' } })
  assert.equal(entries.size, 0)
})

test('task selection and empty content gate sends; changing a task keeps the update', async () => {
  const b = bench()
  await b.submit()
  b.change('textarea', 'Details stay while selecting another task')
  await b.submit()
  assert.equal(b.requests.length, 0)
  b.change('select', 'task-first')
  assert.equal(b.element('select'), undefined)
  assert.equal(b.button('Send update').props.disabled, false)
  b.button('Change linked task').props.onClick()
  b.render()
  assert.equal(b.button('Send update').props.disabled, true)
  await b.submit()
  assert.equal(b.requests.length, 0)
  b.change('select', 'task-second')
  assert.equal(b.element('textarea').props.value, 'Details stay while selecting another task')
  b.change('textarea', '  \n ')
  assert.equal(b.button('Send update').props.disabled, true)
  await b.submit()
  assert.equal(b.requests.length, 0)
})

test('duplicate sends are blocked and failed requests preserve their identity for retry', async () => {
  const b = bench()
  b.change('select', 'task-first')
  b.change('textarea', 'Keep this update')
  const first = b.submit()
  await b.submit()
  b.render()
  assert.equal(b.requests.length, 1)
  assert.equal(b.button('Cancel').props.disabled, true)
  b.key('Escape')
  assert.equal(b.closed(), 0)
  const request = b.requests[0]
  assert.equal(request.body.endpoint, 'continue-project-task')
  assert.equal(request.body.payload.roomId, room.id)
  assert.equal(request.body.payload.taskId, 'task-first')
  request.resolve({ ok: true, json: async () => ({ ok: false, error: { code: 'bot/refused', message: 'Try again' } }) })
  await first
  b.render()
  assert.equal(b.element('textarea').props.value, 'Keep this update')
  assert.equal(b.find(node => node.props.role === 'alert').children[0], 'Try again')
  assert.equal(b.closed(), 0)
  const retry = b.submit()
  assert.equal(b.requests[1].body.payload.requestId, request.body.payload.requestId)
  b.requests[1].resolve({ ok: true, json: async () => ({ ok: true, value: true }) })
  await retry
  assert.equal(b.closed(), 1)
})

test('cancel and Escape restore normal input; composition Enter cannot submit', () => {
  const b = bench()
  b.key('Escape')
  assert.equal(b.closed(), 1)
  b.change('select', 'task-first')
  b.change('textarea', 'A new detail')
  b.button('Change linked task').props.onClick()
  b.render()
  b.key('Escape')
  b.render()
  assert.equal(b.element('select'), undefined)
  assert.equal(b.closed(), 1)
  b.key('Enter', { ctrlKey: true, nativeEvent: { isComposing: true } })
  assert.equal(b.requests.length, 0)
  b.button('Cancel').props.onClick()
  assert.equal(b.closed(), 2)
})
