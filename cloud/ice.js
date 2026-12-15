export const stun = [
  { urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.cloudflare.com:443'] },
]
export async function credentials(env, post = fetch) {
  if (
    !env.TURN_KEY_ID ||
    !env.TURN_KEY_API_TOKEN ||
    env.DISABLE_TURN === 'true'
  )
    return stun
  try {
    const response = await post(
      'https://rtc.live.cloudflare.com/v1/turn/keys/' +
        encodeURIComponent(env.TURN_KEY_ID) +
        '/credentials/generate-ice-servers',
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + env.TURN_KEY_API_TOKEN,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ttl: 300 }),
        signal: AbortSignal.timeout(4000),
      },
    )
    if (!response.ok) return stun
    const { iceServers } = await response.json()
    const turn = []
    for (const entry of iceServers) {
      const urls = [entry.urls]
        .flat()
        .filter((url) =>
          /^turns?:turn\.cloudflare\.com:(3478|443|5349|80)(\?transport=(tcp|udp))?$/.test(
            url,
          ),
        )
      if (urls.length && entry.username && entry.credential)
        turn.push({
          urls,
          username: entry.username,
          credential: entry.credential,
        })
    }
    return [...stun, ...turn]
  } catch {
    return stun
  }
}
