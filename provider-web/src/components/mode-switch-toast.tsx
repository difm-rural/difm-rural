'use client'

import { useEffect } from 'react'
import { HOME_MODES } from '@shared/homeMode'
import { useMode } from './mode-provider'

export const MODE_TOAST_MS = 2000

// "Switched to My Work / My Property" for about 2s after a detail page changes
// the mode. The polite live region is always mounted so screen readers hear it.
export function ModeSwitchToast() {
  const { notice, clearNotice } = useMode()
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(clearNotice, MODE_TOAST_MS)
    return () => clearTimeout(timer)
  }, [notice, clearNotice])
  const label = notice ? HOME_MODES.find(item => item.id === notice.mode)?.label : null
  return <div className="mode-toast-region" role="status" aria-live="polite">
    {label && <p className="mode-toast" key={notice?.at}>Switched to {label}</p>}
  </div>
}
