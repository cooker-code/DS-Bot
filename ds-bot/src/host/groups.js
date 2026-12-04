import { isWorkTool, isAckLikeText, ROOM_ZERO_WORK_RELAY_LIMIT } from './constants.js'
import { scopedModelInput } from './project-execution.js'
// Group chats: the room log, members' group Sessions, rounds and @mentions, round
// reports, and the group tools (group_relay, read_own_chat, read_group_chat).
//
// Group chat rounds. "@Name" calls a member, and the members one message calls start
// at the same time: a call takes effect as soon as the message that makes it is
// posted, whether the user wrote it, a member said it while working, or a Bot posted
// it while the round runs. Each turn shows everything that arrived since that member
// last looked, and who else is answering. A plain message goes to the admin alone in
// admin mode; otherwise every member answers it in turn, admin first, each after the
// one before has posted or passed, so a discussion or a count-off stays in order. A
// member answers one call at a time. The user's own messages are always answered.
// Bots may call each other for as long as the work needs; the user stops a group from
// its details.
//
// Work does not hold a round up: a member that is still busy with tools a little after
// it started, or that is called while still at earlier work, lets the round go on. Its
// turn keeps running in its group Session, and what it ends with is posted to the group,
// where the member that asked for it answers.
import { randomUUID } from 'node:crypto'
import { inboundScope, mentionedProjectCard, outgoingScope, scopeFields, scopeOf, tagged, taskRoom } from './task-routing.js'
import { isIntakeReceipt, taskMessage } from '../shared/task-message.js'
import { forwardProjectIntake, projectDestination, projectIntakeStatus } from './project-intake.js'
import { projectRoomForCard } from './project-tasks.js'
import { claimsFor } from './claims.js'
import { readFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { GROUP_LINE_READ, LATE_ANSWER, ROOM_IDLE_RELAY_LIMIT, ROOM_REPLY_TIMEOUT_MS, ROOM_STEP_GAP_MS, ROOM_WORK_GRACE_MS, SOURCE_KIND, TEAM_TOOLS, TEXT_KEPT } from './constants.js'
import { escapeRegExp, headOf, splitRef, textOf } from './text.js'
import { viaOf } from '../shared/im-platforms.js'
import { REPLY_ELISION, parseReplies } from '../shared/group-replies.js'
import { mentionSpans, speakerOf } from '../shared/mentions.js'
import { GROUP_REF, output } from './tools.js'
import { searchGroupBook } from './group-search.js'
import { failureLine } from './turns.js'
import { parseBook } from './ledger.js'
import { groupHistoryIndex } from './group-history-index.js'

const ROOM_LOG_MAX = 60
const ROOM_FIRST_LOOK = 12
const ROOM_DELTA_MAX = 24
const ROOM_EARLIER_MAX = 8

// Short ack/thanks/closing phrases with no new content, used by the 0-tool idle loop guard.
const IDLE_ACK_WORDS = "收到|好的|好|明白|明白了|了解|了解了|没问题|谢谢|多谢|感谢|辛苦了|辛苦|不客气|不用谢|完毕|完成|好嘞|行|ok|okay|got\\s+it|understood|noted|thanks|thank\\s+you|you\\s+are\\s+welcome|you're\\s+welcome|welcome|np|no\\s+problem|roger|ack|done|all\\s+good|sounds\\s+good"
// A status post: a member saying it has nothing to do right now. It carries no new
// content and calls nobody, and a group that keeps answering itself with these spins
// until the user writes (#853). The words are the ones members actually post.
// A noun needs its "nothing there" prefix: "任务", "变化" or "安排" alone is ordinary
// talk about work, and matching it would stop a group that is working.
const IDLE_STATUS_WORDS = [
  '(?:收口)?(?:当前|目前|今日|今天)*(?:暂无|没有|无)+(?:待办|任务|新进展|新内容|进展|动作|变化|安排)',
  '待命', '保持待命', '继续待命', '原地待命', '静候', '静候下一步', '静候指令', '等候指令',
  '等待指令', '等待指示', '等待下一步', '等待安排', '等待新任务', '无事可做', '空转',
  'standby', 'standing\\s+by', 'idle', 'nothing\\s+(?:pending|to\\s+do|new)',
  'no\\s+pending\\s+(?:tasks?|work)', 'no\\s+new\\s+(?:work|tasks?|progress|updates?)',
  'no\\s+changes?', 'no\\s+updates?', 'waiting\\s+for\\s+(?:instructions?|the\\s+next\\s+steps?)',
].join('|')
// A line may mix them: "收到，待命" is a status post too.
const IDLE_BODY = new RegExp(`^(?:(?:${IDLE_ACK_WORDS}|${IDLE_STATUS_WORDS})(?:[\\s，,、。.!！~～：:；;]+|$))+$`, 'i')
const IDLE_TEXT_MAX = 45
const normalizeRelayBody = (text, everyone) => {
  let out = String(text ?? '')
  for (const bot of everyone) {
    out = out.replace(new RegExp(`@${escapeRegExp(bot.name)}\\b`, 'gi'), '')
    out = out.replaceAll(`@${bot.name}`, '')
  }
  return out.replace(/@(?:all|everyone|所有人|全体)/gi, '').replace(/[\s，,、。.!！?？;；:：'"“”‘’()（）[\]【】~～-]+/g, ' ').trim().toLowerCase()
}
export const isIdleRelayText = (text, everyone, priorBodies) => {
  const norm = normalizeRelayBody(text, everyone)
  if (isAckLikeText(norm) || norm === '' || (norm.length <= IDLE_TEXT_MAX && IDLE_BODY.test(norm))) return true
  return priorBodies.some(prev => prev !== '' && (prev === norm || (prev.length >= 8 && norm.length >= 8 && (prev.includes(norm) || norm.includes(prev)))))
}

// Rows only the group chat draws: members read who is at work from the round itself.
const SHOWN_ONLY = new Set(['working', 'approval'])
const memberLine = record => record !== undefined && !SHOWN_ONLY.has(record.kind)

// A member's own lines are already in its Session, so only the others' are news.
const unseenLines = (room, memberId) => {
  const since = room.seen[memberId]
  if (since === undefined) return room.log.slice(-ROOM_FIRST_LOOK)
  return room.log.filter(line => line.seq > since && line.botId !== memberId).slice(-ROOM_DELTA_MAX)
}

// A notice keeps its fields, not a finished sentence: the line members read is written
// when it is read, so old entries still say what happened when the wording or the
// constants move on.
const goalNotice = (line) => {
  switch (line.event) {
    case 'draft': return 'The user asked for a goal for this group; the admin is aligning it with them.'
    case 'start': return `Goal "${line.title}" started with ${line.count} stages; stage 1 "${line.next ?? ''}" is current.`
    case 'pass': return line.next !== undefined
      ? `Goal "${line.title}": stage ${line.stage} of ${line.count} passed; stage ${line.stage + 1} "${line.next}" is current.`
      : `Goal "${line.title}": stage ${line.stage} of ${line.count} passed; every stage passed.`
    case 'rework': return `Goal "${line.title}": stage ${line.stage} was sent back: ${line.text ?? ''}`
    case 'revise': return `Goal "${line.title}" was changed: ${line.text ?? ''}`
    case 'pause': return `Goal "${line.title}" is paused. Start no new stage work.`
    case 'resume': return `Goal "${line.title}" is resumed.`
    case 'complete': return `Goal "${line.title}" is complete.`
    case 'stop': return `Goal "${line.title}" was stopped: ${line.text ?? ''}`
    default: return line.text ?? ''
  }
}
const noticeText = (line) => {
  if (line.reason === 'missed') return `${(line.names ?? []).join(' and ')} did not answer within ${line.minutes} minutes, so this round moved on without it. If it is still working, it posts its result later as a late reply; if it is urgent, the user can write here or the admin can follow up.`
  if (line.reason === 'paused' && line.idle && (line.names ?? []).length === 0) return `Paused: Bots here posted ${line.limit} status updates with no new work (no tool used, nobody called), the last from ${line.from ?? 'a member'}. The group answers no more of them until the user writes here; do not post again to start a round.`
  if (line.reason === 'paused' && line.idle) return `Paused: ${[line.from, ...(line.names ?? [])].filter(Boolean).join(' and ')} went back and forth ${line.limit} times without progress (no tool used, only thanks or repeats). The calls to @${(line.names ?? []).join(' and @')} wait until the user writes here; do not call them again.`
  if (line.reason === 'paused') return `Paused: Bots have called each other ${line.limit} times since the user last wrote here. The calls to @${(line.names ?? []).join(' and @')} wait until the user continues or writes here; do not call them again.`
  if (line.reason === 'admin-passed') return `${(line.names ?? []).join(' and ') || 'The admin'} did not answer or call anyone; call a member with @Name.`
  if (line.reason === 'folder') return `The group's folder ${line.path} is gone, so its members work in the team workspace; set the group's folder again in the group's settings.`
  if (line.reason === 'goal') return goalNotice(line)
  if (line.reason === 'failed') return `${(line.names ?? []).join(' and ')} stopped: its model call failed (${line.detail}). What it was doing here is not finished; the user can switch its model in its settings or ask it to go on.`
  if (line.reason === 'helper-failed') return `${(line.names ?? []).join(' and ')}'s background helper did not finish: ${line.detail}. The work it was doing here is not finished; ask it to go on if it still matters.`
  return line.text ?? ''
}
// `text` is what to show of a message line, by default what the log keeps of it.
export const lineText = (line, text = line.text) => {
  if (line.kind === 'lookup') return `[${speakerOf(line)} looked up its own chat${line.text ? ` for "${line.text}"` : ''}]`
  if (line.kind === 'resumed') return `[${speakerOf(line)}'s work here was cut off when DeepSeek Harness restarted; it is picking it back up and posts when done]`
  if (line.kind === 'cut') return `[${speakerOf(line)}'s work here was cut off by a restart again, so it stopped; ask it to go on if it still matters]`
  if (line.kind === 'stopped') return `[The user stopped ${speakerOf(line)}'s work here]`
  if (line.kind === 'done') return `[${speakerOf(line)} finished the work it was asked for]`
  if (line.kind === 'notice') return `[${noticeText(line)}]`
  return `${speakerOf(line)}: ${text}`
}
const transcript = (lines, textOfLine = line => line.text) => lines.map(line => lineText(line, textOfLine(line))).join('\n')

// Models often echo the transcript format ("Name: …") despite the instruction.
export const stripOwnName = (name, text) => text.replace(new RegExp(`^\\s*\\**${escapeRegExp(name)}\\**\\s*[:：]\\s*`), '').trim()
export const isPass = text => !text?.trim()

// Who "@" calls, in order, by the same rule the bubbles draw. `references` are the
// round's referenced conversations: each one's "@label" is a reference, not a call.
// Pass every member, the speaker too, so "@新 Bot 2" said by 新 Bot 2 is never read as
// a call to 新 Bot; the caller drops the speaker.
export const mentionsIn = (text, members, references = []) => {
  const found = []
  let all = false
  for (const span of mentionSpans(text, members, { references: references.flatMap(reference => reference.labels) })) {
    if (span.all) all = true
    else if (!found.includes(span.bot)) found.push(span.bot)
  }
  return { all, found }
}

// post_to_group resolves "@" on the whole message and stores it on the post. A post
// past MESSAGE_INLINE_MAX keeps only its first LONG_HEAD characters in `text`, so
// reading "@" there would miss anyone named further on. Undefined for a user's
// message, a late reply, or a step line, which were not sent that way.
// A saved list ignores opener.references. post_to_group posts carry none today; if
// they gain references, handle them together with this list.
function mentionsOf(opener, everyone) {
  const saved = opener?.mentions
  if (saved === undefined || !Array.isArray(saved.ids)) return undefined
  const byId = new Map(everyone.map(bot => [bot.id, bot]))
  const found = []
  for (const id of saved.ids) {
    const bot = byId.get(id)
    if (bot !== undefined && !found.includes(bot)) found.push(bot)
  }
  return { all: saved.all === true, found }
}

// What the user referenced in this round, for a member that has not been shown it yet.
export const referenceNote = references => (references?.length
  ? `Conversations the user referenced in this round:\n\n${references.map(reference => reference.text).join('\n\n')}`
  : '')

const ROOM_REPLY = 'Reply with your message for the group, no name prefix. Keep a discussion reply concise; separate distinct points with Markdown paragraphs in the same message. When you are asked to do something, call your first tool in the same step as your opening note — if you stop without a tool call, your turn ends and no work runs. The group does not wait for you and sees what you write while you work: say what you will do, write again only when something matters, and end with the result, never a promise to do it later. Call skip_group_turn to stay silent when you have nothing new to add or the message is for someone else.'
const ROOM_CALLS = 'Writing "@Name" calls that member at once, to answer or to do what you ask, as soon as your message is posted: call members before you start on your own part. Members called in one message start together and do not see each other\'s replies until they post, so when one needs another\'s result, call the first and ask it to call the next. When a member finishes work you gave it, you answer its result. To only mention a member, write its name without "@".'

const slotLabel = (slot, self) => {
  if (slot.status === 'speaking') return slot === self ? `${slot.name} (you, now)` : `${slot.name} (answering now)`
  if (slot.status === 'posted') return `${slot.name} (posted)`
  if (slot.status === 'passed') return `${slot.name} (passed)`
  if (slot.status === 'missed') return `${slot.name} (no answer)`
  if (slot.status === 'working') return `${slot.name} (working on it; posts when done)`
  if (slot.status === 'waiting-approval') return `${slot.name} (waiting for the user's approval; posts when done)`
  if (slot.status === 'waiting-answer') return `${slot.name} (waiting for the user's answer; posts when answered)`
  if (slot.status === 'failed') return `${slot.name} (could not answer: error)`
  if (slot.status === 'left') return `${slot.name} (left the group)`
  return slot.name
}

const adminNote = room => [
  'You are this group\'s admin.',
  room.mode === 'admin' ? 'Plain messages come to you first: answer them, or call the members who should answer with @Name.' : '',
  '"@all" calls every member. When the user asks, change the group with update_group.',
  'When the user wants this group to reach a goal, set it with group_goal: align with the user first (goal-grill skill), then start it.',
].filter(Boolean).join(' ')

// The opening turn of a group the user just made without a first message.
const roomKickoff = language => `The user just created this group and has not written yet. Greet the user in one short message and ask what they want this group to work on. Do not call members with @ yet, and do not skip the turn. No name prefix. Write in ${language ?? 'the user\'s language if known; otherwise Chinese'}.`

const ROOM_READ_MAX = 30

// DSH cannot open the Session at all: it is gone, or its stored log is corrupt. DSH
// reports a corrupt log only in the message of a generic failure.
const lostSession = error => error?.code === 'session/not-found' || /\bis corrupt\b|\bcorrupt session log\b/i.test(String(error?.message ?? ''))
const fileLine = file => `[File "${file.name}" (${file.bytes} bytes) attached]`

export function install(rt) {
  const { ctx } = rt

  // Everything said in a group is in the group's book of the ledger (ledger.js), whole,
  // before anything reads it. The room's own log in state.json keeps the latest lines,
  // each cut to its start, for the members' turns; a member reads a long line whole from
  // the book. The group chat draws its rows from the book too (groupRows).
  const bookOf = roomId => `group-${roomId}`
  const writes = () => rt.readOnly?.() === undefined

  // A group's book starts from what groups kept before the ledger: the room's log, the
  // whole text of its long lines (group-lines), and its own log of whole lines (group-logs).
  const oldLogName = id => (/^[\w-]{1,128}$/.test(id) ? id : createHash('sha256').update(String(id)).digest('hex').slice(0, 32))
  rt.ledger.importer('group-', (book) => {
    const roomId = book.slice('group-'.length)
    const lines = new Map()
    const keep = (line, text = line.text) => lines.set(line.seq, typeof text === 'string'
      ? { ...line, text, length: line.length ?? text.length }
      : line)
    for (const line of rt.roomOf(roomId)?.log ?? []) {
      if (!Number.isInteger(line?.seq)) continue
      let text = line.text
      if (line.length !== undefined) {
        try { text = readFileSync(join(rt.home, 'group-lines', roomId, `${line.seq}.txt`), 'utf8') } catch { /* only its start was kept */ }
      }
      keep(line, text)
    }
    try {
      for (const line of parseBook(readFileSync(join(rt.home, 'group-logs', `${oldLogName(roomId)}.jsonl`), 'utf8'))) {
        if (Number.isInteger(line.seq)) keep(line)
      }
    } catch { /* no log of its own yet */ }
    return [...lines.values()].sort((a, b) => a.seq - b.seq)
  })

  // Logs written before rooms were versioned get sequence numbers in place. A book that
  // holds a later record than the saved state (the state was not saved after it) moves
  // the room's count on, so no number is used twice. What was said before a room had a
  // place for the chat to start from was shown already.
  const reconciled = new WeakSet()
  const ensureRoomLog = (room) => {
    if (typeof room.seq !== 'number') {
      room.log = (room.log ?? []).map((line, index) => ({ ...line, seq: index + 1 }))
      room.seq = room.log.length
    }
    room.seen ??= {}
    if (!reconciled.has(room)) {
      reconciled.add(room)
      const ahead = rt.ledger.after(bookOf(room.id), room.seq)
      if (ahead.length > 0) {
        room.seq = Math.max(room.seq, ...ahead.map(record => record.seq))
        room.log = [...room.log, ...ahead.filter(memberLine).map(record => cutLine(record))].slice(-ROOM_LOG_MAX)
      }
    }
  }

  // What a member reads of a line: all of it, up to GROUP_LINE_READ.
  const memberText = room => (line) => {
    const whole = line.length === undefined ? line.text : rt.ledger.record(bookOf(room.id), line.seq)?.text
    if (whole === undefined) return `${line.text}… (cut; ${line.length} characters in all, the rest was not kept)`
    const shown = headOf(whole, GROUP_LINE_READ)
    return whole.length > shown.length ? `${shown}… (cut; ${whole.length} characters in all)` : shown
  }

  // The start of a line for the room's log; the book has it whole.
  const cutLine = (line, text = line.text ?? '') => {
    const kept = headOf(text, TEXT_KEPT)
    return kept.length === text.length ? line : { ...line, text: kept, length: text.length }
  }
  // A team from before the ledger cuts its long lines once its book has them whole.
  function keepGroupLine(roomId, line, text) {
    rt.ledger.open(bookOf(roomId))
    return cutLine(line, text)
  }

  function dropGroupLines(roomId) {
    rt.ledger.drop(bookOf(roomId))
    if (!writes()) return
    void rm(join(rt.home, 'group-lines', roomId), { recursive: true, force: true }).catch(() => {})
    void rm(join(rt.home, 'group-logs', `${oldLogName(roomId)}.jsonl`), { force: true }).catch(() => {})
  }

  const roomLineListeners = new Set()
  // The one way anything is said in a group: into its book, then into the room's log for
  // the members' turns. `session` marks a message the group's own Session shows already.
  const say = (room, line) => {
    ensureRoomLog(room)
    room.seq += 1
    const record = { ...line, ...(!line.kind && scopeOf(line) ? { text: tagged(scopeOf(line), line.text) } : {}), seq: room.seq, time: line.time ?? Date.now() }
    rt.ledger.append(bookOf(room.id), record)
    if (!memberLine(record)) return record
    room.log = [...room.log, cutLine(record)].slice(-ROOM_LOG_MAX)
    for (const listener of roomLineListeners) {
      try { listener(room, record) } catch (error) { rt.warn('ds-bot: room line listener failed: %s', error) }
    }
    return record
  }

  // What the group chat draws of a record, in the shape of a reply of the round.
  function rowOf(record) {
    if (isIntakeReceipt(record)) return
    // A notice names the member it is about, not as its speaker: members skip their own lines.
    const botId = record.botId ?? record.about
    const bot = botId === undefined ? undefined : rt.botOf(botId)
    const who = { ...scopeFields(scopeOf(record)), botId, name: bot?.name ?? (record.kind === 'notice' ? record.names?.[0] : record.who), color: bot?.color }
    const time = record.time
    if (record.kind === undefined) {
      if (record.botId === undefined) return { kind: 'user', ...scopeFields(scopeOf(record)), text: record.text, time, ...(record.via ? { via: record.via } : {}) }
      return { ...who, text: record.text, time, ...(record.duration === undefined ? {} : { duration: record.duration }), ...(record.claims === undefined ? {} : { claims: record.claims }), ...(record.changes === undefined ? {} : { changes: record.changes }) }
    }
    if (record.kind === 'lookup') return { kind: 'lookup', ...who, text: record.text, time }
    if (record.kind !== 'notice') return { kind: record.kind, ...who, time, ...(record.changes === undefined ? {} : { changes: record.changes }) }
    switch (record.reason) {
      case 'failed': return { kind: 'failed', ...who, code: record.code, ...(record.status ? { status: record.status } : {}), text: record.message ?? record.detail, time }
      case 'helper-failed': return { kind: 'helper-failed', ...who, ...(record.stopReason ? { stopReason: record.stopReason } : {}), ...(record.helper ? { helper: record.helper } : {}), text: record.detail, time }
      case 'missed': return { kind: 'missed', ...who, time }
      case 'admin-passed': return { kind: 'admin-passed', ...who, time }
      case 'paused': return { kind: 'paused', idle: record.idle, ...who, name: bot?.name ?? record.from, count: record.count ?? record.limit, limit: record.limit, names: record.names, time }
      case 'folder': return { kind: 'folder', text: noticeText(record), time }
      case 'goal': {
        const { who: _who, kind: _kind, reason: _reason, seq: _seq, time: _time, about: _about, ...fields } = record
        return { kind: 'goal', ...fields, time }
      }
      default: return undefined
    }
  }
  // Each group_relay call is an anchor in the group's book: the chat shows the rows from
  // it up to the next anchor, so what comes after the user's next message shows under it.
  // `to` undefined: up to the next anchor, or to the end while there is none (`open`).
  // `anchor` names the call, so the next call in the book ends its rows even when it starts
  // at the same seq.
  const historyIndex = groupHistoryIndex()
  const rowsView = (roomId, from, to, anchor) => {
    const room = rt.roomOf(roomId)
    if (room !== undefined) ensureRoomLog(room)
    let end = to
    let anchorKeys
    const index = historyIndex(rt.ledger.open(bookOf(roomId)))
    if (end === undefined) {
      const entry = anchor === undefined ? undefined : index.byId.get(anchor)
      anchorKeys = entry?.record.scopeKeys
      const next = entry === undefined ? index.nextFrom(from) : entry.next
      if (next !== undefined) end = next - 1
    }
    // Not the messages the group's own Session shows itself.
    const rows = []
    for (const record of rt.ledger.range(bookOf(roomId), from, end)) {
      if (anchorKeys && !anchorKeys.includes(scopeOf(record))) continue
      if (record.session !== true) {
        const row = rowOf(record)
        if (row) rows.push(row)
      }
      const status = room && projectIntakeStatus(rt, room, record, index.firstIntakes.get(record.intakeId))
      if (status) rows.push(status)
    }
    const called = new Set()
    for (const event of index.rounds) {
      if (event.event === 'round' && event.from >= from && (end === undefined || event.from <= end) &&
          (!anchorKeys || anchorKeys.includes(scopeOf(event)))) {
        for (const id of event.calledIds ?? []) called.add(id)
      }
    }
    return { rows, open: end === undefined, ...(rows.some(row => row.kind === 'intake-status' && row.mutable) && { intakePending: true }), ...(called.size && { calledIds: [...called] }) }
  }
  const groupRows = (roomId, from, to, anchor) => rowsView(roomId, from, to, anchor).rows
  const jsonText = text => JSON.stringify(text).slice(1, -1)
  const isLegacyReply = record => record.kind === undefined && record.session !== true
    && typeof record.botId === 'string' && typeof record.text === 'string'
  function hasCompleteText(record) {
    const length = record.text.length
    if (record.length !== undefined) return length === record.length
    // Old imports dropped the original length. Either cap can land one unit early at a surrogate pair.
    return length !== TEXT_KEPT && length !== TEXT_KEPT - 1
      && length !== GROUP_LINE_READ && length !== GROUP_LINE_READ - 1
  }
  const isKeptReply = record => isLegacyReply(record) && hasCompleteText(record)
  const matchesOpening = (record, opening, partial) => (partial ? record.text.startsWith(opening) : record.text === opening)
    || (!hasCompleteText(record) && opening.startsWith(record.text))

  function restoreTrimmedReplies(replies, records) {
    const restored = []
    for (const reply of replies) {
      if (!reply || typeof reply !== 'object' || reply.__omitted__) return null
      const marker = typeof reply.text === 'string' ? REPLY_ELISION.exec(reply.text) : null
      if (marker === null) { restored.push(reply); continue }
      const head = reply.text.slice(0, marker.index)
      const tail = reply.text.slice(marker.index + marker[0].length)
      const omitted = Number(marker[1])
      // save-token's JSON codec keeps 220 and 80 UTF-16 units of an individual string longer than 400.
      if (reply.kind !== undefined || head.length !== 220 || tail.length !== 80 || omitted <= 100 || REPLY_ELISION.test(tail)) return null
      const length = head.length + omitted + tail.length
      const matches = records.filter(record => {
        if (!isLegacyReply(record) || record.botId !== reply.botId || !matchesOpening(record, head, true)) return false
        if (!hasCompleteText(record)) return record.length === undefined || record.length === length
        return record.text.length === length && record.text.endsWith(tail)
      })
      if (matches.length !== 1 || !hasCompleteText(matches[0])) return null
      restored.push({ ...reply, text: matches[0].text })
    }
    return restored
  }

  function restoreRelayWindow(preview, records, marker) {
    const suffix = preview.slice(marker.index + marker[0].length)
    if (REPLY_ELISION.test(suffix)) return null
    const head = preview.slice(0, marker.index)
    const before = parseReplies(head).replies
    const tailFragment = /^((?:[^"\\]|\\.)*)"/.exec(suffix)
    if (tailFragment === null) return null
    let after
    try { after = JSON.parse(`{"replies":[{"text":"${suffix}`).replies } catch { return null }
    if (!Array.isArray(after) || after.some(reply => !reply || typeof reply !== 'object' || reply.__omitted__)) return null
    const tail = after[0]?.text
    if (typeof tail !== 'string' || tail.length < 16 || after[0].kind !== undefined) return null

    // A line window can start its cut inside a reply's text or after a complete reply.
    let partial
    const headFragment = /"text"\s*:\s*"((?:[^"\\]|\\.)*)$/.exec(head)
    if (headFragment !== null) {
      try { partial = JSON.parse(`${head}"}]}`).replies.at(-1) } catch { return null }
    }
    const first = partial ?? before.findLast(reply => reply?.kind === undefined && typeof reply?.botId === 'string' && typeof reply.text === 'string')
    if (typeof first?.text !== 'string' || first.text.length < 16 || first.kind !== undefined) return null
    // A surviving suffix does not prove which prompt owns a cut if an earlier matching start lost its ending.
    const starts = records.filter(record => isLegacyReply(record) && record.botId === first.botId
      && matchesOpening(record, first.text, partial !== undefined))
    // A cut can start in an escape, so decoding the suffix can give it a different meaning.
    const ends = records.filter(record => isKeptReply(record) && jsonText(record.text).endsWith(tailFragment[1])
      && (after[0].botId === undefined || record.botId === after[0].botId))
    if (starts.length !== 1 || ends.length !== 1 || ends[0].seq < starts[0].seq) return null
    // Don't guess across a missing ledger row, a new prompt, or any other boundary.
    const span = records.slice(records.indexOf(starts[0]), records.indexOf(ends[0]) + 1)
    if (!span.every((record, i) => isKeptReply(record) && record.seq === starts[0].seq + i)) return null
    // Count the saved JSON units: re-encoding half a surrogate pair would add an escape.
    const hiddenText = span.reduce((length, record) => length + jsonText(record.text).length, 0)
      - (headFragment?.[1].length ?? jsonText(first.text).length) - tailFragment[1].length
    const omitted = Number(marker[1])
    if (span.length === 1) {
      // A cut inside one string hides no JSON structure, so the encoded length must match exactly.
      if (partial === undefined || first.text.length + tail.length >= span[0].text.length || hiddenText !== omitted) return null
    } else if (hiddenText >= omitted) return null
    const missing = partial === undefined ? span.slice(1) : span
    return [...before, ...missing.map(rowOf), ...after.slice(1)]
  }

  // Use only DS Bot's own pre-ledger records, never a file locator embedded in a result.
  function groupRelayReplies(sessionId, preview) {
    if (typeof sessionId !== 'string' || typeof preview !== 'string' || preview.length > 65_536) return null
    const marker = REPLY_ELISION.exec(preview)
    if (marker === null) return null
    const room = rt.roomOf(sessionId) ?? rt.roomOf(rt.pastOwners.get(sessionId)?.roomId)
    if (room === undefined) return null
    // A room from before logs were versioned has no `seq` yet: open its book through the
    // migration first, or the importer would cache an empty book for this process.
    ensureRoomLog(room)
    const book = rt.ledger.records(bookOf(room.id))
    const anchor = book.findIndex(record => record.event === 'anchor')
    const records = anchor === -1 ? book : book.slice(0, anchor)
    // A unique match proves nothing when the original could have aged out of the legacy log.
    if (records.some((record, i) => record.seq !== i + 1)
      || (anchor === -1 ? records.length !== room.seq : book[anchor].from > records.length + 1)) return null
    // The line codec keeps 260 and 100 raw units, even if the splice still parses as JSON.
    if (marker.index === 260 && preview.length - marker.index - marker[0].length === 100) {
      return restoreRelayWindow(preview, records, marker)
    }
    let replies
    try { replies = JSON.parse(preview)?.replies } catch { /* a cut can break JSON syntax */ }
    if (Array.isArray(replies) && replies.some(reply => typeof reply?.text === 'string' && REPLY_ELISION.test(reply.text))) {
      const restored = restoreTrimmedReplies(replies, records)
      if (restored !== null) return restored
    }
    return restoreRelayWindow(preview, records, marker)
  }
  // A sequence of words over everything said in the group, newest first, with each
  // hit's neighbours. `page` (`before` or `offset`) reads the next older page.
  const groupSearch = (roomId, query, page) => searchGroupBook(rt.ledger.records(bookOf(roomId)), query, page, rt.roomOf(roomId))

  Object.assign(rt, {
    keepGroupLine, dropGroupLines, groupRows, groupRowsView: rowsView, groupRelayReplies, groupSearch,
    logRoom: (room, line) => say(room, line),
    onRoomLine: (listener) => {
      roomLineListeners.add(listener)
      return () => roomLineListeners.delete(listener)
    },
    // The group's own log, for the memory review and read_group_chat: every line, whole.
    groupLinesAfter: async (roomId, since) => rt.ledger.after(bookOf(roomId), since).filter(memberLine),
    groupLine: async (roomId, seq) => {
      const record = rt.ledger.record(bookOf(roomId), seq)
      return memberLine(record) ? record : undefined
    },
    searchGroupLog: async (roomId, query) => rt.ledger.search(bookOf(roomId), query).filter(memberLine),
  })

  // The folder a group was set to work in is gone: its members' Sessions move on in
  // the team workspace (parts.js), and the group is told once per folder, so a later
  // round does not say it again. Changing the folder clears the mark (updateRoom).
  // A failed turn stays in the log, so the admin and the other members read on their
  // next turn that the work stopped there and why (#974); the round's row is gone once
  // the round is.
  const noteFailure = (room, member, failure, scope) => {
    const { code, status, message } = failure
    say(room, { who: 'DS Bot', kind: 'notice', ...scopeFields(scopeOf(scope)), reason: 'failed', names: [member.name], about: member.id, detail: failureLine(failure), code, ...(status ? { status } : {}), message })
  }

  // The relay can finish before the manager or the assigned owner makes its model call.
  rt.projectRequestFailed = (sessionId, source, failure) => {
    if (source?.role !== 'request' || source.audience !== 'user' || !scopeOf(source)) return
    const room = source.roomId ? rt.roomOf(source.roomId) : projectRoomForCard(rt, source.taskId)
    const member = rt.botOf(rt.selfOf(sessionId))
    if (!member || !taskRoom(room) || !room.members.includes(member.id)) return
    const card = room.projectCards?.[source.taskId]
    if (source.senderSessionId) {
      if (!card?.rounds.some(round => round.ownerId === member.id && round.dispatchId === source.exchangeId)) return
    } else if (projectDestination(rt, room)?.sessionId !== sessionId && !rt.taskReceptionAllows?.(sessionId, room, card, member.id)) return
    // A newly assigned card may still have only its original intake's row in the chat.
    const key = card && !rt.ledger.records(bookOf(room.id)).some(row => row.event === 'anchor' && row.scopeKeys?.includes(card.id))
      ? card.intakes[0] : scopeOf(source)
    noteFailure(room, member, { ...failure, message: rt.redactSecrets(failure.message) }, scopeFields(key))
  }

  // A failed background helper appends a structured notice directly to the group's
  // ledger; the latest open group_relay anchor reads it on the revision
  // bump without synthesizing an empty turn or marking the member's own turn failed.
  const noteHelperFailure = async (sessionId, { stopReason, helper, closing } = {}) => {
    if (rt.readOnly() !== undefined) return
    const owner = rt.groupOwners.get(sessionId)
    const room = rt.roomOf(owner?.roomId)
    const member = rt.botOf(owner?.botId)
    if (room === undefined || member === undefined || !room.members.includes(member.id)) return
    const reason = typeof stopReason === 'string' && stopReason !== '' ? stopReason.slice(0, 40) : 'error'
    const cleanHelper = typeof helper === 'string' && helper.trim() !== '' ? helper.trim().slice(0, 120) : undefined
    const cleanClosing = typeof closing === 'string' && closing.trim() !== '' ? closing.replace(/\s+/g, ' ').trim().slice(0, 240) : undefined
    const summary = `subagent ended (${reason})${cleanClosing ? `: ${cleanClosing}` : ''}`
    const detail = cleanHelper ? `${cleanHelper} — ${summary}` : summary
    say(room, {
      who: 'DS Bot',
      kind: 'notice',
      reason: 'helper-failed',
      names: [member.name],
      about: member.id,
      stopReason: reason,
      ...(cleanHelper ? { helper: cleanHelper } : {}),
      detail,
    })
    await rt.save()
  }
  rt.subagentFailureNotice = noteHelperFailure

  async function roomFolderNotice(roomId, folder) {
    const room = rt.roomOf(roomId)
    if (room === undefined || folder === undefined || room.workDir !== folder || room.folderNotice === folder) return
    room.folderNotice = folder
    say(room, { who: 'DS Bot', kind: 'notice', reason: 'folder', path: folder })
    await rt.save()
  }
  rt.roomFolderNotice = roomFolderNotice

  // Each member starts a separate Session on first use in this group.
  async function groupSessionFor(room, member) {
    room.sessions ??= {}
    const known = room.sessions[member.id]
    if (known !== undefined) {
      await rt.ensureCapabilities(known)
      return { id: known }
    }
    const id = await rt.createSession(`${member.name} · ${room.name}`, { dir: rt.workDirOf({ botId: member.id, roomId: room.id }), groupMember: true })
    // While the Session was made the member may have left or been deleted, the group been
    // deleted, or another turn made the member's Session first: the new one is not kept.
    // Undefined means the member is gone from the group.
    const gone = rt.roomOf(room.id) !== room || !room.members.includes(member.id) || rt.botOf(member.id) === undefined
    if (gone || room.sessions?.[member.id] !== undefined) {
      void ctx.workspaceRegistry.archiveSession(id, { stopActivity: true })
        .catch(error => rt.warn('ds-bot: unused group Session of %s in %s not archived: %s', member.name, room.name, error))
      return gone ? undefined : groupSessionFor(room, member)
    }
    room.sessions[member.id] = id
    rt.groupOwners.set(id, { botId: member.id, roomId: room.id })
    delete room.seen?.[member.id]
    const ref = await rt.desiredModel(member, room)
    if (ref !== undefined) {
      const effort = await rt.desiredEffort(member, ref)
      await rt.selectSessionModel(id, { ...splitRef(ref), ...(effort === undefined ? {} : { reasoningEffort: effort }) })
        .catch(error => rt.warn('ds-bot: model for %s in %s not applied: %s', member.name, room.name, error))
    }
    await rt.applyPermission(member, id, room)
      .catch(error => rt.warn('ds-bot: permission for %s in %s not applied: %s', member.name, room.name, error))
    await rt.save()
    // The Session was resolved before the group owned it, so its scoped tools land now.
    await rt.resolveAgent(id)
      .catch(error => rt.warn('ds-bot: scoped tools for %s in %s not applied: %s', member.name, room.name, error))
    await rt.ensureCapabilities(id)
    return { id }
  }

  rt.memberSession = async (room, botId) => {
    const member = rt.botOf(botId)
    if (!member || rt.roomOf(room?.id) !== room || !room?.members.includes(botId)) throw new Error('Group member unavailable.')
    const session = await groupSessionFor(room, member)
    if (!session || rt.roomOf(room.id) !== room || !room.members.includes(botId) || !room.sessions?.[botId])
      throw new Error('Group member unavailable.')
    return room.sessions[botId]
  }

  // Lines from before the round's opening message are kept apart from this round, so
  // an earlier round (an old count-off, say) never reads as part of the current one.
  // `files` are the files of the lines shown, which go to the member with the prompt.
  // `finished` is what a batch woke the member for (finishedLines): its result lines, the
  // ones the prompt does not show anyway coming after the earlier lines, and the members
  // that finished without a closing message.
  function roomPrompt(room, member, round, slot, finished = { results: [], quiet: [] }) {
    const { results, quiet } = finished
    const peers = room.members.filter(id => id !== member.id).map(rt.botOf).filter(Boolean)
      .map(bot => `${bot.name}${rt.isAdminOf(room, bot.id) ? ' (admin)' : ''}`)
    const leads = rt.isAdminOf(room, member.id)
    const key = scopeOf(round)
    const visible = line => !key || scopeOf(line) === key
    const lines = key ? room.log.filter(visible).slice(-ROOM_DELTA_MAX) : unseenLines(room, member.id)
    const earlier = lines.filter(line => line.seq < round.startSeq).slice(-ROOM_EARLIER_MAX)
    const current = lines.filter(line => line.seq >= round.startSeq)
    const owed = results.filter(result => (!key || visible(result.line)) && ![...earlier, ...current].some(line => line.seq === result.seq))
    const spokeThisRound = (room.seen[member.id] ?? 0) >= round.startSeq
    const members = `Members: the user${peers.length ? `, ${peers.join(', ')}` : ''} and you${leads ? ' (admin)' : ''}. ${ROOM_CALLS}`
    const notice = room.notice ? `Group notice (background for this conversation):\n${room.notice}` : ''
    if (round.kickoff) return { text: [members, notice, leads ? adminNote(room) : '', roomKickoff(rt.uiLanguage?.())].filter(Boolean).join('\n\n'), images: [], files: [] }
    const goal = rt.goalBlock?.(room, member, { nudge: round.goalNudge === true, resume: round.goalResume === true }) ?? ''
    // Members answering in this round are named with the round below.
    const answering = new Set(round.slots.filter(other => other.status === 'speaking').map(other => other.id))
    const working = workingIn(room).filter(item => item.bot.id !== member.id && !answering.has(item.bot.id) && (!key || scopeOf(rt.live.get(room.sessions?.[item.bot.id])?.info) === key))
      .map(item => ({ ...item, unread: unreadCount(room, item.bot.id) }))
    const text = [
      ...(round.intakeId ? ['Unassigned user intake. Only classify it, clarify its scope or identify its card. Start card work after the persistent card ID is available.'] : []),
      members,
      notice,
      goal,
      leads ? adminNote(room) : '',
      earlier.length ? `Earlier in the group, before this round (context only):\n${transcript(earlier, memberText(room))}` : '',
      owed.length ? `Results of the work you asked for that the lines here leave out (oldest first):\n${owed.map(result => (result.line
        ? transcript([result.line], memberText(room))
        : `[${result.name}'s result, message #${result.seq}, is not available here; read_group_chat with seq ${result.seq} reads it]`)).join('\n')}` : '',
      quiet.length ? `Finished without a closing message: ${quiet.join(' and ')}. What they said while they worked is their result; read_group_chat reads it.` : '',
      current.length
        ? `This round so far${spokeThisRound ? ', since your last message' : ', starting with the new message'} (oldest first):\n${transcript(current, memberText(room))}`
        : 'Nothing new in this round since your last message.',
      round.shown?.includes(member.id) ? '' : referenceNote(round.references),
      working.length > 0 ? `Still at work on what they were asked; each posts here when done: ${working.map(item => `${item.bot.name} (${minutesSince(item.since)} min${item.unread > 0 ? `, with ${item.unread} group message(s) it has not read yet` : ''})`).join(', ')}.` : '',
      ...placeLines(round, slot),
      ROOM_REPLY,
    ].filter(Boolean).join('\n\n')
    const shown = [...earlier, ...owed.flatMap(result => result.line ?? []), ...current]
    const addressed = current.filter(line => {
      if (!line.botId || line.botId === member.id || line.kind || line.seq <= (room.seen[member.id] ?? 0)) return false
      const everyone = room.members.map(rt.botOf).filter(Boolean)
      const { all, found } = mentionsOf(line, everyone) ?? mentionsIn(line.text ?? '', everyone, line.references)
      return found.some(bot => bot.id === member.id) || (all && rt.isAdminOf(room, line.botId))
    })
    const groupHandoffSeqs = [...new Set([...addressed, ...results.flatMap(result =>
      result.line?.botId && result.line.text && visible(result.line) ? [result.line] : [])].map(line => line.seq))]
    return { text, groupHandoffSeqs, images: shown.flatMap(line => line.images ?? []), files: shown.flatMap(line => line.files ?? []) }
  }

  // The result lines a wake carries, oldest first, one per seq. A line that left the room's
  // log is read from the group's own log.
  async function finishedLines(room, slot) {
    if (slot.finished === undefined) return { results: [], quiet: [] }
    const results = [...new Map(slot.finished.results.map(result => [result.seq, result])).values()].sort((a, b) => a.seq - b.seq)
    const inLog = new Map(room.log.map(line => [line.seq, line]))
    return {
      results: await Promise.all(results.map(async ({ name, seq }) => ({ name, seq, line: inLog.get(seq) ?? await rt.groupLine(room.id, seq).catch(() => undefined) }))),
      quiet: [...new Set(slot.finished.names)].filter(name => !results.some(result => result.name === name)),
    }
  }

  // Where a turn stands in its round: its place in the order when members take turns,
  // or who was called with it and answers at the same time; then the others' latest
  // calls in this round.
  function placeLines(round, slot) {
    const lines = []
    if (slot.ordered) {
      const order = round.slots.filter(other => other.ordered)
      const index = order.indexOf(slot)
      const after = order.length - index - 1
      lines.push(`Members answer this message one at a time: ${order.map(other => slotLabel(other, slot)).join(' → ')}.`,
        `You are number ${index + 1} of ${order.length}. ${index === 0 ? 'Nobody spoke before you' : `${index} went before you`}${after === 0 ? ', and you are the last.' : `; ${after} after you will see your message.`}`)
    } else {
      const together = round.slots.filter(other => other !== slot && other.batch === slot.batch && other.id !== slot.id)
      if (together.length > 0) lines.push(`Called together with you: ${together.map(other => other.name).join(', ')}. You answer at the same time and do not see each other's replies until they post.`)
    }
    const latest = new Map()
    for (const other of round.slots) if (other.id !== slot.id && !(slot.ordered && other.ordered)) latest.set(other.id, other)
    if (latest.size > 0) lines.push(`Also in this round: ${[...latest.values()].map(other => slotLabel(other, slot)).join(', ')}.`)
    return lines
  }

  // Members whose turn or DSH subagent in this group is running, and since when.
  const workingIn = room => room.members.flatMap((id) => {
    const sessionId = room.sessions?.[id]
    const entry = rt.live.get(sessionId)
    const bot = rt.botOf(id)
    if (bot === undefined) return []
    if (entry?.turn !== undefined) return [{ bot, since: entry.since ?? Date.now() }]
    if (sessionId !== undefined && rt.hasSubagents?.(sessionId)) {
      const subSince = rt.roomWorkView?.()?.[room.id]?.find(item => item.botId === id)?.since
      return [{ bot, since: subSince ?? Date.now() }]
    }
    return []
  })
  // How many group lines a member has not been shown yet, counted the same way a
  // round counts the lines it carries over (unseenLines), so the number a speaker
  // reads is the number the member would get. A turn the reply timeout cut short
  // may leave them unread, and the member is never called again: the next speaker
  // is told, so it knows the hand-off it waits on sits behind unread lines.
  const unreadCount = (room, botId) => unseenLines(room, botId).length
  const minutesSince = at => Math.max(1, Math.round((Date.now() - at) / 60000))

  // Bot-to-Bot call batches in groups: when Bot `by` calls one or more members together
  // (`@B @C`), the batch tracks which callees are still working so:
  // 1) a callee that finishes tool work within the round (< 15s) without writing `@by`
  //    still hands the result back to `by` (#619), and
  // 2) when multiple callees work in parallel, `by` is woken once when the last callee
  //    in the batch finishes rather than woken piecemeal on every early reply.
  // A batch belongs to a call, not to the member: a member two Bots called is in both
  // batches, and each finished piece of work settles the batch of the Bot that asked.
  // Calling the same member again settles into the newest batch of that Bot, so a member
  // waits in at most one batch per Bot that called it. Batches are saved with the team
  // (`state.roomBatches`), so who still owes whom survives a restart.
  const batches = () => (rt.state.roomBatches ??= {})
  const saveSoon = () => void rt.save().catch(() => {})
  const batchOf = (roomId, botId, by) => Object.values(batches()).find(batch => batch.roomId === roomId && batch.by === by && batch.pending.includes(botId))
  // Oldest first.
  const batchesOf = (roomId, botId) => Object.values(batches()).filter(batch => batch.roomId === roomId && batch.pending.includes(botId))
  const unpend = (batch, botId) => { batch.pending = batch.pending.filter(id => id !== botId) }

  // At work in the group: a turn or subagent running, a call waiting in a round, or a
  // message on its way to the member's group Session that no turn took up yet (a restart
  // queues the pick-up before the turn starts).
  const activeInRoom = (room, botId) => {
    const sessionId = room.sessions?.[botId]
    if (sessionId !== undefined && (rt.live.get(sessionId)?.turn !== undefined || rt.hasSubagents?.(sessionId) === true)) return true
    if (sessionId !== undefined && (rt.unreadOf?.(sessionId)?.length ?? 0) > 0) return true
    return [...rt.roomProgress.values()].some(round => round.roomId === room.id
      && round.slots.some(slot => slot.id === botId && (slot.status === 'waiting' || slot.status === 'speaking')))
  }

  const registerBatch = (roomId, by, callees, key) => {
    if (by === undefined || callees.length === 0) return undefined
    // A group that was deleted takes its batches with it, also one whose wake never came.
    for (const [key, old] of Object.entries(batches())) if (rt.roomOf(old.roomId) === undefined) delete batches()[key]
    const batch = {
      key: randomUUID(),
      ...scopeFields(key), roomId,
      by,
      pending: callees.map(peer => peer.id),
      done: [],
      // Who finished, by id: a name can change before a restart settles the batch.
      doneIds: [],
      results: [],
      worked: false,
      answered: false,
      at: Date.now(),
    }
    for (const peer of callees) {
      const prev = batchOf(roomId, peer.id, by)
      if (prev === undefined) continue
      unpend(prev, peer.id)
      if (prev.pending.length === 0) {
        batch.done.push(...prev.done)
        batch.doneIds.push(...(prev.doneIds ?? []))
        batch.results.push(...prev.results)
        batch.worked ||= prev.worked
        batch.answered ||= prev.answered
        delete batches()[prev.key]
      }
    }
    batches()[batch.key] = batch
    saveSoon()
    return batch.key
  }

  const pruneBatchPending = (room, batch) => {
    for (const otherId of batch.pending) {
      if (!room.members.includes(otherId) || !activeInRoom(room, otherId)) unpend(batch, otherId)
    }
  }

  // The batch a call of the round settles into: its own, or when a later call of the same
  // Bot took the member over, the newest one of that Bot.
  const batchOfSlot = (roomId, slot) => (slot.batchKey === undefined ? undefined : batches()[slot.batchKey]) ?? batchOf(roomId, slot.id, slot.by)
  const markSlotWorked = (roomId, slot) => {
    const batch = batchOfSlot(roomId, slot)
    if (batch !== undefined && !batch.worked) {
      batch.worked = true
      saveSoon()
    }
  }

  // The batch the turn with trigger `info` answers. The call names who asked; a turn that
  // names nobody (not a call of the group) answers the oldest batch the member is in.
  const batchOfTurn = (roomId, botId, info) => (info?.askedBy !== undefined ? batchOf(roomId, botId, info.askedBy) : undefined)
    ?? (info?.role !== 'room' ? batchesOf(roomId, botId)[0] : undefined)

  // The member's work for one batch is over. A batch whose wake is posted to the group
  // (`keep`) stays until that post, the last one that names it, is taken in (closeBatch),
  // because the lines of its results are only known then.
  const leaveBatch = (room, batch, botId, { keep = false } = {}) => {
    unpend(batch, botId)
    pruneBatchPending(room, batch)
    if (batch.pending.length === 0) {
      if (!keep) delete batches()[batch.key]
      void rt.goalSettled?.(room).catch(error => rt.warn('ds-bot: goal settle in %s failed: %s', room.name, error))
    }
    saveSoon()
  }
  const closeBatch = (key) => {
    if (key !== undefined && batches()[key]?.pending.length === 0) {
      delete batches()[key]
      saveSoon()
    }
  }
  const recordResult = (key, name, seq) => {
    const batch = key === undefined ? undefined : batches()[key]
    if (batch === undefined) return
    batch.results.push({ name, seq })
    saveSoon()
  }
  // What a finished batch tells the Bot that asked: who finished and where their results are.
  const wakeOf = (key) => {
    const batch = key === undefined ? undefined : batches()[key]
    return batch !== undefined && batch.pending.length === 0 && batch.done.length > 0 ? { names: [...batch.done], results: [...batch.results] } : undefined
  }
  // After a restart, once interrupted turns are picked up: a member that does not work for
  // a batch now never will. The batch settles without it, and one whose work got done
  // wakes the Bot that asked, once, with the results it has.
  rt.settleRoomBatches = async () => {
    if (rt.readOnly?.() !== undefined) return
    let changed = false
    for (const batch of Object.values(batches())) {
      const room = rt.roomOf(batch.roomId)
      if (room === undefined || rt.botOf(batch.by) === undefined) {
        delete batches()[batch.key]
        changed = true
        continue
      }
      const before = batch.pending.length
      pruneBatchPending(room, batch)
      if (batch.pending.length > 0) continue
      changed ||= before > 0
      const members = room.members.map(rt.botOf).filter(Boolean)
      // The post that wakes the caller comes from a member that finished, else from any
      // other member: the results are in the batch, whoever carries them.
      const doneIds = batch.doneIds ?? []
      const last = members.find(bot => bot.id === doneIds.at(-1)) ?? members.find(bot => doneIds.includes(bot.id))
        ?? members.find(bot => bot.name === batch.done.at(-1)) ?? members.find(bot => bot.id !== batch.by)
      if (!room.members.includes(batch.by) || batch.done.length === 0 || last === undefined || !batch.worked || batch.answered) {
        delete batches()[batch.key]
        changed = true
        continue
      }
      await postToRoom(room, last, '', { ...scopeFields(scopeOf(batch)), late: true, done: true, askedBy: batch.by, batch: batch.key, batchEnd: true })
        .catch((error) => {
          delete batches()[batch.key]
          rt.warn('ds-bot: a batch in %s left by a restart did not wake its caller: %s', room.name, error)
        })
    }
    if (changed) saveSoon()
    for (const room of Object.values(rt.state.rooms)) await rt.resumeRoomTasks(room)
  }
  const finishedNote = names => `${names.join(' and ')} finished the work you asked for`
  const giveResults = (round, botId, wake) => {
    const slot = round.slots.findLast(other => other.id === botId && other.status === 'waiting')
    if (slot === undefined) return
    slot.finished = slot.finished === undefined ? wake
      : { names: [...new Set([...slot.finished.names, ...wake.names])], results: [...slot.finished.results, ...wake.results] }
  }

  // The member is gone, stopped or failed for good: it leaves every batch it was in.
  const dropMemberFromBatch = (room, botId) => {
    const owed = batchesOf(room.id, botId)
    for (const batch of owed) leaveBatch(room, batch, botId)
    return owed
  }

  // A member's message in the round, for the members after it and the user.
  const postInRound = (room, member, text, duration, claims, changes, scope) => {
    const key = scopeOf(scope)
    say(room, { ...scopeFields(key), who: member.name, botId: member.id, text, ...(duration === undefined ? {} : { duration }), ...(claims === undefined ? {} : { claims }), ...(changes === undefined ? {} : { changes }) })
    void rt.save().catch(() => {})
    return room.seq
  }

  // What a final reply claims, checked against the computer. Only final replies are
  // checked: a step line says what is under way, not what came of it.
  // A Session's own folder is where it really writes, and it is only known from the
  // Session object (its header), never from its id.
  const claimsOf = (session, text, worked, calledPeer = false) => session === undefined ? undefined : claimsFor({
    text,
    base: rt.sessionFolder?.(session),
    worked,
    subagents: rt.hasSubagents?.(session.id) === true,
    runningJobs: rt.runningJobs?.(session.id)?.length ?? null,
    calledPeer,
  })

  // One member turn inside the room; resolves to its final text, `{ failure }` when its
  // model call failed, `{ missed }` when it went quiet for too long, `{ approval }` when
  // it waits for the user's approval, `{ working }` when it goes on working without the
  // round, or null when the round was stopped. The wait restarts on each event of the
  // member's Session, so a member at work is never cut off. `by` is the member that
  // called it, which answers what the turn posts after the round moved on. What the
  // member writes before its last step is posted at once and collected in `said`, and
  // `heard` takes each such line once it is posted.
  async function roomTurn(room, member, sessionId, { text, groupHandoffSeqs, images = [], files = [] }, note, signal, round, by, said = [], heard = () => {}, onWork = () => {}) {
    if (signal.aborted) return null
    const startedAt = Date.now()
    const exchangeId = randomUUID()
    const turn = { botId: member.id, sessionId, exchangeId }
    const { started } = round
    started.push(turn)
    // The read position is the one of this turn's start, and moves only when the
    // delivery lands: a delivery that failed leaves the member where it was.
    const seenAt = room.seq
    // Checked before the delivery, which may start the turn at once.
    const busy = rt.live.get(sessionId)?.turn !== undefined || rt.hasSubagents?.(sessionId) === true
    const done = new Promise((resolve) => {
      let timer
      let grace
      const finish = (value) => {
        clearTimeout(timer)
        clearTimeout(grace)
        rt.roomWaiters.delete(exchangeId)
        resolve(value)
      }
      const touch = () => {
        clearTimeout(timer)
        timer = setTimeout(() => finish({ missed: true }), ROOM_REPLY_TIMEOUT_MS)
      }
      const work = () => {
        onWork()
        if (!scopeOf(round)) grace ??= setTimeout(() => finish({ working: true }), ROOM_WORK_GRACE_MS)
      }
      const say = (raw) => {
        const step = stripOwnName(member.name, raw)
        if (isPass(step)) return
        // Never let a conflicting progress line call another member.
        try { outgoingScope(round, undefined, step, Boolean(scopeOf(round))) }
        catch (error) { rt.warn('ds-bot: group progress refused: %s', error.message); return }
        said.push(step)
        postInRound(room, member, step, Date.now() - startedAt, undefined, undefined, round)
        heard(step)
      }
      touch()
      rt.roomWaiters.set(exchangeId, { sessionId, botId: member.id, roomId: room.id, resolve: finish, fail: failure => finish({ failure }), touch, work, say, approval: () => scopeOf(round) ? clearTimeout(timer) : finish({ approval: true }) })
      signal.addEventListener('abort', () => finish(null), { once: true })
    })
    try {
      await rt.deliver({ fromId: undefined, toId: member.id, sessionId, role: 'room', roomId: room.id, exchangeId, groupHandoffSeqs, note, text, images, files, steer: busy, ...(by ? { askedBy: by } : {}), ...scopeFields(scopeOf(round)) })
      ;(round.calledIds ??= new Set()).add(member.id)
      // The prompt reached the member: its read position moves on.
      room.seen[member.id] = seenAt
      // Still held by an earlier request: this turn cannot start until the user answers.
      if (rt.state.questions[sessionId] !== undefined || rt.state.views[sessionId] !== undefined) rt.roomWaiters.get(exchangeId)?.resolve({ answer: true })
      else if (rt.waitsForApproval?.(sessionId)) rt.roomWaiters.get(exchangeId)?.approval()
      // Still at earlier work: the call steers it at its next step; the round goes on.
      else if (busy) rt.roomWaiters.get(exchangeId)?.resolve({ working: true })
    } catch (error) {
      rt.warn('ds-bot: group delivery to %s failed: %s', member.name, error)
      // A delivery that failed is not a pass: the round shows it. Nothing here can
      // repair a lost Session, so the member's next turn in the group starts a new one.
      const lost = lostSession(error)
      if (lost && room.sessions?.[member.id] === sessionId) {
        rt.retireGroupSession(room, member.id)
        void rt.save().catch(() => {})
      }
      rt.roomWaiters.get(exchangeId)?.fail({ code: lost ? 'SESSION_RESET' : 'SESSION', message: String(error?.message ?? error).slice(0, 300) })
    }
    const reply = await done
    // A turn that ended leaves nothing for a stop to cancel.
    if ((typeof reply === 'string' || reply?.skipped || reply?.failure !== undefined) && !rt.hasSubagents?.(sessionId)) started.splice(started.indexOf(turn), 1)
    if (reply === null || typeof reply === 'object') return reply
    return stripOwnName(member.name, String(reply ?? '').trim())
  }

  // A member that reaches its context limit mid-turn goes on in a fresh Session, so a
  // waiter is also found by the member and group that Session now speaks for.
  const waitersOf = (sessionId) => {
    const owner = rt.groupOwners.get(sessionId)
    return [...rt.roomWaiters.values()].filter(waiter => waiter.sessionId === sessionId
      || (owner !== undefined && waiter.botId === owner.botId && waiter.roomId === owner.roomId))
  }
  rt.touchRoomTurn = (sessionId) => { for (const waiter of waitersOf(sessionId)) waiter.touch() }
  rt.failRoomTurn = (sessionId, failure) => {
    const waiters = waitersOf(sessionId)
    for (const waiter of waiters) waiter.fail(failure)
    return waiters.length > 0
  }
  rt.yieldRoomTurn = (sessionId) => { for (const waiter of waitersOf(sessionId)) waiter.approval() }
  // The team's own tools are quick; any other tool is the start of work.
  const QUICK_TOOLS = new Set(TEAM_TOOLS)
  rt.workRoomTurn = (sessionId, tool) => {
    if (QUICK_TOOLS.has(tool) || !isWorkTool(tool)) return
    const waiters = waitersOf(sessionId)
    for (const waiter of waiters) waiter.work()
    // A member that gave up its place in the round (it waits for an approval, or the round
    // moved on) still works for the call its turn answers.
    const owner = rt.groupOwners.get(sessionId)
    if (waiters.length > 0 || owner === undefined) return
    const batch = batchOfTurn(owner.roomId, owner.botId, rt.live.get(sessionId)?.info)
    if (batch !== undefined) batch.worked = true
  }
  // The group Session's inbox changed: a running round looks for the user's messages
  // once DSH has finished the change.
  rt.nudgeRoom = (roomId) => {
    for (const round of rt.roomProgress.values()) {
      if (round.roomId === roomId) setImmediate(() => round.nudge?.())
    }
  }

  // Calls members into a round; the members one call names share a batch. Ordered calls
  // (a plain message everyone answers in turn) go ahead of the ordered calls still
  // waiting, in their own order; the others start as soon as their member is free. A
  // member still waiting is called once, with the newest note: an ordered call moves
  // it up the order, any other call lets it start at once. A call of another Bot stays
  // a call of its own, so that Bot is woken for its own work. `by` is the calling
  // member, if a member called.
  function callIn(round, callees, note, by, { ordered = false } = {}) {
    if (callees.length === 0 || round.intakeId) return
    round.batches = (round.batches ?? 0) + 1
    const batchKey = registerBatch(round.roomId, by, callees, scopeOf(round))
    let last
    for (const peer of callees) {
      const waiting = round.slots.findIndex(slot => slot.id === peer.id && slot.status === 'waiting' && (by === undefined || slot.by === undefined || slot.by === by))
      const moves = waiting === -1 || (ordered && round.slots[waiting].ordered === true)
      const slot = waiting === -1 ? { id: peer.id, name: peer.name, status: 'waiting' } : round.slots[waiting]
      if (moves && waiting !== -1) round.slots.splice(waiting, 1)
      slot.note = note
      slot.batch = round.batches
      if (batchKey !== undefined) slot.batchKey = batchKey
      if (by === undefined) delete slot.by
      else slot.by = by
      if (!moves) slot.ordered = false
      else if (!ordered) round.slots.push(slot)
      else {
        slot.ordered = true
        const queue = round.slots.findIndex(other => other.ordered && other.status === 'waiting')
        round.slots.splice(last ? round.slots.indexOf(last) + 1 : queue === -1 ? round.slots.length : queue, 0, slot)
        last = slot
      }
    }
    round.nudge?.()
  }

  // Whether a waiting call can start now: its member answers nothing else in this
  // round, and an ordered call waits for the ordered calls before it.
  const startable = (round, slot) => {
    if (slot.status !== 'waiting' || round.slots.some(other => other.id === slot.id && other.status === 'speaking')) return false
    if (!slot.ordered) return true
    const at = round.slots.indexOf(slot)
    return round.slots.every((other, index) => !other.ordered || other === slot || (other.status !== 'speaking' && !(other.status === 'waiting' && index < at)))
  }

  // Calls the idle ping-pong guard parked (`idle`) run once the user writes: in the
  // round the user's message opens, or in the running round that takes it in.
  // LEGACY: groups used to park Bot calls past a relay limit until the user went on;
  // calls still parked from then run in the group's next round. Either way they join
  // the round's speakers, and one already waiting in the round is not called twice.
  const releaseParked = (room, round) => {
    const parked = room.paused ?? []
    const due = parked.filter(entry => entry.idle !== true || round.userMessage === true)
    if (due.length === 0) return
    const left = parked.filter(entry => !due.includes(entry))
    if (left.length > 0) room.paused = left
    else delete room.paused
    for (const entry of due) {
      if (round.slots.some(slot => slot.id === entry.id && slot.status === 'waiting')) continue
      const peer = rt.botOf(entry.id)
      const batchKey = peer && entry.by !== undefined ? registerBatch(room.id, entry.by, [peer]) : undefined
      round.batches = (round.batches ?? 0) + 1
      round.slots.push({
        id: entry.id, name: entry.name, status: 'waiting', batch: round.batches,
        ...(batchKey !== undefined ? { batchKey } : {}),
        ...(entry.note !== undefined ? { note: entry.note } : {}),
        ...(entry.by !== undefined ? { by: entry.by } : {}),
      })
    }
  }

  // The user's messages waiting in the group Session's inbox while a round runs, from
  // the composer whether it queued or steered them. Images and chat references are
  // only read when the Session takes the message itself, so a message with either
  // stays for the next round, and so does everything after it in that list.
  const waitingLines = agent => ['nextStep', 'nextTurn'].flatMap((list) => {
    const lines = []
    for (const message of agent?.inbox?.[list] ?? []) {
      if (message.source?.kind !== 'user') continue
      const content = Array.isArray(message.content) ? message.content : []
      const text = textOf(content)
      if (text === '' || content.some(block => block?.type !== 'text') || text.includes('dsh-session:')) break
      lines.push({ id: message.id, text, ...(viaOf(message.source) ? { via: viaOf(message.source) } : {}) })
    }
    return lines
  })

  function scopeRoomPost(room, post, earlier) {
    if (post.botId || post.kickoff || post.goal) return post
    const manager = projectDestination(rt, room)?.manager
    if (manager && !scopeOf(post)) {
      const reference = mentionedProjectCard(post.text)
      if (reference) {
        const calls = mentionsIn(reference.text, room.members.map(rt.botOf).filter(Boolean), post.references)
        if (!calls.all && calls.found.every(member => member.id === manager.id)) {
          if (reference.referencedCards?.some(id => !Object.hasOwn(room.projectCards ?? {}, id)))
            throw new Error('No such task in this group.')
          post = { ...post, ...reference, taskReference: true }
        }
      }
    }
    const reminder = !scopeOf(post) && bareManagerMention(post, post.text, manager)
    if (reminder) {
      const prior = earlier.findLast(item => !item.botId && !item.replyReminder)
      return { ...post, ...scopeFields(prior?.taskId ?? inboundScope(post)), replyReminder: true }
    }
    if (post.taskId) {
      const card = Object.hasOwn(room.projectCards ?? {}, post.taskId) && room.projectCards[post.taskId]
      if (!card) throw new Error('No such task in this group.')
      const intakeId = card.intakes?.at(-1)
      const linked = post.continueTask || post.taskReference
      if (linked && !intakeId) throw new Error('This task has no original group intake.')
      if (intakeId && (linked || card.clarification)) return { ...post, intakeId, taskId: undefined, linkedTaskId: card.id }
    }
    const calls = mentionsIn(post.text ?? '', room.members.map(rt.botOf).filter(Boolean), post.references)
    if (!manager || calls.all || calls.found.some(member => member.id !== manager.id)) return post
    if (!scopeOf(post) && Object.keys(room.projectCards ?? {}).length && /^(?:继续|继续处理|continue|resume)[。.!！]?$/i.test(post.text?.trim())) {
      throw new Error('Choose Link task to continue an existing task.')
    }
    return { ...post, ...scopeFields(inboundScope(post)) }
  }

  function bareManagerMention(post, text, manager) {
    return manager && !post.images?.length && !post.files?.length && !post.references?.length &&
      text?.trim().toLowerCase() === '@' + manager.name.toLowerCase()
  }

  function lastUserRequest(room, manager) {
    return rt.ledger.records(bookOf(room.id)).findLast(line =>
      line.who === 'User' && !line.botId && !line.kind && line.reminderFor === undefined &&
      !bareManagerMention(line, taskMessage(line.text, room).body, manager))
  }

  function reminderLink(room, post) {
    return post.replyReminder ? { reminderFor: lastUserRequest(room, projectDestination(rt, room)?.manager)?.seq ?? null } : {}
  }

  // Messages the user sent while this round is running post into the log at once, so
  // every turn that starts from now on sees them. The members the message's own round
  // would open with answer it inside this round, as soon as they are free. Each message
  // leaves the Session's inbox, so it does not open another round when this one ends.
  function drainRoomInbox(room, round, agent) {
    // The greeting's prompt tells the admin the user has not written yet.
    if (round.kickoff) return
    if (taskRoom(room)) {
      const pending = [...(agent?.inbox?.nextStep ?? []), ...(agent?.inbox?.nextTurn ?? [])]
      const posts = []
      for (const message of pending) {
        if (message.source?.kind !== 'user') continue
        const content = Array.isArray(message.content) ? message.content : []
        const text = textOf(content)
        // DSH resolves conversation references when its Session takes them.
        if (text.includes('dsh-session:')) continue
        const files = content.filter(block => block.type === 'file' && block.attachment).map(block => block.attachment)
        const images = content.filter(block => block.type === 'image' && block.attachment).map(block => block.attachment)
        const post = { text, ...scopeFields(message.source.taskId), ...(message.source.continueTask && { continueTask: true }), ...(files.length ? { files } : {}), ...(images.length ? { images } : {}) }
        let scoped
        try { scoped = scopeRoomPost(room, post, posts) } catch { continue } // The normal relay returns the validation error.
        if (agent.inbox.remove(message.id)) posts.push(scoped)
      }
      if (posts.length) return forwardUserIntakes(room, posts).then(async remaining => {
        if (remaining.length) await joinRound(room, round, remaining, agent)
        if (remaining.length !== posts.length) await rt.save()
      })
      return
    }
    const lines = waitingLines(agent).filter(line => agent.inbox.remove(line.id))
    if (lines.length === 0) return
    unpauseRoomIdle(room)
    round.userMessage = true
    rt.goalUserMessage?.(room.id)
    const members = room.members.map(rt.botOf).filter(Boolean)
    for (const line of lines) {
      say(room, { who: 'User', text: line.text, ...(line.via ? { via: line.via } : {}) })
      const { all, found } = mentionsIn(line.text, members)
      const note = all || found.length > 0 ? 'the user mentioned you' : 'new message from the user'
      const { speakers, ordered } = openingCall(room, { text: line.text })
      callIn(round, speakers, note, undefined, { ordered })
    }
    releaseParked(room, round)
    void rt.save().catch(() => {})
  }

  // Consecutive idle steps in this room since the user last wrote here or a member worked
  // (#853). A step is one Bot turn that used no real work tool: the post that opens a round
  // is not a step of its own, so a round and the answer it gets count once. In addition to
  // ack/status text, any zero-work cycle (calling a Bot that already spoke with 0 work tools
  // since the last user message or real work) pauses immediately regardless of wording.
  const countIdleStep = (room) => {
    if (room.idlePaused !== undefined) return
    room.idleRelays = (room.idleRelays ?? 0) + 1
  }
  const noteIdleEdge = (room, fromId, toId) => {
    if (room.idlePaused !== undefined || !fromId || !toId || fromId === toId) return
    const edge = `${fromId}->${toId}`
    const list = room.idleEdges ??= []
    if (!list.includes(edge)) list.push(edge)
  }
  const canReachIdleEdge = (startId, targetId, edges) => {
    if (!startId || !targetId || startId === targetId || edges.size === 0) return false
    const seen = new Set([startId])
    const queue = [startId]
    while (queue.length > 0) {
      const node = queue.shift()
      const prefix = `${node}->`
      for (const edge of edges) {
        if (!edge.startsWith(prefix)) continue
        const next = edge.slice(prefix.length)
        if (next === targetId) return true
        if (!seen.has(next)) { seen.add(next); queue.push(next) }
      }
    }
    return false
  }
  const countZeroWorkRelay = (room) => {
    if (room.idlePaused !== undefined) return
    room.zeroWorkRelays = (room.zeroWorkRelays ?? 0) + 1
  }
  // Work or new content clears the streak, so a group that is working is never paused.
  // It does not lift a pause already in place: that is the user's to lift (#853).
  const clearIdleStreak = (room) => {
    if (room.idlePaused !== undefined) return
    if (room.idleRelays !== undefined) delete room.idleRelays
    if (room.zeroWorkRelays !== undefined) delete room.zeroWorkRelays
    if (room.idleEdges !== undefined) delete room.idleEdges
    if (room.idleSpeakers !== undefined) delete room.idleSpeakers
  }
  // The user's own message or clicking Continue lifts a pause.
  const unpauseRoomIdle = (room) => {
    if (room.idleRelays !== undefined) delete room.idleRelays
    if (room.zeroWorkRelays !== undefined) delete room.zeroWorkRelays
    if (room.idleEdges !== undefined) delete room.idleEdges
    if (room.idleSpeakers !== undefined) delete room.idleSpeakers
    if (room.idlePaused !== undefined) delete room.idlePaused
  }
  // Whether an idle step must wait for the user: the room is paused, a zero-work cycle
  // formed, or this step reaches the idle/zero-work limit. Every call it would have made
  // waits in `room.paused` and runs once the user continues or writes, never dropped.
  function holdIdleCalls(room, round, member, callees, { named = [], all = false, force = false, count } = {}) {
    if (!force && room.idlePaused === undefined && (room.idleRelays ?? 0) < ROOM_IDLE_RELAY_LIMIT) return false
    if (room.idlePaused === undefined) room.idlePaused = { from: member.id, count: count ?? room.idleRelays ?? ROOM_IDLE_RELAY_LIMIT, noticed: false }
    if (callees.length > 0) {
      const parked = room.paused ?? []
      for (const peer of callees) {
        if (parked.some(entry => entry.id === peer.id)) continue
        const note = named.includes(peer) ? `${member.name} mentioned you` : all ? `${member.name} called everyone` : `${member.name} posted in the group`
        parked.push({ id: peer.id, name: peer.name, note, by: member.id, idle: true })
      }
      room.paused = parked
    }
    announceRoomIdlePaused(room, round, member, callees)
    return true
  }
  function announceRoomIdlePaused(room, round, member, callees) {
    if (room.idlePaused === undefined || room.idlePaused.noticed === true) return
    room.idlePaused.noticed = true
    const names = callees.map(peer => peer.name)
    say(room, { who: 'DS Bot', kind: 'notice', reason: 'paused', idle: true, from: member.name, about: member.id, count: room.idlePaused.count ?? ROOM_IDLE_RELAY_LIMIT, limit: ROOM_IDLE_RELAY_LIMIT, names })
    void rt.save().catch(() => {})
  }

  // The members a member's message calls: those it names with @, or everyone when the
  // admin writes "@all" (only the admin, so a member cannot set off a storm). A turn
  // calls each member once, however many of its lines name it.
  // Zero-work Bot-to-Bot relays pause immediately on a graph cycle (calling a Bot that
  // already spoke without running any work tool since the last user message or real work),
  // after ROOM_IDLE_RELAY_LIMIT ack/status posts, or after ROOM_ZERO_WORK_RELAY_LIMIT
  // consecutive 0-work Bot-to-Bot turns regardless of wording.
  function callFrom(room, round, member, text, called, { worked = false, byBot = false, callerId, idleTurn } = {}) {
    const everyone = room.members.map(rt.botOf).filter(Boolean)
    const others = everyone.filter(other => other.id !== member.id)
    const { all, found: named } = mentionsIn(text, everyone)
    const found = named.filter(other => other.id !== member.id)
    const callees = (rt.isAdminOf(room, member.id) && all ? [...found, ...others.filter(other => !found.includes(other))] : found)
      .filter(peer => !called.has(peer.id))
    let idleStep = false
    let zeroWorkCycle = false
    let zeroWorkLimit = false
    const alreadyPaused = !worked && byBot && room.idlePaused !== undefined && callees.length > 0
    if (worked) {
      clearIdleStreak(room)
    } else if (byBot) {
      const priorEdges = new Set(room.idleEdges ?? [])
      const alreadyCounted = idleTurn?.counted === true
      if (!alreadyCounted) {
        countZeroWorkRelay(room)
        if (idleTurn !== undefined) idleTurn.counted = true
      }
      const history = round.botBodies?.get(member.id) ?? []
      const norm = normalizeRelayBody(text, everyone)
      if (norm !== '') (round.botBodies ??= new Map()).set(member.id, [...history, norm])
      idleStep = isIdleRelayText(text, everyone, history)
      if (idleStep) {
        if (idleTurn?.idleCounted !== true) {
          countIdleStep(room)
          if (idleTurn !== undefined) idleTurn.idleCounted = true
        }
      } else if (!alreadyCounted && room.idlePaused === undefined && room.idleRelays !== undefined) {
        delete room.idleRelays
      }
      // Directed zero-work cycle detection:
      // - Repeating a zero-work edge (e.g. A -> B -> A -> B) pauses immediately.
      // - Closing an N-Bot ring (e.g. A -> B -> C -> A where peer !== direct caller)
      //   pauses immediately.
      // - Legitimate fan-out (User -> Admin -> @B @C -> Admin) and sequential chains
      //   (User -> Admin -> @B -> @Admin -> @C -> @Admin) never repeat an edge and
      //   never trigger a false pause.
      zeroWorkCycle = callees.some(peer =>
        priorEdges.has(`${member.id}->${peer.id}`)
        || (peer.id !== callerId && canReachIdleEdge(peer.id, member.id, priorEdges)))
      for (const peer of callees) noteIdleEdge(room, member.id, peer.id)
      zeroWorkLimit = callees.length > 0 && (room.zeroWorkRelays ?? 0) >= ROOM_ZERO_WORK_RELAY_LIMIT
    } else {
      const norm = normalizeRelayBody(text, everyone)
      if (norm !== '') (round.botBodies ??= new Map()).set(member.id, [...(round.botBodies?.get(member.id) ?? []), norm])
      for (const peer of callees) noteIdleEdge(room, member.id, peer.id)
    }
    for (const peer of callees) called.add(peer.id)
    if (byBot && (alreadyPaused || zeroWorkCycle || zeroWorkLimit || (idleStep && (room.idleRelays ?? 0) >= ROOM_IDLE_RELAY_LIMIT))) {
      const pauseCount = zeroWorkCycle ? Math.max(room.zeroWorkRelays ?? 2, 2) : zeroWorkLimit ? room.zeroWorkRelays : room.idleRelays
      if (holdIdleCalls(room, round, member, callees, { named, all, force: alreadyPaused || zeroWorkCycle || zeroWorkLimit, count: pauseCount })) return
    }
    if (callees.length === 0) return
    callIn(round, callees, `${member.name} mentioned you`, member.id)
    // An @Name from the admin hands the member its goal task.
    if (rt.isAdminOf(room, member.id)) for (const peer of callees) rt.goalTaskWorking?.(room.id, peer.id)
  }

  // A round runs every call that can start, and wakes when a turn ends, a call comes
  // in, the user writes or the round is stopped. It ends when no turn runs and no call
  // or message waits. The inbox check keeps a message sent during the last turn inside
  // this round.
  async function runRound(room, round, signal, agent) {
    const turns = new Set()
    let due = true
    let wake = () => {}
    round.nudge = () => { due = true; wake() }
    signal.addEventListener('abort', round.nudge, { once: true })
    while (!signal.aborted) {
      if (!due) await new Promise((resolve) => { wake = resolve })
      due = false
      if (signal.aborted) break
      const admitting = drainRoomInbox(room, round, agent)
      if (admitting) await admitting
      for (const slot of round.slots) {
        if (!startable(round, slot)) continue
        const turn = memberTurn(room, round, slot, signal)
          .catch(error => rt.warn('ds-bot: group turn of %s in %s failed: %s', slot.name, room.name, error))
          .finally(() => { turns.delete(turn); round.nudge() })
        turns.add(turn)
      }
      // The greeting round leaves the user's messages for a round of their own.
      if (!round.admitting && turns.size === 0 && !round.slots.some(slot => slot.status === 'waiting') && (scopeOf(round) || round.kickoff || waitingLines(agent).length === 0)) break
    }
    // No new turns can start once the loop exits; mark closed before draining so late joiners queue for the next round.
    round.closed = true
    await Promise.allSettled([...turns])
    delete round.nudge
    // The admin was alone with the user's message and passed: the round ends with
    // nothing said. The group says so once, so the user knows to call a member.
    const alone = round.soleAdmin !== undefined && round.slots.find(slot => slot.id === round.soleAdmin.id)?.status === 'passed'
    // An answer that came, or is still coming, means the round is not left silent.
    const answered = round.slots.some(slot => ['posted', 'working', 'waiting-approval', 'waiting-answer'].includes(slot.status))
    if (alone && !answered) {
      say(room, { who: 'DS Bot', kind: 'notice', reason: 'admin-passed', names: [round.soleAdmin.name], about: round.soleAdmin.id })
      await rt.save()
    }
  }

  // One call's turn in the round. Its status says how it ended; what it says calls
  // members as soon as each line is posted.
  async function memberTurn(room, round, slot, signal) {
    const member = rt.botOf(slot.id)
    // Settings may change mid-round, for example when the admin removes someone.
    if (member === undefined || !room.members.includes(slot.id)) {
      slot.status = 'left'
      dropMemberFromBatch(room, slot.id)
      return
    }
    slot.status = 'speaking'
    let session
    try {
      session = await groupSessionFor(room, member)
    } catch (error) {
      rt.warn('ds-bot: group Session for %s in %s failed: %s', member.name, room.name, error)
      slot.status = 'failed'
      const own = batchOfSlot(room.id, slot)
      if (own !== undefined) leaveBatch(room, own, member.id)
      round.failed.push(member.name)
      noteFailure(room, member, { code: 'SESSION', message: String(error?.message ?? error).slice(0, 300) })
      return
    }
    if (session === undefined) {
      slot.status = 'left'
      dropMemberFromBatch(room, member.id)
      return
    }
    if (round.userMessage && round.intakeId && projectDestination(rt, room)?.manager.id === member.id) {
      const line = rt.ledger.records(bookOf(room.id)).findLast(item => item.intakeId === round.intakeId && item.who === 'User' && !item.botId && !item.kind)
      try {
        await forwardProjectIntake(rt, room, round.intakeId, line?.seq)
        slot.status = 'working'
      } catch (error) {
        slot.status = 'failed'
        round.failed.push(member.name)
        noteFailure(room, member, { code: 'PROJECT_INTAKE', message: error.message }, round)
      }
      return
    }
    const prompt = roomPrompt(room, member, round, slot, await finishedLines(room, slot))
    round.shown?.push(member.id)
    const said = []
    // The log lines this turn posted: its result for the Bot that called it.
    const posted = []
    const called = new Set()
    const startedAt = Date.now()
    let worked = false
    const idleTurn = {}
    // A step answers a Bot when a Bot called it: by name, or the round a Bot's own post
    // opened (#853).
    const answeredBot = slot.by !== undefined || slot.fromBot === true
    const onWork = () => {
      worked = true
      slot.worked = true
      clearIdleStreak(room)
      markSlotWorked(room.id, slot)
    }
    const reply = await roomTurn(
      room, member, session.id, prompt, slot.note ?? 'your turn', signal, round, slot.by, said,
      (line) => {
        posted.push(room.seq)
        callFrom(room, round, member, line, called, { worked, byBot: answeredBot, callerId: slot.by, idleTurn })
      },
      onWork,
    )
    let final = typeof reply === 'string' && !isPass(reply) ? reply : undefined
    if (final && scopeOf(round)) {
      try {
        const key = outgoingScope(round, undefined, final, true, rt.isAdminOf(room, member.id))
        if (round.intakeId && key !== round.intakeId) {
          // The manager has identified the card. Replay the intake with its attachments under the card.
          const intake = rt.ledger.records(bookOf(room.id)).filter(line => line.intakeId === round.intakeId && !line.botId && !line.kind)
          const bound = intake.map(line => ({ taskId: key, text: line.text.replace(/^\[intake-[^\]]+\]\s*/, ''), images: line.images, files: line.files }))
          deferPosts(room, [...bound, { taskId: key, botId: member.id, name: member.name, text: final, quiet: true }])
          final = 'Assigned this intake to card ' + key + '.'
        }
      } catch (error) { final = 'Message refused: ' + error.message }
    }
    // Tool-only turns can finish without assistant text; their changes still belong here.
    const changes = await rt.turnChanges?.(session.id)
    const subRunning = rt.hasSubagents?.(session.id) === true
    if (reply?.skipped) {
      slot.status = 'passed'
      round.passed.push(member.name)
      say(room, { ...scopeFields(scopeOf(round)), botId: member.id, who: member.name, kind: 'skipped' })
    } else if (reply?.failure !== undefined) {
      // Not a pass: the user sees why the member is silent, and the round goes on.
      slot.status = 'failed'
      round.failed.push(member.name)
      noteFailure(room, member, reply.failure, round)
    } else if (reply?.answer) {
      if (typeof reply.text === 'string' && !isPass(reply.text)) {
        posted.push(postInRound(room, member, reply.text, Date.now() - startedAt, undefined, changes))
      }
      slot.status = 'waiting-answer'
    } else if (reply?.approval) {
      // The member's turn goes on in the background and posts when it ends.
      slot.status = 'waiting-approval'
      say(room, { who: member.name, botId: member.id, kind: 'approval' })
    } else if (reply?.working) {
      slot.status = 'working'
      markSlotWorked(room.id, slot)
      say(room, { ...scopeFields(scopeOf(round)), who: member.name, botId: member.id, kind: 'working' })
    } else if (subRunning) {
      if (final !== undefined) {
        postInRound(room, member, final, Date.now() - startedAt, claimsOf(session, final, true), changes, round)
        callFrom(room, round, member, final, called, { worked: true, byBot: answeredBot, callerId: slot.by, idleTurn })
      }
      slot.status = 'working'
      markSlotWorked(room.id, slot)
      say(room, { ...scopeFields(scopeOf(round)), who: member.name, botId: member.id, kind: 'working' })
    } else if (changes !== undefined && final === undefined && typeof reply === 'string') {
      slot.status = 'posted'
      say(room, { who: member.name, botId: member.id, kind: 'done', text: '', changes })
      posted.push(room.seq)
    } else if (final !== undefined || (typeof reply === 'string' && said.length > 0)) {
      slot.status = 'posted'
      if (final !== undefined && final.trim() !== '') {
        posted.push(postInRound(room, member, final, Date.now() - startedAt, claimsOf(session, final, worked, callsIn(room, member, final)), changes, round))
        callFrom(room, round, member, final, called, { worked, byBot: answeredBot, callerId: slot.by, idleTurn })
      } else if (changes !== undefined) {
        // The turn wrote nothing to hang the change line on (a pass, or an empty final
        // reply): its completion line carries it, the same place a late completion does.
        say(room, { who: member.name, botId: member.id, kind: 'done', text: '', changes })
      }
    } else {
      slot.status = reply === null ? 'cancelled' : typeof reply === 'string' ? 'passed' : 'missed'
      if (slot.status === 'passed') round.passed.push(member.name)
      // A pass that changed files has a review to open even without a word: its
      // completion line carries the change line, exactly like a late completion.
      if (changes !== undefined) say(room, { who: member.name, botId: member.id, kind: 'done', text: '', changes })
      if (reply?.missed) {
        // The round moved on without this member: the log shows the call and then
        // silence, which reads as a lost message. The group is told the baton was
        // dropped, and what brings the member back.
        say(room, { who: 'DS Bot', kind: 'notice', reason: 'missed', names: [member.name], about: member.id, minutes: Math.round(ROOM_REPLY_TIMEOUT_MS / 60000) })
      }
    }
    // A result the admin asked for reports its goal task; a failed model call puts it back.
    if (slot.status === 'posted' && slot.by === room.admin && final !== undefined) rt.goalTaskReported?.(room.id, member.id)
    if (reply?.failure !== undefined) rt.goalTaskReset?.(room.id, member.id, 'Could not finish: its model call failed')
    // Yielding to work, approval or an unanswered turn keeps the task pending.
    if (['posted', 'passed', 'failed', 'left', 'cancelled'].includes(slot.status)) {
      const batch = batchOfSlot(room.id, slot)
      if (batch !== undefined) {
        if (slot.status === 'posted') {
          batch.done.push(member.name)
          batch.doneIds.push(member.id)
          batch.results.push(...posted.map(seq => ({ name: member.name, seq })))
          if (called.size > 0) batch.answered = true
          if (worked) batch.worked = true
        }
        leaveBatch(room, batch, member.id)
        if (batch.pending.length === 0 && batch.done.length > 0 && batch.worked && !batch.answered && !signal.aborted) {
          const caller = rt.botOf(batch.by)
          const wake = { names: [...batch.done], results: [...batch.results] }
          // A caller still waiting in this round starts with the results. One still in its
          // own turn cannot see them, so it answers in a turn after that one.
          if (caller !== undefined && room.members.includes(caller.id)) {
            if (!round.slots.some(other => other.id === caller.id && other.status === 'waiting')) callIn(round, [caller], finishedNote(wake.names), undefined)
            giveResults(round, caller.id, wake)
          }
        }
      }
    }
  }

  // A round runs in DS Bot, not inside the group_relay call that opened it: the call ends
  // at once, so DSH neither cuts a long round short (PTC) nor holds the group's Session.
  // One round runs in a group at a time; what comes in meanwhile joins it (joinRound) or
  // waits for the next one (laterPosts).
  const laterPosts = new Map()
  function deferPosts(room, posts) {
    if (taskRoom(room)) (room.taskQueue ??= []).push(...posts)
    else laterPosts.set(room.id, [...(laterPosts.get(room.id) ?? []), ...posts])
  }
  function pendingPosts(room) {
    return taskRoom(room) ? (room.taskQueue ?? []) : (laterPosts.get(room.id) ?? [])
  }
  function takePending(room) {
    const pending = pendingPosts(room)
    delete room.taskQueue
    laterPosts.delete(room.id)
    return pending
  }
  rt.resumeRoomTasks = async room => {
    if (!room?.taskQueue?.length || !taskRoom(room) || disposed || rt.readOnly?.() !== undefined || rt.roomActive(room.id)) return
    const agent = await rt.resolveAgent(rt.sessionOfRoom(room))
    if (!disposed && room.taskQueue?.length && !rt.roomActive(room.id)) startRound(room, takePending(room), agent)
  }
  // Groups whose round has ended but still finishes (goal check, save, reports): the group
  // stays taken until it hands what waits on to the next round, so no second round starts.
  const finalizing = new Set()
  let disposed = false
  rt.roomActive = roomId => runningRound(roomId) !== undefined || finalizing.has(roomId)
  // The rounds of each group until they are all the way done, saves and reports included.
  const roundRuns = new Map()
  rt.roomRounds = roomId => [...(roundRuns.get(roomId) ?? [])]
  const runningRound = roomId => [...rt.roomProgress.values()].find(round => round.roomId === roomId)
  // Stops the round running in a group, with the member turns it started.
  // A round still finishing is stopped too: what waits on it then waits for the group's
  // next message instead of starting.
  const stoppedFinishing = new Set()
  rt.stopRoomRound = (roomId) => {
    const round = runningRound(roomId)
    round?.abort.abort()
    if (finalizing.has(roomId)) stoppedFinishing.add(roomId)
    return round !== undefined || finalizing.has(roomId)
  }
  // A call that comes in while a round runs joins it: the user's messages are answered in
  // it, a Bot's post calls its members in it. A goal post, a greeting, a message with
  // images or chat references, or anything while the greeting round runs, opens the next
  // round instead.
  // A bound project receives independent user intakes in the manager's session for this group.
  // Only message persistence is ordered here; another card's model turn can stay busy.
  async function forwardUserIntakes(room, posts) {
    const target = projectDestination(rt, room)
    if (!target) return posts
    const remaining = []
    for (const post of posts) {
      if (!post.intakeId || post.botId || post.kickoff || post.goal || post.logged !== undefined ||
          post.failed || post.resumed || post.stopped || post.done) {
        remaining.push(post)
        continue
      }
      const text = [post.text, referenceNote(post.references ?? []), ...(post.files ?? []).map(fileLine)].filter(Boolean).join('\n')
      const line = say(room, { who: 'User', intakeId: post.intakeId, ...(post.linkedTaskId && { taskId: post.linkedTaskId }), text, session: true,
        ...(post.taskReference && { taskReference: true }), ...reminderLink(room, post),
        ...(post.images ? { images: post.images } : {}), ...(post.files ? { files: post.files } : {}),
        ...(post.via ? { via: post.via } : {}) })
      unpauseRoomIdle(room)
      rt.goalUserMessage?.(room.id)
      try {
        await rt.ledger.written(bookOf(room.id))
        await forwardProjectIntake(rt, room, post.intakeId, line.seq)
      } catch (error) {
        noteFailure(room, target.manager, { code: 'PROJECT_INTAKE', message: String(error.message ?? error) }, post)
      }
    }
    return remaining
  }

  async function joinRound(room, running, posts, agent) {
    const round = running.starting ? await running.ready : running
    if (round === undefined) {
      const current = runningRound(room.id)
      if (current !== undefined) return joinRound(room, current, posts, agent)
      if (finalizing.has(room.id)) deferPosts(room, posts)
      else startRound(room, posts, agent ?? await rt.resolveAgent(rt.sessionOfRoom(room)))
      return
    }
    if (round.closed || round.abort?.signal.aborted || (round.intakeId && projectDestination(rt, room))) {
      deferPosts(room, posts)
      return
    }
    if (!scopeOf(round)) return appendToRound(room, round, posts)
    round.admitting = (round.admitting ?? 0) + 1
    try {
      await appendToRound(room, round, posts)
    } finally {
      round.admitting -= 1
      round.nudge?.()
    }
  }

  async function appendToRound(room, round, posts) {
    const members = room.members.map(rt.botOf).filter(Boolean)
    for (const post of posts) {
      if (post.logged !== undefined) continue
      const scoped = scopeOf(round)
      const separate = scoped ? scopeOf(post) !== scoped : post.images !== undefined || post.references?.length > 0
      const own = separate || round.kickoff || post.kickoff || post.goal !== undefined
      if (own) {
        deferPosts(room, [post])
        continue
      }
      const sender = post.botId === undefined ? undefined : rt.botOf(post.botId)
      if (sender !== undefined) {
        const text = [post.text, ...(post.files ?? []).map(fileLine)].filter(Boolean).join('\n')
        if (post.failed !== undefined) round.failed.push(sender.name)
        else if (post.resumed || post.stopped || post.done) say(room, { who: sender.name, botId: sender.id, kind: post.done ? 'done' : post.stopped ? 'stopped' : post.again ? 'cut' : 'resumed', text: '', ...(post.changes === undefined ? {} : { changes: post.changes }) })
        else {
          say(room, { ...scopeFields(scopeOf(post)), who: sender.name, botId: sender.id, text, ...(post.files === undefined ? {} : { files: post.files }), ...(post.claims === undefined ? {} : { claims: post.claims }), ...(post.changes === undefined ? {} : { changes: post.changes }), session: true })
          if (post.batch !== undefined && text !== '') recordResult(post.batch, sender.name, room.seq)
        }
        callPost(room, round, sender, post.text ?? '', post)
        if (post.batchEnd) closeBatch(post.batch)
        continue
      }
      if (post.botId !== undefined) continue
      // The user's message, as one the round takes in from the Session's inbox.
      const readings = post.images ? await rt.imagesForGroup(post.images, rt.sessionOfRoom(room)) : []
      const text = [post.text, ...readings, ...(post.files ?? []).map(fileLine)].filter(Boolean).join('\n')
      say(room, { ...scopeFields(scopeOf(post)), ...reminderLink(room, post), who: 'User', ...(post.images ? { images: post.images } : {}), text, ...(post.files === undefined ? {} : { files: post.files }), ...(post.via === undefined ? {} : { via: post.via }), session: true })
      unpauseRoomIdle(room)
      round.userMessage = true
      rt.goalUserMessage?.(room.id)
      const { all, found } = mentionsIn(post.text ?? '', members)
      if (post.references?.length) {
        round.references = [...(round.references ?? []), ...post.references]
        round.shown = []
      }
      const { speakers, ordered } = openingCall(room, post)
      const waiting = []
      for (const member of speakers) {
        const sessionId = room.sessions?.[member.id]
        const active = rt.live.get(sessionId)?.info
        if (!round.taskId || active?.taskId !== round.taskId || active.role !== 'room') {
          waiting.push(member)
          continue
        }
        // The same exchange keeps the addendum in this execution. It needs no second reply.
        await rt.deliver({ toId: member.id, sessionId, roomId: room.id, role: 'room',
          taskId: round.taskId, exchangeId: active.exchangeId, steer: true,
          note: 'additional information for this task', text: [text, referenceNote(post.references ?? [])].filter(Boolean).join('\n'),
          images: post.images, files: post.files })
        room.seen[member.id] = room.seq
      }
      callIn(round, waiting, all || found.length > 0 ? 'the user mentioned you' : 'new message from the user', undefined, { ordered })
    }
    releaseParked(room, round)
    round.nudge?.()
    await rt.save()
  }

  // Rounds stop with the plugin.
  ctx.effect(() => () => {
    disposed = true
    for (const round of rt.roomProgress.values()) round.abort?.abort()
  }, 'ds-bot: group rounds')

  function startRound(room, queued, agent, key = randomUUID()) {
    if (!queued.length) return
    if (taskRoom(room)) {
      const busyKeys = new Set(Object.values(room.sessions ?? {}).map(id => rt.live.get(id)).filter(entry => entry?.turn !== undefined).map(entry => scopeOf(entry.info)))
      const first = busyKeys.size ? queued.find(post => busyKeys.has(scopeOf(post))) : queued[0]
      if (!first) {
        deferPosts(room, queued)
        void rt.save().catch(error => rt.warn('ds-bot: could not save pending group tasks: %s', error))
        return
      }
      const firstKey = scopeOf(first)
      const other = queued.filter(post => scopeOf(post) !== firstKey)
      if (other.length) {
        deferPosts(room, other)
        queued = queued.filter(post => scopeOf(post) === firstKey)
      }
    }
    const controller = new AbortController()
    // Taken at once, so a call that comes in while this one sets up joins it.
    const holder = { ...scopeFields(scopeOf(queued[0])), roomId: room.id, slots: [], starting: true, abort: controller }
    holder.ready = new Promise((resolve) => { holder.settle = resolve })
    rt.roomProgress.set(key, holder)
    const run = runRoundFrom(room, queued, agent, key, controller.signal, holder)
      .catch(error => rt.warn('ds-bot: group round in %s failed: %s', room.name, error))
      .finally(() => {
        holder.settle(undefined)
        if (rt.roomProgress.get(key) === holder) rt.roomProgress.delete(key)
      })
    const runs = roundRuns.get(room.id) ?? new Set()
    runs.add(run)
    roundRuns.set(room.id, runs)
    void run.finally(() => {
      runs.delete(run)
      if (runs.size === 0 && roundRuns.get(room.id) === runs) roundRuns.delete(room.id)
    })
    return run
  }
  async function runRoundFrom(room, queued, agent, key, signal, holder) {
    const posts = [...queued]
    // A goal post queued for a goal that moved on is dropped: a check or resume
    // for a goal that is gone, idle or no longer active is stale, and a draft for
    // a goal that was written or stopped keeps only its user line.
    for (const post of [...posts]) {
      if (post.goal === 'nudge' || post.goal === 'resume') {
        if (room.goal?.id !== post.goalId || room.goal.status !== 'active' || (post.goal === 'nudge' && room.goal.idle === true)) posts.splice(posts.indexOf(post), 1)
      } else if (post.goal === 'draft' && (room.goal?.id !== post.goalId || room.goal.status !== 'drafting')) {
        delete post.goal
        delete post.goalId
      }
    }
    if (!posts.length) return
    // A post a running round already logged stays inside the round this relay opens.
    const startSeq = Math.min(room.seq + 1, ...posts.map(post => post.logged).filter(seq => typeof seq === 'number'))
    // The opening greeting is a cue for the admin, not a line of the group; a member's
    // late failure, its work picked up after a restart, its work the user stopped, or
    // the end of work whose result it already posted is an event of the round.
    const event = item => item.failed || item.resumed || item.stopped || item.done || item.goal === 'nudge' || item.goal === 'resume'
    // A user post has no botId and is no round event or kickoff; a goal draft counts
    // as the user's own line too.
    const userPost = post => post.botId === undefined && post.kickoff !== true && !event(post)
    const stoppedOnly = posts.length > 0 && posts.every(item => event(item) && item.stopped === true)
    for (const post of posts.filter(item => !item.kickoff && !event(item) && item.logged === undefined)) {
      // Image readings go into the log only; `@` names are picked from what the user typed.
      // Images and files stay with their line and reach each member the line is shown to.
      const readings = post.images === undefined ? [] : await rt.imagesForGroup(post.images, rt.sessionOfRoom(room))
      const text = [post.text, ...readings, ...(post.files ?? []).map(fileLine)].filter(Boolean).join('\n')
      const who = post.botId ? rt.botOf(post.botId)?.name ?? post.name ?? 'Bot' : 'User'
      say(room, {
        who, ...scopeFields(scopeOf(post)), ...reminderLink(room, post),
        ...(post.botId ? { botId: post.botId } : {}),
        text,
        ...(post.images === undefined ? {} : { images: post.images }),
        ...(post.files === undefined ? {} : { files: post.files }),
        ...(post.via === undefined ? {} : { via: post.via }),
        ...(post.claims === undefined ? {} : { claims: post.claims }),
        ...(post.changes === undefined ? {} : { changes: post.changes }),
        // The group's own Session shows the message; a goal draft's trigger it hides.
        ...(post.goal === 'draft' ? {} : { session: true }),
      })
      if (post.batch !== undefined && text !== '') recordResult(post.batch, who, room.seq)
    }
    await rt.save()
    if (posts.some(userPost)) rt.goalUserMessage?.(room.id)
    // An event post, and a member post that calls nobody, never pick the speakers
    // over a message queued with them. A post whose members an earlier round already
    // called (`called`) picks none.
    const callsNobody = post => post.member === true && openingSpeakers(room, post).length === 0
    const open = posts.filter(post => post.called !== true)
    const opener = open.findLast(post => !event(post) && !callsNobody(post)) ?? open.findLast(post => !event(post)) ?? open.at(-1) ?? { text: '', quiet: true }
    const references = posts.flatMap(post => post.references ?? [])
    // A member a Bot's post calls by name works for that Bot. The saved list is the
    // whole message; the text may be only its opening.
    const everyone = room.members.map(rt.botOf).filter(Boolean)
    // A Bot's status post is a round of its own: in a group where everyone answers, that
    // post is what starts the next round of status turns (#853). It counts once as an
    // idle round; a post with new work in it, or the user's own message, clears the
    // streak. Only the user's message lifts a pause already in place.
    const poster = opener.botId === undefined ? undefined : rt.botOf(opener.botId)
    const idlePost = poster !== undefined && !event(opener) && opener.quiet !== true && isIdleRelayText(opener.text ?? '', everyone, [])
    if (posts.some(userPost)) unpauseRoomIdle(room)
    // The pause holds a status post back: it is not answered, and the members it named
    // wait for the user. A post with work in it goes ahead.
    const holdsPost = idlePost && room.idlePaused !== undefined
    const named = opener.botId === undefined ? [] : (mentionsOf(opener, everyone) ?? mentionsIn(opener.text ?? '', everyone)).found
    const opened = openingCall(room, opener)
    const speakers = holdsPost ? [] : opened.speakers
    const ordered = holdsPost ? false : opened.ordered
    // A batch's last result wakes the Bot that asked, with the results of the whole batch.
    const wake = opener.batch === undefined || opener.askedBy === undefined ? undefined : wakeOf(opener.batch)
    const calledByOpener = speakers.filter(member => named.includes(member))
    const openingBatchKey = opener.botId !== undefined && calledByOpener.length > 0 ? registerBatch(room.id, opener.botId, calledByOpener, scopeOf(opener)) : undefined
    // The admin's own post that opens a round hands goal tasks the same way a call does.
    if (rt.isAdminOf(room, opener.botId)) for (const member of calledByOpener) rt.goalTaskWorking?.(room.id, member.id)
    // The admin alone with the user's message: when it passes, the round ends with
    // nothing said, and the group says so once.
    const admin = room.members.map(rt.botOf).filter(Boolean).find(bot => rt.isAdminOf(room, bot.id))
    const soleAdmin = opener.botId === undefined && !opener.kickoff && opener.goal === undefined && room.mode === 'admin' && admin !== undefined
      && speakers.length === 1 && speakers[0].id === admin.id
    // A goal draft queued with another post still brings the admin in, on its note.
    const draftPost = posts.find(post => post.goal === 'draft' && post !== opener)
    if (draftPost !== undefined && admin !== undefined && !speakers.some(member => member.id === admin.id)) speakers.push(admin)
    const round = {
      ...scopeFields(scopeOf(posts[0])),
      roomId: room.id,
      members: room.members,
      startSeq,
      goalRevision: room.goal?.revision,
      ...(posts.some(userPost) ? { userMessage: true } : {}),
      ...(opener.kickoff ? { kickoff: true } : {}),
      ...(opener.goal === 'nudge' ? { goalNudge: true } : {}),
      ...(opener.goal === 'resume' ? { goalResume: true } : {}),
      ...(stoppedOnly ? { stoppedOnly: true } : {}),
      ...(references.length > 0 ? { references, shown: [] } : {}),
      slots: speakers.map(member => ({
        id: member.id, name: member.name, status: 'waiting', batch: 1,
        ...(ordered ? { ordered: true } : {}),
        // A round a Bot's post opened: what its members answer is Bot-to-Bot, counted
        // by the idle guard even though no one is named (#853).
        ...(opener.botId !== undefined ? { fromBot: true } : {}),
        ...(opener.kickoff ? { note: 'the group was just created' } : {}),
        ...(opener.goal === 'draft' || (draftPost !== undefined && admin !== undefined && member.id === admin.id) ? { note: 'the user wants to set a goal for this group' } : {}),
        ...(opener.goal === 'nudge' ? { note: 'goal check' } : {}),
        ...(opener.goal === 'resume' ? { note: 'the user resumed the goal' } : {}),
        ...(named.includes(member) ? { by: opener.botId, ...(openingBatchKey ? { batchKey: openingBatchKey } : {}) } : {}),
        ...(opener.done ? { note: `${opener.name ?? 'a member'} finished the work you asked for` } : {}),
        ...(wake !== undefined && member.id === opener.askedBy ? { finished: wake, ...(named.includes(member) ? {} : { note: finishedNote(wake.names) }) } : {}),
      })),
      batches: 1,
      ...(soleAdmin ? { soleAdmin: { id: admin.id, name: admin.name, color: admin.color } } : {}),
      from: startSeq,
      abort: holder.abort,
      passed: [],
      failed: [],
      started: [],
    }
    // A status post of its own is not an idle step: what its members answer is. A post
    // with work in it clears the streak, and a paused room holds the post back.
    if (!idlePost && poster !== undefined && !event(opener) && opener.quiet !== true) clearIdleStreak(room)
    if (holdsPost) holdIdleCalls(room, round, poster, opened.speakers, { named, all: (mentionsOf(opener, everyone) ?? mentionsIn(opener.text ?? '', everyone)).all === true })
    // A member's late failure is in the log already (noteFailure); the round names it.
    for (const post of posts.filter(item => item.failed && item.logged === undefined)) {
      round.failed.push(rt.botOf(post.botId)?.name ?? post.name)
    }
    // The log line tells the admin and the other members on their next turn.
    for (const post of posts.filter(item => (item.resumed || item.stopped || item.done) && item.logged === undefined)) {
      const name = rt.botOf(post.botId)?.name ?? post.name
      const kind = post.done ? 'done' : post.stopped ? 'stopped' : post.again ? 'cut' : 'resumed'
      say(room, { who: name, botId: post.botId, kind, text: '', ...(post.changes === undefined ? {} : { changes: post.changes }) })
    }
    if (posts.some(post => post.resumed || post.stopped || post.done)) await rt.save()
    for (const post of posts) if (post.batchEnd) closeBatch(post.batch)
    releaseParked(room, round)
    rt.roomProgress.set(key, round)
    holder.settle(round)
    try {
      await runRound(room, round, signal, agent)
    } catch (error) {
      rt.warn('ds-bot: group round in %s stopped: %s', room.name, error)
    } finally {
      finalizing.add(room.id)
      rt.roomProgress.delete(key)
      round.to = room.seq
      // How the round ended, beside what was said in it.
      rt.ledger.append(bookOf(room.id), { event: 'round', ...scopeFields(scopeOf(round)), from: round.from, to: round.to, calledIds: [...(round.calledIds ?? [])], passed: round.passed, failed: round.failed, ...(signal.aborted ? { stopped: true } : {}), time: Date.now() })
    }
    try {
      if (signal.aborted) {
        for (const turn of round.started) {
          void rt.stopRoomTurn?.(room.sessions?.[turn.botId] ?? turn.sessionId, turn.exchangeId)
            ?.catch(error => rt.warn('ds-bot: stopping a turn of the round in %s failed: %s', room.name, error))
        }
      } else if (rt.goalDrive !== undefined) {
        // A round that ends with an active goal and nothing running may wake the admin.
        try {
          await rt.goalDrive(room, round)
        } catch (error) {
          rt.warn('ds-bot: goal check in %s failed: %s', room.name, error)
        }
      }
      await rt.save()
      const rows = groupRows(room.id, round.from, round.to)
      for (const post of open) {
        if (post.reportBack && rt.botOf(post.botId)) void reportRound(room, post, { rows, passed: round.passed, failed: round.failed })
      }
      // A post this round took in while it ran gets the replies of the members it called.
      for (const { post, ids, from } of round.reports ?? []) {
        if (!rt.botOf(post.botId)) continue
        const names = ids.map(id => rt.botOf(id)?.name).filter(Boolean)
        void reportRound(room, post, {
          rows: groupRows(room.id, from, round.to).filter(row => ids.includes(row.botId)),
          passed: round.passed.filter(name => names.includes(name)),
          failed: round.failed.filter(name => names.includes(name)),
        })
      }
    } finally {
      // What came in while it ran or while it finished opens the next round, in the same
      // step that frees the group. After a stop it waits for the group's next message.
      finalizing.delete(room.id)
      const later = pendingPosts(room)
      const stopped = stoppedFinishing.delete(room.id)
      if (!signal.aborted && !stopped && !disposed && later.length > 0 && rt.roomOf(room.id) === room) {
        startRound(room, takePending(room), agent)
      }
    }
  }

  rt.teamTools.push(defineTool({
    name: 'skip_group_turn',
    description: 'End your current group turn without a reply.',
    parameters: {},
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
    execute(_args, exec) {
      const session = exec.agent?.id
      const entry = rt.live.get(session)
      const room = rt.roomOf(entry?.info?.roomId)
      if (!room || entry.info.role !== 'room' || !room.members.includes(rt.selfOf(session))) throw new Error('Use this action in a group turn.')
      entry.skippedGroupTurn = entry.turn
      exec.concludeTurn?.()
      return 'Skipped this turn.'
    },
  }))
  rt.teamTools.push(defineTool({
    name: 'group_relay',
    description: 'Group chat relay only. Deliver the latest user message to the Bots it calls in this group chat, and collect their replies.',
    parameters: {
      roundId: { type: 'string', description: 'Unique id of this relay round' },
    },
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: String(value) }] },
    async execute(_args, exec) {
      await rt.load()
      const room = rt.roomOf(exec.agent?.id)
      if (room === undefined) return JSON.stringify({ error: 'Not a group chat' })
      ensureRoomLog(room)
      // Everything queued since the last relay is posted in order, so messages that the
      // Session folds into one turn are not lost.
      let queued = rt.roomInbox.get(room.id) ?? []
      rt.roomInbox.delete(room.id)
      // A composer message can still be in the Session inbox after the preceding
      // round ended. Start from that real input instead of an empty relay cue.
      if (!queued.length && !taskRoom(room) && !rt.roomActive(room.id)) {
        queued = waitingLines(exec.agent).filter(line => exec.agent.inbox.remove(line.id))
          .map(({ id: _id, ...post }) => post)
      }
      const errors = []
      if (taskRoom(room)) {
        const scoped = []
        for (const post of queued) {
          try { scoped.push(scopeRoomPost(room, post, scoped)) }
          catch (error) { errors.push(error.message) }
        }
        queued = scoped
      }
      // The chat shows this call's rows from here to the next call's.
      const from = Math.min(room.seq + 1, ...queued.map(post => post.logged).filter(seq => typeof seq === 'number'))
      // Its own id: two calls with nothing said between them start at the same seq.
      const anchor = randomUUID()
      rt.ledger.append(bookOf(room.id), { event: 'anchor', id: anchor, ...(taskRoom(room) ? { scopeKeys: [...new Set(queued.map(scopeOf))] } : {}), from, time: Date.now() })
      const hadPosts = queued.length > 0
      // A first explicit relay in an ordinary, empty room is its welcome cue.
      // Keep that supported control action without inventing a blank User line;
      // background retries and task rooms still require a real queued input.
      if (!hadPosts && !taskRoom(room) && room.seq === 0) queued = [{ text: '', kickoff: true }]
      if (queued.some(post => post.intakeId)) queued = await forwardUserIntakes(room, queued)
      const running = runningRound(room.id)
      if (running !== undefined) {
        if (queued.length || !hadPosts) await joinRound(room, running, queued, exec.agent)
      } else if (finalizing.has(room.id)) deferPosts(room, queued)
      else {
        const left = takePending(room)
        if (left.length || queued.length || !hadPosts) startRound(room, [...left, ...queued], exec.agent, exec.callId)
      }
      exec.concludeTurn?.()
      if (taskRoom(room)) await rt.save()
      return JSON.stringify({ from, anchor, ...(errors.length ? { errors } : {}) })
    },
  }))

  rt.teamTools.push(defineTool({
    name: 'next_group_session',
    description: 'When the work in your current group has reached a natural stopping point, request a fresh session in this same group after this turn finishes. Keep working in this session for a follow-up on the same task. Existing cards, pending receipts and the group history remain available in the next session.',
    parameters: {},
    output,
    async execute(_args, exec) {
      await rt.load()
      rt.requestGroupPart(exec.agent?.id)
      return 'A new session for this group is scheduled after this turn completes.'
    },
  }))

  // Private context enters a group only through this tool, and the group sees each use.
  rt.teamTools.push(defineTool({
    name: 'read_own_chat',
    description: 'Read or search your own chat with the user, across all its parts, including earlier parts that left your working context. Each line starts with its anchor, such as [part 2 #1234 · 10-08 14:22]; long messages are cut. Pass the anchor as around to read that message in full, with what was said just before and after it. In a group chat the group sees that you looked, so share only what the group needs.',
    parameters: {
      query: { type: 'string', description: 'Words to look for in every part, separated by spaces. A message must have all of them; when none has, those with the most are shown. Omit for the latest messages' },
      around: { type: 'string', description: 'An anchor from an earlier result, such as "part 2 #1234": shows that message in full and the messages just before and after it' },
      part: { type: 'integer', description: 'Number of an earlier part: shows the handoff note you wrote when it ended' },
    },
    output,
    async execute(args, exec) {
      await rt.load()
      const id = exec.agent?.id
      const owner = rt.groupOwners.get(id)
      const botId = owner?.botId ?? rt.chatOwners.get(id)
      if (botId === undefined) return 'Only Bots on the team can use read_own_chat.'
      const member = rt.botOf(botId)
      const room = rt.roomOf(owner?.roomId)
      const query = String(args.query ?? '').trim().slice(0, 80)
      const around = String(args.around ?? '').trim().slice(0, 40)
      const parts = rt.partsOfThread(botId, id)
      const number = Number.isInteger(args.part) ? args.part : undefined
      if (room !== undefined && member !== undefined) {
        const text = query !== '' ? query : around !== '' ? `around ${around}` : number !== undefined ? `part ${number}` : ''
        say(room, { who: member.name, botId: member.id, kind: 'lookup', text })
        void rt.save().catch(() => {})
      }
      const partsNote = parts.length > 1 ? `\n\nYour own chat has ${parts.length} parts: ${rt.partIndex(parts)}. Call read_own_chat with part N for the note that closed an earlier part, or with words to search all parts.` : ''
      if (query === '' && around !== '') {
        const found = await rt.aroundOwnChat(botId, around, id)
        if (found.error) return `${found.error}${partsNote}`
        if (found.lines.length === 0) return `Nothing was said around ${around}.${partsNote}`
        const heading = found.exact ? `around ${around}` : `with no message at ${around}; the nearest ones`
        return `Your own chat ${heading} (oldest first):\n${found.lines.join('\n')}${partsNote}`
      }
      if (query === '' && number !== undefined) {
        const part = parts[number - 1]
        if (part === undefined) return `Your own chat has no part ${number}.${partsNote}`
        if (part.endedAt === undefined) return `Part ${number} is the current one; it is in your context.${partsNote}`
        return `Part ${number} of your own chat (${rt.clock(part.startedAt)} – ${rt.clock(part.endedAt)}). The handoff note that closed it:\n${rt.noteText(part) ?? '(none: the part ended on a context overflow)'}${partsNote}`
      }
      if (query === '') {
        const lines = await rt.latestOwnChat(botId, { askingId: id })
        return lines.length === 0 ? `Your own chat is empty.${partsNote}` : `Your own chat (oldest first):\n${lines.join('\n')}${partsNote}`
      }
      const { lines, every } = await rt.searchOwnChat(botId, query, { askingId: id })
      if (lines.length === 0) return `Nothing in your own chat mentions "${query}".${partsNote}`
      const heading = every ? `messages mentioning "${query}"` : `no message has all of "${query}"; messages with the most of these words`
      return `Your own chat, ${heading} (oldest first):\n${lines.join('\n')}${partsNote}`
    },
  }))

  rt.teamTools.push(defineTool({
    name: 'read_group_chat',
    description: 'Read the latest messages of a group chat, including what you said there. You speak in groups from separate conversations, so your own chat does not show them. Main Bots may read any group; others the groups they are in.',
    parameters: {
      group: GROUP_REF,
      seq: { type: 'integer', description: 'Read one message whole: the seq that a cut message or a memory source names, however old' },
      query: { type: 'string', description: 'Words to find in everything said in this group, newest first' },
    },
    output,
    async execute(args, exec) {
      await rt.load()
      const self = rt.selfOf(exec.agent?.id)
      if (rt.botOf(self) === undefined) return 'Only Bots on the team can read group chats.'
      const { room, error } = rt.pickRoom(args.group, self)
      if (error) return error
      ensureRoomLog(room)
      const taskOwner = rt.taskSessionOf?.(exec.agent?.id)
      const key = scopeOf(rt.live.get(exec.agent?.id)?.info) ?? taskOwner?.card.id
      const references = new Set((taskOwner?.binding.contextRefs ?? []).filter(ref => ref.roomId === room.id).map(ref => ref.seq))
      const visible = line => !key || scopeOf(line) === key || references.has(line.seq)
      if (args.seq !== undefined) {
        const line = room.log.find(entry => entry.seq === Number(args.seq))
        if (line !== undefined && visible(line)) return lineText(line, memberText(room)(line))
        const kept = await rt.groupLine(room.id, Number(args.seq)).catch(() => undefined)
        return kept === undefined || !visible(kept) ? `"${room.name}" has no message ${args.seq}.` : lineText(kept, headOf(kept.text ?? '', GROUP_LINE_READ))
      }
      if (typeof args.query === 'string' && args.query.trim() !== '') {
        const found = (await rt.searchGroupLog(room.id, args.query).catch(() => [])).filter(visible)
        return found.length === 0 ? `Nothing said in "${room.name}" has "${args.query}".` : `In "${room.name}" (newest first):\n${found.map(line => `#${line.seq} ${lineText(line, headOf(line.text, TEXT_KEPT))}`).join('\n')}`
      }
      // Thirty whole lines could fill the context, so a long one shows its start.
      const short = (line) => {
        if (line.text === undefined) return ''
        const length = line.length ?? line.text.length
        return length <= TEXT_KEPT ? line.text : `${headOf(line.text, TEXT_KEPT)}… (cut; ${length} characters in all; read_group_chat with seq ${line.seq} reads it whole)`
      }
      const lines = room.log.filter(visible).slice(-ROOM_READ_MAX)
      return lines.length === 0 ? `"${room.name}" has no messages yet.` : `Latest in "${room.name}" (oldest first):\n${transcript(lines, short)}`
    },
  }))

  // A Bot that posts never answers its own post. @mentions choose the speakers; else
  // the admin answers alone in admin mode, or first of everyone. What a member posts
  // after its round moved on is answered by the member that asked for it; work the
  // user asked for is left for the user to read.
  // `ordered`: a plain message everyone answers in turn, admin first; any other call
  // starts its members at once.
  function openingCall(room, opener) {
    const everyone = room.members.map(rt.botOf).filter(Boolean)
    const members = everyone.filter(bot => bot.id !== opener.botId)
    const admin = members.find(bot => rt.isAdminOf(room, bot.id))
    const at = speakers => ({ speakers, ordered: false })
    if (opener.quiet) return at([])
    if (opener.kickoff || (opener.intakeId && admin)) return at(admin ? [admin] : [])
    if (opener.done) return at(members.filter(bot => bot.id === opener.askedBy))
    // A saved return address resumes the caller of existing work. The result's
    // prose and any @mentions cannot create another assignment.
    if (opener.late && opener.askedBy && opener.batch !== undefined) return at(members.filter(bot => bot.id === opener.askedBy))
    // A goal post — the user's draft ask, an idle goal check, a resume — is the admin's alone.
    if (opener.goal !== undefined) return at(admin ? [admin] : [])
    // Bot prose is a visible group result, never an implicit new assignment.
    // Explicit tools attach this server-side bit; users retain @mention routing.
    if (opener.botId !== undefined && opener.explicitDelegation !== true && opener.explicitDiscussion !== true) return at([])
    const { all, found: named } = mentionsOf(opener, everyone) ?? mentionsIn(opener.text, everyone, opener.references)
    const found = named.filter(bot => bot.id !== opener.botId)
    if (opener.progress) return at(found)
    if (opener.late) return at(found.length > 0 ? found : members.filter(bot => bot.id === opener.askedBy))
    if (opener.member) return at(found)
    if (found.length > 0 && !all) return at(found)
    if (!all && room.mode === 'admin' && scopeOf(opener) && rt.isAdminOf(room, opener.botId)) return at([])
    if (!all && room.mode === 'admin' && admin) return at([admin])
    const speakers = admin ? [admin, ...members.filter(bot => bot !== admin)] : members
    return { speakers, ordered: !all && speakers.length > 1 }
  }
  const openingSpeakers = (room, opener) => openingCall(room, opener).speakers

  // A Bot's post that lands while a round runs calls its members in that round at
  // once, as the relay it opens would. Returns whether it called anyone. A post that
  // wants the replies (`reportBack`) gets those of the members it called when the
  // round ends.
  function callPost(room, round, sender, text, extra) {
    if (extra.failed !== undefined && !extra.askedBy) return false
    if (extra.resumed || extra.stopped) return false
    const post = { ...extra, botId: sender.id, name: sender.name, text }
    const everyone = room.members.map(rt.botOf).filter(Boolean)
    const named = (mentionsOf(post, everyone) ?? mentionsIn(text, everyone)).found
    // A post that lands in a running round counts the same way: new work in it clears the
    // streak, a status post is one idle round, and what the pause holds back is parked so
    // it runs after the user writes instead of being dropped (#853).
    const idlePost = !extra.done && extra.progress !== true && extra.late !== true && isIdleRelayText(text, everyone, [])
    if (!idlePost) clearIdleStreak(room)
    const opened = openingCall(room, post)
    if (idlePost && room.idlePaused !== undefined && holdIdleCalls(room, round, sender, opened.speakers, { named, all: (mentionsOf(post, everyone) ?? mentionsIn(text, everyone)).all === true })) return true
    const { speakers, ordered } = opened
    if (speakers.length === 0) return false
    const by = speakers.filter(peer => named.includes(peer))
    const rest = speakers.filter(peer => !named.includes(peer))
    const wake = extra.batch === undefined ? undefined : wakeOf(extra.batch)
    const note = extra.done ? `${sender.name} finished the work you asked for` : undefined
    callIn(round, by, note ?? `${sender.name} mentioned you`, sender.id, { ordered })
    callIn(round, rest, wake === undefined ? note : finishedNote(wake.names), undefined, { ordered })
    if (wake !== undefined) giveResults(round, extra.askedBy, wake)
    if (rt.isAdminOf(room, sender.id)) for (const peer of speakers) rt.goalTaskWorking?.(room.id, peer.id)
    if (extra.reportBack) {
      (round.reports ??= []).push({ post: { botId: sender.id, name: sender.name, reportBack: true, ...scopeFields(scopeOf(extra)), ...(extra.fromPart ? { fromPart: extra.fromPart } : {}), ...(extra.sub ? { sub: extra.sub } : {}), ...(extra.fromRoomId ? { fromRoomId: extra.fromRoomId } : {}) }, ids: speakers.map(peer => peer.id), from: room.seq + 1 })
    }
    return true
  }

  // A Bot's message into the group's own Session, which relays it as a new round.
  // While a round runs, the post goes into the group's log and that round's replies at
  // once, and the members it calls start in that round, so it is not held back until
  // the round ends and never sits in the group Session's QueueDock (#663).
  async function postToRoom(room, sender, text, extra = {}, files = []) {
    if (scopeOf(extra)) {
      const event = extra.resumed || extra.stopped || extra.failed || extra.done
      const key = outgoingScope(extra, undefined, text, !event, rt.isAdminOf(room, sender.id))
      extra = { ...extra, ...scopeFields(key) }
      text = tagged(key, text)
    }
    const noticeOnly = extra.resumed === true || extra.stopped === true || (extra.failed !== undefined && !extra.askedBy)
    const running = [...rt.roomProgress.values()].find(round => round.roomId === room.id
      && (!taskRoom(room) || scopeOf(round) === scopeOf(extra))
      && (noticeOnly ? !round.starting : round.nudge !== undefined && !round.closed && !round.abort?.signal.aborted))
    if (running !== undefined) {
      if (extra.failed !== undefined) {
        // A failed model call is in the log already (noteFailure); the round names it.
        running.failed.push(sender.name)
      } else if (extra.resumed === true || extra.stopped === true || extra.done === true) {
        const kind = extra.done === true ? 'done' : extra.stopped === true ? 'stopped' : extra.again === true ? 'cut' : 'resumed'
        say(room, { who: sender.name, botId: sender.id, kind, text: '', ...(extra.changes === undefined ? {} : { changes: extra.changes }) })
      } else {
        const line = [text, ...files.map(fileLine)].filter(Boolean).join('\n')
        say(room, { ...scopeFields(scopeOf(extra)), who: sender.name, botId: sender.id, text: line, ...(files.length > 0 ? { files } : {}), ...(extra.claims === undefined ? {} : { claims: extra.claims }), ...(extra.changes === undefined ? {} : { changes: extra.changes }) })
        if (extra.batch !== undefined && line !== '') recordResult(extra.batch, sender.name, room.seq)
      }
      callPost(room, running, sender, text, extra)
      if (extra.batchEnd) closeBatch(extra.batch)
      await rt.save()
      return
    }
    const agent = await rt.resolveAgent(rt.sessionOfRoom(room))
    agent.followup(createUserMessage({
      content: [{ type: 'text', text: `[Group post from ${sender.name}]\n${text}` }, ...files.map(attachment => ({ type: 'file', attachment }))],
      source: { kind: SOURCE_KIND, form: 'relay', role: 'post', exchangeId: randomUUID(), senderName: sender.name, senderSessionId: sender.id, roomId: room.id, ...extra },
    }))
    await ctx.sessions.flush(agent.session)
  }
  rt.postToRoom = postToRoom

  // An intake's existing group_relay cell can display the manager's answer
  // immediately, including after the group round has ended.
  rt.replyToProjectIntake = async (room, sender, original, message) => {
    if (rt.readOnly() !== undefined) throw new Error('This host cannot write the group answer.')
    const book = bookOf(room.id)
    const records = rt.ledger.records(book)
    const published = records.findLast(row => row.replyToSeq === original.seq && row.botId)
    const anchor = records.findLast(row => row.event === 'anchor' && row.scopeKeys?.includes(original.intakeId))
    const scope = { intakeId: original.intakeId }
    if (published || (anchor && anchor.from <= original.seq)) {
      // say appends synchronously. A concurrent retry finds that very row.
      if (!published)
        say(room, { ...scope, who: sender.name, botId: sender.id, text: message, replyToSeq: original.seq })
      await rt.ledger.written(book)
      await rt.save({ required: true })
    } else {
      // The running group may have drained this input without opening a cell.
      const key = rt.requestIdentity({ caller: sender.id, context: 'project-first-reply:' + room.id,
        name: String(original.seq), payload: { intakeId: original.intakeId } })
      const outcome = await rt.admitRequest(key, () => postToRoom(room, sender, message, { ...scope, quiet: true }))
      if (!['sent', 'replay', 'expired'].includes(outcome.status)) throw new Error('First group answer delivery: ' + outcome.status)
    }
    return JSON.stringify({ replied: true })
  }

  // A member the round moved on from (it went on working, went quiet or waited for an
  // approval) posts what its turn ended with. The member that asked for it and anyone
  // it names answer. When multiple members were called in one batch, each result posts
  // as soon as it is ready, and the caller is woken once when the last member in the
  // batch finishes.
  async function lateRoomReply(sessionId, info, reply, { shown = false, toolCount = 0 } = {}) {
    const owner = rt.groupOwners.get(sessionId)
    const room = rt.roomOf(owner?.roomId ?? info.roomId)
    const member = rt.botOf(owner?.botId)
    if (room === undefined || member === undefined || !room.members.includes(member.id)) return
    const text = stripOwnName(member.name, reply)
    if (rt.state.questions[sessionId] !== undefined || rt.state.views[sessionId] !== undefined) {
      if (!isPass(text)) {
        await postToRoom(room, member, text, { progress: true, quiet: true })
          .catch(error => rt.warn('ds-bot: question lead-in from %s failed: %s', member.name, error))
      }
      return
    }
    // While a DSH subagent of this member is still running, the member's work is not
    // finished yet: post any non-empty text as a progress line and keep its batch open.
    if (rt.hasSubagents?.(sessionId) === true) {
      if (!isPass(text)) {
        const calls = callsIn(room, member, text)
        await postToRoom(room, member, text, { ...scopeFields(scopeOf(info)), progress: true, ...(!calls ? { quiet: true } : {}) })
          .catch(error => rt.warn('ds-bot: subagent progress from %s failed: %s', member.name, error))
      }
      return
    }
    const batch = batchOfTurn(room.id, member.id, info)
    const askedBy = info.role === 'room' ? info.askedBy : (info.askedBy ?? batch?.by)
    // The admin asked for this result: its goal task is reported at once, even
    // while the other members of the batch still work.
    if (askedBy === room.admin && (!isPass(text) || shown)) rt.goalTaskReported?.(room.id, member.id)
    // A result may mention another Bot, but its only return route is the saved batch.
    const named = []
    let waitingPeers = false
    let batchDoneBefore = false
    if (batch !== undefined) {
      if (named.length > 0) batch.answered = true
      if (!isPass(text) || shown) {
        batch.done.push(member.name)
        ;(batch.doneIds ??= []).push(member.id)
      }
      leaveBatch(room, batch, member.id, { keep: true })
      waitingPeers = batch.pending.length > 0
      batchDoneBefore = !waitingPeers && batch.done.length > 0 && !batch.answered
    }
    // The post names its batch: its line is a result of it, and the wake that closes the
    // batch carries the results.
    const inBatch = batch === undefined ? {} : { batch: batch.key, ...(waitingPeers ? {} : { batchEnd: true }) }
    const session = await rt.resolveAgent(sessionId).then(agent => agent?.session, () => undefined)
    const claims = isPass(text) ? undefined : claimsOf(session, text, toolCount > 0, named.length > 0)
    // What this turn changed in the member's folder, so the group can open the review from
    // the same row. Read before posting: the review needs the turn that just ended.
    const changes = await rt.turnChanges?.(sessionId)
    const moved = extra => (changes === undefined ? extra : { ...extra, changes })
    const post = (body, extra) => postToRoom(room, member, body, { ...scopeFields(scopeOf(info)), late: true, ...moved(extra), ...inBatch, ...(claims === undefined ? {} : { claims }) })
      .catch((error) => {
        if (batch !== undefined) closeBatch(batch.key)
        rt.warn('ds-bot: late group reply from %s failed: %s', member.name, error)
      })
    // A late turn that changed files still has a review to open. When it wrote text, that
    // text carries the change line; when it wrote none, its completion line does. This
    // line stays out of `inBatch`: the batching and closeBatch behaviour below is not
    // changed by it, and a late pass that changed nothing still posts nothing.
    const lateDone = (extra = {}) => postToRoom(room, member, '', { ...scopeFields(scopeOf(info)), late: true, done: true, ...moved(extra), ...(askedBy ? { askedBy } : {}) })
      .catch(error => rt.warn('ds-bot: late completion from %s failed: %s', member.name, error))
    if (waitingPeers && named.length === 0) {
      if (!isPass(text)) await post(text, { quiet: true })
      // `quiet` keeps the change line from waking the caller early: a done post without it
      // is routed straight to `askedBy`, and the batch end wakes it again.
      else if (changes !== undefined) await lateDone({ quiet: true })
      return
    }
    const done = isPass(text) && (shown || batchDoneBefore) && askedBy !== undefined
    if (isPass(text) && !done) {
      if (batch !== undefined) closeBatch(batch.key)
      if (changes !== undefined) await lateDone()
      return
    }
    await post(done ? '' : text, { ...(done ? { done: true } : {}), ...(askedBy ? { askedBy } : {}) })
  }
  rt.recordGroupSkip = (session, info) => {
    const room = rt.roomOf(info?.roomId), member = rt.botOf(rt.selfOf(session))
    if (room && member && room.members.includes(member.id)) say(room, { ...scopeFields(scopeOf(info)), botId: member.id, who: member.name, kind: 'skipped' })
  }
  rt.lateRoomReply = lateRoomReply

  const memberIn = (sessionId, info) => {
    const owner = rt.groupOwners.get(sessionId)
    const room = rt.roomOf(owner?.roomId ?? info?.roomId)
    const member = rt.botOf(owner?.botId)
    return room !== undefined && member !== undefined && room.members.includes(member.id) ? { room, member } : undefined
  }
  const callsIn = (room, member, text) => mentionsIn(text, room.members.map(rt.botOf).filter(Boolean)).found.some(bot => bot.id !== member.id)
  rt.callsRoomMember = (sessionId, info, raw) => {
    const { room, member } = memberIn(sessionId, info) ?? {}
    return room !== undefined && member !== undefined && callsIn(room, member, stripOwnName(member.name, raw ?? ''))
  }

  // What a member says while it works, into the group. While the member holds its place
  // in a round, it joins that round. Later, it joins whatever round runs in the group, or
  // posts on its own. Only the members it calls with @ answer it; the member that asked
  // for the work answers the result.
  async function postStep(sessionId, info, text, extra = {}) {
    const waiter = info?.role === 'room' ? rt.roomWaiters.get(info.exchangeId) : undefined
    // A normal in-round progress line cannot open more work, but an explicit tool
    // request must bypass that shortcut so postToRoom/callPost creates its separate
    // discussion or delegation call.
    if (waiter !== undefined && extra.explicitDelegation !== true && extra.explicitDiscussion !== true) return waiter.say(text)
    const { room, member } = memberIn(sessionId, info) ?? {}
    if (room === undefined) return
    ensureRoomLog(room)
    const calls = callsIn(room, member, text)
    const running = [...rt.roomProgress.values()].find(round => round.roomId === room.id)
    if (!calls && running !== undefined && scopeOf(running) === scopeOf(info)) {
      postInRound(room, member, text, undefined, undefined, undefined, info)
      return
    }
    const quiet = !calls
    await rt.save()
    await postToRoom(room, member, text, { ...scopeFields(scopeOf(info)), progress: true, ...(quiet ? { quiet: true } : {}), ...(extra.explicitDelegation ? { explicitDelegation: true } : {}), ...(extra.explicitDiscussion ? { explicitDiscussion: true } : {}) })
  }

  // Lines a member writes close together reach the group as one message, so a burst of
  // steps does not come out as a string of messages. Its first line on work it was asked
  // for and a line that calls a member go at once; lines still held when the turn ends
  // open its result. Per group Session.
  const held = new Map()
  ctx.effect(() => () => { for (const entry of held.values()) clearTimeout(entry.timer) }, 'ds-bot: group step lines')
  const flushSteps = (sessionId) => {
    const entry = held.get(sessionId)
    clearTimeout(entry.timer)
    entry.timer = undefined
    if (entry.lines.length === 0) return undefined
    entry.last = Date.now()
    return postStep(sessionId, entry.info, entry.lines.splice(0).join('\n\n'), entry.extra)
  }
  rt.roomStepText = async (sessionId, info, raw, first, extra = {}) => {
    const { room, member } = memberIn(sessionId, info) ?? {}
    if (room === undefined) return
    const text = stripOwnName(member.name, raw)
    if (isPass(text)) return
    const entry = held.get(sessionId) ?? { last: 0, lines: [] }
    held.set(sessionId, entry)
    entry.info = info
    entry.extra = extra
    entry.lines.push(text)
    if ((first && info?.role === 'room') || callsIn(room, member, text) || Date.now() - entry.last >= ROOM_STEP_GAP_MS) return flushSteps(sessionId)
    entry.timer ??= setTimeout(() => void flushSteps(sessionId)?.catch(error => rt.warn('ds-bot: step lines from %s not posted: %s', member.name, error)), entry.last + ROOM_STEP_GAP_MS - Date.now())
  }
  rt.takeRoomSteps = (sessionId) => {
    const entry = held.get(sessionId)
    if (entry === undefined) return ''
    clearTimeout(entry.timer)
    entry.timer = undefined
    entry.last = Date.now()
    return entry.lines.splice(0).join('\n\n')
  }
  rt.withRoomSteps = (lines, reply) => (lines === '' ? reply : isPass(reply) ? lines : `${lines}\n\n${reply}`)

  // The user stops a member's work in this group from the group's details, including
  // any running DSH subagents it spawned (#701). Messages still waiting for that
  // member here go with it.
  async function stopMemberWork(roomId, botId) {
    await rt.load()
    const room = rt.roomOf(roomId)
    const member = rt.botOf(botId)
    let cancelledWork = false
    for (const [id, work] of Object.entries(rt.state.works ?? {})) if (work.protocol && work.fromRoom === roomId && work.to === botId) { await rt.cancelDelegatedWork(id, 'Stopped by the user in this group.'); cancelledWork = true }
    const sessionId = rt.own(room?.sessions, botId)
    const turnRunning = sessionId !== undefined && rt.live.get(sessionId)?.turn !== undefined
    const subRunning = sessionId !== undefined && rt.hasSubagents?.(sessionId) === true
    if (room === undefined || member === undefined || sessionId === undefined || (!turnRunning && !subRunning)) return cancelledWork
    dropMemberFromBatch(room, botId)
    await rt.stopSubagents?.(sessionId)
    if (turnRunning) {
      const agent = await rt.resolveAgent(sessionId)
      agent.cancel({ kind: 'user' })
    }
    rt.goalTaskReset?.(roomId, botId, 'Stopped by the user')
    rt.blockTasks?.(roomId, botId, { cause: 'stopped' })
    await postToRoom(room, member, '', { quiet: true, stopped: true })
    return true
  }
  rt.stopMemberWork = stopMemberWork

  // The user stops everything at work in this group at once: the round the group's own
  // Session runs, which takes the member turns it started with it, then each member's
  // turn here. The round goes first, so it calls no one else meanwhile. Work the same
  // Bots do in their own chats or other groups goes on. What cannot be stopped does not
  // keep the rest going; the first failure is reported once the others are stopped.
  async function stopRoomWork(roomId) {
    await rt.load()
    const room = rt.roomOf(roomId)
    if (room === undefined) return false
    const failures = []
    const attempt = async (work) => {
      try {
        return await work()
      } catch (error) {
        rt.warn('ds-bot: stopping work in %s failed: %s', room.name, error)
        failures.push(error)
        return false
      }
    }
    const round = rt.roomActive(room.id)
    if (round) await attempt(async () => rt.stopRoomRound(room.id))
    let stopped = false
    for (const botId of room.members) stopped = (await attempt(() => stopMemberWork(room.id, botId))) || stopped
    if (failures.length > 0) throw failures[0]
    return round || stopped
  }
  rt.stopRoomWork = stopRoomWork
  async function resumeRoomPause(roomId) {
    await rt.load()
    const room = rt.roomOf(roomId)
    if (room === undefined || room.idlePaused === undefined) return false
    unpauseRoomIdle(room)
    const parked = (room.paused ?? []).map(entry => ({ ...entry, idle: false }))
    if (parked.length > 0) room.paused = parked
    else delete room.paused
    await rt.save().catch(() => {})
    const running = runningRound(room.id)
    if (running !== undefined && !running.starting && !running.closed) {
      releaseParked(room, running)
      running.nudge?.()
      return true
    }
    if (parked.length > 0) {
      const agent = await rt.resolveAgent(rt.sessionOfRoom(room))
      agent.followup(createUserMessage({
        content: [{ type: 'text', text: '[Group chat · user continued paused calls]' }],
        source: { kind: SOURCE_KIND, form: 'relay', role: 'post', exchangeId: randomUUID(), roomId: room.id, quiet: true, resumedPause: true },
      }))
      await ctx.sessions.flush(agent.session)
    }
    return true
  }
  rt.resumeRoomPause = resumeRoomPause

  Object.assign(rt, {
    workingInRoom: workingIn,
    roomBatchPending: roomId => Object.values(batches()).some(batch => batch.roomId === roomId && batch.pending.length > 0),
  })

  // The round said such a member posts when done; a failed model call is how it ended.
  // Nobody answers it unless other members of its batch already finished and waited on
  // the barrier for this member.
  async function lateRoomFailure(sessionId, info, failure) {
    const owner = rt.groupOwners.get(sessionId)
    const room = rt.roomOf(owner?.roomId ?? info.roomId)
    const member = rt.botOf(owner?.botId)
    if (room === undefined || member === undefined || !room.members.includes(member.id)) return
    // The failed turn answers one call; without that call, every batch of the member ends.
    const owed = info.askedBy !== undefined ? [batchOf(room.id, member.id, info.askedBy)].filter(Boolean) : batchesOf(room.id, member.id)
    for (const batch of owed) leaveBatch(room, batch, member.id, { keep: true })
    const woken = owed.find(batch => batch.pending.length === 0 && batch.done.length > 0 && !batch.answered)
    for (const batch of owed) if (batch !== woken) closeBatch(batch.key)
    const wakeCaller = woken?.by
    const { code, status, message } = failure
    rt.goalTaskReset?.(room.id, member.id, 'Could not finish: its model call failed')
    noteFailure(room, member, failure, info)
    await postToRoom(room, member, `Could not finish: its model call failed (${failureLine(failure)}).`, {
      ...scopeFields(scopeOf(info)), late: true,
      ...(wakeCaller ? { askedBy: wakeCaller, batch: woken.key, batchEnd: true } : { quiet: true }),
      failed: { code, ...(status ? { status } : {}), message },
    }).catch((error) => {
      if (woken !== undefined) closeBatch(woken.key)
      rt.warn('ds-bot: late group failure from %s failed: %s', member.name, error)
    })
  }
  rt.lateRoomFailure = lateRoomFailure

  // A group the user just made opens with its admin asking what the group is for.
  async function greetRoom(roomId) {
    const room = rt.roomOf(roomId)
    if (!room?.admin) return
    const agent = await rt.resolveAgent(rt.sessionOfRoom(room))
    agent.followup(createUserMessage({
      content: [{ type: 'text', text: '[Group chat created]' }],
      source: { kind: SOURCE_KIND, form: 'relay', role: 'kickoff', exchangeId: randomUUID(), senderName: 'You', roomId: room.id },
    }))
    await ctx.sessions.flush(agent.session)
  }
  rt.greetRoom = greetRoom

  async function reportRound(room, post, round) {
    const lines = round.rows.filter(row => row.kind === undefined).map(row => `${row.name}: ${row.text}`)
    const waiting = round.rows.filter(row => row.kind === 'approval').map(row => row.name)
    const working = round.rows.filter(row => row.kind === 'working').map(row => row.name)
    const text = [
      lines.length > 0 ? `Replies to your post (oldest first):\n${lines.join('\n')}` : 'Nobody replied to your post.',
      working.length > 0 ? `Still working on it: ${working.join(', ')}. Each posts its result in the group when done, not to you; read_group_chat shows it.` : '',
      waiting.length > 0 ? `Waiting for the user's approval: ${waiting.join(', ')}. What they say afterwards is posted in the group, not sent to you; read_group_chat shows it.` : '',
      round.passed.length > 0 ? `Stayed silent: ${round.passed.join(', ')}.` : '',
      round.failed.length > 0 ? `Could not answer because their model call failed: ${round.rows.filter(row => row.kind === 'failed').map(row => `${row.name} (${failureLine({ code: row.code, status: row.status, message: row.text })})`).join(', ')}.` : '',
    ].filter(Boolean).join('\n\n')
    // Replies the poster waited for go on with the work it posted for.
    const work = post.sub === undefined ? undefined : rt.closeWork(post.sub, `Group "${room.name}"`, text)
    // The wait may already have been given up: the replies still reach the poster,
    // marked as the late answer they are, and open no work.
    const late = work === undefined && post.sub !== undefined ? rt.abandonedWork?.(post.sub) : undefined
    const body = late === undefined ? text : LATE_ANSWER + text
    // The report goes back to the conversation the post was written from: its
    // Session in that group when the post came from one, else the own chat.
    const back = post.fromPart ?? rt.roomOf(post.fromRoomId)?.sessions?.[post.botId]
    await rt.deliver({ toId: post.botId, ...(back ? { sessionId: back } : {}), ...scopeFields(scopeOf(post)), role: 'report', roomId: room.id, text: body, ...(work ? { work, replyTo: post.sub } : {}) })
      .catch(error => rt.warn('ds-bot: group report to %s failed: %s', post.name, error))
  }

  // A group chat's own Session never consults the model: models drift from "only call
  // group_relay" (they message one member directly when the user names it), so the
  // relay step is synthesized here. Auxiliary calls such as titles, and DS Bot's own
  // calls for the room such as image readings, still reach the model.
  ctx.on('llm/stream', (options, next) => {
    if (options.sessionId === undefined || options.purpose !== undefined || rt.ownRequest(options)) return next()
    return (async function* relayOrPass() {
      await rt.load()
      const room = rt.roomOf(options.sessionId)
      if (room === undefined) {
        const key = scopeOf(rt.live.get(options.sessionId)?.info) ?? rt.taskSessionOf?.(options.sessionId)?.card.id
        if (key && Array.isArray(options.messages)) {
          const messages = await scopedModelInput(rt, options.sessionId, options.messages, rt.live.get(options.sessionId))
          if (!messages.some(message => message.role === 'user' && scopeOf(message.source) === key)) {
            throw new Error('The model input has no message for the active task.')
          }
          if (messages.length !== options.messages.length || messages.some((message, i) => message !== options.messages[i])) {
            yield* ctx.llm.stream({ ...options, messages })
            return
          }
        }
        yield* next()
        return
      }
      // Plugins append context as user-role messages (time, attachments), so only a
      // message from the user, a scheduled task, or a Bot's post after the last model or
      // tool step starts a relay.
      const opens = message => message.role === 'user'
        && (message.source?.kind === 'user' || message.source?.kind === 'schedule' || (message.source?.kind === SOURCE_KIND && (message.source.role === 'post' || message.source.role === 'kickoff' || message.source.role === 'goal')))
      const latest = [...options.messages].reverse()
        .find(message => message.role === 'assistant' || message.role === 'tool' || opens(message))
      if (latest?.role !== 'user') {
        yield { type: 'finish', reason: { kind: 'stop' } }
        return
      }
      const declared = new Set((options.tools ?? []).map(tool => tool.name))
      // Neither relay path is declared, so a synthesized call could only fail
      // unseen. The assemble scope keeps this unreachable; if it is reached the
      // step ends with a line the user can read instead.
      if (!declared.has('group_relay') && !declared.has('run_code')) {
        rt.warn('ds-bot: group %s cannot relay: group_relay is not available in its Session', room.name)
        const text = 'This group could not pass the message on: its relay tool is not available. Restart DS Bot; if it keeps happening, report it.'
        yield { type: 'block-start', index: 0, blockType: 'text' }
        yield { type: 'text-delta', index: 0, text }
        yield { type: 'block-end', index: 0, block: { type: 'text', text } }
        yield { type: 'finish', reason: { kind: 'stop' } }
        return
      }
      const id = `toolu_relay_${randomUUID().replace(/-/g, '')}`
      // Every round is new work, even though the tool needs no input. Its id keeps
      // DSH's repeat-call guard from treating consecutive relay turns as a loop.
      const roundId = `${Date.now()}-${randomUUID()}`
      // Only for a group made under the PTC preset, which can call nothing but run_code;
      // new group Sessions get the standard preset.
      const [name, args] = declared.has('run_code') && !declared.has('group_relay')
        ? ['run_code', JSON.stringify({ description: `Relay the group chat to its Bots (${roundId})`, code: `return await tools.group_relay({ roundId: ${JSON.stringify(roundId)} })`, timeoutMs: 600_000 })]
        : ['group_relay', JSON.stringify({ roundId })]
      yield { type: 'block-start', index: 0, blockType: 'tool-call' }
      yield { type: 'tool-call-delta', index: 0, id, name, argumentsDelta: args }
      yield { type: 'block-end', index: 0, block: { type: 'tool-call', id, name, arguments: args } }
      yield { type: 'finish', reason: { kind: 'tool-calls' } }
    })()
  })
}
