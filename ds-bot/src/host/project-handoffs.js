import { resolveLifecycleIssue } from './project-lifecycle.js'
import { formalResultNeedsCoordination } from './project-result-state.js'
import { createHash, randomUUID } from 'node:crypto'
import { assistantId, requiresTaskAssistant, projectNotice } from './project-assistant.js'
import { projectCardSummary, projectSources, projectImages, relatedTaskGuidance } from './project-tasks.js'
import { taskRoom } from './task-routing.js'
import { taskMessage } from '../shared/task-message.js'

const RETRY_MS = 30_000

function documentKey(card) {
  const values = [card.title, card.goal, card.acceptance]
  if (card.contextRefs !== undefined) values.push(card.contextRefs)
  return createHash('sha256').update(JSON.stringify(values)).digest('hex')
}

function sourceSequence(rt, room, card) {
  return Math.max(card.delegatedSeq ?? 0, card.managementHandoff?.sourceSeq ?? 0,
    projectSources(rt, room, card.intakes ?? [], card.id).at(-1)?.seq ?? 0)
}

function restore(record, previous) {
  for (const key of Object.keys(record)) delete record[key]
  Object.assign(record, previous)
}

export function handoffState(rt, room, card) {
  const assistant = assistantId(room)
  const handoff = card.managementHandoff
  if (projectCardSummary(card).status === 'done' || card.cancelledAt || card.reason)
    return { status: 'finished', retryable: false, reason: 'The task is finished or cancelled.' }
  if (card.plans?.length || card.rounds?.length)
    return { status: 'planned', retryable: false, reason: 'Continue the saved plan and execution rounds; do not create another handoff.' }
  if (card.clarification)
    return { status: 'clarify', retryable: false, reason: card.clarification }
  if (room.unresolvedTaskAssistant || (room.projectAssistantId && !assistant))
    return { status: 'invalid_assistant', retryable: false, reason: 'The appointed task assistant is not a valid non-admin member of this group.' }
  if (!assistant)
    return { status: 'no_assistant', retryable: false, reason: requiresTaskAssistant(room, card) ? 'Appoint a different group member as task assistant in group settings, then continue the original task.' : 'No task assistant is appointed. The group admin owns planning and dispatch.' }
  const current = handoff?.toId === assistant && handoff.documentKey === documentKey(card) && handoff.sourceSeq === sourceSequence(rt, room, card)
  if (current && handoff.status === 'delivered')
    return { status: 'delivered', retryable: false, reason: 'The requirement was delivered to the current assistant; wait for its plan.' }
  if ((!card.goal?.trim() && !(card.lifecycle && projectSources(rt, room, card.intakes ?? [], card.id).length)) || (!card.lifecycle && !card.acceptance?.trim())) {
    if (!projectSources(rt, room, card.intakes ?? [], card.id).length)
      return { status: 'missing_source', retryable: false, reason: 'Neither a complete requirement nor the original user request is available.' }
    return { status: 'needs_document', retryable: true, reason: 'Accepted work has no saved requirement or acceptance. Normalize the original card before retrying.' }
  }
  return { status: current ? handoff.status : 'not_sent', retryable: true,
    reason: current && handoff.error || 'The current requirement has not been delivered to the appointed assistant.' }
}

export function scanProjectHandoffs(rt, room) {
  return Object.values(room.projectCards ?? {}).map(card => ({ taskId: card.id, title: card.title,
    ...handoffState(rt, room, card), ...(card.managementHandoff && { lastAttemptAt: card.managementHandoff.at,
      attempts: card.managementHandoff.attempts, deliveredAt: card.managementHandoff.deliveredAt }) }))
    .filter(row => !['finished', 'planned'].includes(row.status))
}

async function wasDelivered(rt, sessionId, id) {
  const agent = await rt.resolveAgent(sessionId)
  if ([...(agent.inbox?.nextTurn ?? []), ...(agent.inbox?.nextStep ?? [])].some(message => message.source?.exchangeId === id)) return true
  for await (const event of rt.eventsBackwards(sessionId, AbortSignal.timeout(5000))) {
    if (event.type === 'user/message' && event.data?.source?.exchangeId === id) return true
  }
  return false
}

export function install(rt) {
  let timer, scheduledAt, stopped = false, running
  const inflight = new Map()
  const schedule = (delay = 5000) => {
    if (stopped) return
    const due = Date.now() + delay
    if (timer && scheduledAt <= due) return
    clearTimeout(timer)
    scheduledAt = due
    timer = setTimeout(() => {
      timer = undefined
      void recover().catch(error => rt.warn('ds-bot: project handoff scan failed: %s', error))
    }, delay)
    timer.unref?.()
  }
  const send = async (room, record, payload) => {
    if (inflight.has(record.id)) return inflight.get(record.id)
    const work = (async () => {
      if (rt.readOnly() !== undefined || stopped) throw new Error('This host cannot deliver project work.')
      const card = payload.taskId && room.projectCards?.[payload.taskId]
      if (record.sessionRouting === 'task_binding' && !card?.taskSessions?.[record.sessionBindingId]) throw new Error('The saved task session binding is missing; inspect the original handoff.')
      const sessionId = record.sessionRouting === 'task_binding'
        ? await rt.taskCoordinationSession(room, card, record.toId, { create: true, workId: record.id })
        : await rt.memberSession(room, record.toId)
      if (stopped) throw new Error('Project handoff recovery stopped.')
      const priorSessions = [...new Set([record.sessionId, sessionId, ...(room.segments?.[record.toId] ?? []).map(segment => typeof segment === 'string' ? segment : segment.sessionId)].filter(id => typeof id === 'string'))]
      let delivered = false
      if (record.attempts) for (const id of priorSessions) if (await wasDelivered(rt, id, record.id)) { delivered = true; break }
      if (delivered) {
        await rt.save({ required: true, mutate() {
          const previous = { ...record }
          Object.assign(record, { status: 'delivered', deliveredAt: Date.now() })
          delete record.error
          delete record.nextAttemptAt
          return () => restore(record, previous)
        } })
        return
      }
      await rt.save({ required: true, mutate() {
        const previous = { ...record }
        Object.assign(record, { sessionId, attempts: (record.attempts ?? 0) + 1, at: Date.now(), status: 'pending' })
        return () => restore(record, previous)
      } })
      try {
        if (payload.projectActorId && assistantId(room) !== record.toId) throw new Error('The appointed assistant changed before delivery. Scan the original card again.')
        if (!payload.projectActorId && room.admin !== record.toId) throw new Error('The group admin changed before recovery notification.')
        await rt.deliver({ ...payload, toId: record.toId, sessionId, roomId: room.id, exchangeId: record.id, recordExchange: false,
          validateDestination: () => !stopped && rt.roomOf(room.id) === room && room.members.includes(record.toId) &&
            (payload.projectActorId ? assistantId(room) === record.toId && room.projectCards[payload.taskId]?.managementHandoff === record &&
              documentKey(room.projectCards[payload.taskId]) === record.documentKey
              : room.admin === record.toId && room.projectHandoffScan === record) })
        await rt.save({ required: true, mutate() {
          const previous = { ...record }
          Object.assign(record, { status: 'delivered', deliveredAt: Date.now() })
          delete record.error
          delete record.nextAttemptAt
          return () => restore(record, previous)
        } })
      } catch (error) {
        await rt.save({ required: true, mutate() {
          const previous = { ...record }
          record.status = 'uncertain'
          record.error = rt.redactSecrets(error.message ?? String(error))
          record.nextAttemptAt = Date.now() + RETRY_MS
          return () => restore(record, previous)
        } })
        schedule(RETRY_MS)
        throw error
      }
    })()
    inflight.set(record.id, work)
    try { return await work } catch (error) {
      if (!stopped && rt.readOnly() === undefined && record.error !== rt.redactSecrets(error.message ?? String(error))) {
        await rt.save({ required: true, mutate() {
          const previous = { ...record }
          record.status = 'uncertain'
          record.error = rt.redactSecrets(error.message ?? String(error))
          record.nextAttemptAt = Date.now() + RETRY_MS
          return () => restore(record, previous)
        } })
      }
      schedule(RETRY_MS)
      throw error
    } finally { inflight.delete(record.id) }
  }
  const retry = async (room, card, { continuation = false } = {}) => {
    const state = handoffState(rt, room, card)
    const toId = assistantId(room)
    const sourceSeq = sourceSequence(rt, room, card)
    const key = documentKey(card)
    let record = card.managementHandoff
    if (record?.toId === toId && record.sourceSeq === sourceSeq && (record.documentKey === key || state.status === 'planned') && record.status === 'delivered')
      return { delegated: true, taskId: card.id, assistantId: toId, replay: true }
    if ((!state.retryable && !(continuation && state.status === 'planned')) || state.status === 'needs_document') throw new Error(state.reason)
    if (!toId) throw new Error('Appoint a task assistant in group settings, then continue this original card.')
    if (!record || record.toId !== toId || record.sourceSeq !== sourceSeq || record.documentKey !== key) {
      const next = { id: randomUUID(), toId, sourceSeq, documentKey: key, status: 'pending', attempts: 0, at: Date.now() }
      await rt.save({ required: true, mutate() {
        const previous = card.managementHandoff
        if (previous?.toId === toId && previous.sourceSeq === sourceSeq && previous.documentKey === key) { record = previous; return }
        card.managementHandoff = next
        const undoBinding = rt.reserveTaskCoordination?.(room, card, toId, next)
        record = next
        return () => { undoBinding?.(); if (previous) card.managementHandoff = previous; else delete card.managementHandoff }
      } })
    }
    const lines = projectSources(rt, room, card.intakes ?? [], card.id)
    const related = rt.taskRelatedContext?.(room, card) ?? []
    const owners = room.members.filter(id => id !== room.admin && id !== toId).map(rt.botOf).filter(Boolean)
      .map(({ id, name, role }) => ({ id, name, role }))
    const text = [
      'The group admin delegated this existing card to you as its appointed task assistant. Read and continue this taskId in your session for this group. Do not create a new card or require routine user confirmation. If a plan or execution exists, preserve it and coordinate its continuation rather than dispatching it again.',
      relatedTaskGuidance,
      ...(related.length ? ['Explicitly referenced related context (preserve these source identities): ' + JSON.stringify(related.map(({ seq, who, text }) => ({ roomId: room.id, seq, who, text })))] : []),
      'Requirement: ' + (card.goal ?? lines.map(line => taskMessage(line.text, room).body).join('\n\n')), 'Acceptance: ' + (card.acceptance ?? 'Not defined yet; the assistant must analyze v1 and publish v2 with acceptance criteria.'),
      'Eligible node owners: ' + JSON.stringify(owners),
      ...(card.lifecycle ? [
        'This is a v1 management handoff, not a developer assignment. In this group management session analyze the actual purpose using authorized knowledge and source evidence. Publish requirements v2, acceptance, the complete execution chain and Git workspace with project_task submit_requirements. Do not dispatch yourself to perform the management analysis.',
        'Choose required testing and integration according to the original request, project rules and available role plugins. Missing required testing is a blocker; a legally optional test may be not_applicable. Integration and overall completion are separate stages. All problems return to you for a saved concrete decision.',
        'The host reliably dispatches the published plan and advances successors. Do not send a second message_bot for the same assignment. Read the saved TODO owners, rounds and evidence, preserve completed work and coordinate recovery on this card.',
      ] : [
        'Save the complete plan, dispatch ready nodes, review evidence and coordinate blockers. Preserve existing work and respect the user’s authorization. Independent tasks may proceed concurrently. For feature work, keep the candidate on the feature branch and use a final independent read-only test; integration, installation and release require their own authorization.',
        'For every feature task the developer commits on the feature branch. Dispatch the final test with independentReview=true, writePaths=[] and a dependency on the approved developer candidate. Keep user acceptance separate from test methods. Reuse recorded checks and submit the read-only receipt with cleanupEvidence after cleanup. No separate report is required.',
        'After dispatch, use message_bot with taskId, card_round=dispatchRound, reply_to=user and request_id to the assigned owner. Distinguish delivery from its project_task start confirmation. Read the original writer and worktree evidence before recovery; do not restart existing work merely because its manager changed.',
      ]),
      ...lines.map(line => 'Group #' + line.seq + ': ' + taskMessage(line.text, room).body),
    ].join('\n\n')
    try {
      await send(room, record, { taskId: card.id, projectActorId: room.admin, handoffText: [card.goal ?? lines.map(line => taskMessage(line.text, room).body).join('\n\n'), card.acceptance].join('\n\n'), role: 'request', audience: 'user',
        text, images: projectImages(card, [...lines, ...related]), files: [...lines, ...related].flatMap(line => line.files ?? []) })
      return { delegated: true, taskId: card.id, assistantId: toId }
    } catch {
      return { delegated: false, taskId: card.id, ...handoffState(rt, room, card) }
    }
  }
  const recover = () => running ??= (async () => {
    await rt.load()
    if (stopped || rt.readOnly() !== undefined) return
    for (const room of Object.values(rt.state.rooms)) {
      if (stopped) return
      if (!taskRoom(room) || !room.admin || !room.members.includes(room.admin)) continue
      const coordinator = assistantId(room)
      if (coordinator) for (const card of Object.values(room.projectCards ?? {})) {
        if (!card.lifecycle || card.lifecycle.terminal) continue
        if (card.lifecycle.issues.some(issue => issue.kind === 'assistant_missing' && issue.state !== 'resolved')) await rt.save({ required: true, mutate() {
          if (rt.roomOf(room.id) !== room || assistantId(room) !== coordinator) return
          const current = room.projectCards?.[card.id]
          if (!current?.lifecycle) return
          const before = structuredClone(current.lifecycle)
          for (const issue of current.lifecycle.issues.filter(issue => issue.kind === 'assistant_missing' && issue.state !== 'resolved'))
            resolveLifecycleIssue(current, { issueId: issue.id, decision: 'The saved group appointment now provides a legal coordinator.', resolved: true,
              resolutionEvidence: 'Current group task assistant: ' + coordinator }, 'system')
          return () => { current.lifecycle = before }
        } })
        const pendingIssue = card.lifecycle.issues.some(issue => issue.state !== 'resolved' && issue.notification && !issue.notification.viaFormalResultId &&
          !issue.notification.deliveries?.[coordinator] && !(issue.notification.toId === coordinator && ['delivered', 'in_context'].includes(issue.notification.state)))
        const pendingResult = Object.values(card.lifecycle.formalResults ?? {}).some(result => !result.coordinationDeliveries?.[coordinator] &&
          formalResultNeedsCoordination(card, result, coordinator))
        if (pendingIssue || pendingResult) rt.queueProjectAdvance?.(room.id, card.id)
      }
      const rows = []
      for (const row of scanProjectHandoffs(rt, room)) {
        if (['delivered', 'clarify'].includes(row.status)) continue
        const pending = room.projectCards[row.taskId].managementHandoff
        if (pending?.status === 'pending' && inflight.has(pending.id)) { schedule(); continue }
        if (row.status === 'uncertain' && pending?.toId === assistantId(room)) {
          if (pending.attempts >= 3) continue
          if (pending.nextAttemptAt > Date.now()) { schedule(pending.nextAttemptAt - Date.now()); continue }
        }
        const card = room.projectCards[row.taskId]
        if (card.managementReception) {
          try {
            await projectNotice(rt, room, room.admin, { taskId: card.id },
              'admin-handoff:' + card.id + ':' + assistantId(room) + ':' + row.status + ':' + (card.managementHandoff?.attempts ?? 0),
              'Continue this original task in its administrator session. Read it and retry_handoff only if the saved handoff is retryable. Explain a missing assistant or other real blocker. Do not create another card.\n' + JSON.stringify(row))
          } catch (error) { rt.warn('ds-bot: task admin recovery notice failed: %s', error.message) }
          continue
        }
        rows.push(row)
      }
      if (!rows.length) continue
      const sessionId = room.sessions?.[room.admin]
      if (sessionId && rt.live.get(sessionId)?.turn !== undefined) { schedule(); continue }
      let record = room.projectHandoffScan
      if (sessionId && record?.toId === room.admin && record.status === 'delivered') {
        const agent = await rt.resolveAgent(sessionId)
        if (stopped) return
        if ([...(agent.inbox?.nextTurn ?? []), ...(agent.inbox?.nextStep ?? [])].some(message => message.source?.exchangeId === record.id)) { schedule(); continue }
      }
      const fingerprint = JSON.stringify([room.admin, assistantId(room), rows.map(row => {
        const card = room.projectCards[row.taskId]
        return [row.taskId, row.status, row.reason, card.title, card.goal, card.acceptance, card.managementHandoff?.attempts]
      })])
      if (record?.fingerprint === fingerprint && record.toId === room.admin) {
        if (record.status === 'delivered' || record.attempts >= 3) continue
        if (record.nextAttemptAt > Date.now()) { schedule(record.nextAttemptAt - Date.now()); continue }
      } else {
        if (stopped) return
        const next = { id: randomUUID(), toId: room.admin, fingerprint, status: 'pending', attempts: 0, at: Date.now() }
        await rt.save({ required: true, mutate() {
          const previous = room.projectHandoffScan
          room.projectHandoffScan = next
          return () => { if (previous) room.projectHandoffScan = previous; else delete room.projectHandoffScan }
        } })
        record = next
      }
      try {
        await send(room, record, { role: 'room', text: [
          'Accepted project cards still have no plan or execution. Scan unassigned cards with project_task scan and explain the actual unsent reason in the group. Process this batch in the same admin group session; keep each original taskId.',
          'Unassigned cards: ' + JSON.stringify(rows),
          assistantId(room)
            ? 'Read the original cards and their user sources. For each retryable card, normalize its title, requirement and acceptance when needed, then call project_task retry_handoff with that taskId and title, plan, acceptance. This retries the original card to the currently appointed assistant. A successful delivery is not an execution start. Do not ask for routine user confirmation or wait for an unrelated task.'
            : room.projectAssistantId || room.unresolvedTaskAssistant
              ? 'The task assistant binding is invalid. Explain the invalid membership or role; do not guess a replacement or retry dispatch with invalid permissions.'
              : requiresTaskAssistant(room) || Object.values(room.projectCards ?? {}).some(card => card.lifecycle)
                ? 'No task assistant is appointed. Ask the user to appoint a different member through group settings. Preserve v1 and the original task; do not analyze v2 or dispatch as the administrator.'
                : 'No assistant is appointed. Continue planning the original cards yourself; do not wait for an assistant. Preserve original sources and authorization.',
        ].join('\n\n') })
      } catch (error) { rt.warn('ds-bot: unassigned project notification failed: %s', error) }
    }
  })().finally(() => { running = undefined })
  Object.assign(rt, { retryProjectHandoff: retry, scanProjectHandoffs: room => scanProjectHandoffs(rt, room),
    recoverProjectHandoffs: recover, scheduleProjectHandoffScan: schedule })
  const off = rt.onSaved(schedule)
  rt.ctx.effect(() => {
    schedule()
    return () => { stopped = true; clearTimeout(timer); off(); return Promise.allSettled([running, ...inflight.values()]) }
  }, 'ds-bot: project handoff recovery')
}
