import test from 'node:test'
import assert from 'node:assert/strict'
import { reserve, block, charge, pairLimit } from './budget.js'
import { Batch, windowBytes } from '../protocol.js'
function memory() {
  const db = new Map()
  return {
    get: (k) => structuredClone(db.get(k)),
    put: (k, v) => db.set(k, structuredClone(v)),
  }
}
const day = 86400000,
  start = Date.UTC(2026, 11, 1)
test('relay accounting charges small frames, rejects malformed frames and stops at UTC boundaries', () => {
  const db = memory()
  assert.equal(charge(41), 1024)
  assert.equal(charge(65536), 65536)
  for (const n of [40, -1, 65537, NaN, 1.5]) assert.throws(() => charge(n))
  assert.equal(pairLimit, 2 ** 30)
  for (let d = 0; d <= 12; d++) {
    const today = start + d * day
    for (let i = 0; i < ((d === 12 ? 4 : 8) * 2 ** 30) / block; i++)
      assert.ok(reserve(db, 'relay', today))
    assert.equal(reserve(db, 'relay', today + day - 1), false)
  }
  assert.equal(reserve(db, 'relay', start + 14 * day), false)
  assert.equal(reserve(db, 'relay', start + 31 * day), true)
  assert.equal(reserve(db, 'other', start), false)
})
test('optional TURN issuance quota is independent and has daily and monthly bounds', () => {
  const db = memory()
  for (let n = 0; n < 150; n++) {
    const t = start + Math.floor(n / 20) * day
    assert.ok(reserve(db, 'turn', t))
    if (n % 20 === 19) assert.equal(reserve(db, 'turn', t), false)
  }
  assert.equal(reserve(db, 'turn', start + 9 * day), false)
  assert.ok(reserve(db, 'relay', start + 9 * day))
  assert.ok(reserve(db, 'turn', start + 31 * day))
})
test('approval covers only the sealed list in order', () => {
  const b = new Batch(),
    file = { name: 'a', size: 1, id: 'a'.repeat(24) },
    second = { ...file, id: 'b'.repeat(24) }
  b.append({ items: [file], first: true })
  b.append({ items: [second] })
  b.begin(file)
  b.approved = true
  assert.throws(() => b.append({ items: [file] }))
  b.begin(second)
  assert.ok(b.approved)
  b.begin(second)
  assert.equal(b.approved, false)
  for (const change of [{ name: 'b' }, { size: 2 }, { id: file.id }]) {
    b.append({ items: [file, second], first: true })
    b.begin(file)
    b.approved = true
    b.begin({ ...second, ...change })
    assert.equal(b.approved, false)
  }
  assert.throws(() => b.begin({ ...file, size: -1 }))
  assert.throws(() => b.append({ first: true, items: Array(17).fill(file) }))
})
test('sender window is bounded and aligned to acknowledgements', () => {
  assert.equal(windowBytes(0), 512 * 1024)
  assert.equal(windowBytes(1234567) % (128 * 1024), 0)
  assert.equal(windowBytes(1e9), 4 * 1024 ** 2)
})
