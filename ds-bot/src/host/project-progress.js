import { currentFormalProjectResultId } from './project-result-state.js'
import { installModelFailureRecovery } from './project-model-retry.js'
import { stageTaskRoleIssues } from './task-role-issues.js'
import { randomUUID } from 'node:crypto'
import { assistantId, stageMissingTaskAssistant } from './project-assistant.js'
import { advancePlanLifecycle } from './project-plan.js'
import { checkProjectStart, currentBinding } from './project-recovery.js'
import { beginValidation } from './project-validation.js'
import { codeDelivery } from './project-status.js'
import { reviewBaseline } from './project-branches.js'
import { SOURCE_KIND } from './constants.js'
import { P08_MISSING_FORMAL_RESULT, DEVELOPMENT_SELF_TEST_POLICY } from './task-role-prompts.js'

export { currentFormalProjectResultId }

const clone = value => structuredClone(value)
export const lifecycleDeliveryId = ({ taskId, round, dispatchId }) => `lifecycle:${taskId}:round:${round}:${dispatchId}`

export function registerLifecycleDispatch(card, input, now = Date.now()) {
  const lifecycle = card?.lifecycle, round = card?.rounds?.[input.round - 1]
  if (lifecycle?.schemaVersion !== 1 || !round || round.ownerId !== input.ownerId || !round.dispatchId) return
  round.sessionRouting ??= 'task_binding'
  if (round.planNode) beginValidation(card, round)
  const id = lifecycleDeliveryId({ taskId: input.taskId ?? card.id, round: input.round, dispatchId: round.dispatchId })
  return (lifecycle.deliveries ??= {})[id] ??= { id, kind: 'execution', roomId: input.roomId, taskId: input.taskId ?? card.id,
    version: input.version, node: input.node, round: input.round, dispatchId: round.dispatchId, ownerId: input.ownerId,
    managerSession: input.managerSession, state: 'pending', createdAt: now }
}

export function activeLifecycleDelivery(card, delivery) {
  if (!card?.lifecycle || card.lifecycle.schemaVersion !== 1 || card.lifecycle.terminal || card.completedWithTaskId) return false
  const round = card.rounds?.[delivery.round - 1], binding = round?.planNode
  if (delivery.kind === 'continuation' && !(binding?.continuations?.at(-1)?.id === delivery.id &&
      round.startedAt && round.sessionBindingId && card.taskSessions?.[round.sessionBindingId]?.phase === 'ready')) return false
  if (delivery.kind === 'p08') return delivery.taskId === card.id && delivery.dispatchId === round?.dispatchId &&
    (!binding?.continuations?.length || delivery.continuationId === binding.continuations.at(-1)?.id) &&
    Boolean(currentBinding(card, round) && missingFormalResult(round))
  return delivery.taskId === card.id && delivery.dispatchId === round?.dispatchId && delivery.ownerId === round?.ownerId &&
    Boolean(currentBinding(card, round) && !binding.supersededBy && !binding.block && !round.result)
}

export function missingFormalResult(round) {
  const binding = round?.planNode
  return Boolean(binding && !binding.supersededBy && !binding.block && !round.result && !round.failedAt)
}

function claimedExecutionSession(card, round) {
  const binding = round?.sessionBindingId && card?.taskSessions?.[round.sessionBindingId]
  const claims = [round?.executionSession, round?.planNode?.session, binding?.sessionId].filter(Boolean)
  return claims.length ? claims : undefined
}

function sessionOwnsExecution(card, round, sessionId) {
  const claims = claimedExecutionSession(card, round)
  return !claims || claims.every(id => id === sessionId)
}

export function recordFormalTurnEnd(card, round, now = Date.now()) {
  if (card?.lifecycle?.schemaVersion !== 1 || !missingFormalResult(round)) return { action: 'none' }
  const binding = round.planNode
  const continuationId = binding.continuations?.at(-1)?.id
  if (!binding.p08 || binding.p08.continuationId !== continuationId) {
    binding.p08 = { promptedAt: now, ...(continuationId ? { continuationId } : {}) }
    return { action: 'prompt', prompt: P08_MISSING_FORMAL_RESULT }
  }
  if (!binding.p08.escalatedAt) {
    binding.p08.escalatedAt = now
    return { action: 'issue', reason: 'The formal execution turn ended again after the one allowed submit-or-block reminder, without a saved result.' }
  }
  return { action: 'none' }
}

// A recovered execution resumes in the original execution Session, but it must
// not reuse the already-settled root-work return as evidence for its next
// conclusion.  The recovery records a durable continuation delivery id; make
// that id part of the formal-result identity so each resumed conclusion has an
// independently auditable coordinator delivery.
export function currentFormalProjectResultId(round) {
  if (!round?.dispatchId) return
  const continuation = round.planNode?.continuations?.at(-1)
  return continuation?.id ? `formal-result:${round.dispatchId}:continuation:${continuation.id}` : `formal-result:${round.dispatchId}`
}

export function stageFormalProjectResult(card, round, text, now = Date.now()) {
  const lifecycle = card?.lifecycle
  if (lifecycle?.schemaVersion !== 1 || !round?.dispatchId) return
  const id = currentFormalProjectResultId(round)
  const results = lifecycle.formalResults ??= {}
  const existing = results[id]
  if (existing) {
    if (existing.text !== String(text ?? round.result ?? '')) throw new Error('This formal dispatch already has a different saved outcome.')
    return existing
  }
  const continuation = round.planNode?.continuations?.at(-1)
  return results[id] = { id, coordinationVersion: 1, dispatchId: round.dispatchId, text: String(text ?? round.result ?? ''), state: 'pending', createdAt: now,
    ...(continuation?.id ? { continuationDeliveryId: continuation.id, continuationOf: `formal-result:${round.dispatchId}` } : {}) }
}

export function install(rt) {
  const queued = new Map(), flushing = new Set()
  let stopped = false
  const keyOf = (roomId, taskId) => `${roomId}:${taskId}`
  const locate = (roomId, taskId) => { const room = rt.roomOf(roomId), card = room?.projectCards?.[taskId]; return card ? { room, card } : undefined }
  const updateDelivery = async (roomId, taskId, id, update) => rt.save({ required: true, mutate() {
    const delivery = locate(roomId, taskId)?.card.lifecycle?.deliveries?.[id]
    if (!delivery) return
    const before = clone(delivery); update(delivery)
    return () => { for (const key of Object.keys(delivery)) delete delivery[key]; Object.assign(delivery, before) }
  } })
  async function flushLifecycleOutbox(roomId, taskId) {
    if (stopped) return
    const key = roomId && taskId ? keyOf(roomId, taskId) : undefined
    if (key && flushing.has(key)) return
    if (key) flushing.add(key)
    try {
      const formal = []
      for (const room of Object.values(rt.state.rooms ?? {})) for (const card of Object.values(room.projectCards ?? {})) {
        if (key && keyOf(room.id, card.id) !== key) continue
        for (const item of Object.values(card.lifecycle?.formalResults ?? {})) if (item.state === 'pending' || item.coordinationVersion === 1) formal.push({ room, card, item })
      }
      for (const { room, card, item } of formal) {
        try {
          if (!rt.completeFormalProjectWork) throw new Error('The formal work settlement capability is unavailable.')
          if (item.state === 'pending') {
            // The root protocol work has already produced its immutable terminal
            // receipt.  A continuation is a later result in that same execution
            // Session, so settling it must never close or reuse the root work.
            if (!item.continuationDeliveryId) {
              await rt.completeFormalProjectWork(item.dispatchId, item.text)
              if (rt.protocolClosed && !rt.protocolClosed(item.dispatchId)) throw new Error('The formal work still has an unresolved question, wait or return obligation.')
            }
            await rt.save({ required: true, mutate() {
              const current = locate(room.id, card.id)?.card.lifecycle?.formalResults?.[item.id]
              if (!current || current.state !== 'pending') return
              const before = clone(current)
              current.state = 'settled'; current.settledAt = Date.now()
              return () => { for (const key of Object.keys(current)) delete current[key]; Object.assign(current, before) }
            } })
          }
          await rt.enqueueFormalCoordination?.(room.id, card.id, item.id)
        } catch (error) {
          rt.warn('ds-bot: formal project result remains pending: %s', error)
          await rt.reportTaskIssue?.(room.id, card.id, { kind: 'formal_settlement', reason: String(error.message ?? error), evidence: item.id, waitingFor: 'Coordinator resolution of the saved work return obligation' })
        }
      }
      const pending = []
      for (const room of Object.values(rt.state.rooms ?? {})) for (const card of Object.values(room.projectCards ?? {})) {
        if (key && keyOf(room.id, card.id) !== key) continue
        for (const delivery of Object.values(card.lifecycle?.deliveries ?? {})) if (delivery.state === 'pending' && activeLifecycleDelivery(card, delivery)) pending.push({ room, card, delivery })
      }
      for (const { room, card, delivery } of pending) {
        const stillActive = () => {
          const current = locate(room.id, card.id)?.card
          const saved = current?.lifecycle?.deliveries?.[delivery.id]
          return saved?.state === 'pending' && activeLifecycleDelivery(current, saved)
        }
        if (!stillActive()) continue
        // Receipt persistence and marking the lifecycle outbox sent are separate
        // saves. A restart in that gap must settle the already-received delivery,
        // never route it through message_bot (which would prepare the worktree
        // again before its inbox/history dedupe check).
        const receipt = () => {
          const current = locate(room.id, card.id)?.card
          const saved = current?.lifecycle?.deliveries?.[delivery.id]
          const round = saved && current?.rounds?.[saved.round - 1]
          const confirmed = round?.deliveryReceipt
          return saved?.kind === 'execution' && round?.dispatchId === saved.dispatchId &&
            confirmed?.dispatchId === saved.dispatchId && typeof confirmed.sessionId === 'string' && confirmed.sessionId &&
            Number.isFinite(confirmed.receivedAt) && Number.isFinite(round.sentAt) ? { saved, round } : undefined
        }
        const alreadyReceived = receipt()
        if (alreadyReceived) {
          await updateDelivery(room.id, card.id, delivery.id, current => {
            const confirmed = receipt()
            if (!confirmed || current.state !== 'pending') return
            current.state = 'sent'
            current.sentAt = confirmed.round.sentAt
          })
          continue
        }
        const tool = rt.teamTools.find(item => item.name === 'message_bot'), target = rt.botOf(delivery.ownerId)
        if (!tool || !target) { await rt.reportTaskIssue?.(room.id, card.id, { kind: 'delivery', reason: 'The saved execution recipient is unavailable.', evidence: delivery.id }); continue }
        try {
          // A group conversation can roll over after dispatch. Resolve the current
          // legal coordinator instead of targeting the old dispatching part.
          const managerId = assistantId(room)
          if (!managerId) throw new Error('Appoint a task assistant before delivering the saved task work.')
          const managerSession = managerId && (await rt.taskCoordinationSession?.(room, card, managerId) ?? await rt.memberSession(room, managerId))
          if (!managerSession) throw new Error('The current project coordinator session is unavailable.')
          if (!stillActive()) continue
          const round = card.rounds[delivery.round - 1]
          const executionSession = rt.protocolWorksView?.().find(work => work.dispatchId === round.dispatchId)?.toSession ?? round.executionSession ?? rt.state.works?.[round.dispatchId]?.toSession
          if (delivery.kind === 'continuation') {
            const currentCard = locate(room.id, card.id)?.card
            const binding = currentCard?.taskSessions?.[round.sessionBindingId]
            const continuation = round.planNode?.continuations?.at(-1)
            if (!executionSession || binding?.sessionId !== executionSession || binding.transition || binding.botId !== round.ownerId ||
                binding.phase !== 'ready' || binding.workId !== round.dispatchId || continuation?.id !== delivery.id)
              throw new Error('The continued execution needs its original ready task-session binding.')
            const agent = await rt.resolveAgent(executionSession)
            const idle = () => agent.status === 'idle' && rt.live?.get(executionSession)?.turn === undefined &&
              !rt.hasSubagents?.(executionSession) && ![...(agent.inbox?.nextTurn ?? []), ...(agent.inbox?.nextStep ?? [])]
                .some(message => message.source?.exchangeId === round.dispatchId)
            if (!idle()) throw new Error('The original execution is still in flight; its saved continuation remains pending.')
            await rt.deliver({ roomId: room.id, sessionId: executionSession, toId: round.ownerId, fromId: managerId,
              taskId: card.id, role: 'request', exchangeId: round.dispatchId, protocolDeliveryId: delivery.id,
              parentExchangeId: round.dispatchId, cardRound: delivery.round, resumed: true, recordExchange: false,
              validateDestination: () => stillActive() && idle() && locate(room.id, card.id)?.card.taskSessions?.[round.sessionBindingId]?.sessionId === executionSession,
              text: (continuation.by === 'system:model-recovery' ? '系统已核实临时模型失败及原执行空闲，自动继续已经开工的第 ' : '任务助理已核实本次阻塞。继续已经开工的第 ') + delivery.round +
                ' 轮。恢复决定：' + continuation.reason +
                '。从 project_task read 读取原 checkpoint（若尚无检查点则读取原派工与已有工作树），完成剩余事项并正式 submit。已有开工回执，无需再次 start。' +
                (round.lifecycleBinding?.stage === 'development' ? '\n' + DEVELOPMENT_SELF_TEST_POLICY : '') })
          } else if (delivery.kind === 'p08' && !executionSession) throw new Error('The original formal execution session is unavailable for its submission reminder.')
          else if (delivery.kind === 'p08') {
            const currentCard = locate(room.id, card.id)?.card
            const binding = currentCard?.taskSessions?.[round.sessionBindingId]
            if (delivery.continuationId && (!binding || binding.sessionId !== executionSession || binding.transition ||
                binding.phase !== 'ready' || binding.botId !== round.ownerId || binding.workId !== round.dispatchId ||
                round.planNode?.continuations?.at(-1)?.id !== delivery.continuationId))
              throw new Error('The continued execution reminder needs its current original task-session binding.')
            await rt.deliver({ roomId: room.id, sessionId: executionSession,
              toId: delivery.ownerId, fromId: managerId, taskId: card.id, role: 'request', exchangeId: delivery.dispatchId,
              protocolDeliveryId: delivery.id, parentExchangeId: delivery.dispatchId, text: delivery.message, cardRound: delivery.round, resumed: true,
              ...(delivery.continuationId ? { validateDestination: () => stillActive() &&
                locate(room.id, card.id)?.card.taskSessions?.[round.sessionBindingId]?.sessionId === executionSession } : {}) })
          }
          else await tool.execute({ to: target.name, taskId: card.id, card_round: delivery.round, request_id: delivery.id, reply_to: 'user', when: 'now', message: 'Execute the saved assignment. The host will provide its durable task handoff.' },
            { agent: { id: managerSession }, protocolDispatch: true, projectContext: { roomId: room.id, taskId: card.id, role: 'request' } })
          await updateDelivery(room.id, card.id, delivery.id, current => {
            if (current.state !== 'pending') return
            const savedRound = locate(room.id, card.id)?.card.rounds[current.round - 1]
            if (current.kind === 'execution' && !(savedRound?.dispatchId === current.dispatchId &&
                Number.isFinite(savedRound.sentAt) && savedRound.executionSession))
              throw Object.assign(new Error('The original execution has no confirmed receiving Session.'), { deliveryUncertain: true })
            current.state = 'sent'
            current.sentAt = current.kind === 'execution' ? savedRound.sentAt : Date.now()
          })
        } catch (error) {
          if (!stillActive()) continue
          if (error?.deliveryUncertain) {
            await updateDelivery(room.id, card.id, delivery.id, current => { current.state = 'uncertain'; current.error = String(error.message ?? error) })
            await rt.reportTaskIssue?.(room.id, card.id, { kind: 'delivery', reason: 'The saved execution delivery outcome is uncertain.', evidence: delivery.id })
          } else await rt.reportTaskIssue?.(room.id, card.id, { kind: 'delivery', reason: String(error?.message ?? error), evidence: delivery.id })
        }
      }
    } finally { if (key) flushing.delete(key) }
  }
  async function advanceTask(roomId, taskId) {
    if (stopped) return
    let result
    await rt.save({ required: true, mutate() {
      const card = locate(roomId, taskId)?.card
      if (!card || card.lifecycle?.schemaVersion !== 1) return
      const before = clone(card)
      const room = locate(roomId, taskId).room
      stageMissingTaskAssistant(rt, room, card)
      const undoRoles = stageTaskRoleIssues(rt, [{ ...room, projectCards: { [card.id]: card } }], 'Saved task roles no longer match the current group members or role definition.')
      try {
        result = advancePlanLifecycle(card)
        rt.ensureLifecycleAcceptance?.(card)
        rt.stageLifecycleNotifications?.(roomId, card)
      } catch (error) {
        undoRoles()
        for (const key of Object.keys(card)) delete card[key]
        Object.assign(card, before)
        throw error
      }
      return () => { for (const key of Object.keys(card)) delete card[key]; Object.assign(card, before) }
    } })
    for (const ready of result?.readyNodes ?? []) {
      if (stopped) break
      try { await rt.dispatchLifecycleReady?.(roomId, taskId, ready) }
      catch (error) {
        if (error.code === 'TASK_NOT_READY') continue
        if (!error.issueId) await rt.reportTaskIssue?.(roomId, taskId, { kind: 'dispatch', stage: ready.stage, itemId: ready.itemId,
          reason: String(error.message ?? error), evidence: 'Automatic ready-node dispatch' })
      }
    }
    try { await rt.flushTaskIssues?.(roomId, taskId) }
    catch (error) { rt.warn('ds-bot: task issue notification remains pending: %s', error) }
    await flushLifecycleOutbox(roomId, taskId)
    await rt.flushLifecycleNotifications?.(roomId, taskId)
    return result
  }
  async function prepareLifecycleExecution({ roomId, taskId, round: roundNumber, sessionId, signal, start = false }) {
    const found = locate(roomId, taskId), round = found?.card.rounds?.[roundNumber - 1]
    const delivery = Object.values(found?.card.lifecycle?.deliveries ?? {}).find(item => item.kind === 'execution' && item.round === roundNumber)
    if (!found || !round || !delivery || !activeLifecycleDelivery(found.card, delivery)) throw new Error('The saved lifecycle dispatch is no longer current.')
    const attemptId = !start ? randomUUID() : undefined
    try {
      if (!sessionOwnsExecution(found.card, round, sessionId))
        throw Object.assign(new Error('A different execution session owns this task round.'), { code: 'TASK_CONTEXT_CONFLICT' })
      if (attemptId) await updateDelivery(roomId, taskId, delivery.id, current => {
        current.attempt = { id: attemptId, state: 'preparing', sessionId, dispatchId: round.dispatchId, at: Date.now() }
      })
      if (round.workspace?.workDir) {
        const service = rt.ctx.workingDirectory ?? rt.ctx.get?.('workingDirectory')
        if (typeof service?.set !== 'function') throw new Error('The host working-directory service is unavailable for this planned execution.')
        const agent = await rt.resolveAgent(sessionId)
        await service.set(agent, round.workspace.workDir, signal)
      }
      await checkProjectStart(rt, found.card, round, sessionId)
      if (!start) {
        await updateDelivery(roomId, taskId, delivery.id, current => {
          if (current.attempt?.id === attemptId) current.attempt.state = 'prepared'
        })
        return { attemptId, deliveryId: delivery.id }
      }
      const scope = codeDelivery(found.card, round)
      const baseline = scope && !round.reviewBase ? await reviewBaseline(rt, found.room, scope.repository, scope.branch) : undefined
      await rt.save({ required: true, mutate() {
        const fresh = locate(roomId, taskId)?.card, target = fresh?.rounds?.[roundNumber - 1]
        const current = Object.values(fresh?.lifecycle?.deliveries ?? {}).find(item => item.id === delivery.id)
        if (!fresh || !target || !current || !activeLifecycleDelivery(fresh, current) || target.dispatchId !== round.dispatchId)
          throw Object.assign(new Error('The lifecycle dispatch changed while its execution folder was being prepared.'), { code: 'TASK_CONTEXT_CONFLICT' })
        const before = clone(target)
        if (!sessionOwnsExecution(fresh, target, sessionId))
          throw Object.assign(new Error('A different execution session owns this task round.'), { code: 'TASK_CONTEXT_CONFLICT' })
        if (target.startedAt) {
          if (target.executionSession !== sessionId || target.planNode.session !== sessionId)
            throw Object.assign(new Error('A different execution session already started this task round.'), { code: 'TASK_CONTEXT_CONFLICT' })
          return () => {}
        }
        beginValidation(fresh, target)
        if (baseline) target.reviewBase ??= baseline
        target.startedAt = Date.now()
        target.startReceipt = { dispatchId: target.dispatchId, sessionId, startedAt: target.startedAt }
        target.executionSession = sessionId
        target.planNode.session = sessionId
        return () => { for (const key of Object.keys(target)) delete target[key]; Object.assign(target, before) }
      } })
    } catch (error) {
      if (error?.code === 'TASK_CONTEXT_CONFLICT') throw error
      await rt.reportTaskIssue?.(roomId, taskId, { kind: 'worktree', round: roundNumber, reason: String(error?.message ?? error),
        ...(attemptId && { preDispatchFailure: { deliveryId: delivery.id, attemptId } }), waitingFor: 'Coordinator verification of the assigned execution folder' })
      throw error
    }
  }
  function queueProjectAdvance(roomId, taskId) {
    if (stopped) return
    const key = keyOf(roomId, taskId)
    const previous = queued.get(key)
    if (previous) { previous.dirty = true; return previous.promise }
    const job = { dirty: true }
    queued.set(key, job)
    job.promise = new Promise(resolve => { job.resolve = resolve })
    job.handle = setImmediate(async () => {
      job.running = true
      try {
        do { job.dirty = false; await advanceTask(roomId, taskId) } while (job.dirty && !stopped)
      } catch (error) { rt.warn('ds-bot: lifecycle advance failed: %s', error) }
      finally { queued.delete(key); job.resolve() }
    })
    return job.promise
  }
  Object.assign(rt, { registerLifecycleDispatch, stageFormalProjectResult, flushLifecycleOutbox, queueProjectAdvance, advanceTask, prepareLifecycleExecution,
    isTaskContinuationDelivery(args) {
      if (!args?.protocolDeliveryId || !args.taskId || !args.exchangeId || !args.roomId || !args.toId || !args.sessionId) return false
      for (const room of Object.values(rt.state.rooms ?? {})) {
        const card = room.projectCards?.[args.taskId]
        const round = card?.rounds?.find(item => item.dispatchId === args.exchangeId)
        const binding = round?.sessionBindingId && card?.taskSessions?.[round.sessionBindingId]
        const continuation = round?.planNode?.continuations?.at(-1)
        const delivery = continuation && card.lifecycle?.deliveries?.[args.protocolDeliveryId]
        if (room.id !== args.roomId || args.toId !== round?.ownerId || args.sessionId !== binding?.sessionId ||
            binding?.purpose !== 'execution' || binding.phase !== 'ready' || binding.transition || binding.workId !== round.dispatchId ||
            binding.botId !== round.ownerId || !continuation || delivery?.taskId !== card.id || delivery.round !== card.rounds.indexOf(round) + 1 ||
            delivery.dispatchId !== round.dispatchId || delivery.ownerId !== round.ownerId || delivery.sessionId !== binding.sessionId ||
            !['pending', 'sent'].includes(delivery.state)) continue
        if (delivery.kind === 'continuation' && continuation.id === delivery.id) return true
        if (delivery.kind === 'p08' && delivery.continuationId === continuation.id) return true
      }
      return false
    },
    markLifecycleDispatchUnsent: ({ roomId, taskId, deliveryId, attemptId }) => updateDelivery(roomId, taskId, deliveryId, current => {
      if (current.attempt?.id === attemptId && current.attempt.state === 'prepared') {
        current.attempt.state = 'not_sent'; current.state = 'blocked'
      }
    }),
    async lifecycleTurnEnd(roomId, taskId, roundNumber) {
      let outcome = { action: 'none' }
      await rt.save({ required: true, mutate() {
        const card = locate(roomId, taskId)?.card, round = card?.rounds?.[roundNumber - 1]
        if (!card || !round || card.lifecycle?.schemaVersion !== 1 || !missingFormalResult(round)) return
        const before = clone(round.planNode), beforeDeliveries = clone(card.lifecycle.deliveries); outcome = recordFormalTurnEnd(card, round)
        if (outcome.action === 'prompt') {
          const continuationId = round.planNode.continuations?.at(-1)?.id
          const id = continuationId ? `${round.dispatchId}:p08:${continuationId}` : `${round.dispatchId}:p08`
          ;(card.lifecycle.deliveries ??= {})[id] ??= { id, kind: 'p08', roomId, taskId, round: roundNumber,
            dispatchId: round.dispatchId, ownerId: round.ownerId, managerSession: Object.values(card.lifecycle.deliveries ?? {})
              .find(item => item.round === roundNumber && item.kind === 'execution')?.managerSession,
            state: 'pending', message: outcome.prompt, createdAt: Date.now(),
            ...(continuationId ? { continuationId, sessionId: round.executionSession ?? round.planNode.session } : {}) }
          round.planNode.p08.deliveryId = id
        }
        return () => { round.planNode = before; if (beforeDeliveries === undefined) delete card.lifecycle.deliveries; else card.lifecycle.deliveries = beforeDeliveries }
      } })
      if (outcome.action === 'prompt') {
        await flushLifecycleOutbox(roomId, taskId)
      } else if (outcome.action === 'issue') await rt.reportTaskIssue?.(roomId, taskId, { kind: 'missing_submission', reason: outcome.reason, round: roundNumber })
      if (outcome.action !== 'prompt') await flushLifecycleOutbox(roomId, taskId)
      return outcome
    },
  })
  rt.ctx.on('agent/pre-step', async ({ agent, signal }, next) => {
    const decision = await next()
    if (decision.kind === 'reject' || signal?.aborted) return decision
    await rt.load()
    const latestInput = decision.messages?.findLast(message => message.role === 'user')
    // The latest queued input decides this turn. A prior live record can still
    // describe the root handoff after a continuation has been appended.
    const source = latestInput?.source
    if (source?.kind !== SOURCE_KIND || !source.taskId || !source.roomId || !source.exchangeId) return decision
    const found = locate(source.roomId, source.taskId)
    if (found?.card.lifecycle?.schemaVersion !== 1) return decision
    const roundNumber = found?.card.rounds?.findIndex(round => round.dispatchId === source.exchangeId) + 1
    const round = found?.card.rounds?.[roundNumber - 1]
    if (!roundNumber || !round || round.ownerId !== rt.selfOf(agent.id)) return decision
    const delivery = Object.values(found.card.lifecycle?.deliveries ?? {}).find(item => item.kind === 'execution' && item.round === roundNumber)
    const continuation = round.planNode?.continuations?.at(-1)
    const continuationDelivery = continuation && found.card.lifecycle.deliveries?.[continuation.id]
    const isContinuation = continuation?.id === source.protocolDeliveryId && continuationDelivery?.kind === 'continuation' &&
      ['pending', 'sent'].includes(continuationDelivery.state) && activeLifecycleDelivery(found.card, continuationDelivery) &&
      continuationDelivery.dispatchId === round.dispatchId &&
      continuationDelivery.ownerId === round.ownerId && continuationDelivery.round === roundNumber &&
      continuationDelivery.sessionId === agent.id
    // Once a continuation is issued, the original delivery and an earlier
    // continuation lose authority over the same already-started round. P08 and
    // other non-execution protocol notices retain their existing pass-through.
    if (continuation && !isContinuation && source.protocolDeliveryId !== delivery?.id) {
      const notice = Object.values(found.card.lifecycle.deliveries ?? {}).find(item => item.id === source.protocolDeliveryId &&
        item.kind === 'p08' && item.round === roundNumber && item.dispatchId === round.dispatchId)
      if (!notice || notice.continuationId !== continuation.id || !['pending', 'sent'].includes(notice.state) ||
          notice.ownerId !== round.ownerId || notice.sessionId !== agent.id) return { kind: 'reject' }
    }
    if (!delivery || (source.protocolDeliveryId && source.protocolDeliveryId !== delivery.id && !isContinuation)) return decision
    if (!activeLifecycleDelivery(found.card, delivery))
      return { kind: 'reject' }
    if (!sessionOwnsExecution(found.card, round, agent.id)) return { kind: 'reject' }
    if (round.startedAt) return decision
    try {
      await prepareLifecycleExecution({ roomId: source.roomId, taskId: source.taskId, round: roundNumber, sessionId: agent.id, signal, start: true })
    } catch (error) {
      if (error?.code === 'TASK_CONTEXT_CONFLICT') return { kind: 'reject' }
      throw error
    }
    return decision
  })
  rt.waitForLifecycleIdle = async () => { while (queued.size) await Promise.all([...queued.values()].map(job => job.promise)) }
  rt.ctx.effect?.(() => {
    const timer = setTimeout(() => void rt.load().then(async () => {
      if (stopped) return
      for (const room of Object.values(rt.state.rooms ?? {})) for (const card of Object.values(room.projectCards ?? {}))
        if (card.lifecycle?.schemaVersion === 1) queueProjectAdvance(room.id, card.id)
      await flushLifecycleOutbox()
    }).catch(error => rt.warn('ds-bot: lifecycle outbox recovery failed: %s', error)), 0)
    return async () => {
      stopped = true; clearTimeout(timer)
      for (const [key, job] of queued) if (job.handle && !job.running) {
        clearImmediate(job.handle); queued.delete(key); job.resolve()
      }
      await rt.waitForLifecycleIdle()
    }
  }, 'ds-bot: restore lifecycle outbox')
  installModelFailureRecovery(rt)
}
