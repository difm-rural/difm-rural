// Background check for app (EAS) updates: when the app opens or comes back to
// the foreground, look for a new update, download it quietly, and report when
// one is ready so UpdateReadyBanner can offer "Restart". Never restarts by
// itself (someone may be halfway through a job or a message).

// At most one check per 10 minutes; a phone flicking in and out of the app on
// rural signal shouldn't hit the update server every time.
export const UPDATE_CHECK_GAP_MS = 10 * 60 * 1000

export function shouldCheckForUpdate(lastCheckedAt, now, gapMs = UPDATE_CHECK_GAP_MS) {
  return !lastCheckedAt || now - lastCheckedAt >= gapMs
}

// Returns true when a new update has been downloaded and is ready to apply.
// Any failure (offline, server down) just means "not this time".
export async function fetchUpdateIfAvailable(Updates) {
  try {
    const result = await Updates.checkForUpdateAsync()
    if (!result?.isAvailable) return false
    const fetched = await Updates.fetchUpdateAsync()
    return !!fetched?.isNew
  } catch {
    return false
  }
}
