import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import { build } from 'esbuild'

const react = {
  createElement: (type, props, ...children) => ({ type, props: { ...props, children: children.flat(Infinity) } }),
  useState: initial => [initial === null ? { left: 8, top: 8 } : initial, () => {}],
  useRef: current => ({ current }), useEffect() {}, useLayoutEffect() {}, useMemo: make => make(),
  useCallback: fn => fn, createContext: () => ({}), Fragment: Symbol('Fragment'),
}
const { outputFiles } = await build({ entryPoints: [fileURLToPath(new URL('../src/client/task-role-settings.js', import.meta.url))],
  bundle: true, write: false, format: 'cjs', platform: 'browser', external: ['react', 'react-dom', '@deepseek-ai/*'] })
const module = { exports: {} }
runInNewContext(outputFiles[0].text, { module, exports: module.exports, document: { body: {} },
  require: name => name === 'react' ? react : name === 'react-dom' ? { createPortal: node => node } : {} })
const walk = node => !node || typeof node !== 'object' ? [] : [node, ...(node.props?.children ?? []).flatMap(walk)]
const setup = (overrides = {}) => {
  const writes = []
  const props = { member: { id: 'dev', name: 'Ada' }, room: { admin: 'admin', members: ['admin', 'dev'], projectAssistantId: null },
    roleState: { roles: [{ id: 'development', name: 'Development' }, { id: 'git-integration', name: 'Git integration' }], bindings: {}, busy: false,
      selectedFor: () => ['development', 'git-integration'], toggle: (...args) => writes.push(args) },
    hasAdmin: true, disabled: false, update: async patch => writes.push(patch), ...overrides }
  return { props, writes, nodes: walk(module.exports.MemberRoleMenu(props)) }
}

test('the member menu preserves multiple professional roles and uses separate appointment writes', async () => {
  const { nodes, writes } = setup()
  const selected = nodes.filter(node => node.props.role === 'menuitemcheckbox' && node.props['aria-checked'])
  assert.equal(selected.length, 2)
  selected[1].props.onClick()
  assert.deepEqual(writes[0], ['dev', 'git-integration'])
  const appointment = nodes.find(node => node.props.role === 'menuitemcheckbox' && walk(node).some(child => child.props?.children?.includes('Admin')))
  await appointment.props.onClick()
  assert.equal(writes[1].admin, 'dev')
})

test('an unresolved group administrator cannot receive an assistant appointment', () => {
  const { nodes } = setup({ hasAdmin: false, room: { admin: 'missing', members: ['dev'] } })
  const assistant = nodes.find(node => node.props.role === 'menuitemcheckbox' && walk(node).some(child => child.props?.children?.includes('Task assistant')))
  assert.equal(assistant.props.disabled, true)
  const valid = setup().nodes.find(node => node.props.role === 'menuitemcheckbox' && walk(node).some(child => child.props?.children?.includes('Task assistant')))
  assert.equal(valid.props.disabled, false)
})

test('a read-only host cannot change either appointments or professional roles', () => {
  const { nodes } = setup({ disabled: true })
  assert.ok(nodes.filter(node => node.type === 'button').every(node => node.props.disabled === true))
})


test('the role menu has one flat checkbox list and no empty-role option', () => {
  const { nodes } = setup()
  assert.equal(nodes.filter(node => node.props.role === 'menuitemcheckbox').length, 4)
  assert.equal(nodes.some(node => ['separator', 'presentation', 'menuitemradio'].includes(node.props.role)), false)
  assert.equal(nodes.some(node => node.props.children.includes('No special appointment')), false)
})

test('clicking a selected administrator or assistant removes it and preserves professional roles', async () => {
  for (const [room, label, expected] of [
    [{ admin: 'dev', members: ['admin', 'dev'], projectAssistantId: 'admin' }, 'Admin', { admin: null, projectAssistantId: null }],
    [{ admin: 'admin', members: ['admin', 'dev'], projectAssistantId: 'dev' }, 'Task assistant', { projectAssistantId: null }],
  ]) {
    const { nodes, writes } = setup({ room })
    const item = nodes.find(node => node.props.role === 'menuitemcheckbox' && walk(node).some(child => child.props?.children?.includes(label)))
    assert.equal(item.props['aria-checked'], true)
    await item.props.onClick()
    assert.deepEqual(JSON.parse(JSON.stringify(writes)), [expected])
  }
})

test('an invalid assistant binding can still be unchecked when the administrator is missing', async () => {
  const { nodes, writes } = setup({ hasAdmin: false, room: { admin: 'missing', members: ['dev'], projectAssistantId: 'dev' } })
  const item = nodes.find(node => node.props.role === 'menuitemcheckbox' && walk(node).some(child => child.props?.children?.includes('Task assistant')))
  assert.equal(item.props.disabled, false)
  await item.props.onClick()
  assert.equal(writes[0].projectAssistantId, null)
})


test('an invalid double appointment never enables the assistant option on the administrator', () => {
  const { nodes } = setup({ room: { admin: 'dev', members: ['dev'], projectAssistantId: 'dev' } })
  const item = nodes.find(node => node.props.role === 'menuitemcheckbox' && walk(node).some(child => child.props?.children?.includes('Task assistant')))
  assert.equal(item.props.disabled, true)
  assert.equal(item.props['aria-checked'], false)
})
