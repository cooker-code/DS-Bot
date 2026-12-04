import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { savedTeam } from './team-state.js'
import { createRuntime } from '../index.js'
import { cancelBoardTasks, install } from '../src/host/tasks.js'
import { developmentHandoff } from '../src/host/project-tasks.js'
import { fakeAttachments, fakeContext } from './fake-ctx.js'

// The task board is room data: these tests start with the queue every new room has,
// and the last one drives the panel's two endpoints through a whole runtime.

function fakeHost(given) {
  const state = given ?? {
    bots: { a: { id: 'a', name: 'Chief' }, b: { id: 'b', name: 'Writer' } },
    rooms: { r1: { id: 'r1', name: 'Ops', members: ['a', 'b'], admin: 'a', sessions: { a: 'ga', b: 'gb' }, tasks: {} } },
    prefs: {},
  }
  const members = { a: 'a', b: 'b', ga: 'a', gb: 'b' }
  const calls = { save: 0 }
  const rt = {
    state,
    teamTools: [],
    async load() {},
    async save(options) { options?.mutate?.(); calls.save += 1 },
    live: new Map(), resolveAgent: async () => ({ status: 'idle' }),
    botOf: id => state.bots[id],
    roomOf: id => state.rooms[id],
    selfOf: id => members[id],
    isMain: id => id === 'a',
    isAdminOf: (room, id) => room.admin === id,
    groupOwners: new Map([['ga', { botId: 'a', roomId: 'r1' }], ['gb', { botId: 'b', roomId: 'r1' }]]),
  }
  install(rt)
  const tool = (args, sessionId = 'gb') => rt.teamTools.find(entry => entry.name === 'group_task').execute(args, { agent: { id: sessionId } })
  const tasks = () => Object.values(state.rooms.r1.tasks ?? {})
  return { state, rt, tool, calls, tasks }
}

const seed = () => ({
  version: 1,
  mainBotIds: ['a'],
  bots: {
    a: { id: 'a', name: 'Chief', role: 'Boss', sessionId: 'a', createdAt: 1 },
    b: { id: 'b', name: 'Writer', role: 'Write', sessionId: 'b', createdAt: 2 },
  },
  rooms: { r1: { id: 'r1', name: 'Ops', members: ['a', 'b'], mode: 'admin', admin: 'a', named: true, sessions: { a: 'ga', b: 'gb' }, log: [], seq: 0, seen: {} } },
  agents: {},
  exchanges: [],
  exchangeTurns: {},
  questions: {},
  prefs: {},
  revision: 0,
})

async function start(t, team = seed(), services = {}) {
  const home = mkdtempSync(join(tmpdir(), 'ds-bot-tasks-'))
  writeFileSync(join(home, 'state.json'), JSON.stringify(team))
  const ctx = fakeContext({ services })
  const prompts = []
  Object.assign(ctx, {
    llm: { listProviders: () => [], listModels: async () => [], resolveModelInfo: async () => ({}) },
    workspaceRegistry: { get: () => undefined, resolveByPath: async () => undefined, create: async path => ({ id: 'w1', path }), archiveSession: async () => {} },
    sessionController: {
      create: async () => ({ sessionId: 's1' }),
      resolveAgent: async sessionId => ({ agent: { session: { id: sessionId }, cancel() {}, followup() {}, steer() {} } }),
      selectModel: async () => {},
      prompt: async (request) => { prompts.push(request) },
    },
    sessionTitle: { rename: async () => {} },
    sessions: { flush: async () => {} },
  })
  let route
  const register = ctx.connection.fetch.register
  ctx.connection.fetch.register = (options) => { route = options; return register(options) }
  const rt = createRuntime(ctx, { home })
  t.after(async () => {
    await ctx.dispose()
    rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 })
  })
  const call = async (endpoint, payload) => (await route.fetch(new Request('http://localhost/api/bot', { method: 'POST', body: JSON.stringify({ endpoint, payload }) }))).json()
  const tool = (args, sessionId) => rt.teamTools.find(entry => entry.name === 'group_task').execute(args, { agent: { id: sessionId } })
  const saved = () => savedTeam(home)
  let seq = 0
  const emit = (id, type, data) => {
    for (const listener of ctx.listeners.get('session/event') ?? []) {
      if (listener.length >= 2) listener({ id }, { type, seq: ++seq, data })
    }
  }
  return { home, ctx, rt, call, tool, prompts, saved, emit }
}

test('group_task opens a task and moves it through active, review, blocked and done', async () => {
  const host = fakeHost()
  assert.match(await host.tool({ action: 'open', goal: '  Write   the draft ' }), /^Opened t_[0-9a-f]{8}: Write the draft\n\nTasks in "Ops":/)
  const [task] = host.tasks()
  assert.deepEqual([task.botId, task.status, task.goal, task.progress], ['b', 'active', 'Write the draft', ''])
  assert.equal(host.calls.save, 1)

  assert.match(await host.tool({ action: 'update', status: 'review' }), /Specify deliveryKind/)
  assert.match(await host.tool({ action: 'update', status: 'review', deliveryKind: 'other', progress: 'Draft is ready  for review' }), /^Updated t_/)
  assert.deepEqual([host.tasks()[0].status, host.tasks()[0].progress], ['review', 'Draft is ready for review'])
  assert.match(await host.tool({ action: 'update', status: 'blocked', progress: 'Waiting for the outline' }), /\(blocked\)/)
  assert.match(await host.tool({ action: 'update', status: 'active' }), /\(active\)/)

  assert.equal(await host.tool({ action: 'complete' }), 'A finished task needs a result summary.')
  assert.match(await host.tool({ action: 'complete', result: 'Draft delivered' }), /Finished: "Draft delivered"/)
  assert.deepEqual([host.tasks()[0].status, host.tasks()[0].result], ['done', 'Draft delivered'])
  assert.match(await host.tool({ action: 'show' }), /1 finished or cancelled in the history/)
})

test('a member code task needs its delivery commit on local master, not a remote-tracking ref', async t => {
  const repo = mkdtempSync(join(tmpdir(), 'member-code-review-'))
  t.after(() => rmSync(repo, { recursive: true, force: true }))
  const git = (...args) => execFileSync('git', ['-C', repo, '-c', 'core.hooksPath=/dev/null',
    '-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', ...args], { encoding: 'utf8' }).trim()
  git('init', '-q', '-b', 'master')
  git('commit', '--allow-empty', '-qm', 'Baseline')
  git('switch', '-qc', 'feature')
  const host = fakeHost()
  host.rt.workFolder = async () => repo
  host.rt.privateClash = async () => false
  host.state.rooms.r1.workDir = repo
  await host.tool({ action: 'open', goal: 'Add a file', deliveryKind: 'code', repository: repo })
  writeFileSync(join(repo, 'feature.txt'), 'delivery')
  git('add', 'feature.txt')
  git('commit', '-qm', 'Delivery')
  const commit = git('rev-parse', 'HEAD')
  git('update-ref', 'refs/remotes/origin/master', commit)
  const review = { action: 'update', status: 'review', commit }
  await assert.rejects(host.tool(review), /not on local main or master/)
  assert.equal(host.tasks()[0].status, 'active')
  git('switch', '-q', 'master')
  git('merge', '--ff-only', 'feature')
  git('commit', '--allow-empty', '-qm', 'Later commit')
  await host.tool(review)
  assert.equal(host.tasks()[0].status, 'review')
  assert.equal(host.tasks()[0].mainReview.commit, commit)
  assert.equal(host.tasks()[0].mainReview.branch, 'master')
  assert.equal(host.tasks()[0].mainReview.tip, git('rev-parse', 'master'))
})

test('a task belongs to the Bot that opened it; only the admin or a Main Bot may cancel another one', async () => {
  const host = fakeHost()
  await host.tool({ action: 'open', goal: 'Write the draft' }, 'gb')
  const [task] = host.tasks()
  // The admin may not move another member's task through update; it may cancel it.
  assert.equal(await host.tool({ action: 'update', status: 'review', id: task.id }, 'ga'), `Task ${task.id} belongs to another member.`)
  assert.equal(await host.tool({ action: 'complete', id: task.id, result: 'x' }, 'ga'), `Task ${task.id} belongs to another member.`)
  assert.match(await host.tool({ action: 'cancel', id: task.id, reason: 'scope cut' }, 'ga'), /^Updated t_.* Cancelled\./)
  assert.deepEqual([host.tasks()[0].status, host.tasks()[0].reason], ['cancelled', 'scope cut'])

  // A member who is neither the owner nor the admin is refused.
  await host.tool({ action: 'open', goal: 'Check the draft' }, 'ga')
  const second = host.tasks().find(entry => entry.status === 'active')
  assert.equal(await host.tool({ action: 'cancel', id: second.id }, 'gb'), `Task ${second.id} belongs to another member; only its owner, the admin or a Main Bot cancels it.`)
  assert.equal(host.tasks().find(entry => entry.id === second.id).status, 'active')
})

test('update and complete pick the caller\'s own newest open task when no id is given', async () => {
  const host = fakeHost()
  await host.tool({ action: 'open', goal: 'First' }, 'gb')
  await host.tool({ action: 'open', goal: 'Second' }, 'gb')
  await host.tool({ action: 'open', goal: 'Other' }, 'ga')
  await host.tool({ action: 'update', progress: 'on Second' }, 'gb')
  const mine = host.tasks().filter(task => task.botId === 'b')
  assert.deepEqual(mine.map(task => [task.goal, task.progress]), [['First', ''], ['Second', 'on Second']])
  await host.tool({ action: 'complete', result: 'done' }, 'gb')
  assert.deepEqual(host.tasks().filter(task => task.botId === 'b').map(task => task.status), ['active', 'done'])
})

test('group_task refuses a chat that is not a group chat and a session that is not a Bot', async () => {
  const host = fakeHost()
  assert.equal(await host.tool({ action: 'open', goal: 'x' }, 'a'), 'group_task works inside a group chat, where the work belongs to the group. Call it from your group session.')
  assert.equal(await host.tool({ action: 'open', goal: 'x' }, 'nobody'), 'Only Bots on the team can use group_task.')
  assert.equal(await host.tool({ action: 'open', goal: ' ' }), 'A task needs a one-line goal.')
})

test('the panel adds a note and cancels through the same task, refusing a finished one', async () => {
  const host = fakeHost()
  await host.tool({ action: 'open', goal: 'Write the draft' }, 'gb')
  const [task] = host.tasks()
  await host.tool({ action: 'update', id: task.id, status: 'review', deliveryKind: 'other' }, 'gb')
  await host.tool({ action: 'update', id: task.id, status: 'clarify', progress: 'Which test environment?' }, 'gb')
  const noted = host.rt.taskNote('r1', task.id, '  also add   tests ')
  assert.equal(noted.task.status, 'review')
  assert.deepEqual(noted.task.notes.map(note => [note.by, note.text]), [['user', 'also add tests']])
  assert.equal(host.rt.taskNote('r1', task.id, '  ').error, 'Write a note first.')
  assert.equal(host.rt.taskNote('r1', 'nope', 'x').error, 'No such task.')

  assert.equal((await host.rt.taskCancel('r1', task.id)).task.status, 'cancelled')
  assert.equal(host.rt.taskNote('r1', task.id, 'late').error, 'That task is already finished.')
  assert.equal((await host.rt.taskCancel('r1', task.id)).task.stopVerification.state, 'verified')
})

test('member cancellation stops only its live card and keeps unknown or unrelated execution unconfirmed', async () => {
  for (const mode of ['matching', 'other', 'unknown']) {
    const { rt, tool, tasks } = fakeHost()
    await tool({ action: 'open', goal: 'Stop just this card' })
    const [task] = tasks()
    let cancels = 0
    const agent = { status: mode === 'unknown' ? undefined : 'running', cancel() { cancels++; this.status = 'idle'; rt.live.delete('gb') }, async whenIdle() {} }
    rt.resolveAgent = async () => agent
    rt.live.set('gb', { turn: 1, info: { taskId: mode === 'matching' ? task.id : 'other-task' } })
    await rt.taskCancel('r1', task.id)
    assert.equal(cancels, mode === 'matching' ? 1 : 0)
    assert.equal(task.stopVerification.state, mode === 'matching' ? 'verified' : 'unconfirmed')
    assert.equal(task.status, 'cancelled')
    assert.match(await tool({ action: 'update', id: task.id, progress: 'Late update' }), /finished/)
  }
})

test('member cancellation rolls back a failed first save without interrupting the session', async () => {
  const { rt, tool, tasks } = fakeHost()
  await tool({ action: 'open', goal: 'Keep this on save failure' })
  const [task] = tasks(), previous = structuredClone(task)
  let cancels = 0
  rt.resolveAgent = async () => ({ status: 'running', cancel() { cancels++ } })
  rt.live.set('gb', { turn: 1, info: { taskId: task.id } })
  rt.save = async options => { const undo = options.mutate(); undo?.(); throw Error('save failed') }
  await assert.rejects(rt.taskCancel('r1', task.id), /save failed/)
  assert.deepEqual(task, previous)
  assert.equal(cancels, 0)
})

test('tasks live on the room: a reload keeps them, and deleting the group drops them', async () => {
  const host = fakeHost()
  await host.tool({ action: 'open', goal: 'Write the draft' }, 'gb')
  const id = host.tasks()[0].id
  // What a restart reads back is the room itself, tasks included.
  const reloaded = fakeHost(JSON.parse(JSON.stringify(host.state)))
  assert.match(await reloaded.tool({ action: 'show' }, 'gb'), new RegExp(`- ${id} · Writer · active · Write the draft`))
  assert.equal(reloaded.rt.taskNote('r1', id, 'note').task.notes.length, 1)

  delete reloaded.state.rooms.r1
  assert.equal(await reloaded.tool({ action: 'show' }, 'gb'), 'group_task works inside a group chat, where the work belongs to the group. Call it from your group session.')
})

test('a panel note reaches the task owner as a user message, and both panel actions save the board', async (t) => {
  const host = await start(t)
  assert.match(await host.tool({ action: 'open', goal: 'Write the draft' }, 'gb'), /^Opened t_/)
  const id = Object.keys(host.saved().rooms.r1.tasks)[0]

  const noted = await host.call('task-note', { roomId: 'r1', id, text: 'Also add tests' })
  assert.equal(noted.ok, true)
  assert.equal(host.prompts.length, 1)
  assert.equal(host.prompts[0].sessionId, 'r1')
  assert.equal(host.prompts[0].mode, 'queue')
  assert.equal(host.prompts[0].content[0].text, '@Writer Also add tests')
  const after = id => host.saved().rooms.r1.tasks[id]
  assert.equal(after(id).notes.at(-1).text, 'Also add tests')
  assert.ok(noted.value.rooms.find(room => room.id === 'r1').tasks[id].notes.length === 1)

  // A finished task takes no new note and the message is not posted.
  await host.tool({ action: 'complete', id, result: 'Draft delivered' }, 'gb')
  const refused = await host.call('task-note', { roomId: 'r1', id, text: 'Too late' })
  assert.equal(refused.ok, false)
  assert.equal(refused.error.message, 'That task is already finished.')
  assert.equal(host.prompts.length, 1)

  const cancelled = await host.call('task-cancel', { roomId: 'r1', id })
  assert.equal(cancelled.ok, false)
  assert.equal(cancelled.error.message, 'That task is already finished.')

  // A second open task cancels from the panel without the group.
  await host.tool({ action: 'open', goal: 'Check the draft' }, 'ga')
  const second = Object.values(host.saved().rooms.r1.tasks).find(task => task.status === 'active')
  const done = await host.call('task-cancel', { roomId: 'r1', id: second.id })
  assert.equal(done.ok, true)
  assert.equal(after(second.id).status, 'cancelled')
  assert.equal(host.prompts.length, 1)
})


test('bulk cancellation keeps typed cards, references, evidence and other rooms through retry and reload', async t => {
  const team = seed(), room = team.rooms.r1
  Object.assign(room, {
    taskManagementEnabled: true,
    tasks: { both: { id: 'both', botId: 'a', goal: 'Keep', status: 'active', notes: [{ text: 'Evidence' }] } },
    projectCards: { both: { id: 'both', title: 'Stop', intakes: ['original'], rounds: [{ ownerId: 'b', assignedAt: 1 }] }, child: { id: 'child', parentTaskId: 'both', rounds: [] } },
    projectReplyScopes: { a: 'both' }, projectInbox: [{ id: 'original', status: 'accepted' }],
  })
  team.rooms.r2 = { ...structuredClone(room), id: 'r2', sessions: {} }
  const host = await start(t, team)
  const other = host.saved().rooms.r2
  const items = [{ kind: 'project', id: 'both' }, { kind: 'member', id: 'both' }]
  assert.equal((await host.call('task-delete', { roomId: 'r1', items: [...items, { kind: 'intake', id: 'original' }] })).ok, false)
  for (let n = 0; n < 2; n++) {
    const response = await host.call('task-delete', { roomId: 'r1', items })
    assert.equal(response.ok, true, response.error?.message)
  }
  const saved = host.saved().rooms.r1
  assert.equal(saved.tasks.both.status, 'cancelled')
  assert.equal(saved.tasks.both.notes[0].text, 'Evidence')
  assert.equal(saved.projectCards.both.cancellation.kind, 'stopped')
  assert.equal(saved.projectCards.both.rounds.length, 1)
  assert.equal(saved.projectCards.child.parentTaskId, 'both')
  assert.deepEqual(saved.projectReplyScopes, room.projectReplyScopes)
  assert.deepEqual(saved.projectInbox, room.projectInbox)
  assert.deepEqual(host.saved().rooms.r2, other)
  const detail = await host.call('project-task-detail', { roomId: 'r1', taskId: 'both' })
  assert.equal(detail.ok, true)
  assert.equal(detail.value.status, 'cancelled')
})

test('invalid bulk selection is rejected before any card is stopped', async () => {
  const room = { id: 'r', tasks: { p: { status: 'active' } } }
  const rt = { roomOf: () => room }
  await assert.rejects(cancelBoardTasks(rt, room, [{ kind: 'member', id: 'p' }, { kind: 'project', id: 'missing' }]), /No such task/)
  assert.equal(room.tasks.p.status, 'active')
})

test('a finished task is immutable through every Bot action', async () => {
  for (const terminal of ['complete', 'cancel']) {
    const host = fakeHost()
    await host.tool({ action: 'open', goal: 'Deliver' }, 'gb')
    const id = host.tasks()[0].id
    await host.tool({ action: terminal, id, result: 'delivered', reason: 'stopped' }, 'gb')
    const saved = JSON.stringify(host.tasks())
    for (const action of ['update', 'complete', 'cancel']) {
      assert.equal(await host.tool({ action, id, status: 'active', progress: 'late', result: 'changed' }, 'gb'), 'That task is already finished.')
      assert.equal(JSON.stringify(host.tasks()), saved)
    }
  }
})

test('finished tasks stay in the board history beyond two hundred deliveries', async () => {
  const host = fakeHost()
  for (let i = 0; i < 205; i++) {
    await host.tool({ action: 'open', goal: `Deliver ${i}` }, 'gb')
    await host.tool({ action: 'complete', result: `Result ${i}` }, 'gb')
  }
  assert.equal(host.tasks().length, 205)
  assert.ok(host.tasks().some(task => task.goal === 'Deliver 0'))
})

const settle = async (check) => {
  const until = Date.now() + 3000
  while (!check() && Date.now() < until) await new Promise(resolve => setImmediate(resolve))
  assert.ok(check(), 'condition not reached')
}

test('a member\'s failed turn marks its open tasks failed in the group with the reason; a completed turn lifts it', async (t) => {
  const host = await start(t)
  await host.tool({ action: 'open', goal: 'Write the draft' }, 'gb')
  await host.tool({ action: 'open', goal: 'Review the plan' }, 'ga')
  const task = goal => Object.values(host.saved().rooms.r1.tasks).find(item => item.goal === goal)

  host.emit('gb', 'turn/start', { turn: 1 })
  host.emit('gb', 'turn/end', { turn: 1, reason: { kind: 'error', error: { code: 'QUOTA', status: 402, message: 'Insufficient balance' } } })
  await settle(() => task('Write the draft').status === 'failed')
  const { at, ...blocked } = task('Write the draft').blocked
  assert.ok(at > 0)
  assert.deepEqual(blocked, { by: 'system', cause: 'failed', code: 'QUOTA', status: 402, from: 'active' })
  assert.equal(task('Review the plan').status, 'active')

  host.emit('gb', 'turn/start', { turn: 2 })
  host.emit('gb', 'turn/end', { turn: 2, reason: { kind: 'error', error: { code: 'TRANSPORT', message: 'socket hang up' } } })
  await settle(() => task('Write the draft').blocked.code === 'TRANSPORT')
  assert.equal(task('Write the draft').blocked.status, undefined)
  assert.equal(task('Write the draft').blocked.from, 'active')
  host.emit('gb', 'turn/start', { turn: 3 })
  host.emit('gb', 'turn/end', { turn: 3, reason: { kind: 'error', error: { code: 'QUOTA', status: 402, message: 'Insufficient balance' } } })
  await settle(() => task('Write the draft').blocked.code === 'QUOTA')
  assert.match(await host.tool({ action: 'show' }, 'ga'), /· Writer · failed · Write the draft\n {2}blocked by DS Bot: its model call failed \(QUOTA 402\)/)

  host.emit('gb', 'turn/start', { turn: 4 })
  host.emit('gb', 'turn/end', { turn: 4, reason: { kind: 'completed' } })
  await settle(() => task('Write the draft').status === 'active')
  assert.equal(task('Write the draft').blocked, undefined)
})

test('the user stopping a member blocks its open tasks; a block the Bot set itself stays', async (t) => {
  const host = await start(t)
  await host.tool({ action: 'open', goal: 'Write the draft' }, 'gb')
  await host.tool({ action: 'open', goal: 'Wait for the data' }, 'gb')
  await host.tool({ action: 'update', status: 'blocked', progress: 'No data yet' }, 'gb')
  const task = goal => Object.values(host.saved().rooms.r1.tasks).find(item => item.goal === goal)

  host.emit('gb', 'turn/start', { turn: 1 })
  assert.equal((await host.call('stop-member-work', { roomId: 'r1', botId: 'b' })).value, true)
  await settle(() => task('Write the draft').status === 'blocked')
  assert.equal(task('Write the draft').blocked.cause, 'stopped')
  assert.equal(task('Wait for the data').blocked, undefined)

  // The Bot picks the work up again itself.
  await host.tool({ action: 'update', id: task('Write the draft').id, status: 'active' }, 'gb')
  assert.equal(task('Write the draft').status, 'active')
  assert.equal(task('Write the draft').blocked, undefined)

  // A completed turn lifts only what DS Bot blocked.
  host.emit('gb', 'turn/end', { turn: 1, reason: { kind: 'completed' } })
  await new Promise(resolve => setTimeout(resolve, 20))
  assert.equal(task('Wait for the data').status, 'blocked')
})

test('a turn picked up after a restart that leaves a task untouched blocks it; one that updates it keeps it running', async (t) => {
  const host = await start(t)
  await host.tool({ action: 'open', goal: 'Write the draft' }, 'gb')
  await host.tool({ action: 'open', goal: 'Check the facts' }, 'gb')
  const task = goal => Object.values(host.saved().rooms.r1.tasks).find(item => item.goal === goal)
  await new Promise(resolve => setTimeout(resolve, 5))

  host.emit('gb', 'user/message', { source: { kind: 'bot', role: 'resume', resumed: true }, content: [{ type: 'text', text: '[DeepSeek Harness restarted while you were working]\nGo on.' }] })
  host.emit('gb', 'turn/start', { turn: 1 })
  await host.tool({ action: 'update', id: task('Check the facts').id, progress: 'Two sources left' }, 'gb')
  host.emit('gb', 'turn/end', { turn: 1, reason: { kind: 'completed' } })
  await settle(() => task('Write the draft').status === 'blocked')
  const { at, ...blocked } = task('Write the draft').blocked
  assert.deepEqual(blocked, { by: 'system', cause: 'restarted', from: 'active' })
  assert.equal(task('Check the facts').status, 'active')
  assert.match(await host.tool({ action: 'show' }, 'ga'), /blocked by DS Bot: not updated after DeepSeek Harness restarted/)

  // Finishing a task DS Bot blocked leaves no block behind.
  await host.tool({ action: 'complete', id: task('Write the draft').id, result: 'Draft delivered' }, 'gb')
  assert.equal(task('Write the draft').status, 'done')
  assert.equal(task('Write the draft').blocked, undefined)
})

test('project detail edits persist Markdown per field and keep the original intake and later supplements', async t => {
  const team = seed()
  const first = 'intake-11111111-1111-4111-8111-111111111111'
  const later = 'intake-22222222-2222-4222-8222-222222222222'
  const card = { id: 'card', title: 'Title', acceptance: 'Old criteria', intakes: [first], rounds: [{ ownerId: 'b', plan: 'Work', assignedAt: 1 }] }
  team.rooms.r1.taskManagementEnabled = true
  team.rooms.r1.projectCards = { card }
  const host = await start(t, team)
  await host.rt.load()
  const room = host.rt.roomOf('r1')
  const log = (intakeId, text) => host.rt.logRoom(room, { who: 'User', intakeId, text, session: true })
  log(later, 'Earlier unlinked message')
  log(first, 'Original **request**')
  const target = { roomId: 'r1', taskId: 'card' }
  const read = async () => (await host.call('project-task-detail', { ...target, textOnly: true })).value
  const edit = (field, previous, value) => host.call('update-project-task-text', { ...target, field, previous, value })
  const handoff = () => developmentHandoff(host.rt, 'ga', room, room.projectCards.card, 'b', 1).text
  assert.deepEqual(await read(), { requirement: 'Original **request**', acceptance: 'Old criteria' })
  assert.ok(handoff().includes(`[${first}] Original **request**`))

  const requirement = '## Revised request\n\n- Keep **formatting**'
  const acceptance = '    indented code\n\n1. Check the result  \n   on a new line'
  const writes = await Promise.all([edit('requirement', 'Original **request**', requirement), edit('acceptance', 'Old criteria', acceptance)])
  assert.deepEqual(writes.map(r => r.ok), [true, true])
  assert.deepEqual(await read(), { requirement, acceptance })
  assert.ok(handoff().includes(requirement) && handoff().includes(acceptance))
  assert.ok(!handoff().includes('Original **request**'))
  assert.equal(host.saved().rooms.r1.projectCards.card.acceptance, acceptance)
  assert.equal(host.saved().rooms.r1.projectCards.card.goal, requirement)
  assert.equal((await edit('requirement', 'Original **request**', requirement)).ok, true)
  assert.equal((await edit('requirement', 'Original **request**', 'stale change')).ok, false)
  assert.equal((await edit('status', '', 'done')).ok, false)
  assert.equal((await edit('acceptance', acceptance, '  ')).ok, false)

  log(first, 'Follow-up')
  room.projectCards.card.intakes.push(later)
  assert.deepEqual(await read(), { requirement, acceptance })
  assert.ok(handoff().includes('Earlier unlinked message') && handoff().includes('Follow-up'))
  const full = (await host.call('project-task-detail', target)).value
  assert.deepEqual(full.requirementHistory, [{ text: 'Original **request**', images: [] }])
  assert.deepEqual(host.saved().rooms.r1.projectCards.card.requirementHistory, full.requirementHistory)
  assert.deepEqual(full.requirements.map(line => line.text), [`[${later}] Earlier unlinked message`, `[${first}] Original **request**`, `[${first}] Follow-up`])
  assert.equal((await host.call('update-project-task-text', { ...target, roomId: 'missing', field: 'acceptance', previous: acceptance, value: 'Wrong room' })).error.code, 'GROUP_CONTEXT_REQUIRED')
})

test('a legacy user edit recovers the original intake before the next version is saved', async t => {
  const team = seed()
  const intakeId = 'intake-11111111-1111-4111-8111-111111111111'
  const card = { id: 'card', title: 'Time', intakes: [intakeId], rounds: [], goal: 'MM-dd HH:mm:ss' }
  Object.assign(team.rooms.r1, { taskManagementEnabled: true, projectCards: { card } })
  const host = await start(t, team)
  await host.rt.load()
  const room = host.rt.roomOf('r1')
  const original = host.rt.logRoom(room, { who: 'User', intakeId, text: 'MM:dd HH:mm:ss', session: true })
  const target = { roomId: room.id, taskId: card.id }
  const read = async () => (await host.call('project-task-detail', target)).value
  const stored = room.projectCards.card
  stored.requirementSources = [original.seq]
  const v1 = { text: 'MM:dd HH:mm:ss', images: [] }
  assert.deepEqual((await read()).requirementHistory, [v1])
  stored.fieldEditTimes = { requirement: 10 }
  assert.deepEqual((await read()).requirementHistory, [v1])
  assert.equal((await read()).requirement, card.goal)
  const edit = { ...target, field: 'requirement', previous: stored.goal, value: 'Show seconds' }
  for (let attempt = 0; attempt < 2; attempt++) assert.equal((await host.call('update-project-task-text', edit)).ok, true)
  assert.deepEqual(host.saved().rooms.r1.projectCards.card.requirementHistory, [v1, { text: 'MM-dd HH:mm:ss', images: [] }])
  assert.equal((await read()).requirement, edit.value)
})

test('only blocked and failed project cards accept a reasoned manual status correction without changing rounds', async t => {
  const team = seed()
  const card = { id: 'card', title: 'External delivery', intakes: [], rounds: [{ ownerId: 'b', assignedAt: 1, startedAt: 2, failedAt: 3 }] }
  Object.assign(team.rooms.r1, { taskManagementEnabled: true, projectCards: { card } })
  const host = await start(t, team)
  await host.rt.load()
  const target = { roomId: 'r1', taskId: 'card' }
  const read = async () => (await host.call('project-task-detail', target)).value
  const edit = extra => host.call('update-project-task-status', { ...target, previous: 'failed', status: 'done', reason: 'Completed and checked using another agent', ...extra })
  assert.equal((await read()).status, 'failed')
  for (const extra of [{ reason: '  ' }, { status: 'human_review' }, { status: 'failed' }, { previous: 'blocked' }])
    assert.equal((await edit(extra)).ok, false)
  assert.equal((await read()).statusHistory.length, 0)
  const locked = new DatabaseSync(join(host.home, 'state', 'rooms', 'id-r1', 'room.sqlite'))
  try {
    locked.exec('BEGIN IMMEDIATE')
    assert.equal((await edit()).ok, false)
    assert.equal((await read()).status, 'failed')
    assert.equal((await read()).statusHistory.length, 0)
  } finally { locked.close() }
  assert.equal((await edit()).ok, true)
  const saved = host.saved().rooms.r1.projectCards.card
  assert.equal((await read()).status, 'done')
  assert.deepEqual(saved.rounds, card.rounds)
  assert.deepEqual((await read()).statusHistory.map(({ from, status, reason, by }) => ({ from, status, reason, by })),
    [{ from: 'failed', status: 'done', reason: 'Completed and checked using another agent', by: 'user' }])
  assert.equal((await edit({ previous: 'done', status: 'active' })).ok, false)
  const restarted = await start(t, host.saved())
  assert.equal((await restarted.call('project-task-detail', target)).value.status, 'done')
  host.rt.roomOf('r1').projectCards.card.rounds.push({ ownerId: 'b', assignedAt: 4, startedAt: 5 })
  assert.equal((await read()).status, 'active')
  assert.equal((await read()).statusHistory.length, 1)
  for (const status of ['planning', 'active', 'review', 'done']) {
    const current = host.rt.roomOf('r1').projectCards.card
    current.rounds = status === 'planning' ? [] : [{ assignedAt: 1, startedAt: 2, ...(status === 'review' ? { result: 'Delivered' } : {}) }]
    current.plans = status === 'planning' ? [] : undefined
    if (status === 'done') current.completedWithTaskId = 'parent'
    const previous = (await read()).status
    assert.equal((await edit({ previous, status: 'blocked' })).ok, false)
  }
})

test('a blocked project card saves the reason and resumes automatic status when its blocker changes', async t => {
  const team = seed()
  const card = { id: 'card', intakes: [], rounds: [{ ownerId: 'b', assignedAt: 1, planNode: { version: 1, node: 1, block: { at: 2, reason: 'Unavailable' } } }] }
  Object.assign(team.rooms.r1, { taskManagementEnabled: true, projectCards: { card } })
  const host = await start(t, team)
  const target = { roomId: 'r1', taskId: 'card' }
  assert.equal((await host.call('update-project-task-status', { ...target, previous: 'blocked', status: 'cancelled', reason: 'Replaced by another task' })).ok, true)
  assert.equal((await host.call('project-task-detail', target)).value.status, 'cancelled')
  const restarted = await start(t, host.saved())
  assert.equal((await restarted.call('project-task-detail', target)).value.status, 'cancelled')
  const stored = host.rt.roomOf('r1').projectCards.card
  stored.rounds[0].planNode.block = { at: 3, reason: 'A different blocker' }
  assert.equal((await host.call('project-task-detail', target)).value.status, 'blocked')
  team.rooms.r1.taskManagementEnabled = false
  host.rt.roomOf('r1').taskManagementEnabled = false
  assert.equal((await host.call('update-project-task-status', { ...target, previous: 'blocked', status: 'done', reason: 'Done elsewhere' })).ok, false)
})

test('manually completing a historical primary card preserves each descendant completion contract', async t => {
  const team = seed()
  const card = { id: 'card', intakes: [], plans: [{ version: 1, by: 'a', at: 1, nodes: [{ no: 1, ownerId: 'b', title: 'Deliver', instructions: 'Inspect score', deliverable: 'Verified result', acceptance: 'Score verified', dependsOn: [] }] }],
    rounds: [{ ownerId: 'b', assignedAt: 1, startedAt: 2, failedAt: 3, planNode: { version: 1, node: 1, inputs: [], block: { at: 3, by: 'b', cause: 'failure', reason: 'Failed', decisions: [] } } }] }
  Object.assign(team.rooms.r1, { taskManagementEnabled: true, projectCards: {
    card, child: { id: 'child', parentTaskId: 'card', plans: [], rounds: [], intakes: [] },
    grandchild: { id: 'grandchild', parentTaskId: 'child', plans: [], rounds: [], intakes: [] },
  } })
  const host = await start(t, team)
  await host.rt.load()
  const target = { roomId: 'r1', taskId: 'card' }
  const edit = status => host.call('update-project-task-status', { ...target, previous: 'failed', status, reason: 'External agent delivered and verified the result' })
  const read = async (source, taskId) => (await source.call('project-task-detail', { ...target, taskId })).value
  const locked = new DatabaseSync(join(host.home, 'state', 'rooms', 'id-r1', 'room.sqlite'))
  try {
    locked.exec('BEGIN IMMEDIATE')
    assert.equal((await edit('done')).ok, false)
    assert.equal((await read(host, 'card')).status, 'failed')
    assert.equal((await read(host, 'grandchild')).status, 'planning')
  } finally { locked.close() }
  assert.equal((await edit('done')).ok, true)
  const restarted = await start(t, host.saved())
  for (const source of [host, restarted]) {
    assert.equal((await read(source, 'card')).status, 'done')
    for (const id of ['child', 'grandchild']) assert.equal((await read(source, id)).status, 'planning')
  }
  assert.deepEqual((await read(host, 'card')).rounds, card.rounds)
  assert.equal(host.saved().rooms.r1.projectCards.grandchild.completedWithTaskId, undefined)
})

test('manually cancelling a planned blocked primary card preserves its descendants', async t => {
  const team = seed()
  const card = { id: 'card', intakes: [], plans: [{ version: 1, by: 'a', at: 1, nodes: [{ no: 1, ownerId: 'b', title: 'Deliver', instructions: 'Inspect score', deliverable: 'Verified result', acceptance: 'Score verified', dependsOn: [] }] }],
    rounds: [{ ownerId: 'b', assignedAt: 1, planNode: { version: 1, node: 1, inputs: [], block: { at: 2, by: 'b', cause: 'dependency', reason: 'Unavailable', decisions: [] } } }] }
  Object.assign(team.rooms.r1, { taskManagementEnabled: true, projectCards: {
    card, child: { id: 'child', parentTaskId: 'card', plans: [], rounds: [], intakes: [] },
  } })
  const host = await start(t, team)
  assert.equal((await host.call('update-project-task-status', { roomId: 'r1', taskId: 'card', previous: 'blocked', status: 'cancelled', reason: 'Replaced by another task' })).ok, true)
  const restarted = await start(t, host.saved())
  assert.equal((await restarted.call('project-task-detail', { roomId: 'r1', taskId: 'card' })).value.status, 'cancelled')
  assert.equal((await restarted.call('project-task-detail', { roomId: 'r1', taskId: 'child' })).value.status, 'planning')
})

test('task fields show original annotation images and save separate pictures for acceptance and requirements', async t => {
  const team = seed()
  const intake = 'intake-11111111-1111-4111-8111-111111111111'
  const card = { id: 'card', title: 'Annotation', acceptance: 'Compare', intakes: [intake], rounds: [{ ownerId: 'b', plan: 'Check', assignedAt: 1 }] }
  Object.assign(team.rooms.r1, { taskManagementEnabled: true, projectCards: { card, other: { ...card, id: 'other', intakes: [] } } })
  const attachments = fakeAttachments()
  const original = await attachments.saveImage({ mediaType: 'image/png', width: 1, height: 1, data: Buffer.from([1]) })
  const host = await start(t, team, { attachments })
  await host.rt.load()
  const room = host.rt.roomOf('r1')
  const text = '【网页批注】1 处\n截图：1 张（编号对应）'
  const document = await attachments.saveFile({ name: 'requirement.md', data: Buffer.from('# Requirement') })
  const source = host.rt.logRoom(room, { who: 'User', intakeId: intake, text, files: [document], images: [original], session: true })
  const target = { roomId: room.id, taskId: card.id }
  const read = async (extra = {}) => (await host.call('project-task-detail', { ...target, textOnly: true, ...extra })).value
  const edit = (field, previous, value, images) => host.call('update-project-task-text', { ...target, field, previous, value, ...images })
  const stage = async (data) => (await host.call('stage-image', { mediaType: 'image/png', data })).value.id
  assert.deepEqual((await read()).sourceImages, [original])
  assert.equal(await read({ imageId: original.attachmentId }), 'data:image/png;base64,AQ==')
  assert.equal((await host.call('project-task-detail', { ...target, taskId: 'other', imageId: original.attachmentId })).error.code, 'bot/not-found')
  assert.equal((await edit('requirement', text, 'Revised', {})).ok, true)
  assert.equal((await edit('acceptance', 'Compare', 'Compare', { addImages: [await stage('Ag==')] })).ok, true)
  const acceptanceImage = (await read()).fieldImages.acceptance[0]
  assert.equal(await read({ imageId: acceptanceImage.attachmentId }), 'data:image/png;base64,Ag==')
  assert.equal((await edit('requirement', 'Revised', 'Revised', { addImages: [await stage('Aw==')] })).ok, true)
  const detail = await read()
  const requirementImage = detail.fieldImages.requirement[0]
  assert.deepEqual(detail.sourceImages, [original])
  assert.deepEqual(host.saved().rooms.r1.projectCards.card.fieldImages, detail.fieldImages)
  assert.deepEqual(developmentHandoff(host.rt, 'ga', room, room.projectCards.card, 'b', 1).images.map(ref => ref.attachmentId),
    [original, requirementImage, acceptanceImage].map(ref => ref.attachmentId))
  assert.equal((await edit('acceptance', 'Compare', 'Compare', { removeImages: [acceptanceImage.attachmentId] })).ok, true)
  assert.equal((await host.call('project-task-detail', { ...target, imageId: acceptanceImage.attachmentId })).error.code, 'bot/not-found')
  assert.deepEqual((await read()).fieldImages.requirement, [requirementImage])
  await edit('requirement', 'Revised', 'Revised', { removeImages: [requirementImage.attachmentId] })
  const history = (await host.call('project-task-detail', target)).value.requirementHistory
  assert.deepEqual(history.map(entry => entry.text), [text, 'Revised', 'Revised'])
  assert.deepEqual(history.at(-1).images, [original, requirementImage])
  assert.deepEqual(history.at(-1).documentSources, [source.seq])
  assert.deepEqual((await read({ textOnly: false })).requirements.find(line => line.seq === source.seq).files, [document])
  assert.equal(await read({ imageId: requirementImage.attachmentId }), 'data:image/png;base64,Aw==')
})
