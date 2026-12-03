import { taskHistory, scopeOf } from './task-routing.js'
import { SOURCE_KIND } from './constants.js'
import { GROUP_MEMORY_SOURCE, MEMORY_RECALL_SOURCE, MEMORY_UPDATE_SOURCE } from './memory-copy.js'

const textOf = content => typeof content === 'string' ? content : (content ?? []).filter(part => part.type === 'text').map(part => part.text).join('\n')
const versions = ({ card, binding }) => {
  const round = card.rounds?.find(item => item.dispatchId === binding.workId)
  return JSON.stringify([card.lifecycle?.requirements?.version, card.requirementsVersion, card.workspace,
    round?.workspace, round?.planNode?.version, round?.validation?.candidates])
}
const unavailable = message => { throw Object.assign(new Error(message), { code: 'TASK_CONTEXT_UNAVAILABLE' }) }

export function install(rt) {
  const captures = new Map()
  const entryOf = sessionId => rt.taskSessionOf?.(sessionId)
  const scopedMemory = (entry, input) => input.filter(message => ![GROUP_MEMORY_SOURCE, MEMORY_RECALL_SOURCE, MEMORY_UPDATE_SOURCE].includes(message.source?.kind) || scopeOf(message.source) === entry.card.id)
  const valid = (entry, sessionId) => entry && entry.binding.phase === 'ready' && entry.binding.sessionId === sessionId && !entry.binding.transition
  const trustedInput = (entry, input) => {
    const checkpoint = entry.binding.checkpoint
    return taskHistory(scopedMemory(entry, input).map(message => {
      if (message.role === 'user' && message.source?.kind === 'user' && !scopeOf(message.source)) return { ...message, source: { ...message.source, taskId: entry.card.id } }
      if (message.role !== 'user' || message.source?.kind !== 'compact-checkpoint') return message
      if (!checkpoint || message.source.compactionId !== checkpoint.compactionId || checkpoint.bindingId !== entry.binding.id ||
        checkpoint.workId !== entry.binding.workId || checkpoint.versions !== versions(entry)) unavailable('The task checkpoint cannot be verified; recover its original task records.')
      if (scopeOf(message.source) === entry.card.id && textOf(message.content) === checkpoint.text) return message
      return { ...message, content: [{ type: 'text', text: checkpoint.text }], source: { ...message.source, taskId: entry.card.id } }
    }), entry.card.id, SOURCE_KIND)
  }
  async function recoverInput(entry, sessionId, input) {
    input = scopedMemory(entry, input)
    const at = input.findLastIndex(message => message.role === 'user' && message.source?.kind === 'compact-checkpoint')
    const tail = (at < 0 ? input : input.slice(at + 1)).map(message => message.role === 'user' && message.source?.kind === 'user' && !scopeOf(message.source) ? { ...message, source: { ...message.source, taskId: entry.card.id } } : message)
    const currentIds = new Set(tail.flatMap(message => [message.id, message.source?.originalInputId, message.source?.exchangeId]).filter(Boolean))
    const records = []
    for (const sid of [...entry.binding.parts?.map(part => part.sessionId) ?? [], sessionId]) {
      const events = []
      for await (const event of rt.eventsBackwards(sid, AbortSignal.timeout(5000))) events.push(event)
      let own = false
      for (const event of events.reverse()) {
        if (event.type === 'user/message') {
          const source = event.data.source
          if (source?.kind === 'compact-checkpoint') continue
          own = (scopeOf(source) ?? scopeOf(source?.projectSource)) === entry.card.id || (source?.kind === 'user' && !scopeOf(source))
          if (!own || currentIds.has(event.data.id) || currentIds.has(source?.originalInputId) || currentIds.has(source?.exchangeId)) continue
        }
        if (own && ['user/message', 'assistant/message', 'tool/call', 'tool/result', 'todo/write'].includes(event.type)) {
          if ([event.data.id, event.data.source?.originalInputId, event.data.source?.exchangeId].some(id => id && currentIds.has(id))) continue
          records.push({ sessionId: sid, seq: event.seq, type: event.type, data: event.data })
          for (const id of [event.data.id, event.data.source?.originalInputId, event.data.source?.exchangeId]) if (id) currentIds.add(id)
        }
      }
    }
    if (!records.length && !taskHistory(tail, entry.card.id, SOURCE_KIND).some(message => message.role === 'user' && scopeOf(message.source) === entry.card.id)) unavailable('The task checkpoint cannot be verified and its original task records cannot be recovered.')
    const rules = input.filter(message => message.role === 'system' || message.role === 'developer')
    const anchor = { role: 'user', source: { kind: SOURCE_KIND, taskId: entry.card.id, bindingId: entry.binding.id, taskRecovery: true },
      content: [{ type: 'text', text: 'Recover this same task from its original records below. They include investigation/tool results; preserve confirmed findings and the next action. Historical facts retain their original version and need rechecking where requirements or the candidate changed. Arrival of an input does not prove it was processed.\n' + JSON.stringify(records) }] }
    const recovered = [...rules, ...taskHistory([...(records.length ? [anchor] : []), ...tail.filter(message => message.role !== 'system' && message.role !== 'developer')], entry.card.id, SOURCE_KIND)]
    if (rt.taskInputFits && !await rt.taskInputFits(sessionId, recovered)) unavailable('The original task facts were recovered but cannot fit in the model window; preserve them and resolve the context limit.')
    return recovered
  }
  async function capture(sessionId, result) {
    const entry = entryOf(sessionId)
    if (!entry) return
    const { binding } = entry
    if (binding.checkpoint?.compactionId === result?.compactionId) return binding.checkpoint
    const draft = binding.checkpointDraft
    if (!result?.compactionId || !draft?.text || !valid(entry, sessionId) || draft.sessionId !== sessionId ||
      draft.bindingId !== binding.id || draft.versions !== versions(entry) ||
      draft.previousCheckpointId !== binding.checkpoint?.compactionId) unavailable('A stale task summary cannot replace current task facts.')
    let start, end, summary
    for await (const event of rt.eventsBackwards(sessionId, AbortSignal.timeout(5000))) {
      if (event.data?.compactionId !== result.compactionId) continue
      if (event.type === 'compaction/end') end = event
      if (event.type === 'compaction/summary') summary = event
      if (event.type === 'compaction/start') { start = event; break }
    }
    if (!start || !end || end.data.error || !summary || textOf(summary.data.summary) !== draft.text ||
      ![start.seq, summary.seq, end.seq].every(Number.isSafeInteger) || !(start.seq < summary.seq && summary.seq < end.seq)) unavailable('The task summary has no matching successful compaction record.')
    const range = summary.data.shadowedRange, seqs = summary.data.shadowedSeqs
    // DSH defines surface-position endpoints, not a numeric interval. A prior
    // replacement may put a higher seq before a lower one; preserve surface order.
    if (!range || ![range.start, range.end].every(value => Number.isSafeInteger(value) && value >= 0) ||
      !Array.isArray(seqs) || !seqs.length || !seqs.every(value => Number.isSafeInteger(value) && value >= 0) ||
      new Set(seqs).size !== seqs.length || seqs[0] !== range.start || seqs.at(-1) !== range.end) unavailable('The task summary has no verifiable surface coverage.')
    const checkpoint = { bindingId: binding.id, taskId: entry.card.id, botId: binding.botId, workId: binding.workId,
      sessionId, compactionId: result.compactionId, previousCheckpointId: draft.previousCheckpointId,
      versions: draft.versions, text: draft.text, sources: draft.sources,
      operationSeqs: { start: start.seq, summary: summary.seq, end: end.seq },
      coveredParts: [{ sessionId, range: summary.data.shadowedRange, seqs: summary.data.shadowedSeqs }],
      createdAt: Date.now() }
    await rt.save({ required: true, mutate() {
      const fresh = entryOf(sessionId)
      if (!valid(fresh, sessionId) || fresh.binding !== binding || binding.checkpointDraft !== draft ||
        versions(fresh) !== draft.versions || binding.checkpoint?.compactionId !== draft.previousCheckpointId) unavailable('The task changed before its summary could be committed.')
      const previous = binding.checkpoint
      binding.checkpoint = checkpoint
      delete binding.checkpointDraft
      return () => { if (previous === undefined) delete binding.checkpoint; else binding.checkpoint = previous; binding.checkpointDraft = draft }
    } })
    return checkpoint
  }
  const commit = (sessionId, result) => {
    const key = JSON.stringify([sessionId, result?.compactionId])
    if (captures.has(key)) return captures.get(key)
    const run = capture(sessionId, result).finally(() => captures.delete(key))
    captures.set(key, run)
    return run
  }
  Object.assign(rt, {
    taskContextVersion: sessionId => { const entry = entryOf(sessionId); return entry ? versions(entry) : undefined },
    assertTaskSummaryScope(sessionId, messages) {
      const entry = entryOf(sessionId)
      if (!entry) return
      for (const message of messages) {
        const key = scopeOf(message.source) ?? scopeOf(message.source?.projectSource)
        if (message.role === 'user' && key && key !== entry.card.id) unavailable('Another task is present in this task summary input.')
      }
    },
    async taskSummaryInput(sessionId, input) {
      const entry = entryOf(sessionId)
      if (!entry) return input
      if (!valid(entry, sessionId)) unavailable('Only the current task session may write a task summary.')
      rt.assertTaskSummaryScope(sessionId, input.messages)
      const messages = trustedInput(entry, input.messages)
      if (!messages.some(message => message.role === 'user')) unavailable('No verified task input is available to summarize.')
      const draft = { bindingId: entry.binding.id, sessionId, versions: versions(entry),
        previousCheckpointId: entry.binding.checkpoint?.compactionId,
        sources: messages.filter(message => message.role === 'user').map(message => ({ id: message.id, source: message.source })) }
      await rt.save({ required: true, mutate() {
        const previous = entry.binding.checkpointDraft
        entry.binding.checkpointDraft = draft
        return () => { if (previous === undefined) delete entry.binding.checkpointDraft; else entry.binding.checkpointDraft = previous }
      } })
      return { ...input, messages }
    },
    async finishTaskSummary(sessionId, text) {
      const entry = entryOf(sessionId), draft = entry?.binding.checkpointDraft
      if (!entry) return
      if (!valid(entry, sessionId) || !draft || draft.versions !== versions(entry) || !text.trim()) unavailable('The task summary became stale while it was being generated.')
      await rt.save({ required: true, mutate() {
        if (!valid(entryOf(sessionId), sessionId) || entry.binding.checkpointDraft !== draft || draft.versions !== versions(entry)) unavailable('The task summary is no longer current.')
        draft.text = text
        return () => { delete draft.text }
      } })
    },
    captureTaskCheckpoint: commit,
    async taskModelInput(sessionId, input) {
      const entry = entryOf(sessionId)
      if (!entry) return undefined
      if (!valid(entry, sessionId)) unavailable('This task session is not current.')
      const replacement = input.findLast(message => message.role === 'user' && message.source?.kind === 'compact-checkpoint')
      try {
        if (replacement && entry.binding.checkpoint?.compactionId !== replacement.source.compactionId && entry.binding.checkpointDraft) {
          await commit(sessionId, { compactionId: replacement.source.compactionId })
        }
        return trustedInput(entry, input)
      } catch (error) {
        if (error.code !== 'TASK_CONTEXT_UNAVAILABLE') throw error
        return recoverInput(entry, sessionId, input)
      }
    },
  })
}
