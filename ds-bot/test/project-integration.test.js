import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import test from 'node:test'
import { install } from '../src/host/project-integration.js'

const exec = promisify(execFile)
async function git(dir, ...args) { return (await exec('git', ['-C', dir, ...args])).stdout.trim() }

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'ds-bot-integration-'))
  await git(root, 'init', '-b', 'dev')
  await git(root, 'config', 'user.email', 'test@example.invalid')
  await git(root, 'config', 'user.name', 'DS Bot test')
  await writeFile(join(root, 'base.txt'), 'base\n'); await git(root, 'add', '.'); await git(root, 'commit', '-m', 'base')
  const base = await git(root, 'rev-parse', 'HEAD')
  await git(root, 'switch', '-c', 'feature')
  await writeFile(join(root, 'feature.txt'), 'feature\n'); await git(root, 'add', '.'); await git(root, 'commit', '-m', 'feature')
  const candidate = await git(root, 'rev-parse', 'HEAD')
  await git(root, 'switch', 'dev')
  const task = { id: 'task', plans: [{ version: 1, nodes: [
    { no: 1, itemId: 'dev', stage: 'development', ownerId: 'developer', dependsOn: [] },
    { no: 2, itemId: 'test', stage: 'testing', ownerId: 'tester', dependsOn: [1] },
    { no: 3, itemId: 'merge', stage: 'integration', ownerId: 'integrator', dependsOn: [2] },
  ] }], rounds: [
    { ownerId: 'developer', dispatchId: 'dev-work', planNode: { version: 1, node: 1, inputs: [] }, mainReview: { repository: root, branch: 'feature', commit: candidate } },
    { ownerId: 'tester', dispatchId: 'test-work', planNode: { version: 1, node: 2, inputs: [{ node: 1, round: 1 }] }, validation: { candidates: [candidate] } },
    { ownerId: 'integrator', dispatchId: 'merge-work', startedAt: 1, planNode: { version: 1, node: 3, inputs: [{ node: 2, round: 2 }] }, lifecycleBinding: { planVersion: 1, requirementsVersion: 2, stage: 'integration', itemId: 'merge' } },
  ], lifecycle: { schemaVersion: 1, requirements: { version: 2 }, roleSnapshot: { roles: { 'git-integration': { enabled: true, members: ['integrator'] } },
    integrationAuthorization: { id: 'grant', repository: root, targetKind: 'local', targetRef: 'dev', operations: ['local-merge'], by: 'user' } }, policy: { completionPolicy: { integration: { required: true, authorizationId: 'grant' } } },
    stages: { development: { state: 'completed' }, testing: { state: 'completed' } }, receipts: [] } }
  const room = { id: 'room', admin: 'assistant', members: ['developer', 'tester', 'integrator'], workDir: root, projectCards: { task },
    taskRoleBindings: { integrationAuthorizations: [{ id: 'grant', repository: root, targetKind: 'local', targetRef: 'dev', operations: ['local-merge'], by: 'user' }] } }
  const issues = []
  const rt = { state: { rooms: { room } }, roomOf: id => id === 'room' ? room : undefined, workDirOf: () => root, teamFolder: () => root,
    workFolder: async () => {}, privateClash: async () => false, save: async ({ mutate }) => mutate(),
    reportTaskIssue: async (...input) => { issues.push(input) }, taskRoleAllows: (snapshot, role, actor) => snapshot?.roles?.[role]?.enabled === true && snapshot.roles[role].members.includes(actor),
    stageFormalProjectResult: (card, round, text) => { card.lifecycle.formal = { round: round.dispatchId, text } },
    queueProjectAdvance: async () => { rt.advanced = true }, flushLifecycleOutbox: async () => { rt.flushed = true } }
  install(rt)
  return { root, base, candidate, task, room, rt, issues }
}

test('authorized local integration records intent, actual merge, check, receipt and formal Git-node result', async t => {
  const value = await fixture(); t.after(() => rm(value.root, { recursive: true, force: true }))
  const result = await value.rt.integrateProjectTask(value.room, { taskId: 'task', round: 3, expectedTargetCommit: value.base, authorized: true }, 'integrator', { source: { taskId: 'task', exchangeId: 'merge-work' } })
  assert.equal(result.status, 'merged')
  assert.equal(await git(value.root, 'merge-base', '--is-ancestor', value.candidate, 'dev').then(() => true), true)
  const operation = value.task.lifecycle.integrationOperations[0]
  assert.equal(operation.state, 'merged')
  assert.equal(operation.candidate, value.candidate)
  assert.equal(operation.checks[0].name, 'git-diff-check')
  assert.equal(value.task.lifecycle.receipts[0].result, 'merged')
  assert.equal(value.task.lifecycle.receipts[0].authorizationId, 'grant')
  assert.notEqual(value.task.lifecycle.receipts[0].artifact, value.candidate)
  assert.equal(value.task.lifecycle.receipts[0].artifact, operation.mergeCommit)
  assert.equal(value.task.lifecycle.receipts[0].candidate, value.candidate)
  assert.equal(value.task.lifecycle.receipts[0].mergeCommit, operation.mergeCommit)
  assert.match(value.task.rounds[2].result, /Integrated/)
  assert.equal(value.rt.advanced, true); assert.equal(value.rt.flushed, true)
})

test('integration rejects a model authorization flag and a mismatched tested candidate without changing Git', async t => {
  const value = await fixture(); t.after(() => rm(value.root, { recursive: true, force: true }))
  value.task.rounds[1].validation.candidates = ['b'.repeat(40)]
  await assert.rejects(value.rt.integrateProjectTask(value.room, { taskId: 'task', round: 3, expectedTargetCommit: value.base, authorized: true }, 'integrator', { source: { taskId: 'task', exchangeId: 'merge-work' } }), /does not match/)
  assert.equal(await git(value.root, 'rev-parse', 'dev'), value.base)
  assert.equal(value.task.lifecycle.integrationOperations, undefined)
})

test('local integration refuses a checkout whose HEAD is not the authorized target without changing Git', async t => {
  const value = await fixture(); t.after(() => rm(value.root, { recursive: true, force: true }))
  await git(value.root, 'switch', 'feature')
  await assert.rejects(value.rt.integrateProjectTask(value.room, { taskId: 'task', round: 3, expectedTargetCommit: value.base }, 'integrator',
    { source: { taskId: 'task', exchangeId: 'merge-work' } }), /HEAD is not the authorized target branch/)
  assert.equal(await git(value.root, 'rev-parse', 'dev'), value.base)
  assert.equal(await git(value.root, 'rev-parse', 'HEAD'), value.candidate)
})

test('a saved local merge retries only post-merge settlement after its first receipt write fails', async t => {
  const value = await fixture(); t.after(() => rm(value.root, { recursive: true, force: true }))
  let fail = true
  value.rt.stageFormalProjectResult = () => { if (fail) { fail = false; throw new Error('receipt store interrupted') } }
  await assert.rejects(value.rt.integrateProjectTask(value.room, { taskId: 'task', round: 3, expectedTargetCommit: value.base }, 'integrator', { source: { taskId: 'task', exchangeId: 'merge-work' } }), /receipt store interrupted/)
  const merged = await git(value.root, 'rev-parse', 'dev')
  assert.equal(value.task.lifecycle.integrationOperations[0].state, 'merged')
  const result = await value.rt.integrateProjectTask(value.room, { taskId: 'task', round: 3, expectedTargetCommit: value.base }, 'integrator', { source: { taskId: 'task', exchangeId: 'merge-work' } })
  assert.equal(result.mergeCommit, merged)
  assert.equal(await git(value.root, 'rev-list', '--count', value.base + '..dev'), '2')
})

test('an unknown local operation requires a saved assistant decision before target-based recovery', async t => {
  const value = await fixture(); t.after(() => rm(value.root, { recursive: true, force: true }))
  await value.rt.integrateProjectTask(value.room, { taskId: 'task', round: 3, expectedTargetCommit: value.base }, 'integrator', { source: { taskId: 'task', exchangeId: 'merge-work' } })
  const mergeCommit = await git(value.root, 'rev-parse', 'HEAD')
  value.task.rounds[2].result = undefined; value.task.rounds[2].submittedAt = undefined; value.task.lifecycle.receipts = []
  const operation = value.task.lifecycle.integrationOperations[0]
  operation.state = 'unknown'; delete operation.mergeCommit
  await assert.rejects(value.rt.integrateProjectTask(value.room, { taskId: 'task', round: 3, expectedTargetCommit: value.base }, 'integrator', { source: { taskId: 'task', exchangeId: 'merge-work' } }), /saved assistant resolution/)
  value.task.lifecycle.issues = [{ evidence: operation.id, state: 'resolved', decisions: [{ decision: 'Verify target then settle.' }] }]
  const result = await value.rt.integrateProjectTask(value.room, { taskId: 'task', round: 3, expectedTargetCommit: value.base }, 'integrator', { source: { taskId: 'task', exchangeId: 'merge-work' } })
  assert.equal(result.mergeCommit, mergeCommit)
  assert.equal(await git(value.root, 'rev-list', '--count', value.base + '..dev'), '2')
})

test('a changed local target cannot create a second intent for an unresolved operation', async t => {
  const value = await fixture(); t.after(() => rm(value.root, { recursive: true, force: true }))
  await value.rt.integrateProjectTask(value.room, { taskId: 'task', round: 3, expectedTargetCommit: value.base }, 'integrator', { source: { taskId: 'task', exchangeId: 'merge-work' } })
  const merged = await git(value.root, 'rev-parse', 'dev')
  const operation = value.task.lifecycle.integrationOperations[0]
  value.task.rounds[2].result = undefined; value.task.rounds[2].submittedAt = undefined; value.task.lifecycle.receipts = []
  operation.state = 'unknown'; delete operation.mergeCommit
  await assert.rejects(value.rt.integrateProjectTask(value.room, { taskId: 'task', round: 3, expectedTargetCommit: merged }, 'integrator', { source: { taskId: 'task', exchangeId: 'merge-work' } }), /saved assistant resolution/)
  assert.equal(value.task.lifecycle.integrationOperations.length, 1)
  assert.equal(await git(value.root, 'rev-parse', 'dev'), merged)
  value.task.lifecycle.issues = [{ evidence: operation.id, state: 'resolved', decisions: [{ decision: 'Verify the original operation.' }] }]
  const result = await value.rt.integrateProjectTask(value.room, { taskId: 'task', round: 3, expectedTargetCommit: merged }, 'integrator', { source: { taskId: 'task', exchangeId: 'merge-work' } })
  assert.equal(result.operationId, operation.id)
  assert.equal(result.mergeCommit, merged)
  assert.equal(value.task.lifecycle.integrationOperations.length, 1)
})

test('protocol work identity maps its work id to the dispatched integration round', async t => {
  const value = await fixture(); t.after(() => rm(value.root, { recursive: true, force: true }))
  value.rt.state.works = { 'work-1': { dispatchId: 'merge-work', taskId: 'task', to: 'integrator', protocol: true } }
  const result = await value.rt.integrateProjectTask(value.room, { taskId: 'task', round: 3, expectedTargetCommit: value.base }, 'integrator',
    { source: { taskId: 'task', exchangeId: 'work-1' } })
  assert.equal(result.status, 'merged')
  assert.equal(value.task.lifecycle.integrationOperations[0].source, 'work-1')
})

test('remote authorization never falls back to a local merge and is escalated to the task assistant', async t => {
  const value = await fixture(); t.after(() => rm(value.root, { recursive: true, force: true }))
  Object.assign(value.room.taskRoleBindings.integrationAuthorizations[0], { targetKind: 'remote', operations: ['merge'] })
  Object.assign(value.task.lifecycle.roleSnapshot.integrationAuthorization, { targetKind: 'remote', operations: ['merge'] })
  await assert.rejects(value.rt.integrateProjectTask(value.room, { taskId: 'task', round: 3, expectedTargetCommit: value.base }, 'integrator', { source: { taskId: 'task', exchangeId: 'merge-work' } }), /remote/)
  assert.equal(await git(value.root, 'rev-parse', 'dev'), value.base)
  assert.equal(value.issues[0][2].kind, 'remote_integration_unsupported')
})

test('authorized GitHub provider pushes, creates and merges a fixed candidate PR with an isolated real Git merge', async t => {
  const value = await fixture(); t.after(() => rm(value.root, { recursive: true, force: true }))
  const authorization = value.room.taskRoleBindings.integrationAuthorizations[0]
  Object.assign(authorization, { repository: 'owner/repository', targetKind: 'remote', operations: ['push', 'create-pr', 'merge-pr'] })
  Object.assign(value.task.lifecycle.roleSnapshot.integrationAuthorization, { repository: 'owner/repository', targetKind: 'remote', operations: ['push', 'create-pr', 'merge-pr'] })
  const calls = [], pull = { number: 42, state: 'OPEN', baseRefName: 'dev', headRefName: 'feature', headRefOid: value.candidate, url: 'https://github.test/owner/repository/pull/42' }
  value.rt.githubIntegrationProvider = {
    target: async ({ repository, targetRef }) => { calls.push(['target', repository, targetRef]); return git(value.root, 'rev-parse', targetRef) },
    find: async input => { calls.push(['find', input]); return undefined },
    push: async input => { calls.push(['push', input]) },
    create: async input => { calls.push(['create', input]); return { ...pull } },
    inspect: async () => ({ ...pull }),
    merge: async input => { calls.push(['merge', input]); await git(value.root, 'merge', '--no-ff', '--no-edit', value.candidate); return { ...pull, state: 'MERGED', mergeCommit: { oid: await git(value.root, 'rev-parse', 'HEAD') } } },
  }
  const result = await value.rt.integrateProjectTask(value.room, { taskId: 'task', round: 3, expectedTargetCommit: value.base }, 'integrator', { source: { taskId: 'task', exchangeId: 'merge-work' } })
  assert.equal(result.status, 'merged')
  assert.equal(await git(value.root, 'merge-base', '--is-ancestor', value.candidate, 'dev').then(() => true), true)
  assert.deepEqual(calls.map(([name]) => name), ['target', 'find', 'push', 'create', 'merge', 'target'])
  assert.equal(calls[2][1].candidate, value.candidate)
  assert.equal(calls[3][1].targetRef, 'dev')
  assert.equal(calls[4][1].candidate, value.candidate)
  assert.equal(value.task.lifecycle.integrationOperations[0].pullRequest.number, 42)
  assert.equal(value.task.lifecycle.receipts[0].targetKind, 'remote')
  assert.equal(value.task.lifecycle.receipts[0].artifact, value.task.lifecycle.integrationOperations[0].mergeCommit)
  assert.notEqual(value.task.lifecycle.receipts[0].artifact, value.candidate)
  assert.equal(value.task.lifecycle.receipts[0].pullRequest.number, 42)
  assert.equal(value.task.lifecycle.receipts[0].checks[0].name, 'github-pr-merge')
})

test('a remote PR already merged is inspected and settled without a second merge call', async t => {
  const value = await fixture(); t.after(() => rm(value.root, { recursive: true, force: true }))
  Object.assign(value.room.taskRoleBindings.integrationAuthorizations[0], { repository: 'owner/repository', targetKind: 'remote', operations: ['push', 'create-pr', 'merge-pr'] })
  Object.assign(value.task.lifecycle.roleSnapshot.integrationAuthorization, { repository: 'owner/repository', targetKind: 'remote', operations: ['push', 'create-pr', 'merge-pr'] })
  let merges = 0, mergedCommit
  const pull = { number: 7, state: 'OPEN', baseRefName: 'dev', headRefName: 'feature', headRefOid: value.candidate, url: 'https://github.test/owner/repository/pull/7' }
  value.rt.githubIntegrationProvider = {
    target: async () => mergedCommit ?? value.base, find: async () => undefined, push: async () => {}, create: async () => ({ ...pull }),
    inspect: async () => ({ ...pull, state: 'MERGED', mergeCommit: { oid: mergedCommit } }),
    merge: async () => { merges++; await git(value.root, 'merge', '--no-ff', '--no-edit', value.candidate); mergedCommit = await git(value.root, 'rev-parse', 'HEAD'); return { ...pull, state: 'MERGED', mergeCommit: { oid: mergedCommit } } },
  }
  let fail = true
  value.rt.stageFormalProjectResult = () => { if (fail) { fail = false; throw new Error('formal persistence interrupted') } }
  await assert.rejects(value.rt.integrateProjectTask(value.room, { taskId: 'task', round: 3, expectedTargetCommit: value.base }, 'integrator', { source: { taskId: 'task', exchangeId: 'merge-work' } }), /formal persistence interrupted/)
  const result = await value.rt.integrateProjectTask(value.room, { taskId: 'task', round: 3, expectedTargetCommit: value.base }, 'integrator', { source: { taskId: 'task', exchangeId: 'merge-work' } })
  assert.equal(result.mergeCommit, mergedCommit)
  assert.equal(merges, 1)
})

test('a saved remote PR with a changed head or base remains unknown instead of settling another merge', async t => {
  const value = await fixture(); t.after(() => rm(value.root, { recursive: true, force: true }))
  Object.assign(value.room.taskRoleBindings.integrationAuthorizations[0], { repository: 'owner/repository', targetKind: 'remote', operations: ['push', 'create-pr', 'merge-pr'] })
  Object.assign(value.task.lifecycle.roleSnapshot.integrationAuthorization, { repository: 'owner/repository', targetKind: 'remote', operations: ['push', 'create-pr', 'merge-pr'] })
  const pull = { number: 8, state: 'OPEN', baseRefName: 'dev', headRefName: 'feature', headRefOid: value.candidate, url: 'https://github.test/pr/8' }
  let merges = 0
  let mismatch, mergeCommit
  value.rt.githubIntegrationProvider = {
    target: async () => mergeCommit ?? value.base, find: async () => undefined, push: async () => {}, create: async () => ({ ...pull }),
    inspect: async () => mismatch
      ? ({ ...pull, state: 'MERGED', baseRefName: mismatch === 'base' ? 'other-target' : pull.baseRefName,
        headRefOid: mismatch === 'head' ? 'b'.repeat(40) : pull.headRefOid, mergeCommit: { oid: 'a'.repeat(40) } })
      : ({ ...pull, state: 'OPEN' }),
    merge: async () => { merges++; mergeCommit = 'c'.repeat(40); return { ...pull, state: 'MERGED', mergeCommit: { oid: mergeCommit } } },
  }
  await value.rt.integrateProjectTask(value.room, { taskId: 'task', round: 3, expectedTargetCommit: value.base }, 'integrator', { source: { taskId: 'task', exchangeId: 'merge-work' } })
  const operation = value.task.lifecycle.integrationOperations[0]
  value.task.rounds[2].result = undefined; value.task.rounds[2].submittedAt = undefined; value.task.lifecycle.receipts = []
  operation.state = 'unknown'; delete operation.mergeCommit
  value.task.lifecycle.issues = [{ evidence: operation.id, state: 'resolved', decisions: [{ decision: 'Inspect the original pull request.' }] }]
  mismatch = 'head'
  await assert.rejects(value.rt.integrateProjectTask(value.room, { taskId: 'task', round: 3, expectedTargetCommit: value.base }, 'integrator', { source: { taskId: 'task', exchangeId: 'merge-work' } }), /previous remote integration intent remains unresolved/)
  mismatch = 'base'
  await assert.rejects(value.rt.integrateProjectTask(value.room, { taskId: 'task', round: 3, expectedTargetCommit: value.base }, 'integrator', { source: { taskId: 'task', exchangeId: 'merge-work' } }), /previous remote integration intent remains unresolved/)
  assert.equal(operation.state, 'unknown')
  assert.equal(operation.mergeCommit, undefined)
  assert.equal(operation.pullRequest.number, pull.number)
  assert.equal(merges, 1)
  assert.equal(value.issues.at(-1)[2].kind, 'remote_integration_unknown')
})

test('remote recovery after push succeeds but PR creation fails uses find and one eventual PR', async t => {
  const value = await fixture(); t.after(() => rm(value.root, { recursive: true, force: true }))
  Object.assign(value.room.taskRoleBindings.integrationAuthorizations[0], { repository: 'owner/repository', targetKind: 'remote', operations: ['push', 'create-pr', 'merge-pr'] })
  Object.assign(value.task.lifecycle.roleSnapshot.integrationAuthorization, { repository: 'owner/repository', targetKind: 'remote', operations: ['push', 'create-pr', 'merge-pr'] })
  let pushes = 0, creates = 0, finds = 0, merged
  const pull = { number: 11, state: 'OPEN', baseRefName: 'dev', headRefName: 'feature', headRefOid: value.candidate, url: 'https://github.test/pr/11' }
  value.rt.githubIntegrationProvider = { target: async () => merged ?? value.base, find: async () => { finds++; return undefined }, push: async () => { pushes++ },
    create: async () => { creates++; if (creates === 1) throw new Error('create transport failed'); return { ...pull } }, inspect: async () => ({ ...pull }),
    merge: async () => { await git(value.root, 'merge', '--no-ff', '--no-edit', value.candidate); merged = await git(value.root, 'rev-parse', 'HEAD'); return { ...pull, state: 'MERGED', mergeCommit: { oid: merged } } } }
  await assert.rejects(value.rt.integrateProjectTask(value.room, { taskId: 'task', round: 3, expectedTargetCommit: value.base }, 'integrator', { source: { taskId: 'task', exchangeId: 'merge-work' } }), /create transport/)
  const operation = value.task.lifecycle.integrationOperations[0]
  value.task.lifecycle.issues = [{ evidence: operation.id, state: 'resolved', decisions: [{ decision: 'Retry after provider search.' }] }]
  await value.rt.integrateProjectTask(value.room, { taskId: 'task', round: 3, expectedTargetCommit: value.base }, 'integrator', { source: { taskId: 'task', exchangeId: 'merge-work' } })
  assert.ok(finds >= 1); assert.equal(creates, 2); assert.ok(pushes >= 1)
})

test('remote recovery finds a PR created before its receipt was saved and does not create another PR', async t => {
  const value = await fixture(); t.after(() => rm(value.root, { recursive: true, force: true }))
  Object.assign(value.room.taskRoleBindings.integrationAuthorizations[0], { repository: 'owner/repository', targetKind: 'remote', operations: ['push', 'create-pr', 'merge-pr'] })
  Object.assign(value.task.lifecycle.roleSnapshot.integrationAuthorization, { repository: 'owner/repository', targetKind: 'remote', operations: ['push', 'create-pr', 'merge-pr'] })
  let created = false, creates = 0, finds = 0, merged
  const pull = { number: 12, state: 'OPEN', baseRefName: 'dev', headRefName: 'feature', headRefOid: value.candidate, url: 'https://github.test/pr/12' }
  value.rt.githubIntegrationProvider = { target: async () => merged ?? value.base, find: async () => { finds++; return created ? { ...pull } : undefined }, push: async () => {},
    create: async () => { creates++; created = true; throw new Error('created remotely before receipt persistence failed') }, inspect: async () => ({ ...pull }),
    merge: async () => { await git(value.root, 'merge', '--no-ff', '--no-edit', value.candidate); merged = await git(value.root, 'rev-parse', 'HEAD'); return { ...pull, state: 'MERGED', mergeCommit: { oid: merged } } } }
  await assert.rejects(value.rt.integrateProjectTask(value.room, { taskId: 'task', round: 3, expectedTargetCommit: value.base }, 'integrator', { source: { taskId: 'task', exchangeId: 'merge-work' } }), /created remotely/)
  const operation = value.task.lifecycle.integrationOperations[0]
  value.task.lifecycle.issues = [{ evidence: operation.id, state: 'resolved', decisions: [{ decision: 'Use found PR.' }] }]
  await value.rt.integrateProjectTask(value.room, { taskId: 'task', round: 3, expectedTargetCommit: value.base }, 'integrator', { source: { taskId: 'task', exchangeId: 'merge-work' } })
  assert.ok(finds >= 1); assert.equal(creates, 1)
})

test('a changed remote target cannot create a second PR intent for an unresolved operation', async t => {
  const value = await fixture(); t.after(() => rm(value.root, { recursive: true, force: true }))
  const authorization = value.room.taskRoleBindings.integrationAuthorizations[0]
  Object.assign(authorization, { repository: 'owner/repository', targetKind: 'remote', operations: ['push', 'create-pr', 'merge-pr'] })
  Object.assign(value.task.lifecycle.roleSnapshot.integrationAuthorization, { repository: 'owner/repository', targetKind: 'remote', operations: ['push', 'create-pr', 'merge-pr'] })
  let targets = 0, pushes = 0, creates = 0
  value.rt.githubIntegrationProvider = {
    target: async () => { targets++; if (targets === 1) throw new Error('initial target observation interrupted'); return value.candidate },
    find: async () => undefined,
    push: async () => { pushes++ },
    create: async () => { creates++; throw new Error('must not create a second PR') },
    inspect: async () => { throw new Error('must not inspect without a recovered PR') },
    merge: async () => { throw new Error('must not merge a second operation') },
  }
  await assert.rejects(value.rt.integrateProjectTask(value.room, { taskId: 'task', round: 3, expectedTargetCommit: value.base }, 'integrator', { source: { taskId: 'task', exchangeId: 'merge-work' } }), /initial target observation/)
  const operation = value.task.lifecycle.integrationOperations[0]
  await assert.rejects(value.rt.integrateProjectTask(value.room, { taskId: 'task', round: 3, expectedTargetCommit: value.candidate }, 'integrator', { source: { taskId: 'task', exchangeId: 'merge-work' } }), /saved assistant resolution/)
  assert.equal(value.task.lifecycle.integrationOperations.length, 1)
  assert.equal(pushes, 0); assert.equal(creates, 0)
  value.task.lifecycle.issues = [{ evidence: operation.id, state: 'resolved', decisions: [{ decision: 'Recover only the original operation.' }] }]
  await assert.rejects(value.rt.integrateProjectTask(value.room, { taskId: 'task', round: 3, expectedTargetCommit: value.candidate }, 'integrator', { source: { taskId: 'task', exchangeId: 'merge-work' } }), /unchanged target/)
  assert.equal(value.task.lifecycle.integrationOperations.length, 1)
  assert.equal(pushes, 0); assert.equal(creates, 0)
})
