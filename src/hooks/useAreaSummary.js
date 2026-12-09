import { useCallback, useRef, useState } from 'react'
import { useFocusEffect } from '@react-navigation/native'
import { fetchAreaSummary } from '../lib/areaSummary'
import { useUser } from '../context/UserContext'

// Loads "Your patch this week" each time the screen gains focus. Keeps the
// last summary on screen while it refreshes, so the card doesn't flash back to
// the skeleton; `loading` is true only until the first answer. `hasLocation` is
// false once we know the profile has no location (the counts are then all 0).
// days: defaults to PATCH_DAYS (shared/patchSummary) via fetchAreaSummary. It
// reloads on focus, so returning from a job you just offered on shows the new count.
export default function useAreaSummary({ enabled = true, days } = {}) {
  const [summary, setSummary] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const { profile } = useUser()
  const revision = useRef(0)

  const reload = useCallback(async () => {
    const mine = ++revision.current
    setError(false)
    try {
      const next = await fetchAreaSummary(days)
      if (mine === revision.current) setSummary(next)
    } catch {
      if (mine === revision.current) setError(true)
    } finally {
      if (mine === revision.current) setLoading(false)
    }
  }, [days])

  useFocusEffect(useCallback(() => {
    if (enabled) reload()
    return () => { revision.current++ }
  }, [enabled, reload]))

  const hasLocation = !profile || (profile.latitude != null && profile.longitude != null)
  return { summary, loading: enabled && loading && !summary, error, reload, hasLocation }
}
