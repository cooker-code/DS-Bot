import assert from 'node:assert/strict'
import { test } from 'node:test'
import { inspectStartedContinuation, resumeStartedContinuation } from '../src/host/project-started-continuation.js'

function fixture() {
  const round = { ownerId: 'dev', dispatchId: 'dispatch', executionSession: 'exec', sessionBindingId: 'binding', startedAt: 10,
    startReceipt: { dispatchId: 'dispatch', sessionId: 'exec', startedAt: 10 },
    planNode: { version: 2, node: 1, session: 'exec', checkpointAt: 20, completed: 'Read original worktree.', remaining: 'Implement the requested change.',
      block: { at: 21, cause: 'reported', by: 'dev', reason: 'task context too large' } } }
  const card = { id: 'task', rounds: [round], plans: [{ version: 2, nodes: [{ no: 1, itemId: '2:1', ownerId: 'dev', stage: 'development', status: 'blocked', dependsOn: [] }] }], taskSessions: { binding: { botId: 'dev', purpose: 'execution', workId: 'dispatch', phase: 'ready', sessionId: 'exec', contextFailure: { reason: 'too large' } } },
    lifecycle: { schemaVersion: 1, revision: 7, requirements: { version: 2, executionPlan: { version: 2 } }, policy: { completionPolicy: { development: { required: true }, testing: { required: false, reason: 'not applicable' }, integration: { required: false, reason: 'not applicable' } }, humanAcceptanceRequired: false }, stages: { requirements: { state: 'completed' }, development: { state: 'blocked' }, testing: { state: 'not_applicable' }, integration: { state: 'not_applicable' }, overall: { state: 'blocked' } }, receipts: [], deliveries: { execution: { id: 'execution', kind: 'execution', round: 1, dispatchId: 'dispatch', ownerId: 'dev', state: 'sent' } },
      formalResults: { 'formal-result:dispatch': { id: 'formal-result:dispatch', dispatchId: 'dispatch', state: 'settled', text: 'blocked', issueIds: ['execution'] } },
      issues: [{ id: 'context', kind: 'task_context', evidence: 'binding', state: 'waiting' }, { id: 'execution', kind: 'execution', round: 1, evidence: 'dispatch', state: 'waiting' }] } }
  round.deliveryReceipt = { dispatchId: 'dispatch', sessionId: 'exec', receivedAt: 5, confirmedAt: 6, basis: 'session_flush' }
  const room = { id: 'room', admin: 'assistant', projectAssistantId: 'assistant' }
  const rt = { live: new Map(), resolveAgent: async () => ({ status: 'idle', inbox: { nextTurn: [], nextStep: [] } }) }
  const args = { action: 'resume', continueStarted: true, taskId: 'task', roomId: 'room', version: 2, node: 1, round: 1, ownerId: 'dev', reason: 'Persisted checkpoint and original task context were verified.' }
  return { card, room, rt, args }
}

test('same started round gains one audited continuation without a new dispatch or start', async () => {
  const { card, room, rt, args } = fixture()
  const observed = await inspectStartedContinuation(rt, room, card, args, 'assistant')
  const id = resumeStartedContinuation(card, { ...args, inspection: observed.facts.inspection, issueResolutions: [{ issueId: 'context', decision: 'Context verified.', resolutionEvidence: 'checkpoint' }, { issueId: 'execution', decision: 'Block reviewed.', resolutionEvidence: 'checkpoint' }] }, 'assistant', observed)
  assert.equal(id, 'continuation:dispatch:20')
  assert.equal(card.rounds.length, 1)
  assert.equal(card.rounds[0].startedAt, 10)
  assert.equal(card.rounds[0].dispatchId, 'dispatch')
  assert.equal(card.rounds[0].planNode.block, undefined)
  assert.equal(card.rounds[0].planNode.continuations[0].formalResultId, 'formal-result:dispatch')
  assert.equal(card.lifecycle.deliveries[id].kind, 'continuation')
  assert.equal(card.lifecycle.deliveries[id].sessionId, 'exec')
  assert.equal(card.taskSessions.binding.contextFailure, undefined)
})

test('replay is idempotent but a changed reason is rejected', async () => {
  const { card, room, rt, args } = fixture()
  const observed = await inspectStartedContinuation(rt, room, card, args, 'assistant')
  const saved = { ...args, inspection: observed.facts.inspection, issueResolutions: [{ issueId: 'context', decision: 'Context verified.', resolutionEvidence: 'checkpoint' }, { issueId: 'execution', decision: 'Block reviewed.', resolutionEvidence: 'checkpoint' }] }
  const id = resumeStartedContinuation(card, saved, 'assistant', observed)
  assert.equal(resumeStartedContinuation(card, saved, 'assistant', observed), id)
  assert.throws(() => resumeStartedContinuation(card, { ...saved, reason: 'different' }, 'assistant', observed), /different continuation/)
})

test('a second saved block continues the same round while old recovery input cannot acknowledge it', async () => {
  const { card, room, rt, args } = fixture()
  const firstInspection = await inspectStartedContinuation(rt, room, card, args, 'assistant')
  const first = { ...args, inspection: firstInspection.facts.inspection, issueResolutions: [
    { issueId: 'context', decision: 'Context verified.', resolutionEvidence: 'checkpoint' },
    { issueId: 'execution', decision: 'Block reviewed.', resolutionEvidence: 'checkpoint' },
  ] }
  assert.equal(resumeStartedContinuation(card, first, 'assistant', firstInspection), 'continuation:dispatch:20')

  // The same developer and execution Session report another formal block
  // after the first continuation.  Only this latest checkpoint, result and
  // execution issue may authorize the second continuation.
  const round = card.rounds[0]
  round.planNode.checkpointAt = 30
  round.planNode.completed = 'The original task was resumed and the cancellation guard was investigated.'
  round.planNode.remaining = 'Continue the original task after the second reported blocker is resolved.'
  round.planNode.block = { at: 31, cause: 'reported', by: 'dev', reason: 'A second task-context blocker needs review.' }
  card.lifecycle.formalResults['formal-result:dispatch:continuation:continuation:dispatch:20'] = {
    id: 'formal-result:dispatch:continuation:continuation:dispatch:20', dispatchId: 'dispatch', state: 'settled', text: 'blocked again', issueIds: ['execution-2'],
  }
  card.lifecycle.issues.push({ id: 'execution-2', kind: 'execution', round: 1, evidence: 'dispatch', state: 'waiting' })

  const secondInspection = await inspectStartedContinuation(rt, room, card, args, 'assistant')
  assert.equal(secondInspection.facts.formalResultId, 'formal-result:dispatch:continuation:continuation:dispatch:20')
  const second = { ...args, inspection: secondInspection.facts.inspection,
    reason: 'The latest saved checkpoint and its second formal block were verified in the original Session.',
    issueResolutions: [{ issueId: 'execution-2', decision: 'Second block reviewed.', resolutionEvidence: 'latest checkpoint' }] }
  assert.equal(resumeStartedContinuation(card, second, 'assistant', secondInspection), 'continuation:dispatch:30')
  assert.equal(card.rounds.length, 1)
  assert.equal(card.rounds[0].executionSession, 'exec')
  assert.equal(card.rounds[0].startedAt, 10)
  assert.equal(card.rounds[0].planNode.continuations.length, 2)
  assert.equal(card.rounds[0].planNode.continuations[1].formalResultId,
    'formal-result:dispatch:continuation:continuation:dispatch:20')
  assert.throws(() => resumeStartedContinuation(card, first, 'assistant', firstInspection), /started execution|exact inspected|checkpoint|different continuation/)
})

test('continuation refuses an active execution, missing checkpoint, wrong manager, unrelated dependency, or unsettled block', async () => {
  for (const change of [
    ({ rt }) => { rt.resolveAgent = async () => ({ status: 'running', inbox: { nextTurn: [], nextStep: [] } }) },
    ({ card }) => { card.rounds[0].planNode.remaining = '' },
    ({ card }) => { card.lifecycle.issues.push({ id: 'unrelated', kind: 'dependency', state: 'waiting' }) },
    ({ card }) => { card.lifecycle.formalResults['formal-result:dispatch'].state = 'pending' },
  ]) {
    const input = fixture(); change(input)
    await assert.rejects(inspectStartedContinuation(input.rt, input.room, input.card, input.args, 'assistant'))
  }
})

test('a later continuation requires its own settled formal block instead of reusing the root receipt', async () => {
  const { card, room, rt, args } = fixture()
  const round = card.rounds[0]
  round.planNode.continuations = [{ id: 'continuation:dispatch:20', inspection: 'previous', reason: 'Previous recovery.', by: 'assistant', checkpointAt: 20 }]
  round.planNode.checkpointAt = 30
  round.planNode.block = { at: 31, cause: 'reported', by: 'dev', reason: 'Later block.' }
  card.lifecycle.formalResults['formal-result:dispatch:continuation:continuation:dispatch:20'] = {
    id: 'formal-result:dispatch:continuation:continuation:dispatch:20', dispatchId: 'dispatch', state: 'pending', issueIds: ['execution-2'],
  }
  card.lifecycle.issues[0].state = 'resolved'
  card.lifecycle.issues[1].state = 'resolved'
  card.lifecycle.issues.push({ id: 'execution-2', kind: 'execution', round: 1, state: 'waiting' })
  await assert.rejects(inspectStartedContinuation(rt, room, card, args, 'assistant'), /settled formal receipt/)
})

test('inspection is stale if the original block changes', async () => {
  const { card, room, rt, args } = fixture()
  const observed = await inspectStartedContinuation(rt, room, card, args, 'assistant')
  card.rounds[0].planNode.block.reason = 'different'
  assert.throws(() => resumeStartedContinuation(card, { ...args, inspection: observed.facts.inspection }, 'assistant', observed), /changed after inspection/)
})
