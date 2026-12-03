import { randomUUID } from 'node:crypto'
import { assistantId } from './project-assistant.js'

export function* taskSessionEntries(state) {
  for (const room of Object.values(state.rooms ?? {})) for (const card of Object.values(room.projectCards ?? {})) {
    for (const binding of Object.values(card.taskSessions ?? {})) yield { room, card, binding }
  }
}

export function taskSessionOf(state, sessionId) {
  if (typeof sessionId !== 'string' || !sessionId) return undefined
  const matches = [...taskSessionEntries(state)].filter(({ binding }) => binding.sessionId === sessionId ||
    binding.parts?.some(part => part.sessionId === sessionId) || binding.transition?.toSessionId === sessionId)
  if (matches.length > 1) throw new Error('Conflicting task session ownership.')
  return matches[0]
}

const finished = card => card.cancelledAt || card.lifecycle?.terminal || card.lifecycle?.stages?.overall?.state === 'completed'
export const receptionReportPending = card => !card.cancelledAt && !card.lifecycle?.terminal &&
  card.lifecycle?.stages?.overall?.state === 'completed' && Object.values(card.lifecycle.notifications ?? {})
    .some(notice => notice.kind === 'completed' && !notice.reportedAt)
const fail = message => { throw Object.assign(new Error(message), { code: 'TASK_SESSION_UNAVAILABLE' }) }

export function reconcileTaskSessions(state) {
  const changed = []
  for (const { room, card, binding } of taskSessionEntries(state)) {
    if (binding.phase === 'closed') continue
    const round = binding.purpose === 'execution' && card.rounds?.find(item => item.dispatchId === binding.workId)
    if ((!finished(card) || (binding.purpose === 'reception' && receptionReportPending(card))) && room.members.includes(binding.botId) &&
      (binding.purpose !== 'reception' || room.admin === binding.botId) &&
      (binding.purpose !== 'coordination' || assistantId(room) === binding.botId) &&
      (!round || (!round.result && !round.failedAt && !round.planNode?.supersededBy))) continue
    changed.push([binding, binding.phase, binding.closedAt])
    binding.phase = 'closed'
    binding.closedAt = Date.now()
  }
  return () => { for (const [binding, phase, closedAt] of changed) { binding.phase = phase; if (closedAt === undefined) delete binding.closedAt; else binding.closedAt = closedAt } }
}

export function install(rt) {
  const creating = new Map()
  const locate = input => {
    const room = rt.roomOf(input.roomId), card = room?.projectCards?.[input.taskId]
    if (!room || !card || !room.members.includes(input.botId) || !rt.botOf(input.botId) || (finished(card) && !(input.purpose === 'reception' && receptionReportPending(card)))) fail('The task session work is no longer current.')
    if (!['reception', 'coordination', 'execution'].includes(input.purpose) || typeof input.workId !== 'string' || !input.workId) fail('A formal task work identity is required.')
    if (input.purpose === 'reception' && room.admin !== input.botId) fail('The task administrator is no longer current.')
    if (input.purpose === 'execution') {
      const round = card.rounds?.find(item => item.dispatchId === input.workId)
      if (!round || round.ownerId !== input.botId || round.result || round.failedAt || round.planNode?.supersededBy) fail('The formal execution assignment is no longer current.')
    }
    if (input.purpose === 'coordination' && assistantId(room) !== input.botId) fail('The task coordinator is no longer current.')
    return { room, card }
  }
  const claimedSession = sessionId => taskSessionOf(rt.state, sessionId) || rt.chatOwners?.has(sessionId) || rt.roomOwners?.has(sessionId) || rt.groupOwners?.has(sessionId) || rt.pastOwners?.has(sessionId)
  const ready = binding => {
    if (binding.phase !== 'ready' || !binding.sessionId || binding.transition) fail('The task session is closed, allocating or uncertain; inspect its original allocation.')
    return binding
  }
  const reserve = (input, { card } = locate(input)) => {
    const found = Object.values(card.taskSessions ?? {}).find(b => b.botId === input.botId && b.purpose === input.purpose && b.workId === input.workId)
    if (found) return found
    const binding = { id: randomUUID(), botId: input.botId, purpose: input.purpose, workId: input.workId,
      phase: 'allocating', parts: [], contextRefs: structuredClone(card.contextRefs ?? []), createdAt: Date.now() }
    card.taskSessions = { ...card.taskSessions, [binding.id]: binding }
    return binding
  }
  async function allocate(input) {
    if (rt.readOnly() !== undefined) fail('This host cannot allocate task sessions.')
    let { room, card } = locate(input)
    let round = input.purpose === 'execution' && card.rounds?.find(item => item.dispatchId === input.workId)
    const expected = round?.sessionBindingId
    let binding = Object.values(card.taskSessions ?? {}).find(b => b.botId === input.botId && b.purpose === input.purpose && b.workId === input.workId)
    if (expected && binding?.id !== expected) fail('The saved execution session binding is missing or mismatched; inspect the original dispatch.')
    if (binding?.phase === 'ready') return ready(binding)
    if (binding && (binding.phase !== 'allocating' || binding.allocationStartedAt)) fail('The task session allocation is unknown or closed; inspect the original operation.')
    await rt.save({ required: true, mutate() {
      ;({ room, card } = locate(input))
      round = input.purpose === 'execution' && card.rounds?.find(item => item.dispatchId === input.workId)
      binding = Object.values(card.taskSessions ?? {}).find(b => b.botId === input.botId && b.purpose === input.purpose && b.workId === input.workId)
      if (round?.sessionBindingId && binding?.id !== round.sessionBindingId) fail('The saved execution session binding is missing or mismatched.')
      const before = card.taskSessions
      binding = reserve(input, { room, card })
      const started = binding.allocationStartedAt, previousId = round?.sessionBindingId
      binding.allocationStartedAt = Date.now()
      if (round) round.sessionBindingId = binding.id
      return () => { binding.allocationStartedAt = started; card.taskSessions = before; if (round) { if (previousId === undefined) delete round.sessionBindingId; else round.sessionBindingId = previousId } }
    } })
    let freshId
    try {
      const original = await rt.memberSession(room, input.botId)
      const agent = await rt.resolveAgent(original)
      const round = card.rounds?.find(round => round.dispatchId === input.workId)
      ;({ freshId } = await rt.makeWorkPart(rt.botOf(input.botId), agent, room, { dir: round?.workspace?.workDir ?? round?.planNode?.workDir }))
      await rt.save({ required: true, mutate() {
        const current = locate(input)
        if (current.card !== card || card.taskSessions?.[binding.id] !== binding || binding.phase !== 'allocating' ||
          (input.purpose === 'execution' && current.card.rounds?.find(item => item.dispatchId === input.workId)?.sessionBindingId !== binding.id)) fail('The task session allocation is no longer current.')
        if (claimedSession(freshId)) fail('The new Session already belongs to an existing conversation.')
        const previous = { ...binding }
        binding.sessionId = freshId
        binding.phase = 'ready'
        return () => { for (const key of Object.keys(binding)) delete binding[key]; Object.assign(binding, previous) }
      } })
      rt.indexSessions()
      await rt.ensureCapabilities(freshId)
      return ready(binding)
    } catch (error) {
      if (freshId && binding.sessionId !== freshId && !claimedSession(freshId)) await rt.ctx.workspaceRegistry.archiveSession(freshId, { stopActivity: true }).catch(() => {})
      if (binding.phase === 'allocating') await rt.save({ required: true, mutate() {
        const previous = { ...binding }
        binding.phase = 'unknown'
        binding.error = 'Inspect the original task session allocation before retrying.'
        return () => { for (const key of Object.keys(binding)) delete binding[key]; Object.assign(binding, previous) }
      } }).catch(() => {})
      if (binding.phase === 'unknown' && card.lifecycle && !card.lifecycle.issues?.some(issue => issue.kind === 'allocation_unknown' && issue.evidence === binding.id && issue.state !== 'resolved')) {
        await rt.reportTaskIssue?.(room.id, card.id, { kind: 'allocation_unknown', reason: 'The task Session creation result cannot be verified.', evidence: binding.id, waitingFor: 'Inspect the original allocation with public Session evidence; do not redispatch or create another Session automatically.' }).catch(() => {})
      }
      throw error
    }
  }
  const taskSessionForWork = input => {
    const key = JSON.stringify([input.roomId, input.taskId, input.botId, input.purpose, input.workId])
    if (creating.has(key)) return creating.get(key)
    const run = allocate(input).finally(() => creating.delete(key))
    creating.set(key, run)
    return run
  }
  const current = (room, card, botId, purpose = 'coordination') => {
    const matches = Object.values(card?.taskSessions ?? {}).filter(binding => binding.purpose === purpose && binding.botId === botId && binding.phase !== 'closed')
    if (matches.length > 1) fail('Conflicting current management appointments; inspect their original bindings.')
    return matches[0]
  }
  Object.assign(rt, {
    taskSessionForWork,
    taskSessionOf: sessionId => taskSessionOf(rt.state, sessionId),
    taskManagerSession(sessionId, room, taskId, botId) {
      const entry = taskSessionOf(rt.state, sessionId)
      return entry ? entry.room.id === room.id && entry.card.id === taskId && entry.binding.botId === botId &&
        entry.binding.purpose === 'coordination' && entry.binding.phase === 'ready' && entry.binding.sessionId === sessionId && assistantId(room) === botId
        : room.sessions?.[botId] === sessionId && !Object.values(room.projectCards?.[taskId]?.taskSessions ?? {}).some(binding => binding.purpose === 'coordination' && binding.botId === botId) && !(room.projectCards?.[taskId]?.managementHandoff?.toId === botId && room.projectCards?.[taskId]?.managementHandoff?.sessionRouting === 'task_binding')
    },
    reserveTaskSession: reserve,
    taskReceptionAllows(sessionId, room, card, botId) {
      if (room.admin !== botId || !room.members.includes(botId)) return false
      const entry = taskSessionOf(rt.state, sessionId)
      if (entry) return entry.room === room && entry.card === card && entry.binding.botId === botId &&
        entry.binding.purpose === 'reception' && entry.binding.phase === 'ready' && entry.binding.sessionId === sessionId && !entry.binding.transition &&
        card.managementReception?.adminId === botId && card.managementReception.sessionBindingId === entry.binding.id
      return room.sessions?.[botId] === sessionId && !card?.managementReception
    },
    reserveTaskReception(room, card, original) {
      const old = card.managementReception
      if (old?.adminId === room.admin) return old
      const history = old ? [...old.history ?? [], { ...old, history: undefined }] : undefined
      const record = { id: randomUUID(), adminId: room.admin, sourceIntakeId: original.intakeId, sourceSeq: original.seq,
        exchangeId: randomUUID(), sessionRouting: 'task_binding', status: 'pending', attempts: [], ...(history && { history }) }
      const binding = reserve({ roomId: room.id, taskId: card.id, botId: room.admin, purpose: 'reception', workId: record.id })
      record.sessionBindingId = binding.id
      card.managementReception = record
      return record
    },
    async taskReceptionSession(room, card, botId) {
      if (!card?.managementReception || botId !== room.admin) return undefined
      let record = card.managementReception
      if (record.adminId !== botId) await rt.save({ required: true, mutate() {
        const before = structuredClone(card)
        record = rt.reserveTaskReception(room, card, { intakeId: record.sourceIntakeId, seq: record.sourceSeq })
        return () => { for (const key of Object.keys(card)) delete card[key]; Object.assign(card, before) }
      } })
      locate({ roomId: room.id, taskId: card.id, botId, purpose: 'reception', workId: record.id })
      const binding = card.taskSessions?.[record.sessionBindingId]
      if (!binding || binding.purpose !== 'reception' || binding.botId !== botId || binding.workId !== record.id ||
          binding !== current(room, card, botId, 'reception')) fail('The saved administrator session binding is missing or mismatched.')
      return (await taskSessionForWork({ roomId: room.id, taskId: card.id, botId, purpose: 'reception', workId: record.id })).sessionId
    },
    reserveTaskCoordination(room, card, botId, record) {
      const previous = card.taskSessions
      const binding = current(room, card, botId) ?? reserve({ roomId: room.id, taskId: card.id, botId, purpose: 'coordination', workId: record.id })
      const previousRefs = binding.contextRefs
      binding.contextRefs = structuredClone(card.contextRefs ?? [])
      record.sessionRouting = 'task_binding'
      record.sessionBindingId = binding.id
      return () => { binding.contextRefs = previousRefs; if (previous === undefined) delete card.taskSessions; else card.taskSessions = previous }
    },
    resolveTaskContextSources(room, seqs) {
      if (seqs === undefined) return undefined
      if (!Array.isArray(seqs) || seqs.some(seq => !Number.isSafeInteger(seq) || seq < 1)) fail('Use original public group message sequence numbers for related task context.')
      return [...new Set(seqs)].map(seq => {
        const line = rt.ledger.record('group-' + room.id, seq)
        if (!line || typeof line.text !== 'string' || line.kind) fail('The referenced public group context is unavailable.')
        return { roomId: room.id, seq, ...(line.taskId ? { sourceTaskId: line.taskId } : {}), ...(line.intakeId ? { sourceIntakeId: line.intakeId } : {}) }
      })
    },
    taskRelatedContext(room, card) {
      return (card?.contextRefs ?? []).filter(ref => ref.roomId === room.id)
        .map(ref => rt.ledger.record('group-' + room.id, ref.seq)).filter(Boolean)
    },
    taskCoordinationSession: async (room, card, botId, { create = false, workId } = {}) => {
      if (botId !== assistantId(room)) return undefined
      const handoff = card?.managementHandoff
      let binding = current(room, card, botId)
      if (handoff?.toId === botId && handoff.sessionRouting === 'task_binding') {
        const exact = card.taskSessions?.[handoff.sessionBindingId]
        if (!exact || exact.purpose !== 'coordination' || exact.botId !== botId || exact.phase === 'closed' || exact !== binding) {
          fail('The saved coordination session binding is missing or mismatched; inspect the original appointment.')
        }
        binding = exact
      }
      // A replacement is a new appointment, including returning to a previous Bot.
      // Unchanged legacy appointments continue through their original group route.
      const scoped = create || handoff?.sessionRouting === 'task_binding' || (handoff?.toId && handoff.toId !== botId) || Object.values(card?.taskSessions ?? {}).some(item => item.purpose === 'coordination')
      if (!binding && !scoped) return undefined
      if (!binding) await rt.save({ required: true, mutate() {
        locate({ roomId: room.id, taskId: card.id, botId, purpose: 'coordination', workId: workId ?? 'appointment' })
        binding = current(room, card, botId)
        if (binding) return () => {}
        const previous = card.taskSessions
        binding = reserve({ roomId: room.id, taskId: card.id, botId, purpose: 'coordination', workId: workId ?? randomUUID() })
        return () => { if (previous === undefined) delete card.taskSessions; else card.taskSessions = previous }
      } })
      return (await taskSessionForWork({ roomId: room.id, taskId: card.id, botId, purpose: 'coordination', workId: binding.workId })).sessionId
    },
    taskSessionDestination(sessionId, taskId, botId) {
      let entry = taskSessionOf(rt.state, sessionId)
      if (!entry) {
        const owner = rt.groupOwners.get(sessionId), room = rt.roomOf(owner?.roomId), card = room?.projectCards?.[taskId]
        const binding = card && room.sessions?.[botId] === sessionId ?
          botId === room.admin && card.managementReception ? card.taskSessions?.[card.managementReception.sessionBindingId]
            : assistantId(room) === botId ? current(room, card, botId) : undefined : undefined
        if (!binding) return undefined
        entry = { room, card, binding }
      }
      if (entry.card.id !== taskId || entry.binding.botId !== botId) fail('The message belongs to a different task session.')
      locate({ roomId: entry.room.id, taskId, botId, purpose: entry.binding.purpose, workId: entry.binding.workId })
      return ready(entry.binding).sessionId
    },
    async beginTaskSessionSwitch(sessionId, job) {
      const entry = taskSessionOf(rt.state, sessionId)
      if (!entry) return
      const { binding } = entry
      if (binding.transition) {
        if ((job.operationId && binding.transition.operationId !== job.operationId) || binding.transition.fromSessionId !== sessionId) fail('A different task session switch is pending.')
        if (!binding.transition.toSessionId) fail('The original task session switch creation is uncertain; inspect it before retrying.')
        job.operationId = binding.transition.operationId
        return binding.transition
      }
      if (ready(binding).sessionId !== sessionId) fail('The task session has already moved.')
      const transition = { operationId: job.operationId ?? randomUUID(), fromSessionId: sessionId, state: 'allocating',
        versions: rt.taskContextVersion?.(sessionId), pendingInputIds: job.carry.map(message => message.source?.originalInputId ?? message.id) }
      job.operationId = transition.operationId
      await rt.save({ required: true, mutate() {
        if (binding.sessionId !== sessionId || binding.transition || binding.phase !== 'ready') fail('The task session changed before switching.')
        binding.transition = transition
        const marker = rt.state.switching?.[sessionId], previousOperation = marker?.operationId
        if (marker) marker.operationId = transition.operationId
        return () => { delete binding.transition; if (marker) { if (previousOperation === undefined) delete marker.operationId; else marker.operationId = previousOperation } }
      } })
      return transition
    },
    async prepareTaskSessionSuccessor(sessionId, successor, handoff, segment) {
      const { binding } = taskSessionOf(rt.state, sessionId) ?? {}
      if (!binding?.transition || binding.transition.fromSessionId !== sessionId) fail('The original task session switch is unavailable.')
      await rt.save({ required: true, mutate() {
        if (binding.phase !== 'ready' || binding.sessionId !== sessionId || binding.transition.toSessionId) fail('The task session switch result is uncertain.')
        if (claimedSession(successor)) fail('The prepared Session already belongs to an existing conversation.')
        const previous = { ...binding.transition }
        Object.assign(binding.transition, { toSessionId: successor, state: 'prepared', ...(handoff && { handoff }), ...(segment && { segment }) })
        return () => { binding.transition = previous }
      } })
    },
    async commitTaskSessionSwitch(sessionId, successor, segment) {
      const entry = taskSessionOf(rt.state, sessionId)
      if (!entry) fail('The original task session is unavailable.')
      const { binding, card, room } = entry, transition = binding.transition
      await rt.save({ required: true, mutate() {
        locate({ roomId: room.id, taskId: card.id, botId: binding.botId, purpose: binding.purpose, workId: binding.workId })
        if (binding.phase !== 'ready' || binding.sessionId !== sessionId || transition?.toSessionId !== successor ||
          transition.versions !== rt.taskContextVersion?.(sessionId)) fail('The task changed while its successor was being prepared.')
        const before = { ...binding }, changed = []
        const update = (object, field) => { if (object?.[field] === sessionId) { changed.push([object, field]); object[field] = successor } }
        binding.parts = [...binding.parts, segment]
        binding.sessionId = successor
        for (const round of card.rounds ?? []) { update(round, 'executionSession'); update(round.planNode, 'session') }
        update(card.managementHandoff, 'sessionId')
        for (const work of Object.values(rt.state.works ?? {})) if (work.taskId === card.id && work.fromRoom === room.id) {
          update(work, 'toSession'); update(work, 'callerSession'); update(work, 'fromPart')
        }
        return () => { Object.assign(binding, before); for (const [object, field] of changed) object[field] = sessionId }
      } })
      rt.indexSessions()
    },
    async finishTaskSessionSwitch(sessionId) {
      const entry = taskSessionOf(rt.state, sessionId)
      if (!entry?.binding.transition || entry.binding.sessionId !== sessionId) return
      await rt.save({ required: true, mutate() {
        const previous = entry.binding.transition
        delete entry.binding.transition
        return () => { entry.binding.transition = previous }
      } })
      rt.indexSessions()
    },
    taskSessionProjection: card => Object.values(card.taskSessions ?? {}).map(binding => ({
      bindingId: binding.id, purpose: binding.purpose, workId: binding.workId, botId: binding.botId,
      phase: binding.phase, sessionId: binding.sessionId, parts: binding.parts, ...(binding.error && { error: binding.error }), ...(binding.contextFailure && { contextFailure: binding.contextFailure }),
    })),
  })
}
