import { assistantId, projectNotice } from './project-assistant.js'
import { currentBinding } from './project-recovery.js'
import { currentFormalProjectResultId } from './project-result-state.js'
import { inspectStartedContinuation, resumeStartedContinuation } from './project-started-continuation.js'
import { advancePlanLifecycle } from './project-plan.js'
import { taskManagementEnabled } from '../shared/task-settings.js'

export const MODEL_RECOVERY_DELAYS_MS = Object.freeze([60_000, 120_000, 300_000])
const permanent = /\b(?:auth|authentication|unauthorized|forbidden|permission|quota|billing|credential|payment|credits?|funds?|balance|usage\s+limit|spend\s+cap|invalid[_ -]?(?:api[_ -]?key|credential)|sign[_ -]?in|context[_ -]?window|content[_ -]?policy)\b|余额|额度|凭证|权限不足|\bHTTP\s+(?:401|402|403)\b/i
const temporary = /\b(?:overloaded|overloaded_error|service_unavailable|rate[_ -]?limit(?:ed)?|too many requests|timeout|timed out|transport|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|ENETUNREACH)\b|(?:^|\b(?:HTTP|status)\s*[:=]?\s*)(?:429|502|503|504|529)\b/i
const modelCodes = new Set(['PI_AI_ERROR', 'LOCAL_AGENT_ERROR', 'SERVER', 'RATE_LIMIT', 'TIMEOUT', 'TRANSPORT', 'LOCAL_AGENT_BUSY'])

export function isTransientModelFailure(block, failure) {
  if (block?.by !== 'system' || block.cause !== 'failure') return false
  if (!failure && !/^(?:PI_AI_ERROR|SERVER|RATE_LIMIT|TIMEOUT|TRANSPORT|LOCAL_AGENT_BUSY)(?:\s|[·:]|$)/.test(block.reason ?? '')) return false
  if (Number.isFinite(failure?.status) && failure.status >= 400 && failure.status < 500 && ![408, 429].includes(failure.status)) return false
  if (failure?.code && !modelCodes.has(failure.code)) return false
  const text = `${failure?.code ?? ''} ${failure?.message ?? ''} ${block.reason ?? ''}`.replace(/[_-]/g, ' ')
  if (permanent.test(text)) return false
  return ['SERVER', 'RATE_LIMIT', 'TIMEOUT', 'TRANSPORT', 'LOCAL_AGENT_BUSY'].includes(failure?.code) || temporary.test(text)
}

// Missing metadata is only a legacy candidate; the continuation inspector still
// requires its unique .52 system issue/formal result before any actual wake.
const modelFailureOf = round => round.modelFailure === undefined ? undefined :
  round.modelFailure?.blockAt === round.planNode?.block?.at ? round.modelFailure : { code: 'STALE_MODEL_FAILURE' }

export function modelFailureWaitingFor(round) {
  const failure = modelFailureOf(round)
  if (!isTransientModelFailure(round.planNode?.block, failure)) return 'Coordinator inspection of the interrupted execution'
  const count = round.modelRecovery?.attempts?.length ?? 0
  const delay = Math.max(MODEL_RECOVERY_DELAYS_MS[count] ?? 0, failure?.providerRetryAfterMs ?? 0)
  return count >= MODEL_RECOVERY_DELAYS_MS.length
    ? 'Automatic model recovery exhausted its three attempts; the task assistant must inspect the original execution.'
    : `Automatic model recovery attempt ${count + 1}/3 waits ${delay / 60_000} minute(s), then verifies the original execution is idle.`
}

const restore = (target, before) => { for (const key of Object.keys(target)) delete target[key]; Object.assign(target, before) }
const active = (room, card, round) => taskManagementEnabled(room) && card?.lifecycle?.schemaVersion === 1 &&
  !card.deletedAt && !card.lifecycle.terminal && round && !round.result && currentBinding(card, round) && isTransientModelFailure(round.planNode?.block, modelFailureOf(round))
const samePending = (a, b) => a?.formalResultId === b?.formalResultId && a?.blockAt === b?.blockAt && a?.number === b?.number

// Only formal model-failure continuations are retried. The local CLI adapter
// deliberately keeps maxRetries=0: replaying an entire request may repeat tools.
export function installModelFailureRecovery(rt, { now = Date.now, later = setTimeout, cancel = clearTimeout } = {}) {
  let timer, running, stopped = false, requested = false
  const cardAt = (roomId, taskId) => rt.roomOf(roomId)?.projectCards?.[taskId]
  const arm = at => {
    if (timer !== undefined) cancel(timer)
    timer = undefined
    if (stopped || !Number.isFinite(at)) return
    timer = later(() => { timer = undefined; void run().catch(error => rt.warn('ds-bot: model recovery failed: %s', error.message)) }, Math.max(0, at - now()))
    timer?.unref?.()
  }
  async function notify(room, card, round, recovery) {
    const to = assistantId(room)
    if (!to || recovery.notifiedAt) return
    const token = `${round.dispatchId}:model-recovery:${round.planNode.block.at}:${recovery.state}`
    await projectNotice(rt, room, to, { taskId: card.id }, token,
      `Automatic model recovery ${recovery.state}. Read the original card and preserved work; do not create another dispatch. ${recovery.error ?? modelFailureWaitingFor(round)}`)
    await rt.save({ required: true, mutate() {
      const current = cardAt(room.id, card.id)?.rounds.find(item => item.dispatchId === round.dispatchId)?.modelRecovery
      if (!current || current.state !== recovery.state || current.notifiedAt) return
      const before = structuredClone(current)
      current.notifiedAt = now()
      return () => restore(current, before)
    } })
  }
  async function sweep() {
    if (stopped || rt.readOnly?.() !== undefined) return
    let next = Infinity
    for (const room of Object.values(rt.state.rooms ?? {})) for (const card of Object.values(room.projectCards ?? {})) {
      if (!assistantId(room)) continue
      for (const round of card.rounds ?? []) {
        if (!active(room, card, round)) continue
        const formalResultId = currentFormalProjectResultId(round)
        let recovery = round.modelRecovery
        const count = recovery?.attempts?.length ?? 0
        if (count >= MODEL_RECOVERY_DELAYS_MS.length) {
          if (recovery.state !== 'exhausted') await rt.save({ required: true, mutate() {
            if (!active(room, card, round) || round.modelRecovery !== recovery) return
            const before = structuredClone(recovery)
            recovery.state = 'exhausted'; delete recovery.pending; delete recovery.notifiedAt
            return () => restore(recovery, before)
          } })
          await notify(room, card, round, recovery)
          continue
        }
        if (recovery?.state === 'blocked' && recovery.blockAt === round.planNode.block.at) {
          await notify(room, card, round, recovery)
          continue
        }
        if (recovery?.pending?.blockAt !== round.planNode.block.at || recovery.pending.formalResultId !== formalResultId) {
          await rt.save({ required: true, mutate() {
            if (!active(room, card, round) || currentFormalProjectResultId(round) !== formalResultId) return
            const before = structuredClone(round.modelRecovery)
            const providerDelay = Math.max(0, modelFailureOf(round)?.providerRetryAfterMs ?? 0)
            round.modelRecovery = { attempts: before?.attempts ?? [], state: 'waiting', pending: {
              number: count + 1, blockAt: round.planNode.block.at, formalResultId,
              dueAt: round.planNode.block.at + Math.max(MODEL_RECOVERY_DELAYS_MS[count], providerDelay),
            } }
            return () => { if (before === undefined) delete round.modelRecovery; else round.modelRecovery = before }
          } })
          recovery = round.modelRecovery
        }
        const pending = recovery?.pending
        if (!pending || !active(room, card, round)) continue
        if (pending.dueAt > now()) { next = Math.min(next, pending.dueAt); continue }
        if (card.lifecycle.formalResults?.[formalResultId]?.state !== 'settled') { next = Math.min(next, now() + 5000); continue }
        const number = card.rounds.indexOf(round) + 1
        const args = { action: 'resume', continueStarted: true, taskId: card.id, version: round.planNode.version,
          node: round.planNode.node, round: number, ownerId: round.ownerId,
          reason: `Automatic recovery ${pending.number}/3 after a temporary model failure; continue preserved work in the original execution.` }
        let inspected = false
        try {
          const observed = await inspectStartedContinuation(rt, room, card, args, 'system:model-recovery')
          inspected = true
          if (stopped) return
          let resumed = false
          await rt.save({ required: true, mutate() {
            const current = cardAt(room.id, card.id), run = current?.rounds[number - 1]
            if (!current || !run || !active(room, current, run) || !samePending(run.modelRecovery?.pending, pending) ||
                run.modelRecovery.attempts.length !== count) return
            const before = structuredClone(current)
            try {
              const ids = new Set((observed.before.issues ?? []).filter(issue => issue.state !== 'resolved' &&
                (issue.kind === 'execution_interrupted' && issue.round === number && issue.evidence === run.dispatchId ||
                 issue.kind === 'task_context' && [run.sessionBindingId, run.dispatchId, run.executionSession].includes(issue.evidence))).map(issue => issue.id))
              const continuationId = resumeStartedContinuation(current, { ...args, inspection: observed.facts.inspection,
                issueResolutions: [...ids].map(issueId => ({ issueId, decision: args.reason, resolutionEvidence: `Inspected original idle execution; formal result ${formalResultId}.` })) }, 'system:model-recovery', observed)
              run.modelRecovery = { attempts: [...run.modelRecovery.attempts, { number: pending.number, at: now(),
                blockAt: pending.blockAt, formalResultId, continuationId }], state: 'resumed' }
              advancePlanLifecycle(current)
              resumed = true
            } catch (error) { restore(current, before); throw error }
            return () => { restore(current, before); resumed = false }
          } })
          if (resumed) {
            await rt.taskLifecycleChanged?.(room.id, card.id)
            await rt.flushLifecycleOutbox(room.id, card.id)
          }
        } catch (error) {
          // Storage/delivery failures keep the same durable obligation. Only a
          // rejected inspection pauses automatic recovery for coordination.
          if (!String(error.message).match(/original execution is still in flight/)) {
            if (inspected && error.code !== 'TASK_INPUT_INVALID') { next = Math.min(next, now() + 5000); continue }
            await rt.save({ required: true, mutate() {
              const run = cardAt(room.id, card.id)?.rounds[number - 1]
              if (!run || !active(room, cardAt(room.id, card.id), run) || !samePending(run.modelRecovery?.pending, pending)) return
              const before = structuredClone(run.modelRecovery)
              run.modelRecovery = { ...run.modelRecovery, state: 'blocked', blockAt: run.planNode.block.at,
                error: rt.redactSecrets?.(error.message) ?? error.message }
              return () => { run.modelRecovery = before }
            } })
            const current = cardAt(room.id, card.id), run = current?.rounds[number - 1]
            if (run?.modelRecovery?.state === 'blocked') await notify(room, current, run, run.modelRecovery)
          } else next = Math.min(next, now() + 5000)
        }
      }
    }
    return next
  }
  async function run() {
    if (running) { requested = true; return running }
    running = (async () => {
      await rt.load()
      let next
      do { requested = false; next = await sweep() } while (requested && !stopped)
      arm(next)
    })().catch(error => { arm(now() + 5000); throw error }).finally(() => { running = undefined })
    return running
  }
  rt.runModelFailureRecovery = run
  rt.scheduleModelFailureRecovery = () => { if (running) requested = true; else arm(now()) }
  rt.ctx.effect?.(() => {
    arm(now())
    return async () => { stopped = true; if (timer !== undefined) cancel(timer); await running }
  }, 'ds-bot: model failure recovery')
}
