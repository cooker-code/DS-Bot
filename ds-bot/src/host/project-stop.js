import { stopLifecycle } from './project-lifecycle.js'

const cardFor = (rt, roomId, taskId) => rt.roomOf(roomId)?.projectCards?.[taskId]
const restore = (target, previous) => { for (const key of Object.keys(target)) delete target[key]; Object.assign(target, previous) }

function stopReason(value) {
  if (typeof value !== 'string' || !value.trim()) throw new Error('Supply a stop reason.')
  return value.trim()
}

function openTaskWorks(rt, room, taskId) {
  return Object.entries(rt.state.works ?? {})
    .filter(([, work]) => work?.protocol && work.taskId === taskId && work.fromRoom === room.id)
    .map(([id]) => id)
}

async function activeExecutionSessions(rt, room, taskId) {
  const card = cardFor(rt, room.id, taskId)
  // A result receipt or superseding a round closes its work contract, not the
  // Session that may still be executing its old input.  Only a saved execution
  // binding is eligible; never infer a session from the owner or a queued round.
  const bindings = new Map()
  const dedicated = new Set()
  for (const binding of Object.values(card?.taskSessions ?? {})) {
    for (const sessionId of [binding.sessionId, binding.transition?.toSessionId, ...(binding.parts ?? []).map(part => part.sessionId)].filter(Boolean)) {
      dedicated.add(sessionId)
      bindings.set(sessionId, new Set([binding.workId]))
    }
  }
  for (const round of card?.rounds ?? []) for (const sessionId of [round.executionSession, round.planNode?.session].filter(Boolean)) {
    const ids = bindings.get(sessionId) ?? new Set()
    if (round.dispatchId) ids.add(round.dispatchId)
    bindings.set(sessionId, ids)
  }
  const sharedRoomSessions = new Set(Object.values(room.sessions ?? {}))
  const active = []
  for (const [sessionId, dispatchIds] of bindings) {
    let agent = await rt.resolveAgent(sessionId).catch(() => undefined)
    const info = rt.live.get(sessionId)?.info
    const liveForOtherTask = info?.taskId && info.taskId !== taskId
    const liveForThisRound = info?.taskId === taskId && [info.dispatchId, info.exchangeId, info.parentExchangeId, info.work]
      .some(id => dispatchIds.has(id))
    // A shared group session may only be interrupted when its live source
    // proves this exact task round.  A dedicated execution part is safe unless
    // a live source explicitly shows it has moved to another task.
    if (agent && !liveForOtherTask && (!sharedRoomSessions.has(sessionId) || liveForThisRound)) {
      try {
        if (dedicated.has(sessionId)) for (const list of [agent.inbox?.nextStep, agent.inbox?.nextTurn]) {
          for (const message of [...(list ?? [])]) agent.inbox.remove(message.id)
        }
        agent.cancel({ kind: 'hook', reason: 'ds-bot/project-task-stopped' })
        await agent.whenIdle?.()
      } catch { /* Re-resolve below; an unavailable session remains unconfirmed. */ }
      agent = await rt.resolveAgent(sessionId).catch(() => undefined)
    }
    if (!agent || agent.status !== 'idle' || rt.live.get(sessionId)?.turn !== undefined) active.push(sessionId)
  }
  return active
}

// A27 is shared by project_task and the user channel.  Callers authorize the
// actor before entering here; this service owns only one task's durable stop
// facts and the corresponding protocol work/session verification.
export async function stopProjectTask(rt, room, { taskId, expectedRevision, reason }, actor) {
  if (!room?.id || typeof taskId !== 'string' || !taskId) throw new Error('Choose a task in its original project group.')
  if (rt.roomOf(room.id) !== room) throw new Error('Choose the current task room before stopping a task.')
  reason = stopReason(reason)
  let firstStop = false
  await rt.save({ required: true, mutate() {
    const current = cardFor(rt, room.id, taskId)
    if (rt.roomOf(room.id) !== room) throw new Error('The task room changed. Read the current card.')
    if (!current) throw new Error('No such task in this project group.')
    const previous = structuredClone(current)
    try {
      if (current.deletedAt || current.lifecycle?.terminal?.kind === 'deleted') throw new Error('A deleted task cannot be stopped or revived.')
      if (!current.lifecycle) {
        if (current.cancellation && current.cancellation.reason !== reason) throw new Error('This task has already ended with a different terminal decision.')
        if (!current.cancellation) {
          current.cancellation = { kind: 'stopped', reason, by: actor, at: Date.now() }
          firstStop = true
        }
        current.cancelledAt ??= current.cancellation.at
        if (current.managementHandoff) current.managementHandoff = { ...current.managementHandoff, status: 'cancelled' }
        current.stopVerification ??= { state: 'unconfirmed', requestedAt: Date.now() }
        return () => restore(current, previous)
      }
      const terminal = current.lifecycle.terminal
      if (terminal) {
        if (terminal.kind !== 'stopped' || terminal.reason !== reason) throw new Error('This task has already ended with a different terminal decision.')
      } else {
        if (!Number.isSafeInteger(expectedRevision) || expectedRevision !== current.lifecycle.revision)
          throw new Error('Read the current lifecycleRevision before stopping this task.')
        stopLifecycle(current, { expectedRevision, reason }, actor)
        firstStop = true
      }
      current.cancelledAt ??= current.lifecycle.terminal.at
      // Pending handoffs validate the saved record identity before delivery.
      // Keep its history, but retire the old in-flight identity on cancellation.
      if (current.managementHandoff) current.managementHandoff = { ...current.managementHandoff, status: 'cancelled' }
      current.lifecycle.stopVerification ??= { state: 'unconfirmed', requestedAt: Date.now() }
      for (const delivery of Object.values(current.lifecycle.deliveries ?? {})) if (delivery.state === 'pending') delivery.state = 'cancelled'
    } catch (error) {
      restore(current, previous)
      throw error
    }
    return () => restore(current, previous)
  } })

  // The terminal fact is already durable, so automatic dispatch cannot create
  // another work while cancellation awaits the real protocol shutdown.
  for (const id of openTaskWorks(rt, room, taskId)) {
    if (!rt.state.works?.[id]) continue
    try { await rt.cancelDelegatedWork(id, reason) }
    catch (error) {
      // A concurrent completion may close a work after the filtered snapshot.
      // It is not an error to avoid cancelling an already-closed work.
      if (rt.state.works?.[id]) throw error
    }
  }

  const active = await activeExecutionSessions(rt, room, taskId)
  await rt.save({ required: true, mutate() {
    const current = cardFor(rt, room.id, taskId)
    if (!current?.lifecycle?.terminal && !current?.cancellation) throw new Error('The task stop record is no longer available.')
    const holder = current.lifecycle ?? current
    const record = holder.stopVerification ??= { state: 'unconfirmed', requestedAt: Date.now() }
    const previous = structuredClone(record)
    Object.assign(record, { state: active.length ? 'unconfirmed' : 'verified', checkedAt: Date.now(), activeSessions: active })
    return () => restore(record, previous)
  } })
  await rt.taskLifecycleChanged?.(room.id, taskId)
  const card = cardFor(rt, room.id, taskId)
  return { taskId, stopped: true, idempotent: !firstStop, terminal: structuredClone(card.lifecycle?.terminal ?? card.cancellation),
    stopVerification: structuredClone((card.lifecycle ?? card).stopVerification), card: structuredClone(card) }
}

export function installProjectStop(rt) {
  rt.stopProjectTask = (room, args, actor) => stopProjectTask(rt, room, args, actor)
}
