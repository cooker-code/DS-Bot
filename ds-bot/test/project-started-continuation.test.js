import assert from 'node:assert/strict'
import { test } from 'node:test'
import { inspectStartedContinuation, resumeStartedContinuation } from '../src/host/project-started-continuation.js'

import { startedContinuationFixture as fixture } from './project-continuation-fixture.js'
import { currentFormalProjectResultId } from '../src/host/project-result-state.js'

const resolutions = [
  { issueId: 'context', decision: 'Context verified.', resolutionEvidence: 'checkpoint' },
  { issueId: 'execution', decision: 'Failure reviewed.', resolutionEvidence: 'formal result' },
]

function systemFailure(f, at = 21, legacy = false) {
  const round = f.card.rounds[0], reason = 'Codex error: Our servers are currently overloaded. Please try again later.'
  round.planNode.block = { at, by: 'system', cause: 'failure', reason }
  const issue = { id: 'execution', kind: 'execution_interrupted', openedBy: 'system', openedAt: at,
    state: 'waiting', round: 1, evidence: 'dispatch', reason }
  f.card.lifecycle.issues = [f.card.lifecycle.issues.find(item => item.id === 'context'), issue]
  const id = currentFormalProjectResultId(round)
  f.card.lifecycle.formalResults[id] = { id, dispatchId: 'dispatch', state: 'settled', createdAt: at + 1,
    text: 'Execution interrupted; the task assistant must coordinate recovery. ' + reason,
    ...(!legacy && { issueIds: ['execution'] }) }
}

test('a trusted system failure continues the original round, including a uniquely linked .52 failure', async () => {
  for (const legacy of [false, true]) {
    const f = fixture(); systemFailure(f, 21, legacy)
    const before = structuredClone(f.card)
    const observed = await inspectStartedContinuation(f.rt, f.room, f.card, f.args, 'assistant')
    assert.deepEqual(f.card, before, 'inspection must not repair or write history')
    resumeStartedContinuation(f.card, { ...f.args, inspection: observed.facts.inspection, issueResolutions: resolutions }, 'assistant', observed)
    assert.equal(f.card.rounds.length, 1)
    assert.equal(f.card.rounds[0].planNode.continuations[0].originalBlock.cause, 'failure')
    assert.deepEqual(f.card.lifecycle.formalResults['formal-result:dispatch'].issueIds, ['execution'])
    assert.equal(f.card.rounds[0].startReceipt.startedAt, 10)
  }
})

test('failure before the first checkpoint resumes from the recorded assignment without inventing progress', async () => {
  const f = fixture(); systemFailure(f)
  delete f.card.rounds[0].planNode.checkpointAt; delete f.card.rounds[0].planNode.completed; delete f.card.rounds[0].planNode.remaining
  const observed = await inspectStartedContinuation(f.rt, f.room, f.card, f.args, 'assistant')
  resumeStartedContinuation(f.card, { ...f.args, inspection: observed.facts.inspection, issueResolutions: resolutions }, 'assistant', observed)
  assert.equal(f.card.rounds[0].planNode.completed, undefined)
  assert.equal(f.card.rounds[0].planNode.checkpointAt, undefined)
})

test('repeated failures at the same checkpoint get distinct continuations and reject the previous inspection', async () => {
  const f = fixture(); systemFailure(f)
  const first = await inspectStartedContinuation(f.rt, f.room, f.card, f.args, 'assistant')
  const input = { ...f.args, inspection: first.facts.inspection, issueResolutions: resolutions }
  const firstId = resumeStartedContinuation(f.card, input, 'assistant', first)
  assert.equal(resumeStartedContinuation(f.card, input, 'assistant', first), firstId)
  systemFailure(f, 31)
  const second = await inspectStartedContinuation(f.rt, f.room, f.card, f.args, 'assistant')
  assert.notEqual(second.facts.continuationId, firstId)
  assert.throws(() => resumeStartedContinuation(f.card, input, 'assistant', first), /changed|inspection/)
  const secondId = resumeStartedContinuation(f.card, { ...f.args, inspection: second.facts.inspection, issueResolutions: [resolutions[1]] }, 'assistant', second)
  assert.notEqual(secondId, firstId)
  assert.equal(f.card.rounds.length, 1)
  assert.equal(f.card.rounds[0].planNode.checkpointAt, 20)
})

test('legacy system failure reconciliation rejects ambiguous, forged or out-of-window evidence', async () => {
  for (const corrupt of [
    f => { f.card.lifecycle.issues.push({ ...f.card.lifecycle.issues[1], id: 'another' }) },
    f => { f.card.lifecycle.issues[1].openedBy = 'dev' },
    f => { f.card.lifecycle.issues[1].evidence = 'another-dispatch' },
    f => { f.card.lifecycle.issues[1].openedAt = 100 },
    f => { f.card.lifecycle.formalResults['formal-result:dispatch'].text = 'different failure' },
  ]) {
    const f = fixture(); systemFailure(f, 21, true); corrupt(f)
    await assert.rejects(inspectStartedContinuation(f.rt, f.room, f.card, f.args, 'assistant'), /exactly|matching|issue/)
  }
})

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
