// Disposable views of an unchanged ledger book. The book remains the source of
// truth; reloads, appends and failed-write rollback invalidate these indexes.
export function groupHistoryIndex() {
  const cache = new WeakMap()
  return book => {
    const known = cache.get(book)
    if (known?.revision === book.revision) return known
    const anchors = [], byId = new Map(), rounds = [], firstIntakes = new Map()
    for (const record of book.records) {
      if (record.intakeId && record.who === 'User' && !record.botId && !record.kind && record.reminderFor === undefined && !firstIntakes.has(record.intakeId))
        firstIntakes.set(record.intakeId, record.seq)
      if (record.event === 'anchor') {
        const entry = { record, next: undefined }
        anchors.push(entry)
        if (!byId.has(record.id)) byId.set(record.id, entry)
      } else if (record.event === 'round') rounds.push(record)
    }
    const nextScope = new Map()
    for (let i = anchors.length - 1; i >= 0; i -= 1) {
      const entry = anchors[i], keys = entry.record.scopeKeys
      entry.next = !keys ? anchors[i + 1]?.record.from : keys.length === 1 ? nextScope.get(keys[0]) : undefined
      for (const key of keys ?? []) nextScope.set(key, entry.record.from)
    }
    const starts = anchors.map(entry => entry.record.from).filter(Number.isFinite).sort((a, b) => a - b)
    const nextFrom = from => {
      let lo = 0, hi = starts.length
      while (lo < hi) {
        const mid = (lo + hi) >>> 1
        if (starts[mid] <= from) lo = mid + 1
        else hi = mid
      }
      return starts[lo]
    }
    const value = { revision: book.revision, byId, rounds, firstIntakes, nextFrom }
    cache.set(book, value)
    return value
  }
}
