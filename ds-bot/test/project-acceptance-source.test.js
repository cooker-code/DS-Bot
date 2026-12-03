import assert from 'node:assert/strict'
import { test } from 'node:test'
import { acceptanceSource, install } from '../src/host/project-tasks.js'

const raw = '在设置的角色定义下增加任务卡设置，配置默认展示状态。'
function fixture(snapshot) {
  const messages = [raw, '@小圈 你为什么没有接受这个任务', raw].map((text, i) => ({ seq: i + 1, who: 'User', text, intakeId: 'i' + (i + 1) }))
  const room = snapshot ?? { id: 'r', members: ['a', 'b'], admin: 'a', sessions: { a: 'ga' }, projectAssistantId: 'b',
    taskManagementEnabled: true, projectCards: {}, projectInbox: messages.map(m => ({ id: m.intakeId, seq: m.seq, receivedAt: m.seq, title: m.text, status: 'pending' })) }
  const replies = [], handoffs = []
  let saved, fail = false, beforeSave, queue = Promise.resolve()
  const rt = { teamTools: [], state: { rooms: { r: room } }, live: new Map(), groupOwners: new Map([['ga', { roomId: 'r' }]]),
    load: async () => {}, selfOf: () => 'a', roomOf: id => id === 'r' ? room : undefined,
    isAdminOf: (r, id) => r.admin === id, botOf: id => ({ id, name: id }), readOnly: () => undefined,
    ledger: { record: (book, seq) => book === 'group-r' ? messages.find(m => m.seq === seq) : undefined, records: () => messages },
    save({ mutate }) { const result = queue.then(() => { beforeSave?.(); beforeSave = undefined; const undo = mutate?.()
      if (fail) { undo?.(); throw new Error('save failed') } saved = structuredClone(room) })
      queue = result.catch(() => {}); return result },
    replyToProjectIntake: async (r, a, source, text) => { replies.push({ seq: source.seq, text }); return true },
    retryProjectHandoff: async (r, card) => { if (!card.managementHandoff) { card.managementHandoff = { id: card.id }; handoffs.push(card.id) }
      return { delegated: true, taskId: card.id } }, taskManagerSession: () => true, warn() {},
  }
  install(rt)
  const tool = rt.teamTools.find(t => t.name === 'project_task')
  const call = (seq, args, version = 2) => tool.execute(args, { agent: { id: 'ga' }, projectContext: {
    role: 'request', roomId: 'r', intakeId: 'i' + seq, intakeSeq: seq, receptionContractVersion: version,
  } }).then(JSON.parse)
  const accept = (seq, source = seq) => call(seq, { action: 'reply', acceptWork: true, newWorkSourceSeq: source,
    classificationReason: '新增独立功能。', title: '任务卡设置', message: '已受理。' })
  return { rt, room, messages, replies, handoffs, call, accept, saved: () => saved,
    fail: v => { fail = v }, beforeSave: fn => { beforeSave = fn } }
}

test('a reminder cannot create a second card through reply, delegate or first plan', async () => {
  const f = fixture(); await f.accept(1)
  const [card] = Object.values(f.room.projectCards)
  for (const action of ['reply', 'delegate', 'plan']) {
    f.rt.selfOf = () => action === 'plan' ? 'b' : 'a'
    await assert.rejects(f.call(2, { action, acceptWork: action === 'reply', newWorkSourceSeq: 1,
    classificationReason: '消息1提出独立功能。', message: '接收' }), e => {
    assert.equal(e.code, 'TASK_SOURCE_ALREADY_ACCEPTED'); assert.equal(e.existingTaskId, card.id); assert.equal(e.commitState, 'not_saved'); return true })
  }
  f.rt.selfOf = () => 'a'
  await f.call(2, { action: 'reply', message: '原需求已受理，等待助理。' })
  assert.equal(Object.keys(f.room.projectCards).length, 1)
  assert.equal(f.room.projectInbox[1].status, 'pending'); assert.equal(card.parentTaskId, undefined); assert.equal(f.handoffs.length, 0)
})

test('a reminder can accept the pending original without becoming its requirement', async () => {
  const f = fixture(); await f.accept(2, 1)
  const [card] = Object.values(f.room.projectCards)
  assert.equal(card.goal, raw); assert.deepEqual(card.intakes, ['i1']); assert.deepEqual(card.requirementSources, [1])
  assert.equal(f.room.projectInbox[0].status, 'accepted'); assert.equal(f.room.projectInbox[1].status, 'pending'); assert.equal(f.replies[0].seq, 2)
})

test('delegate uses the original source and keeps one handoff', async () => {
  const f = fixture(); await f.call(2, { action: 'delegate', newWorkSourceSeq: 1, title: 'Settings' })
  const [card] = Object.values(f.room.projectCards)
  assert.equal(card.goal, raw); assert.deepEqual(card.requirementSources, [1])
  await assert.rejects(f.call(2, { action: 'delegate', newWorkSourceSeq: 1 }), { code: 'TASK_SOURCE_ALREADY_ACCEPTED' })
  assert.equal(f.handoffs.length, 1)
})

test('concurrent retries keep one card and independent same-title requests remain separate', async () => {
  const f = fixture(); await Promise.all([f.accept(1), f.accept(1)])
  assert.equal(Object.keys(f.room.projectCards).length, 1)
  await f.accept(3); assert.equal(Object.keys(f.room.projectCards).length, 2)
  assert.equal(new Set(Object.values(f.room.projectCards).map(c => c.title)).size, 1)
})

test('the save boundary rechecks a source accepted after preflight', async () => {
  const f = fixture(); f.beforeSave(() => { f.room.projectCards.other = { id: 'other', intakes: ['i1'], plans: [], rounds: [] } })
  await assert.rejects(f.accept(2, 1), { code: 'TASK_SOURCE_ALREADY_ACCEPTED' })
  assert.deepEqual(Object.keys(f.room.projectCards), ['other']); assert.equal(f.replies.length, 0)
})

test('save failure rolls back; a restarted retry retains original ownership', async () => {
  const f = fixture(); f.fail(true); await assert.rejects(f.accept(2, 1), /save failed/)
  assert.equal(Object.keys(f.room.projectCards).length, 0); assert.equal(f.room.projectInbox[0].status, 'pending')
  f.fail(false); await f.accept(2, 1)
  const resumed = fixture(structuredClone(f.saved())); await resumed.accept(1)
  assert.equal(Object.keys(resumed.room.projectCards).length, 1)
  await assert.rejects(resumed.accept(2, 1), { code: 'TASK_SOURCE_ALREADY_ACCEPTED' })
})

test('new contract requires provenance; legacy in-flight acceptance still uses its own source', async () => {
  const f = fixture(), args = { action: 'reply', acceptWork: true, classificationReason: '独立需求', message: '收到' }
  await assert.rejects(f.call(1, args), /newWorkSourceSeq/)
  await f.call(1, args, 1)
  assert.equal(Object.values(f.room.projectCards)[0].goal, raw)
})

test('future, non-user, reminder, missing and deleted sources are rejected', () => {
  const f = fixture(), current = f.messages[1]
  for (const seq of [0, -1, 1.5, 3, NaN]) assert.throws(() => acceptanceSource(f.rt, f.room, current, seq, 2))
  for (const change of [{ botId: 'a' }, { who: 'a' }, { kind: 'notice' }, { reminderFor: 1 }]) {
    const original = { ...f.messages[0] }; Object.assign(f.messages[0], change)
    assert.throws(() => acceptanceSource(f.rt, f.room, current, 1, 2)); f.messages[0] = original
  }
  f.room.deletedTaskIntakes = ['i1']; assert.throws(() => acceptanceSource(f.rt, f.room, current, 1, 2))
})

test('a first legacy plan uses the selected pending source and cannot repeat it from the inquiry', async () => {
  const f = fixture()
  const args = { action: 'plan', newWorkSourceSeq: 1, version: 1, title: 'Settings', plan: raw, acceptance: 'Settings are visible',
    nodes: [{ title: 'Check settings', ownerId: 'b', instructions: 'Check settings', deliverable: 'Evidence', acceptance: 'Verified', workspaceMode: 'none' }] }
  f.rt.selfOf = () => 'b'
  f.room.members.push('c')
  args.nodes[0].ownerId = 'c'
  const result = await f.call(2, args, 1)
  const card = f.room.projectCards[result.taskId]
  assert.deepEqual(card.intakes, ['i1'])
  const detail = await f.call(2, { action: 'read', taskId: card.id })
  assert.equal(detail.requirement, raw)
  assert.equal(f.room.projectInbox[0].status, 'accepted')
  assert.equal(f.room.projectInbox[1].status, 'pending')
  await assert.rejects(f.call(2, args, 1), { code: 'TASK_SOURCE_ALREADY_ACCEPTED' })
})

test('a new v2 intake cannot create a legacy plan to bypass administrator reception', async () => {
  const f = fixture()
  delete f.room.projectAssistantId
  await assert.rejects(f.call(1, { action: 'plan', newWorkSourceSeq: 1 }), /reply\/acceptWork first/)
  assert.equal(Object.keys(f.room.projectCards).length, 0)
})
