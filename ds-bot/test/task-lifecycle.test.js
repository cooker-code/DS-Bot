import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL('../src/client/task-lifecycle.js', import.meta.url))],
  bundle: true, format: 'cjs', write: false, external: ['react'],
})
const react = { createElement: (type, props, ...children) => ({ type, props, children }) }
const module = { exports: {} }
const { runInNewContext } = await import('node:vm')
runInNewContext(outputFiles[0].text, { module, exports: module.exports, require: () => react })
const { TaskLifecycle } = module.exports

function findAll(node, predicate, found = []) {
  if (!node || typeof node !== 'object') return found
  if (predicate(node)) found.push(node)
  for (const child of node.children?.flat(Infinity) ?? []) findAll(child, predicate, found)
  return found
}
function materialize(node) {
  if (!node || typeof node !== 'object') return node
  if (typeof node.type === 'function') return materialize(node.type(node.props))
  return { ...node, children: node.children.map(child => Array.isArray(child) ? child.map(materialize) : materialize(child)) }
}
function text(node) {
  if (node == null || typeof node !== 'object') return String(node ?? '')
  return node.children.flat(Infinity).map(text).join('')
}

test('lifecycle detail keeps all five formal stages, including testing not applicable', () => {
  const view = TaskLifecycle({ roster: { byId: { assistant: { name: 'Avery' }, developer: { name: 'Dev' } } }, detail: {
    requirementsVersion: 2,
    stages: {
      requirements: { state: 'completed' }, development: { state: 'running' },
      testing: { state: 'not_applicable', reason: 'No independent test role is assigned.' },
      integration: { state: 'blocked', waitingFor: 'authorization' }, overall: { state: 'blocked', waitingFor: 'assistant_resolution' },
    },
    todos: [{ itemId: 'implement', title: 'Implement lifecycle panel', stage: 'development', ownerId: 'developer', status: 'submitted', round: 3, evidence: 'receipt-3' }],
    issues: [{ id: 'merge-auth', state: 'waiting', reason: 'Merge authorization is missing.', coordinatorId: 'assistant', waitingFor: 'user authorization', evidence: 'authorization request' }],
    nextAction: { kind: 'assistant_resolution', issueId: 'merge-auth' },
  } })
  const rendered = materialize(view)
  const stages = findAll(rendered, node => node.props?.className === 'bt-lifecycle-stages')[0]
  assert.equal(stages.children[0].length, 5)
  const states = Array.from(stages.children[0], row => row.props['data-state'])
  assert.deepEqual(states, ['completed', 'running', 'not_applicable', 'blocked', 'blocked'])
  assert.match(text(stages), /TestingNot applicableNo independent test role is assigned\./)
  assert.ok(!text(stages).includes('TestingCompleted'))
  const todo = findAll(rendered, node => node.props?.className === 'bt-lifecycle-todos')[0]
  assert.match(text(todo), /Implement lifecycle panelDevelopmentOwner: DevSubmittedRound 3Evidence: receipt-3/)
  assert.match(text(rendered), /Assistant coordinationWaiting on a decisionMerge authorization is missing\.Coordinator: AveryWaiting for: user authorizationEvidence: authorization request/)
  assert.match(text(rendered), /Next action: Assistant coordination is required/)
  assert.equal(findAll(rendered, node => node.type === 'input' || node.type === 'button').length, 0)
})

test('legacy detail without a lifecycle contract leaves the lifecycle panel absent', () => {
  assert.equal(TaskLifecycle({ detail: { requirement: 'Legacy task' }, roster: {} }), null)
})
