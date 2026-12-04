import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import { build } from 'esbuild'

const bundle = await build({
  entryPoints: [fileURLToPath(new URL('../src/client/cells.js', import.meta.url))],
  bundle: true, format: 'cjs', platform: 'node', write: false,
  external: ['react', 'react-dom', '@deepseek-ai/dsh-client-ui-primitives'],
})
const find = (node, predicate) => Array.isArray(node) ? node.flatMap(child => find(child, predicate))
  : !node || typeof node !== 'object' ? [] : [...(predicate(node) ? [node] : []), ...find(node.children, predicate)]
function rig(archivedDiscussions) {
  const slots = [], calls = []
  let at = 0, dirty = true, effects = [], tree
  const props = { sessionId: 'r', roster: { byId: {}, roomsById: { r: { ownParts: ['old'], sessionId: 'r', archivedDiscussions }, r2: { ownParts: ['old2'], sessionId: 'r2' } } }, actions: {
    earlier: (sessionId, cursor) => new Promise((resolve, reject) => calls.push({ sessionId, cursor, resolve, reject })),
  } }
  const effect = (run, deps) => {
    const i = at++, previous = slots[i]
    if (!previous || deps.some((value, n) => value !== previous.deps[n])) effects.push(() => {
      previous?.cleanup?.(); slots[i] = { deps, cleanup: run() }
    })
  }
  const react = {
    Fragment: 'fragment', createElement: (type, props, ...children) => ({ type, props: props ?? {}, children }),
    createContext: value => ({ value }), useContext: context => context.value,
    useMemo: make => make(), useCallback: fn => fn, useId: () => 'id', useSyncExternalStore: (_, get) => get(),
    useRef: current => slots[at++] ??= { current },
    useState: initial => { const i = at++; if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial
      return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; dirty = true }] },
    useEffect: effect, useLayoutEffect: effect,
  }
  const module = { exports: {} }
  runInNewContext(bundle.outputFiles[0].text, { module, exports: module.exports, Intl, Date, TextEncoder,
    require: name => name === 'react' ? react : {}, queueMicrotask,
  })
  const render = () => { while (dirty) { dirty = false; at = 0; effects = []; tree = module.exports.EarlierParts(props); effects.forEach(run => run()) } }
  render()
  return { calls, click: () => { find(tree, node => node.type === 'button')[0].props.onClick(); render() },
    switch: sessionId => { props.sessionId = sessionId; dirty = true; render() },
    settle: async () => { await new Promise(resolve => setImmediate(resolve)); render() },
    items: () => find(tree, node => node.type?.name === 'ChatRows')[0].props.items,
  }
}
test('earlier history stays idle until requested, retries failures and ignores a late response after switching groups', async () => {
  const view = rig()
  assert.equal(view.calls.length, 0)
  view.click()
  assert.equal(view.calls.length, 1)
  view.calls[0].reject(new Error('offline')); await view.settle()
  view.click(); assert.equal(view.calls.length, 2)
  view.switch('r2')
  view.calls[1].resolve({ items: [{ kind: 'user', text: 'wrong room' }], cursor: null }); await view.settle()
  assert.equal(view.items().length, 0)
  view.click()
  view.calls[2].resolve({ items: [{ kind: 'user', text: '完整历史' }], cursor: { part: 0, beforeSeq: 7 } }); await view.settle()
  assert.equal(view.items()[0].text, '完整历史')
  view.click()
  assert.equal(view.calls[3].cursor.beforeSeq, 7)
  view.calls[3].resolve({ items: [{ kind: 'user', text: '更早' }], cursor: null }); await view.settle()
  assert.deepEqual(Array.from(view.items(), row => row.text), ['更早', '完整历史'])
})

test('old archive markers keep earlier discussion messages and replies visible without menus', async () => {
  const view = rig([{ id: 'old/1', part: 'old', turn: 1 }])
  view.click()
  view.calls[0].resolve({ partIndex: 0, items: [
    { kind: 'user', text: '原始问题', turn: 1 },
    { kind: 'bot', text: '原始回复', turn: 1 },
  ], cursor: null })
  await view.settle()
  assert.deepEqual(Array.from(view.items(), row => [row.kind, row.text]), [['user', '原始问题'], ['bot', '原始回复']])
})
