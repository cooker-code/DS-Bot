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
const requests = []
const module = { exports: {} }
runInNewContext(outputFiles[0].text, { fetch: async (_url, options) => { requests.push(JSON.parse(options.body)); return { ok: true, json: async () => ({ ok: true, value: {} }) } }, module, exports: module.exports, document: { body: {} },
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

function rolePage(readOnly = false) {
  const catalog = {
    roles: [
      { id: 'development', name: 'Development' }, { id: 'testing', name: 'Testing' },
      { id: 'coordination', name: 'Task assistant', protected: true }, { id: 'reception', name: 'Reception', protected: true },
    ],
    prompts: [{ roleId: 'development', version: 1, content: 'Current instructions' }],
    apiBindings: [{ roleId: 'development', version: 1, actions: ['start', 'checkpoint', 'submit', 'block'] }],
  }
  const cells = [], original = react.useState
  let slot = 0
  react.useState = initial => {
    const index = slot++
    if (!(index in cells)) cells[index] = index === 1 ? catalog : index === 4 ? 'reception' : initial
    return [cells[index], next => { cells[index] = typeof next === 'function' ? next(cells[index]) : next }]
  }
  const render = () => { slot = 0; return walk(module.exports.RoleDefinitionsPage({ readOnly })) }
  return { render, restore: () => { react.useState = original } }
}

test('role definitions show one selected role and put administrator and assistant first', () => {
  const page = rolePage()
  try {
    const selector = () => page.render().find(node => node.type === 'select')
    assert.deepEqual(selector().props.children.map(node => node.props.value), ['reception', 'coordination', 'development', 'testing'])
    const roles = () => page.render().filter(node => node.type.name === 'RoleDefinition')
    assert.equal(roles().length, 1)
    assert.equal(roles()[0].props.role.id, 'reception')
    selector().props.onChange({ target: { value: 'development' } })
    assert.equal(roles().length, 1)
    assert.equal(roles()[0].props.role.id, 'development')
  } finally { page.restore() }
})

test('switching roles waits for every open editor, and read-only users can still browse', () => {
  const page = rolePage(true)
  try {
    const selector = () => page.render().find(node => node.type === 'select')
    const change = page.render().find(node => node.type.name === 'RoleDefinition').props.onEditingChange
    assert.equal(selector().props.disabled, false)
    assert.equal(page.render().some(node => node.type === 'button' && node.props.children.includes('Add role')), false)
    change('description', true); change('prompt', true); change('description', false)
    assert.equal(selector().props.disabled, true)
    change('prompt', false)
    assert.equal(selector().props.disabled, false)
  } finally { page.restore() }
})

test('role instructions stay readable without a tool selector or task action list', () => {
  const page = rolePage()
  try {
    page.render().find(node => node.type === 'select').props.onChange({ target: { value: 'development' } })
    const prompt = page.render().find(node => node.type.name === 'RolePrompt')
    const definition = page.render().find(node => node.type.name === 'RoleDefinition')
    react.useState = initial => [initial, () => {}]
    const nodes = walk(prompt.type(prompt.props))
    assert.equal(nodes.some(node => node.type === 'details' || node.type === 'summary' || node.type === 'code'), false)
    assert.equal(nodes.find(node => node.type.name === 'MarkdownSetting').props.value, 'Current instructions')
    assert.equal(nodes.some(node => node.type === 'li' || node.props['aria-label'] === 'Task actions'), false)
    const fields = walk(definition.type(definition.props))
    assert.equal(fields.some(node => node.props.children.includes('Allowed tools') || node.props.children.includes('Use all available tools')), false)
  } finally { page.restore() }
})


test('editing role details preserves existing tool restrictions by omitting them from the write', async () => {
  const page = rolePage()
  try {
    page.render().find(node => node.type === 'select').props.onChange({ target: { value: 'development' } })
    const definition = page.render().find(node => node.type.name === 'RoleDefinition')
    const props = { ...definition.props, role: { ...definition.props.role, version: 7, tools: ['read_file'] } }
    const cells = []; let slot = 0
    react.useState = initial => { const index = slot++; if (!(index in cells)) cells[index] = initial; return [cells[index], value => { cells[index] = value }] }
    const render = () => { slot = 0; return walk(definition.type(props)) }
    render().find(node => node.type === 'button' && node.props.children.includes('Edit role')).props.onClick()
    const fields = render()
    assert.equal(fields.some(node => node.type === 'input' && node.props.type === 'search'), false)
    await fields.find(node => node.type === 'button' && node.props.children.includes('Save changes')).props.onClick()
    const write = requests.at(-1)
    assert.equal(write.endpoint, 'update-task-role-definition')
    assert.equal(write.payload.expectedVersion, 7)
    assert.equal(Object.hasOwn(write.payload, 'tools'), false)
  } finally { page.restore() }
})

test('protected roles expose description and instruction editors without an empty role editor', () => {
  const page = rolePage()
  try {
    const definition = page.render().find(node => node.type.name === 'RoleDefinition')
    react.useState = initial => [initial, () => {}]
    const fields = walk(definition.type(definition.props))
    assert.equal(fields.some(node => node.type === 'button' && node.props.children.includes('Edit role')), false)
    assert.equal(fields.find(node => node.type.name === 'MarkdownSetting').props.readOnly, false)
  } finally { page.restore() }
})


test('deleting a role requires confirmation, locks editors, and submits the current version', async () => {
  const page = rolePage()
  try {
    page.render().find(node => node.type === 'select').props.onChange({ target: { value: 'development' } })
    const deletion = page.render().find(node => node.type.name === 'RoleDeletion')
    const props = { ...deletion.props, role: { ...deletion.props.role, version: 4 } }
    const cells = []; let slot = 0
    react.useState = initial => { const index = slot++; if (!(index in cells)) cells[index] = initial; return [cells[index], value => { cells[index] = value }] }
    const render = () => { slot = 0; return walk(deletion.type(props)) }
    const before = requests.length
    render().find(node => node.props.children.includes('Delete role')).props.onClick()
    assert.equal(requests.length, before)
    const confirm = render()
    assert.equal(confirm.some(node => node.props.role === 'status' && node.props.children[0].includes('History is kept')), true)
    await confirm.find(node => node.props.children.includes('Delete role')).props.onClick()
    assert.equal(requests.at(-1).endpoint, 'delete-task-role-definition')
    assert.equal(requests.at(-1).payload.expectedVersion, 4)
    assert.equal(requests.at(-1).payload.roleId, 'development')
  } finally { page.restore() }
})

test('protected and read-only roles expose no delete operation', () => {
  for (const readOnly of [false, true]) {
    const page = rolePage(readOnly)
    try {
      const deletion = page.render().find(node => node.type.name === 'RoleDeletion')
      react.useState = initial => [initial, () => {}]
      assert.equal(deletion.type(deletion.props), null)
    } finally { page.restore() }
  }
})
