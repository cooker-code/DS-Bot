import { projectImages, projectSources } from './project-tasks.js'
import { taskMessage } from '../shared/task-message.js'

// A saved acceptance owns its administrator transfer. Session creation and
// delivery happen after the required save, and recover using the same identities.
export function install(rt) {
  const sending = new Map()
  let stopped = false, timer, scheduledAt, recovering
  const valid = (room, card, record) => !stopped && rt.readOnly() === undefined && rt.roomOf(room.id) === room &&
    room.projectCards?.[card.id] === card && card.managementReception === record && room.admin === record.adminId &&
    room.members.includes(record.adminId) && !card.cancelledAt && !card.lifecycle?.terminal
  const schedule = (delay = 3000) => {
    if (stopped) return
    const due = Date.now() + delay
    if (timer && scheduledAt <= due) return
    clearTimeout(timer)
    scheduledAt = due
    timer = setTimeout(() => { timer = undefined; void recover().catch(error => rt.warn('ds-bot: admin reception recovery failed: %s', error)) }, delay)
    timer.unref?.()
  }
  async function send(room, card) {
    if (!card?.managementReception) return
    const key = room.id + ':' + card.id
    if (sending.has(key)) return sending.get(key)
    const run = (async () => {
      let record = card.managementReception, sessionId
      try { sessionId = await rt.taskReceptionSession(room, card, room.admin); record = card.managementReception }
      catch (error) {
        record = card.managementReception
        if (valid(room, card, record)) await rt.save({ required: true, mutate() {
          const before = { ...record }
          record.status = 'unknown'
          record.error = rt.redactSecrets(error.message ?? String(error))
          return () => { for (const key of Object.keys(record)) delete record[key]; Object.assign(record, before) }
        } })
        throw error
      }
      if (!valid(room, card, record)) throw new Error('The administrator assignment changed before transfer.')
      if (record.status === 'delivered') return { taskId: card.id, sessionId, transferred: true }
      const lines = projectSources(rt, room, card.intakes, card.id)
      await rt.save({ required: true, mutate() {
        if (!valid(room, card, record)) throw new Error('The administrator assignment changed before transfer.')
        const before = structuredClone(record)
        record.status = 'delivering'
        record.sessionId = sessionId
        record.attempts.push({ at: Date.now(), sessionId })
        return () => { for (const key of Object.keys(record)) delete record[key]; Object.assign(record, before) }
      } })
      try {
        await rt.deliver({ toId: record.adminId, sessionId, roomId: room.id, taskId: card.id, intakeSeq: record.sourceSeq,
          exchangeId: record.exchangeId, role: 'request', audience: 'user', recordExchange: false, deduplicate: true,
          validateDestination: () => valid(room, card, record),
          text: [
            'This task was accepted at the group intake. You are now in its dedicated administrator session. Do not create another card or perform the coordinator analysis.',
            'Read this task if necessary. Call project_task delegate with this taskId to hand its original requirement v1 to the appointed assistant. If it was already handed over, continue the saved handoff; do not duplicate it. Use project_task report for user-facing status and results.',
            'Same-task questions and supplements continue here. A question about why work was not accepted is an inquiry about the original source, not a new deliverable.',
            'Task: ' + card.id + '\nOriginal requirement:\n' + lines.map(line => taskMessage(line.text, room).body).join('\n\n'),
            ...(card.contextRefs?.length ? ['Explicit related public context:\n' + JSON.stringify(rt.taskRelatedContext(room, card))] : []),
          ].join('\n\n'), images: projectImages(card, lines), files: lines.flatMap(line => line.files ?? []),
        })
        await rt.save({ required: true, mutate() {
          if (!valid(room, card, record)) throw new Error('The administrator assignment changed after transfer.')
          const before = structuredClone(record)
          record.status = 'delivered'
          record.deliveredAt = Date.now()
          delete record.error
          delete record.nextAttemptAt
          return () => { for (const key of Object.keys(record)) delete record[key]; Object.assign(record, before) }
        } })
        return { taskId: card.id, sessionId, transferred: true }
      } catch (error) {
        if (valid(room, card, record)) await rt.save({ required: true, mutate() {
          const before = structuredClone(record)
          record.status = 'unknown'
          record.error = rt.redactSecrets(error.message ?? String(error))
          record.nextAttemptAt = Date.now() + 30_000
          return () => { for (const key of Object.keys(record)) delete record[key]; Object.assign(record, before) }
        } })
        schedule(30_000)
        throw error
      }
    })()
    sending.set(key, run)
    try { return await run } finally { sending.delete(key) }
  }
  const recover = () => recovering ??= (async () => {
    await rt.load()
    if (stopped || rt.readOnly() !== undefined) return
    for (const room of Object.values(rt.state.rooms)) for (const card of Object.values(room.projectCards ?? {})) {
      const record = card.managementReception
      if (!record || card.cancelledAt || card.lifecycle?.terminal || card.lifecycle?.stages?.overall?.state === 'completed') continue
      if (record.adminId === room.admin && record.status === 'delivered') continue
      if (!room.members.includes(room.admin)) continue
      if (record.adminId === room.admin && ((record.attempts?.length ?? 0) >= 3 ||
          card.taskSessions?.[record.sessionBindingId]?.phase === 'unknown')) continue
      if (record.nextAttemptAt > Date.now()) { schedule(record.nextAttemptAt - Date.now()); continue }
      try { await send(room, card) } catch (error) { rt.warn('ds-bot: admin task transfer needs recovery: %s', error.message) }
    }
  })().finally(() => { recovering = undefined })
  Object.assign(rt, { transferTaskReception: send, recoverTaskReceptions: recover })
  const off = rt.onSaved(schedule)
  rt.ctx.effect(() => {
    schedule()
    return () => { stopped = true; clearTimeout(timer); off(); return Promise.allSettled([recovering, ...sending.values()]) }
  }, 'ds-bot: recover administrator task transfers')
}
