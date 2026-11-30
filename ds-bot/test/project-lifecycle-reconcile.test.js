import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import test from 'node:test'
import { applyLegacyLifecycleReconciliation, prepareLegacyLifecycleReconciliation, verifyLegacyGitEvidence } from '../src/host/project-lifecycle-reconcile.js'
import { advancePlanLifecycle, lifecyclePlanView } from '../src/host/project-plan.js'

const exec = promisify(execFile)
async function git(dir, ...args) { return (await exec('git', ['-C', dir, ...args])).stdout.trim() }
async function repository() {
  const root = await mkdtemp(join(tmpdir(), 'ds-bot-reconcile-'))
  await git(root, 'init', '-b', 'dev'); await git(root, 'config', 'user.email', 'test@example.invalid'); await git(root, 'config', 'user.name', 'test')
  await writeFile(join(root, 'base'), 'base\n'); await git(root, 'add', '.'); await git(root, 'commit', '-m', 'base')
  const base = await git(root, 'rev-parse', 'HEAD')
  await git(root, 'switch', '-c', 'feature'); await writeFile(join(root, 'feature'), 'feature\n'); await git(root, 'add', '.'); await git(root, 'commit', '-m', 'feature')
  const candidate = await git(root, 'rev-parse', 'HEAD'); await git(root, 'switch', 'dev')
  return { root, base, candidate }
}
function policy({ testing = false, integration = false, repository = 'repo' } = {}) {
  return { development: { required: true, targetKind: 'commit' }, testing: testing ? { required: true, targetKind: 'candidate' } : { required: false, reason: 'Historical plan has no independent test node.' },
    integration: integration ? { required: true, targetKind: 'local', repository, targetRef: 'dev' } : { required: false, reason: 'Historical plan has no integration node.' } }
}
function card(root, candidate) {
  return { id: 'legacy', plans: [{ version: 1, nodes: [{ no: 1, title: 'Implement', ownerId: 'dev', writePaths: ['feature'], dependsOn: [] }] }],
    rounds: [{ ownerId: 'dev', dispatchId: 'legacy-work', submittedAt: 20, result: 'implemented', mainReview: { repository: root, branch: 'feature', commit: candidate },
      planNode: { version: 1, node: 1, acceptedAt: 21, artifact: candidate, inputs: [] } }] }
}

test('only an accepted historical commit with read-only Git proof can be adopted on its original card', async t => {
  const repo = await repository(); t.after(() => rm(repo.root, { recursive: true, force: true }))
  const task = card(repo.root, repo.candidate)
  const prepared = prepareLegacyLifecycleReconciliation(task, { adoptedRounds: [1], plan: 'requirements v2', acceptance: 'feature exists', analysisSources: ['legacy card'], completionPolicy: policy() })
  const verified = await verifyLegacyGitEvidence(prepared)
  assert.deepEqual(verified.problems, [])
  const result = applyLegacyLifecycleReconciliation(task, prepared, verified, 'assistant', { now: 30 })
  assert.equal(result.applied, true)
  assert.equal(task.lifecycle.adoptedRounds[0], 1)
  assert.equal(task.lifecycle.receipts[0].itemId, '1:1')
  assert.equal(task.lifecycle.stages.development.state, 'completed')
  assert.equal(task.rounds[0].planNode.acceptedAt, 21, 'historical round is not rewritten')
})

test('missing immutable Git evidence returns a problem and never creates a half-migrated lifecycle', async t => {
  const repo = await repository(); t.after(() => rm(repo.root, { recursive: true, force: true }))
  const task = card(repo.root, 'a'.repeat(40))
  const prepared = prepareLegacyLifecycleReconciliation(task, { adoptedRounds: [1], plan: 'requirements v2', acceptance: 'feature exists', analysisSources: ['legacy card'], completionPolicy: policy() })
  const verified = await verifyLegacyGitEvidence(prepared)
  assert.equal(verified.problems.length, 1)
  const result = applyLegacyLifecycleReconciliation(task, prepared, verified, 'assistant')
  assert.equal(result.applied, false)
  assert.equal(task.lifecycle, undefined)
})

test('legacy mergeToDev records testing and integration receipts from one verified historical round', async t => {
  const repo = await repository(); t.after(() => rm(repo.root, { recursive: true, force: true }))
  await git(repo.root, 'merge', '--no-ff', '--no-edit', repo.candidate)
  const mergeCommit = await git(repo.root, 'rev-parse', 'HEAD')
  const task = card(repo.root, repo.candidate)
  Object.assign(task.plans[0].nodes[0], { mergeToDev: 1, independentReview: 1, repository: repo.root })
  Object.assign(task.rounds[0], { validation: { candidates: [repo.candidate] }, mergeReceipt: { repository: repo.root, commit: repo.candidate, mergeCommit }, integration: { repository: repo.root, branch: 'dev', commit: mergeCommit, candidate: repo.candidate } })
  const prepared = prepareLegacyLifecycleReconciliation(task, { adoptedRounds: [1], plan: 'requirements v2', acceptance: 'feature merged', analysisSources: ['legacy receipt'], completionPolicy: policy({ testing: true, integration: true, repository: repo.root }) })
  const verified = await verifyLegacyGitEvidence(prepared)
  assert.deepEqual(verified.problems, [])
  const result = applyLegacyLifecycleReconciliation(task, prepared, verified, 'assistant', { now: 30 })
  assert.equal(result.applied, true)
  assert.deepEqual(task.lifecycle.receipts.map(item => item.stage).sort(), ['integration', 'testing'])
  assert.equal(task.lifecycle.receipts.find(item => item.stage === 'integration').itemId, '1:1')
  assert.equal(task.lifecycle.stages.testing.state, 'completed')
  assert.equal(task.lifecycle.stages.integration.state, 'completed')
  const first = lifecyclePlanView(task)
  assert.equal(first.stages.testing.state, 'completed')
  assert.equal(first.stages.integration.state, 'completed')
  advancePlanLifecycle(task)
  const restored = structuredClone(task)
  assert.deepEqual(lifecyclePlanView(restored).stages, lifecyclePlanView(task).stages, 'a persisted migration has the same projection after reload')
})

test('adopting one old round keeps every unadopted canonical item pending', async t => {
  const repo = await repository(); t.after(() => rm(repo.root, { recursive: true, force: true }))
  const task = card(repo.root, repo.candidate)
  task.plans[0].nodes.push({ no: 2, title: 'Second implementation', ownerId: 'dev', writePaths: ['other'], dependsOn: [] })
  task.rounds.push({ ownerId: 'dev', dispatchId: 'legacy-second', submittedAt: 22, result: 'second', mainReview: { repository: repo.root, branch: 'feature', commit: repo.candidate },
    planNode: { version: 1, node: 2, acceptedAt: 23, artifact: repo.candidate, inputs: [] } })
  const prepared = prepareLegacyLifecycleReconciliation(task, { adoptedRounds: [1], plan: 'requirements v2', acceptance: 'both features exist', analysisSources: ['legacy card'], completionPolicy: policy() })
  const verified = await verifyLegacyGitEvidence(prepared)
  assert.equal(applyLegacyLifecycleReconciliation(task, prepared, verified, 'assistant', { now: 30 }).applied, true)
  const view = lifecyclePlanView(task)
  assert.equal(view.todos.find(todo => todo.itemId === '1:1').status, 'completed')
  assert.equal(view.todos.find(todo => todo.itemId === '1:2').status, 'submitted')
  assert.equal(view.stages.development.state, 'running')
  assert.notEqual(view.stages.overall.state, 'completed')
})

test('a partial migration accepts a new current-binding submission on the original migration plan', async t => {
  const repo = await repository(); t.after(() => rm(repo.root, { recursive: true, force: true }))
  const task = card(repo.root, repo.candidate)
  task.plans[0].nodes.push({ no: 2, title: 'Second implementation', ownerId: 'dev', writePaths: ['other'], dependsOn: [] })
  const prepared = prepareLegacyLifecycleReconciliation(task, { adoptedRounds: [1], plan: 'requirements v2', acceptance: 'both features exist', analysisSources: ['legacy card'], completionPolicy: policy() })
  const verified = await verifyLegacyGitEvidence(prepared)
  applyLegacyLifecycleReconciliation(task, prepared, verified, 'assistant', { now: 30 })
  task.rounds.push({ ownerId: 'dev', dispatchId: 'new-current-work', assignedAt: 31, startedAt: 32, submittedAt: 33, result: 'second current result',
    mainReview: { repository: repo.root, branch: 'feature', commit: repo.candidate }, lifecycleBinding: { requirementsVersion: 2 },
    planNode: { version: 1, node: 2, acceptedAt: 34, artifact: repo.candidate, inputs: [] } })
  const result = advancePlanLifecycle(task)
  assert.equal(result.stages.development.state, 'completed')
  assert.equal(lifecyclePlanView(task).todos.find(todo => todo.itemId === '1:2').status, 'completed')
})

test('an A08 plan revision exits the legacy migration projection', async t => {
  const repo = await repository(); t.after(() => rm(repo.root, { recursive: true, force: true }))
  const task = card(repo.root, repo.candidate)
  const prepared = prepareLegacyLifecycleReconciliation(task, { adoptedRounds: [1], plan: 'requirements v2', acceptance: 'feature exists', analysisSources: ['legacy card'], completionPolicy: policy() })
  applyLegacyLifecycleReconciliation(task, prepared, await verifyLegacyGitEvidence(prepared), 'assistant', { now: 30 })
  task.plans.push({ version: 2, nodes: [{ no: 1, itemId: 'new-item', title: 'New A08 work', ownerId: 'dev', stage: 'development', deliveryKind: 'code', dependsOn: [] }] })
  const view = lifecyclePlanView(task)
  assert.equal(view.nodes[0].planVersion, 2)
  assert.equal(view.nodes[0].itemId, '2:1')
  assert.equal(view.nodes[0].status, 'pending')
  assert.equal(view.nodes.some(node => node.legacyItemId), false)
})
