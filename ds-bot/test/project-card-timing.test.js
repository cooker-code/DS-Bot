import assert from 'node:assert/strict'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { projectCardSummary } from '../src/host/project-tasks.js'

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL('../src/client/task-board.js', import.meta.url))],
  bundle: true, format: 'cjs', write: false, external: ['react', 'react-dom'],
})
const react = {
  createElement: (type, props, ...children) => ({ type, props, children }),
  useState: initial => [typeof initial === 'function' ? initial() : initial, () => {}],
  useRef: current => ({ current }), useEffect() {}, useId: () => 'task-help',
}
const module = { exports: {} }
runInNewContext(outputFiles[0].text, { module, exports: module.exports, require: () => react })
const { TaskBoard } = module.exports
function find(node, predicate) {
  if (!node || typeof node !== 'object') return
  if (predicate(node)) return node
  for (const child of node.children.flat(Infinity)) {
    const found = find(child, predicate)
    if (found) return found
  }
}
function renderCard(card) {
  const view = TaskBoard({ room: { projectCards: [projectCardSummary(card)] }, roster: {}, actions: {}, onOpen() {} })
  const component = find(view, n => n.props?.card)
  return component.type(component.props)
}
function row(card) {
  const rendered = renderCard(card)
  const labels = find(rendered, n => n.props?.className === 'bt-project-statuses')
  const times = find(rendered, n => n.props?.className === 'bt-project-times')
  assert.ok(find(rendered, n => n.props?.className === 'bt-project-arrow'))
  return { labels: Array.from(labels.children.filter(Boolean), n => n.children[0]), times: times && Array.from(times.children, n => n.children[0]) }
}

test('the project board counts saved cards, hiding unassigned intakes while keeping member entries visible', () => {
  const room = { notice: '[taskId]', pendingIntakes: [{ id: 'q', title: 'Question', status: 'clarify' }] }
  const render = () => TaskBoard({ room, roster: {}, actions: {} })
  const count = view => find(view, n => n.props?.className === 'bt-tasks-count').children[0]
  assert.equal(count(render()), 0)
  assert.equal(find(render(), n => n.props?.['data-status'] === 'clarify'), undefined)
  assert.equal(find(render(), n => n.type === 'button' && n.children[0] === 'Edit'), undefined)
  assert.ok(find(render(), n => n.props?.className?.includes('bt-tasks-empty')))
  room.projectCards = [{ taskId: 'card', title: 'Saved task', status: 'blocked' }]
  room.tasks = { t1: { botId: 'worker', status: 'active', goal: 'Member work', startedAt: 1 } }
  assert.equal(count(render()), 1)
  assert.ok(find(render(), n => n.props?.task?.goal === 'Member work'))
  room.projectCards.push({ taskId: 'done', status: 'done' })
  assert.equal(count(render()), 2)
  assert.equal(count(TaskBoard({ room: { taskManagementEnabled: false, tasks: room.tasks }, roster: {}, actions: {} })), 1)
})

test('a task needing clarification opens its detail without showing the explanation in the list', () => {
  const card = { taskId: 'a', title: 'Start time', status: 'clarify', clarification: 'Confirm the time format.' }
  const opened = []
  const props = { room: { projectCards: [card] }, roster: {}, actions: {}, onOpen: id => opened.push(id) }
  assert.ok(find(TaskBoard(props), n => n.props?.card === card), 'omitting the status filter displays all saved cards')
  const board = TaskBoard({ ...props, statuses: new Set(['clarify']) })
  const list = find(board, n => n.props?.className === 'bt-task-list')
  assert.equal(find(list, n => n.children.includes(card.clarification)), undefined)
  const component = find(list, n => n.props?.card === card)
  const row = component.type(component.props)
  assert.equal(find(row, n => n.props?.className === 'bt-task-status').children[0], 'Needs clarification')
  row.props.onClick()
  assert.deepEqual(opened, ['a'])
})

test('the list identifies both ends of a sequence and omits review forms and validation prose', () => {
  const plan = { taskId: 'a', title: 'Plan', status: 'human_review', acceptanceRequest: { id: 'receipt', artifact: 'Private delivery body' } }
  const work = { taskId: 'b', title: 'Implement', status: 'active', followsTaskId: 'a', validationProgress: [{ round: 1, checking: 'Long check' }] }
  const view = TaskBoard({ room: { projectCards: [plan, work] }, roster: {}, actions: {} })
  for (const card of [plan, work]) {
    const component = find(view, n => n.props?.card === card)
    const rendered = component.type(component.props)
    assert.ok(find(rendered, n => n.children.some(child => typeof child === 'string' && child.includes(card === plan ? work.title : plan.title))))
    assert.equal(find(rendered, n => n.children.includes('Long check')), undefined)
  }
  assert.equal(find(view, n => n.type?.name === 'AcceptanceRequest'), undefined)
})

test('a related card is nested under its primary card and still opens its own detail', () => {
  const room = { projectCards: [{ taskId: 'b', parentTaskId: 'a', status: 'planning' }, { taskId: 'a', status: 'active' }] }
  const opened = []
  const render = statuses => TaskBoard({ room, roster: {}, actions: {}, statuses, onOpen: id => opened.push(id) })
  const grouped = render()
  const children = find(grouped, n => n.props?.className === 'bt-related-children')
  const child = find(children, n => n.props?.card?.taskId === 'b')
  child.type(child.props).props.onClick()
  assert.deepEqual(opened, ['b'])
  assert.equal(find(grouped, n => n.props?.className?.includes('bt-related-toggle')).props['aria-expanded'], true)
  const filtered = render(new Set(['planning']))
  assert.ok(find(filtered, n => n.props?.card?.taskId === 'b'))
  assert.equal(find(filtered, n => n.props?.card?.taskId === 'a'), undefined)
})

test('status filtering updates the task list, card count and member history when the room changes', () => {
  const room = { notice: '[taskId]', projectCards: [
    { taskId: 'a', title: 'First', status: 'done' }, { taskId: 'b', title: 'Second', status: 'active' },
  ], pendingIntakes: [{ id: 'q', title: 'Question', status: 'pending' }], tasks: {
    member: { status: 'active', goal: 'Member work' }, past: { status: 'cancelled', goal: 'Past work' },
  } }
  const render = (...statuses) => TaskBoard({ room, roster: {}, actions: {}, statuses: new Set(statuses) })
  const count = view => find(view, n => n.props?.className === 'bt-tasks-count').children[0]
  const history = view => find(view, n => n.props?.className === 'bt-more')
  const empty = view => find(view, n => n.props?.className?.includes('bt-tasks-empty'))
  const active = render('active', 'pending')
  assert.equal(count(active), 1)
  assert.ok(find(active, n => n.props?.card?.taskId === 'b'))
  assert.ok(find(active, n => n.props?.task?.goal === 'Member work'))
  assert.equal(find(active, n => n.props?.['data-status'] === 'pending'), undefined)
  assert.equal(find(active, n => n.props?.card?.taskId === 'a'), undefined)
  assert.equal(history(active), undefined)
  room.projectCards[1].status = 'done'
  assert.equal(count(render('active', 'pending')), 0)
  assert.equal(count(render('done')), 2)
  assert.equal(history(render('cancelled')).children[0], 'History (1)')
  assert.equal(empty(render('cancelled')), undefined)
  assert.equal(count(render()), 0)
  assert.equal(empty(render()).children[0], 'No results')
})

test('the caption shows the branch before the timing fields, including in edit mode and without a branch', () => {
  for (const branch of ['main', 'fix/recall-origin-dash', undefined]) {
    const card = { taskId: 'task', title: 'Check the source', status: 'blocked', startedAt: 10, stoppedAt: 120010, workspace: branch && { branch } }
    const board = TaskBoard({ room: { projectCards: [card] }, roster: {}, actions: {}, onOpen() {} })
    const component = find(board, n => n.props?.card === card)
    for (const onOpen of [component.props.onOpen, undefined]) {
      const row = component.type({ ...component.props, onOpen })
      assert.equal(find(row, n => n.props?.className === 'bt-task-name').children[0], card.title)
      const cells = find(row, n => n.props?.className === 'bt-project-meta').children.filter(Boolean)
      assert.equal(cells.at(-1).props.className, 'bt-project-times')
      assert.equal(cells.at(-1).children[1].children[0], 'Elapsed 2 min')
      const ref = cells.find(n => n.props.className === 'bt-project-branch')
      if (branch) assert.equal(cells[0], ref)
      assert.equal(ref?.children[0], branch)
      assert.equal(ref?.props.title, branch)
    }
  }
})

test('a blocked card has one status and no clock until its round actually started', () => {
  const at = Date.now()
  const round = { ownerId: 'dev', assignedAt: at - 5000, sentAt: at - 4000,
    planNode: { version: 1, node: 1, block: { at, decisions: [{ action: 'wait', at: at + 600000 }] } } }
  const card = { id: 'card', rounds: [round], plans: [{ version: 1, at: at - 8000, nodes: [{ no: 1, ownerId: 'dev', dependsOn: [] }] }] }
  assert.deepEqual(row(card), { labels: ['Blocked'], times: undefined })
  round.startedAt = at - 120000
  const started = row(card)
  assert.deepEqual(started.labels, ['Blocked'])
  assert.match(started.times[0], /^Started /)
  assert.equal(started.times[1], 'Elapsed 2 min')
  card.plans[0].nodes.push({ no: 2, ownerId: 'backup', dependsOn: [] })
  card.rounds.push({ ownerId: 'backup', assignedAt: at, planNode: { version: 1, node: 2,
    block: { at: at + 60000, decisions: [] } } })
  assert.equal(row(card).times[1], 'Elapsed 2 min')
})

test('unstarted cards hide timing and handoffs retain the first confirmed start', () => {
  const first = { ownerId: 'dev', assignedAt: 10 }
  const card = { id: 'old', rounds: [first] }
  assert.deepEqual(row(card), { labels: ['Dispatching'], times: undefined })
  first.sentAt = 11
  assert.deepEqual(row(card), { labels: ['Dispatching'], times: undefined })
  Object.assign(first, { result: 'Done', submittedAt: 25 })
  assert.deepEqual(row(card), { labels: ['Awaiting review'], times: undefined })
  first.startedAt = 12
  assert.equal(row(card).times.length, 2)
  card.rounds.push({ ownerId: 'backup', assignedAt: 30 })
  assert.equal(projectCardSummary(card).startedAt, 12)
  card.rounds[1].startedAt = 36
  assert.equal(projectCardSummary(card).startedAt, 12)
})

test('an accepted plan retains its status before dispatch, even if the plan is blocked', () => {
  const node = { no: 1, ownerId: 'dev', dependsOn: [] }
  const card = { id: 'new', rounds: [], plans: [{ version: 1, at: 10, nodes: [node] }] }
  assert.deepEqual(row(card), { labels: ['Dispatching'], times: undefined })
  node.contextGap = 'Missing repository'
  assert.deepEqual(row(card), { labels: ['Blocked'], times: undefined })
})

test('replanning after a restart preserves the first start before and after the replacement starts', () => {
  const node = { no: 1, ownerId: 'dev', dependsOn: [] }
  const card = { id: 'restart', rounds: [{ ownerId: 'dev', startedAt: 20,
    planNode: { version: 1, node: 1, block: { cause: 'restart', at: 40, decisions: [] } } }],
    plans: [1, 2].map(version => ({ version, at: version * 10, nodes: [node] })) }
  assert.equal(projectCardSummary(card).startedAt, 20)
  card.rounds.push({ ownerId: 'dev', startedAt: 60, planNode: { version: 2, node: 1 } })
  assert.equal(projectCardSummary(card).startedAt, 20)
})

test('parallel rounds keep their clocks and completed cards hide Bot icons and freeze at the last submission', () => {
  const at = Date.now() - 7200000
  const nodes = [1, 2].map(no => ({ no, ownerId: 'worker' + no, dependsOn: [] }))
  const rounds = nodes.map(n => ({ ownerId: n.ownerId, startedAt: at + (n.no - 1) * 60000, planNode: { version: 1, node: n.no } }))
  const card = { id: 'parallel', rounds, plans: [{ version: 1, at: 10, nodes }] }
  const icons = () => find(renderCard(card), n => n.props?.className === 'bt-project-owner')
  assert.equal(icons().children.flat().length, 2)
  assert.match(row(card).times[0], /^Started /)
  Object.assign(rounds[1], { result: 'Second output', submittedAt: at + 120000 })
  rounds[1].planNode.acceptedAt = at + 180000
  assert.deepEqual(row(card).labels, ['In progress'])
  Object.assign(rounds[0], { result: 'First output', submittedAt: at + 240000 })
  assert.deepEqual(row(card).labels, ['Awaiting review'])
  rounds[0].planNode.acceptedAt = at + 3600000
  assert.deepEqual(row(card).labels, ['Done'])
  assert.equal(icons(), undefined)
  assert.equal(projectCardSummary(card).startedAt, at)
  assert.equal(row(card).times[1], 'Elapsed 4 min')
})

test('the question mark reveals the board statuses on hover or focus and dismisses on Escape or exit', () => {
  const view = TaskBoard({ room: {}, roster: {}, actions: {} })
  const help = find(view, n => n.type?.name === 'TaskStatusHelp')
  let side = null
  const initial = react.useState
  react.useState = () => [side, value => { side = value }]
  try {
    const render = () => help.type()
    const trigger = () => find(render(), n => n.type === 'button')
    const tip = () => find(render(), n => n.props?.role === 'tooltip')
    const event = { currentTarget: { getBoundingClientRect: () => ({ top: 420, bottom: 444 }),
      closest: () => ({ getBoundingClientRect: () => ({ top: 100, bottom: 500 }) }) } }
    assert.equal(trigger().children[0], '?')
    assert.equal(tip(), undefined)
    trigger().props.onMouseEnter(event)
    assert.equal(tip().props['data-side'], 'above')
    assert.equal(trigger().props['aria-describedby'], tip().props.id)
    const names = Array.from(find(tip(), n => n.type === 'dl').children[0], n => n.children[0].children[0])
    assert.deepEqual(names, ['Needs clarification', 'Planning', 'Dispatching', 'In progress', 'Awaiting review',
      'Human acceptance', 'Blocked', 'Failed', 'Done', 'Cancelled'])
    render().props.onMouseLeave()
    assert.equal(tip(), undefined)
    trigger().props.onFocus(event)
    assert.ok(tip())
    render().props.onKeyDown({ key: 'Escape', stopPropagation() {}, currentTarget: { querySelector: () => ({ focus() {} }) } })
    assert.equal(tip(), undefined)
  } finally {
    react.useState = initial
  }
})

test('the card distinguishes a recorded dev merge from completed post-merge checks', () => {
  const task = { id: 'merge', title: 'Members arrow', plans: [{ version: 1, at: 1, nodes: [{ no: 1, dependsOn: [], ownerId: 'tester' }] }],
    rounds: [{ ownerId: 'tester', startedAt: 10, planNode: { version: 1, node: 1 }, mergeReceipt: { mergeCommit: 'snapshot', at: 20 } }] }
  assert.deepEqual(row(task).labels, ['Merged into dev, validating'])
  task.rounds[0].result = 'Targeted checks passed'
  task.rounds[0].submittedAt = 30
  assert.deepEqual(row(task).labels, ['Awaiting review'])
})

test('task detail shows results below the criteria and switches to a read-only requirement snapshot', async () => {
  const { outputFiles } = await build({
    entryPoints: [fileURLToPath(new URL('../src/client/project-task-detail.js', import.meta.url))],
    bundle: true, format: 'cjs', write: false, external: ['react', 'react-dom', '@deepseek-ai/dsh-client-ui-primitives'],
  })
  const history = [{ text: 'Earlier request', images: [] }]
  const detail = { requirement: 'First。Second。', acceptance: '1. Check output', requirementHistory: history, requirements: [
    { seq: 2, text: '@"plans/S8 Listen.md" @owner', files: [{ attachmentId: 'plan-id', name: 'uploaded.md' }] },
  ], sourceImages: [{ attachmentId: 'image-id' }] }
  const state = [detail]
  let hook = 0
  const runtime = { ...react, useState(initial) {
    const slot = hook++
    if (!(slot in state)) state[slot] = initial
    return [state[slot], value => { state[slot] = value }]
  } }
  const module = { exports: {} }
  runInNewContext(outputFiles[0].text, { module, exports: module.exports, require: () => runtime })
  const props = { room: { id: 'r' }, card: { taskId: 't' } }
  const render = () => { hook = 0; return module.exports.ProjectTaskDetail(props) }
  const panel = render()
  const currentFields = () => find(render(), n => n.props?.className?.includes('bt-drawer-body'))
    .children[0].children[1].children.filter(Boolean).slice(1)
  const body = find(panel, n => n.props?.className?.includes('bt-drawer-body'))
  const [handoffs, ...fields] = body.children[0].children[1].children.filter(Boolean)
  assert.equal(handoffs.type.name, 'TaskHandoffs')
  const rounds = [
    { ownerId: 'a', dispatchId: 'one', startedAt: 2, dispatchInput: 'Original input',
      retries: [{ at: 6, input: 'Retry input', failedAt: 4, previousOutput: 'Service timed out' }], result: 'Final receipt' },
    { ownerId: 'b', startedAt: 5, plan: 'Inspect output', planNode: { inputs: [] } },
  ]
  const flows = handoffs.type({ detail: { title: 'Example task', rounds }, history: { messages: [
    { key: 'user', exchangeId: 'intake', at: 0, sender: 'user', to: 'manager', text: 'User request' },
    { key: 'first', exchangeId: 'one', replyTo: 'intake', at: 1, from: 'manager', to: 'a', text: 'Original input' },
    { key: 'second', exchangeId: 'two', replyTo: 'one', at: 7, from: 'a', to: 'b', text: 'Final receipt' },
  ] } })
  const rows = Array.from(flows.children.at(-1), row => row.props.entry)
  assert.deepEqual(rows.map(r => r.owner), ['manager', 'a', 'a', 'b'])
  assert.equal(rows[0].outputs[0], rows[1].incoming)
  assert.equal(rows[1].incoming, rows[2].incoming)
  assert.equal(rows[2].outputs[0], rows[3].incoming)
  assert.equal(rows[2].reason, 'Service timed out')
  assert.deepEqual(Array.from(flows.children.at(-1), row => row.props.entry.label),
    ['1. User → manager · User request', '2. manager → a · Type not recorded', '3. manager → a · Type not recorded · Retry', '4. a → b · Type not recorded'])
  assert.deepEqual(Array.from(flows.children.find(child => child?.props?.className === 'bt-handoff-bar').children[0], segment => segment.props['data-retry']), [false, false, true, false])
  const bar = flows.children.find(child => child?.props?.className === 'bt-handoff-bar')
  assert.equal(bar.props['aria-hidden'], undefined)
  for (const [i, segment] of bar.children[0].entries()) {
    assert.equal(segment.type, 'button')
    assert.equal(segment.props['aria-controls'], rows[i].id)
    assert.equal(segment.props['aria-label'], rows[i].label)
    assert.equal(typeof segment.props.onClick, 'function')
  }
  assert.equal(new Set(rows.map(row => row.id)).size, rows.length)
  assert.equal(flows.children[0].children[1].props.text, 'Example task')
  assert.deepEqual(Array.from(fields, node => node.props.label ?? node.type.name), ['Requirement', 'Acceptance criteria', 'TaskResults', 'ValidationProgress', 'TaskWorkspace', 'TaskStatusEditor'])
  const keys = fields.map(node => node.props.key).filter(key => key !== undefined)
  assert.equal(new Set(keys).size, keys.length, 'requirement and result sections have distinct React keys')
  const results = () => fields[2].type(fields[2].props)
  assert.equal(results().props.placeholder.props.className, 'bt-empty')
  assert.equal(results().props.placeholder.children[0], 'No results submitted yet')
  detail.results = [{ items: ['Time is correct', 'Narrow layout fits'], files: [
    { kind: 'image', name: 'screen.png', receiptFile: '5-image' },
    { kind: 'markdown', name: 'report.md', receiptFile: '5-report' },
  ] }]
  const [list, [document], gallery] = results().children
  const [screenshot] = gallery.children[0]
  assert.equal(list.type, 'ol')
  assert.deepEqual(Array.from(list.children[0], item => item.children[0]), detail.results[0].items)
  assert.equal(screenshot.props.receiptFile, '5-image')
  const disclosure = document.type(document.props)
  assert.equal(disclosure.type, 'details')
  assert.equal(disclosure.children[0].children[0], 'report.md')
  const progress = fields[3].type({ detail: { plans: [{ nodes: [{ round: 1, title: 'Verify', independentReview: true, writePaths: [] }] }],
    rounds: [{ validation: { candidates: ['sha'], checking: 'Narrow layout', passed: [{ name: 'Format', evidence: 'Passed in Web' }] } }] } })
  const labels = JSON.stringify(progress)
  for (const label of ['Testing: Narrow layout', 'Passed: Format', 'Passed in Web']) assert.ok(labels.includes(label))
  assert.ok(!labels.includes('Test receipt submitted'))
  const show = (field = currentFields()[0]) => { hook = 5; return field.type(field.props).props }
  const attachmentField = fields[0].type
  const opened = []
  const renderAttachments = () => {
    const field = currentFields()[0]
    hook = 5
    return attachmentField({ ...field.props, openReference: path => { opened.push(path); return true } })
  }
  const attachments = find(renderAttachments(), n => n.props?.className === 'bt-requirement-attachments')
  assert.ok(find(attachments, n => n.type === 'h4' && n.children[0] === 'Attachments'))
  assert.equal(find(attachments, n => n.props?.label === 'uploaded.md').props.attachmentTarget.attachmentId, 'plan-id')
  assert.ok(find(attachments, n => n.props?.image?.attachmentId === 'image-id'))
  find(attachments, n => n.children[0] === 'S8 Listen.md').props.onClick()
  assert.deepEqual(opened, ['plans/S8 Listen.md'])
  const latest = show()
  assert.equal(latest.value, '1. First。Second。')
  assert.deepEqual(Array.from(latest.headerControl.children[0], option => option.children[0]), ['Requirement v1 · Historical version', 'Requirement v2 · Current'])
  assert.equal(latest.headerControl.props.value, 1)
  latest.headerControl.props.onChange({ target: { value: '0' } })
  assert.equal(show().value, '1. Earlier request')
  assert.equal(show().onEdit, undefined)
  assert.deepEqual(Array.from(currentFields(), node => node.props.label ?? node.type.name), ['Requirement', 'TaskWorkspace', 'TaskStatusEditor'])
  assert.equal(find(renderAttachments(), n => n.props?.className === 'bt-requirement-attachments'), undefined)
  show().headerControl.props.onChange({ target: { value: '1' } })
  assert.equal(typeof show().onEdit, 'function')
  assert.ok(currentFields().some(node => node.type.name === 'TaskResults'))
  detail.acceptanceRequest = { id: 'review' }
  history.push({ text: 'Bot understanding', images: [] })
  show().headerControl.props.onChange({ target: { value: '1' } })
  assert.equal(show().value, '1. Bot understanding')
  assert.equal(show().onEdit, undefined)
  for (const name of ['TaskResults', 'AcceptanceRequest', 'ValidationProgress']) assert.ok(currentFields().some(node => node.type.name === name))
  show().headerControl.props.onChange({ target: { value: '0' } })
  for (const name of ['TaskResults', 'AcceptanceRequest', 'ValidationProgress']) assert.ok(!currentFields().some(node => node.type.name === name))
  props.card = { taskId: 'other' }
  assert.equal(show().headerControl.props.value, 2, 'another task opens its current requirement')
  assert.ok(currentFields().some(node => node.type.name === 'TaskResults'))
  props.room = { id: 'another-room' }
  props.card = { taskId: 't' }
  assert.equal(show().headerControl.props.value, 2, 'another group does not reuse the original selection')
  history.length = 0
  assert.equal(show().headerControl.props.value, 0)
  assert.deepEqual(Array.from(currentFields(), node => node.props.label ?? node.type.name), ['Requirement', 'TaskWorkspace', 'TaskStatusEditor'])
  history.push({ text: 'Earlier request', images: [] })
  props.room = { id: 'r' }
  show().headerControl.props.onChange({ target: { value: '1' } })
  delete detail.acceptanceRequest
  for (const source of fields.slice(0, 2)) {
    const saved = []
    const field = { ...source, props: { ...source.props, onSave: (...args) => saved.push(args) } }
    for (const value of ['First item\nSecond item', '- First item\n  - Nested **item**', '## Goal\n\n1. Check `value`']) {
      field.props.value = value
      const preview = show(field)
      assert.equal(preview.autoSize, true)
      preview.onEdit()
      assert.equal(show(field).draft, value.startsWith('First') ? '1. First item\n2. Second item' : value)
      assert.equal(show(field).disableSave, true)
      show(field).onChange('## Updated\n\n- Check the result')
      await show(field).onSave()
      assert.deepEqual(saved.at(-1).slice(0, 2), [value, '## Updated\n\n- Check the result'])
    }
  }
  const full = { ...fields[1], props: { ...fields[1].props, value: 'A'.repeat(2000) } }
  show(full).onEdit()
  assert.equal(show(full).draft, full.props.value)
  assert.equal(show(full).disableSave, true)
})
