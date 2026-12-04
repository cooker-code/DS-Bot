import assert from 'node:assert/strict'
import test from 'node:test'
import { groupRowRequests } from '../src/client/group-row-requests.js'
import { groupHistoryIndex } from '../src/host/group-history-index.js'

test('same-render group cells batch by room, deduplicate in flight and read open ranges afresh', async () => {
  const calls = [], releases = []
  const rows = groupRowRequests((endpoint, body) => {
    calls.push({ endpoint, body })
    return new Promise(resolve => releases.push(() => resolve({ views: body.ranges.map(range => ({ rows: [range.from], open: true })) })))
  })
  const one = rows('r', 1, undefined, 'a'), duplicate = rows('r', 1, undefined, 'a')
  const two = rows('r', 2), other = rows('other', 1)
  assert.equal(one, duplicate)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(calls.length, 2)
  assert.equal(calls[0].endpoint, 'group-rows-batch')
  assert.deepEqual(calls[0].body.ranges, [{ from: 1, anchor: 'a' }, { from: 2 }])
  releases.splice(0).forEach(release => release())
  assert.deepEqual((await Promise.all([one, two, other])).map(view => view.rows[0]), [1, 2, 1])
  const fresh = rows('r', 1, undefined, 'a')
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(calls.length, 3)
  releases.splice(0).forEach(release => release())
  await fresh
})

test('large mounts are bounded, and a failed batch can retry without a poisoned cache', async () => {
  const counts = []
  let fail = true
  const rows = groupRowRequests(async (endpoint, body) => {
    counts.push(body.ranges.length)
    if (fail) throw new Error('offline')
    return { views: body.ranges.map(() => ({ rows: ['recovered'] })) }
  })
  assert.deepEqual(await Promise.all(Array.from({ length: 130 }, (_, i) => rows('r', i))), Array(130).fill(null))
  assert.deepEqual(counts, [64, 64, 2])
  fail = false
  assert.deepEqual(await rows('r', 0), { rows: ['recovered'] })
})

test('anchor indexes preserve equal seq, task boundaries, combined scopes and revision invalidation', () => {
  const index = groupHistoryIndex()
  const book = { revision: 0, records: [
    { seq: 1, who: 'User', intakeId: 'intake-a' },
    { seq: 2, who: 'User', intakeId: 'intake-a' },
    { event: 'anchor', id: 'plain', from: 1 },
    { event: 'anchor', id: 'a', from: 1, scopeKeys: ['task:a'] },
    { event: 'anchor', id: 'b', from: 2, scopeKeys: ['task:b'] },
    { event: 'anchor', id: 'mixed', from: 3, scopeKeys: ['task:a', 'task:b'] },
    { event: 'round', from: 1, calledIds: ['dev'] },
  ] }
  const first = index(book)
  assert.equal(first.firstIntakes.get('intake-a'), 1)
  assert.equal(index(book), first)
  assert.equal(first.byId.get('plain').next, 1)
  assert.equal(first.byId.get('a').next, 3)
  assert.equal(first.byId.get('b').next, 3)
  assert.equal(first.byId.get('mixed').next, undefined)
  assert.equal(first.nextFrom(1), 2)
  book.records.push({ event: 'anchor', id: 'last', from: 4, scopeKeys: ['task:a'] })
  book.revision++
  assert.notEqual(index(book), first)
  assert.equal(index(book).byId.get('mixed').next, undefined)
  book.records.pop(); book.revision++
  assert.equal(index(book).byId.has('last'), false)
})
