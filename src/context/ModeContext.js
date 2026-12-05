import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { homeMode, homeModeKey } from '../../shared/homeMode'
import { useUser } from './UserContext'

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

  return <ModeContext.Provider value={{ mode, setMode }}>{children}</ModeContext.Provider>
}

export function useMode() {
  return useContext(ModeContext)
}
