import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'
import { useUser } from './UserContext'
import { pushMode, readLocalMode, saveLocalMode, syncMode } from '../lib/modeSync'
import { registerModeController } from '../lib/modeSwitch'
import ModeSwitchToast from '../components/ModeSwitchToast'

// The Home mode (My Property / My Work), shared by every screen so the app
// frame can follow it (src/theme/modeTheme.js). Remembered per member under
// rc:home-mode:<userId>; signed out, or until the saved mode loads, it's Property.
// The Home toggle choice also syncs with the member's account, so the phone and
// the web console agree (src/lib/modeSync.js): on sign-in and whenever the app
// comes back to the front, the latest choice wins and an unsaved (offline)
// choice is pushed. Switches from notifications and referral links stay here.
const ModeContext = createContext({ mode: 'property', setMode: () => {} })

export function ModeProvider({ children }) {
  const { profile } = useUser()
  const owner = profile?.id || null
  const [mode, setModeState] = useState('property')
  // A choice made while the saved mode is still loading wins over the load.
  const revision = useRef(0)
  const ownerRef = useRef(owner)
  ownerRef.current = owner

  useEffect(() => {
    const current = ++revision.current
    setModeState('property')
    if (!owner) return
    const isCurrent = () => revision.current === current && ownerRef.current === owner
    // This phone's saved mode first (no wait), then the account's.
    readLocalMode(owner)
      .then(local => { if (local.stamp && isCurrent()) setModeState(local.stamp.mode) })
      .then(() => syncMode(owner, isCurrent))
      .then(next => { if (next && isCurrent()) setModeState(next) })
      .catch(() => {})
    const subscription = AppState.addEventListener('change', state => {
      if (state !== 'active') return
      const at = revision.current
      const stillCurrent = () => revision.current === at && ownerRef.current === owner
      syncMode(owner, stillCurrent).then(next => { if (next && stillCurrent()) setModeState(next) }).catch(() => {})
    })
    return () => subscription.remove()
  }, [owner])

  // via 'toggle' (Home) syncs to the account; 'entry' stays on this phone.
  const setMode = useCallback((value, via = 'toggle') => {
    revision.current++
    setModeState(value)
    const who = ownerRef.current
    if (!who) return
    const stamp = { mode: value, at: new Date().toISOString() }
    void saveLocalMode(who, stamp, via)
      .then(() => (via === 'toggle' ? pushMode(who, stamp) : null))
      .catch(() => {})
  }, [])

  // Notification taps and referral links switch the mode through ensureMode()
  // (src/lib/modeSwitch.js), outside React.
  const modeRef = useRef(mode)
  modeRef.current = mode
  useEffect(() => registerModeController({ get: () => modeRef.current, set: next => setMode(next, 'entry') }), [setMode])

  return (
    <ModeContext.Provider value={{ mode, setMode }}>
      {children}
      <ModeSwitchToast />
    </ModeContext.Provider>
  )
}

export function useMode() {
  return useContext(ModeContext)
}
