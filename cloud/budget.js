const MiB = 2 ** 20
const GiB = 1024 * MiB
export const block = 4 * MiB
export const pairLimit = GiB
// One shared authority per deployment. Charge whole blocks up front. Lost,
// unused and expired credit is never refunded across hibernation or crashes.
export function reserve(store, kind, now = Date.now()) {
  const day = new Date(now).toISOString().slice(0, 10)
  const month = day.slice(0, 7)
  const relay = kind === 'relay'
  if (!relay && kind !== 'turn') return false
  const charge = relay ? block : 1
  const state = store.get(kind) || {}
  if (state.day !== day) {
    state.day = day
    state.today = 0
  }
  if (state.month !== month) {
    state.month = month
    state.total = 0
  }
  if (
    state.today + charge > (relay ? 8 * GiB : 20) ||
    state.total + charge > (relay ? 100 * GiB : 150)
  )
    return false
  state.today += charge
  state.total += charge
  store.put(kind, state)
  return true
}
export function charge(bytes) {
  if (!Number.isSafeInteger(bytes) || bytes < 41 || bytes > 65536)
    throw Error('Invalid frame')
  return Math.max(1024, bytes)
}
