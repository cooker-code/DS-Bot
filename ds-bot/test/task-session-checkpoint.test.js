import assert from 'node:assert/strict'
import { test } from 'node:test'
import { install } from '../src/host/task-checkpoints.js'
import { scopedModelInput } from '../src/host/project-execution.js'
import { SOURCE_KIND } from '../src/host/constants.js'

const message = (taskId, text, id = text) => ({ id, role: 'user', source: { kind: SOURCE_KIND, taskId }, content: [{ type: 'text', text }] })
const replacement = id => ({ role: 'user', source: { kind: 'compact-checkpoint', compactionId: id }, content: [{ type: 'text', text: 'backend replacement' }] })
function fixture() {
  const binding = { id: 'binding-a', botId: 'bot', workId: 'work-a', phase: 'ready', sessionId: 'sa' }
  const card = { id: 'a', requirementsVersion: 1, rounds: [] }, events = []
  const rt = { taskSessionOf: id => id === 'sa' ? { binding, card } : undefined,
    save: async ({ mutate }) => { mutate() },
    async* eventsBackwards() { yield* events.toReversed() },
  }
  install(rt)
  const summarize = async (id, input, text) => {
    await rt.taskSummaryInput('sa', { messages: input })
    await rt.finishTaskSummary('sa', text)
    const base = events.length + 10
    events.push({ seq: base, type: 'compaction/start', data: { compactionId: id } },
      { seq: base + 1, type: 'compaction/summary', data: { compactionId: id, summary: [{ type: 'text', text }], shadowedRange: { start: 1, end: 5 }, shadowedSeqs: [1, 3, 5] } },
      { seq: base + 2, type: 'compaction/end', data: { compactionId: id } })
    return rt.captureTaskCheckpoint('sa', { compactionId: id })
  }
  return { rt, binding, card, events, summarize }
}

test('the next actual scoped request keeps F1, its source and next action after two compactions', async () => {
  const f = fixture(), text = 'F1: the actual route is verified; source read-1; next publish requirements.'
  await f.summarize('cp-1', [message('a', 'Investigate A')], text)
  let input = [replacement('cp-1'), message('a', 'Supplement A'), message('b', 'B-private')]
  let actual = await scopedModelInput(f.rt, 'sa', input, { info: { taskId: 'a' } })
  assert.match(JSON.stringify(actual), /F1.*read-1.*publish requirements/)
  assert.doesNotMatch(JSON.stringify(actual), /B-private/)
  await f.summarize('cp-2', actual, text + ' Supplement A remains to be processed.')
  input = [replacement('cp-2'), message('a', 'New unprocessed answer')]
  actual = await scopedModelInput(f.rt, 'sa', input, { info: { taskId: 'a' } })
  assert.match(JSON.stringify(actual), /F1.*read-1.*publish requirements/)
  assert.match(JSON.stringify(actual), /New unprocessed answer/)
  const repeated = await scopedModelInput(f.rt, 'sa', actual, { info: { taskId: 'a' } })
  assert.ok(repeated.every((message, index) => message === actual[index]), 'LLM stream re-entry must preserve message identity once scoped')
  assert.equal(f.binding.checkpoint.compactionId, 'cp-2')
  assert.deepEqual(f.binding.checkpoint.coveredParts[0], { sessionId: 'sa', range: { start: 1, end: 5 }, seqs: [1, 3, 5] })
})

test('summary generation refuses foreign task history instead of sending it to the summarizer', async () => {
  const f = fixture()
  await assert.rejects(f.rt.taskSummaryInput('sa', { messages: [message('a', 'A'), message('b', 'B-private')] }), /Another task/)
  assert.equal(f.binding.checkpointDraft, undefined)
})

test('a late summary cannot overwrite facts after requirements change or the binding closes', async () => {
  for (const change of ['version', 'workspace', 'closed', 'moved', 'newer-checkpoint']) {
    const f = fixture()
    await f.summarize('good', [message('a', 'A')], 'Valid F1 read-1 next action')
    await f.rt.taskSummaryInput('sa', { messages: [replacement('good')] })
    await f.rt.finishTaskSummary('sa', 'Late summary')
    if (change === 'version') f.card.requirementsVersion++
    if (change === 'workspace') f.card.workspace = { workDir: '/new-candidate', workRef: 'new-ref' }
    if (change === 'newer-checkpoint') f.binding.checkpoint = { ...f.binding.checkpoint, compactionId: 'newest' }
    if (change === 'closed') f.binding.phase = 'closed'
    if (change === 'moved') f.binding.sessionId = 'successor'
    await assert.rejects(f.rt.captureTaskCheckpoint('sa', { compactionId: 'late' }), /stale/i)
    assert.equal(f.binding.checkpoint.compactionId, change === 'newer-checkpoint' ? 'newest' : 'good')
    assert.match(f.binding.checkpoint.text, /Valid F1/)
  }
})

test('missing, failed or unrelated compaction records cannot create a trusted checkpoint', async () => {
  for (const error of [undefined, 'provider failed']) {
    const f = fixture()
    await f.rt.taskSummaryInput('sa', { messages: [message('a', 'A')] })
    await f.rt.finishTaskSummary('sa', 'Uncommitted F1')
    f.events.push({ type: 'compaction/end', data: { compactionId: 'cp', error } })
    await assert.rejects(f.rt.captureTaskCheckpoint('sa', { compactionId: 'cp' }), /matching successful/)
    assert.equal(f.binding.checkpoint, undefined)
  }
})

test('recovery can commit a saved draft after restart only with its matching successful log', async () => {
  const f = fixture(), text = 'Persisted F1 read-1 next action'
  await f.rt.taskSummaryInput('sa', { messages: [message('a', 'A')] })
  await f.rt.finishTaskSummary('sa', text)
  f.events.push({ seq: 10, type: 'compaction/start', data: { compactionId: 'cp' } },
    { seq: 11, type: 'compaction/summary', data: { compactionId: 'cp', summary: [{ type: 'text', text }], shadowedRange: { start: 1, end: 2 }, shadowedSeqs: [1, 2] } },
    { seq: 12, type: 'compaction/end', data: { compactionId: 'cp' } })
  install(f.rt)
  const actual = await scopedModelInput(f.rt, 'sa', [replacement('cp'), message('a', 'Still pending')], { info: { taskId: 'a' } })
  assert.match(JSON.stringify(actual), /Persisted F1.*Still pending/)
  assert.equal(f.binding.checkpoint.compactionId, 'cp')
})

test('an empty or unowned replacement fails explicitly and cannot silently restart the original requirement', async () => {
  const f = fixture()
  await assert.rejects(f.rt.taskModelInput('sa', [replacement('unknown')]), /cannot be verified/)
  await f.rt.taskSummaryInput('sa', { messages: [message('a', 'A')] })
  await assert.rejects(f.rt.finishTaskSummary('sa', '  '), /stale/)
})

test('unverifiable summaries recover the original read result and retain pending input without foreign records', async () => {
  const f = fixture()
  f.events.push({ seq: 1, type: 'user/message', data: { source: { kind: SOURCE_KIND, taskId: 'a', exchangeId: 'original' }, content: [{ type: 'text', text: 'Investigate A' }] } },
    { seq: 2, type: 'tool/call', data: { name: 'read', arguments: '{"path":"source.js"}' } },
    { seq: 3, type: 'tool/result', data: { content: [{ type: 'text', text: 'F1 from read-1; next publish requirements' }] } },
    { seq: 4, type: 'user/message', data: { source: { kind: SOURCE_KIND, taskId: 'b' }, content: [{ type: 'text', text: 'B-private' }] } },
    { seq: 5, type: 'tool/result', data: { content: [{ type: 'text', text: 'B-private result' }] } })
  f.rt.taskInputFits = async () => true
  const actual = await f.rt.taskModelInput('sa', [replacement('unverifiable'), message('a', 'Pending answer')])
  assert.match(JSON.stringify(actual), /F1 from read-1; next publish requirements/)
  assert.match(JSON.stringify(actual), /Pending answer/)
  assert.doesNotMatch(JSON.stringify(actual), /B-private/)
  f.rt.taskInputFits = async () => false
  await assert.rejects(f.rt.taskModelInput('sa', [replacement('unverifiable')]), /recovered but cannot fit/)
})

test('direct user supplements in an already bound task session get that task scope', async () => {
  const f = fixture()
  const actual = await f.rt.taskModelInput('sa', [{ role: 'user', source: { kind: 'user' }, content: 'A supplement' }])
  assert.equal(actual[0].source.taskId, 'a')
  assert.equal(actual[0].content, 'A supplement')
})

test('raw recovery recognizes a forwarded pending input by originalInputId', async () => {
  const f = fixture()
  f.binding.parts = [{ sessionId: 'old' }]
  f.rt.eventsBackwards = async function* (sessionId) {
    if (sessionId === 'old') yield { seq: 2, type: 'user/message', data: { ...message('a', 'Pending unique input', 'old-id'), source: { kind: SOURCE_KIND, taskId: 'a', originalInputId: 'original-1' } } }
  }
  const tail = { ...message('a', 'Pending unique input', 'new-id'), source: { kind: SOURCE_KIND, taskId: 'a', originalInputId: 'original-1' } }
  // Keep a distinct earlier investigation so raw recovery remains meaningful.
  const events = f.rt.eventsBackwards
  f.rt.eventsBackwards = async function* (sessionId) {
    yield* events(sessionId)
    if (sessionId === 'old') yield { seq: 1, type: 'user/message', data: message('a', 'Verified earlier investigation') }
  }
  const recovered = await f.rt.taskModelInput('sa', [replacement('invalid'), tail])
  assert.equal(JSON.stringify(recovered).match(/Pending unique input/g).length, 1)
})

for (const damage of ['no-start', 'no-range', 'no-seqs', 'bad-seq', 'wrong-endpoints', 'wrong-order']) test(`checkpoint ${damage} cannot replace the last verified facts`, async () => {
  const f = fixture()
  await f.summarize('good', [message('a', 'A')], 'Verified F1')
  const previous = f.binding.checkpoint
  await f.rt.taskSummaryInput('sa', { messages: [replacement('good')] })
  await f.rt.finishTaskSummary('sa', 'New F1')
  const start = { seq: 20, type: 'compaction/start', data: { compactionId: 'bad' } }
  const summary = { seq: 21, type: 'compaction/summary', data: { compactionId: 'bad', summary: [{ type: 'text', text: 'New F1' }], shadowedRange: { start: 9, end: 3 }, shadowedSeqs: [9, 3] } }
  const end = { seq: 22, type: 'compaction/end', data: { compactionId: 'bad' } }
  if (damage === 'no-range') delete summary.data.shadowedRange
  if (damage === 'no-seqs') delete summary.data.shadowedSeqs
  if (damage === 'bad-seq') summary.data.shadowedSeqs[0] = -1
  if (damage === 'wrong-endpoints') summary.data.shadowedRange.end = 7
  if (damage === 'wrong-order') start.seq = 23
  f.events.push(...(damage === 'no-start' ? [] : [start]), summary, end)
  await assert.rejects(f.rt.captureTaskCheckpoint('sa', { compactionId: 'bad' }), /compaction record|coverage/)
  assert.equal(f.binding.checkpoint, previous)
})

test('surface coverage permits higher-seq summaries at older positions', async () => {
  const f = fixture()
  await f.rt.taskSummaryInput('sa', { messages: [message('a', 'A')] })
  await f.rt.finishTaskSummary('sa', 'F1')
  f.events.push({ seq: 20, type: 'compaction/start', data: { compactionId: 'cp' } },
    { seq: 21, type: 'compaction/summary', data: { compactionId: 'cp', summary: [{ type: 'text', text: 'F1' }], shadowedRange: { start: 9, end: 3 }, shadowedSeqs: [9, 1, 3] } },
    { seq: 22, type: 'compaction/end', data: { compactionId: 'cp' } })
  const checkpoint = await f.rt.captureTaskCheckpoint('sa', { compactionId: 'cp' })
  assert.deepEqual(checkpoint.coveredParts[0].seqs, [9, 1, 3])
})

test('raw recovery deduplicates user, assistant and tool tail plus forwarded history', async () => {
  const f = fixture()
  f.binding.parts = [{ sessionId: 'old' }]
  const forwarded = { ...message('a', 'FORWARDED-ONCE', 'old-user'), source: { kind: SOURCE_KIND, taskId: 'a', originalInputId: 'original' } }
  const tail = [message('a', 'Latest request', 'tail-user'), { id: 'answer', role: 'assistant', content: [{ type: 'text', text: 'ASSISTANT-ONCE' }] }, { id: 'tool-result', role: 'tool', content: [{ type: 'text', text: 'TOOL-ONCE' }] }]
  f.rt.eventsBackwards = async function* (sessionId) {
    const events = sessionId === 'old' ? [
      { seq: 1, type: 'user/message', data: forwarded }, { seq: 2, type: 'tool/result', data: { id: 'old-read', content: [{ type: 'text', text: 'F1-OLD-READ' }] } },
    ] : [
      { seq: 1, type: 'user/message', data: { ...forwarded, id: 'new-user' } }, { seq: 2, type: 'user/message', data: tail[0] },
      { seq: 3, type: 'assistant/message', data: tail[1] }, { seq: 4, type: 'tool/result', data: tail[2] },
    ]
    yield* events.toReversed()
  }
  const actual = JSON.stringify(await f.rt.taskModelInput('sa', [replacement('invalid'), ...tail]))
  for (const fact of ['FORWARDED-ONCE', 'ASSISTANT-ONCE', 'TOOL-ONCE', 'F1-OLD-READ']) assert.equal(actual.match(new RegExp(fact, 'g')).length, 1)
})

test('a complete trustworthy tail can continue without a redundant recovery anchor', async () => {
  const f = fixture(), tail = [message('a', 'Already complete tail', 'tail-id')]
  f.rt.eventsBackwards = async function* () { yield { seq: 1, type: 'user/message', data: tail[0] } }
  const actual = await f.rt.taskModelInput('sa', [replacement('invalid'), ...tail])
  assert.deepEqual(actual, tail)
})

test('unscoped automatic memory cannot reintroduce another task history', async () => {
  const f = fixture()
  const actual = await f.rt.taskModelInput('sa', [message('a', 'Current task'), { role: 'user', source: { kind: 'ds-bot-group-memory' }, content: [{ type: 'text', text: 'B-PRIVATE-MEMORY' }] }])
  assert.doesNotMatch(JSON.stringify(actual), /B-PRIVATE-MEMORY/)
})

test('invalid checkpoint recovery also excludes unscoped automatic memory', async () => {
  const f = fixture()
  const actual = await f.rt.taskModelInput('sa', [replacement('invalid'), message('a', 'Current task'), { role: 'user', source: { kind: 'ds-bot-group-memory' }, content: [{ type: 'text', text: 'B-PRIVATE-MEMORY' }] }])
  assert.doesNotMatch(JSON.stringify(actual), /B-PRIVATE-MEMORY/)
  assert.match(JSON.stringify(actual), /Current task/)
})
