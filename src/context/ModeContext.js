import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { homeMode, homeModeKey } from '../../shared/homeMode'
import { useUser } from './UserContext'
import { registerModeController } from '../lib/modeSwitch'
import ModeSwitchToast from '../components/ModeSwitchToast'

// The Home mode (My Property / My Work), shared by every screen so the app
// frame can follow it (src/theme/modeTheme.js). Remembered per member under
// rc:home-mode:<userId>; signed out, or until the saved mode loads, it's Property.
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
    AsyncStorage.getItem(homeModeKey(owner)).then(value => {
      if (revision.current === current) setModeState(homeMode(value))
    }).catch(() => {})
  }, [owner])

  const setMode = useCallback(value => {
    revision.current++
    setModeState(value)
    if (ownerRef.current) void AsyncStorage.setItem(homeModeKey(ownerRef.current), value).catch(() => {})
  }, [])

  // Notification taps and referral links switch the mode through ensureMode()
  // (src/lib/modeSwitch.js), outside React.
  const modeRef = useRef(mode)
  modeRef.current = mode
  useEffect(() => registerModeController({ get: () => modeRef.current, set: setMode }), [setMode])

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
