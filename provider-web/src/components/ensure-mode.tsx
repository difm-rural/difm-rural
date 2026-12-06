'use client'

import { useEffect } from 'react'
import type { HomeMode } from '@shared/homeMode'
import { useMode } from './mode-provider'

// Opening a job, booking, listing or enquiry puts the console in the mode that
// fits the member's role in it (own job → My Property, someone else's → My Work,
// …). Switches only when different (the switch refreshes the router cache, so
// tabs opened next show the new mode); AppShell's ModeSwitchToast says so. This
// stays on this device: only the Home toggle is the member's saved choice.
export function EnsureMode({ mode }: { mode: HomeMode }) {
  const { mode: current, setMode } = useMode()
  useEffect(() => {
    if (current !== mode) setMode(mode, 'entry')
  }, [current, mode, setMode])
  return null
}
