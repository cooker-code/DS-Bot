// Opt-in scripted model responses for task-scoped Session validation.
export function taskSessionScript({ body, kind, me, text, tool }) {
  const messages = body.messages ?? [], raw = JSON.stringify(messages)
  if (!raw.includes('task-session-isolation-smoke')) return
  const content = message => typeof message?.content === 'string' ? message.content : JSON.stringify(message?.content ?? [])
  const last = messages.at(-1), value = content(last)
  const facts = [...new Set(raw.match(/TASK_[AB]_F1=[a-z0-9-]+/g) ?? [])]
  if (kind) {
    const fact = facts.join('; ') || 'No investigation fact has been read yet.'
    const note = [
      ['Goals', 'Continue task-session-isolation-smoke for the original task only.'],
      ['Constraints and preferences', 'Keep the task boundary; the outstanding action is publishing requirements.'],
      ['Progress', 'Verified the source file using read; requirement publication remains pending.'],
      ['Decisions', 'Reuse the verified investigation instead of reading it again.'],
      ['Facts to keep', fact], ['Open threads', 'Publish requirements after the pending input is handled.'],
      ['Next step', 'publish requirements'], ['Where to look', 'source read-1; original isolated source file'],
    ].map(([heading, value]) => `## ${heading}\n${value}`).join('\n\n')
    return [text(note)]
  }
  if (last?.role !== 'user') return [text('Task isolation fixture ACK')]
  const results = Array.isArray(last.content) && last.content.some(block => block.type === 'tool_result')
  if (me === 'Chief' && (body.tools ?? []).some(entry => entry.name === 'project_task')) {
    if (results) return [text('Task delegated for investigation.')]
    const marker = [...value.matchAll(/task-session-isolation-smoke [A-D]/g)].at(-1)
    const seq = marker?.[0].endsWith('A') ? /related-source-seq=(\d+)/.exec(value.slice(marker.index))?.[1] : undefined
    return [tool('project_task', { action: 'delegate', classificationReason: 'Read the isolated source and preserve its verified facts.', ...(seq ? { contextSources: [Number(seq)] } : {}) })]
  }
  if (me !== 'Assistant') return [text('Task isolation fixture ACK')]
  if (results) return [text('Read-1 complete. Keep the verified F1 and source; next action publish requirements. ' + facts.join('; '))]
  if (value.includes('phase=')) return [text('Phase handled. ' + facts.join('; ') + '; source read-1; next action publish requirements.')]
  const path = /isolation-source=(\/[^\s"\\]+)/.exec(raw)?.[1]
  if (path && (body.tools ?? []).some(entry => entry.name === 'read')) return [tool('read', { file_path: path })]
  return [text('Task isolation fixture ACK; ' + facts.join('; '))]
}
