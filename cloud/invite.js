export const inviteTTL = 10 * 60 * 1000
export function expired(state, now = Date.now()) {
  return (
    state.role === 'host' && !state.paired && now - state.created >= inviteTTL
  )
}
