// Android user agents typically contain "Linux" before "Android".
// Check specific platforms first, including tablets requesting desktop sites.
export function deviceLabel({
  userAgent = '',
  userAgentData,
  maxTouchPoints = 0,
}) {
  const ua = userAgent
  const platform = userAgentData?.platform
  if (/iPhone|iPod/i.test(ua)) return 'iPhone'
  if (/iPad/i.test(ua) || (/Macintosh/i.test(ua) && maxTouchPoints > 1))
    return 'iPad'
  if (/Android/i.test(ua) || platform === 'Android') {
    if (/Mobile/i.test(ua) || userAgentData?.mobile) return 'Android phone'
    return 'Android device'
  }
  if (/CrOS/i.test(ua) || platform === 'Chrome OS') return 'Chromebook'
  if (/Windows/i.test(ua) || platform === 'Windows') return 'Windows PC'
  if (/Macintosh/i.test(ua) || platform === 'macOS') return 'Mac'
  if (/Mobile/i.test(ua) || userAgentData?.mobile) return 'Phone'
  if (/Linux/i.test(ua) && !maxTouchPoints) return 'Linux PC'
  return 'Device'
}
