// Cells mounted in the same render share a bounded read. Only in-flight reads are
// shared: an open round must still see new replies on its next poll.
export function groupRowRequests(call) {
  const pending = new Map()
  let queued = []
  let scheduled = false
  const flush = () => {
    scheduled = false
    const rooms = new Map()
    for (const entry of queued) {
      const list = rooms.get(entry.roomId) ?? []
      list.push(entry)
      rooms.set(entry.roomId, list)
    }
    queued = []
    for (const [roomId, entries] of rooms) {
      for (let start = 0; start < entries.length; start += 64) {
        const batch = entries.slice(start, start + 64)
        const settle = views => batch.forEach((entry, index) => {
          pending.delete(entry.key)
          entry.resolve(views?.[index] ?? null)
        })
        Promise.resolve().then(() => call('group-rows-batch', { roomId, ranges: batch.map(entry => entry.range) }))
          .then(result => settle(result?.views), () => settle(null))
      }
    }
  }
  return (roomId, from, to, anchor) => {
    const range = { from, ...(to === undefined ? {} : { to }), ...(anchor === undefined ? {} : { anchor }) }
    const key = JSON.stringify([roomId, from, to ?? null, anchor ?? null])
    if (pending.has(key)) return pending.get(key)
    let resolve
    const promise = new Promise(done => { resolve = done })
    pending.set(key, promise)
    queued.push({ key, roomId, range, resolve })
    if (!scheduled) { scheduled = true; queueMicrotask(flush) }
    return promise
  }
}
