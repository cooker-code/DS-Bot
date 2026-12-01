// One turn's public Codex reasoning. A readable summary and raw content are two
// representations of an item, not two consecutive thoughts. Prefer a summary
// in snapshots; once streaming starts, keep that source for the item's lifetime.
export class CodexReasoning {
  constructor(turnId) {
    this.turnId = turnId
    this.items = new Map()
    this.lastItem = undefined
  }

  update(method, params) {
    const snapshot = params.item
    const id = snapshot?.id ?? params.itemId
    if (typeof id !== 'string') return ''
    let item = this.items.get(id)
    if (item?.complete) return ''
    if (!item) {
      item = { summary: [], content: [], source: undefined, emitted: '' }
      this.items.set(id, item)
    }
    if (snapshot) {
      for (const source of ['summary', 'content']) {
        const parts = snapshot[source]
        if (!Array.isArray(parts)) continue
        parts.forEach((part, index) => {
          const text = typeof part === 'string' ? part : part?.text ?? ''
          // A catch-up start snapshot must not undo chunks already received.
          if (method === 'item/completed' || !item[source][index]?.startsWith(text)) item[source][index] = text
        })
      }
      if (!item.content.length && snapshot.text) item.content = [snapshot.text]
      item.complete = method === 'item/completed'
    } else {
      const source = method === 'item/reasoning/textDelta' ? 'content' : 'summary'
      const index = source === 'content' ? params.contentIndex : params.summaryIndex
      if (!Number.isInteger(index) || index < 0) return ''
      item[source][index] = (item[source][index] ?? '') + (params.delta ?? '')
    }
    const summary = joined(item.summary)
    const content = joined(item.content)
    item.source ??= summary ? 'summary' : content ? 'content' : undefined
    const text = item.source === 'summary' ? summary : content
    // Completed snapshots normally repeat the streamed prefix, sometimes with
    // an unstreamed tail. Only that tail belongs in DSH's append-only stream.
    if (!text.startsWith(item.emitted) || text.length === item.emitted.length) return ''
    const separator = this.lastItem !== undefined && this.lastItem !== id ? '\n\n' : ''
    const delta = separator + text.slice(item.emitted.length)
    item.emitted = text
    this.lastItem = id
    return delta
  }
}

function joined(parts) {
  const ready = []
  for (const part of parts) {
    if (part === undefined) break
    if (part !== '') ready.push(part)
  }
  return ready.join('\n\n')
}
