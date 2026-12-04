import assert from 'node:assert/strict'
import { test } from 'node:test'
import { projectIntakeStatus } from '../src/host/project-intake.js'

function fixture() {
  const room = { id: 'r', taskManagementEnabled: true, admin: 'admin', members: ['admin', 'assistant'],
    projectInbox: [{ id: 'intake-a', seq: 5, receivedAt: 100, status: 'pending' }], projectCards: {} }
  const bot = { id: 'admin', name: 'Admin', failures: {} }
  const rt = { live: new Map(), selfOf: id => id.startsWith('admin-') ? 'admin' : 'assistant', botOf: () => bot }
  const line = { seq: 5, who: 'User', intakeId: 'intake-a', text: 'Add task-card settings', session: true }
  const view = () => projectIntakeStatus(rt, room, line)
  return { room, bot, rt, line, view }
}

test('receipt status is separate from a reply and only an actual matching active turn proves pickup', () => {
  const f = fixture()
  assert.equal(f.view().status, 'Received; waiting for the administrator')
  assert.equal(f.view().waiting, true)
  assert.equal(f.view().text, undefined)
  f.rt.live.set('admin-daily', { turn: 1, info: { roomId: 'r', intakeId: 'other' } })
  assert.equal(f.view().status, 'Received; waiting for the administrator')
  f.rt.live.get('admin-daily').info.intakeId = 'intake-a'
  assert.equal(f.view().status, 'Administrator is checking this message')
  f.room.projectInbox[0].status = 'planning'
  delete f.rt.live.get('admin-daily').turn
  assert.equal(f.view().status, 'Processing status unconfirmed')
})

test('a failure of another intake never labels this waiting message as failed', () => {
  const f = fixture()
  f.bot.failures['admin-daily'] = { at: 200, intakeId: 'other' }
  assert.equal(f.view().status, 'Received; administrator connection needs recovery')
  f.bot.failures['admin-daily'].intakeId = 'intake-a'
  assert.equal(f.view().status, 'Processing failed; waiting for recovery')
  f.bot.failures['admin-daily'].at = 50
  assert.equal(f.view().status, 'Received; waiting for the administrator')
})

test('saved acceptance, uncertain transfer, actual pickup and assistant delivery have distinct states', () => {
  const f = fixture()
  const card = f.room.projectCards.task = { id: 'task', intakes: ['intake-a'], rounds: [], plans: [],
    managementReception: { status: 'pending', sessionBindingId: 'binding' }, taskSessions: { binding: { phase: 'allocating' } } }
  assert.equal(f.view().status, 'Accepted; waiting for the administrator')
  card.taskSessions.binding.phase = 'unknown'
  assert.equal(f.view().status, 'Administrator transfer unconfirmed')
  card.taskSessions.binding.phase = 'ready'
  card.managementReception.status = 'delivered'
  assert.equal(f.view().status, 'Accepted; waiting for the administrator')
  f.rt.live.set('admin-task', { turn: 1, info: { roomId: 'r', taskId: 'task' } })
  assert.equal(f.view().status, 'Administrator is handling this task')
  card.managementHandoff = { status: 'delivered' }
  assert.equal(f.view().status, 'Sent to the task assistant')
  card.cancelledAt = 300
  assert.equal(f.view().status, 'Task cancelled')
  assert.equal(f.view().mutable, false)
})

test('status appears only on its original user message, with no writes or extra message', () => {
  const f = fixture(), before = structuredClone(f.room)
  assert.equal(projectIntakeStatus(f.rt, f.room, { ...f.line, seq: 6 }), undefined)
  assert.equal(projectIntakeStatus(f.rt, f.room, { ...f.line, botId: 'admin' }), undefined)
  assert.equal(projectIntakeStatus(f.rt, f.room, { ...f.line, reminderFor: 1 }), undefined)
  assert.equal(f.view().kind, 'intake-status')
  assert.deepEqual(f.room, before)
  f.room.projectInbox[0].status = 'chat'
  assert.equal(f.view().mutable, false)
  f.room.projectInbox[0].seq = 6
  assert.equal(projectIntakeStatus(f.rt, f.room, f.line, 5).kind, 'intake-status')
  assert.equal(projectIntakeStatus(f.rt, f.room, { ...f.line, seq: 6 }, 5), undefined)
})
