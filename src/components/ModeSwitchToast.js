import React, { useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Icon from './Icon'
import { onModeSwitched, modeSwitchMessage } from '../lib/modeSwitch'
import { MODE_ICONS, modeTheme } from '../theme/modeTheme'

// A 2-second banner when a notification tap or link switches the Home mode
// ("Switched to My Work"). Shown only when the mode actually changed. The app
// has no shared toast, so this is a plain banner over the top of the screen.
export const MODE_TOAST_MS = 2000

export default function ModeSwitchToast() {
  const insets = useSafeAreaInsets()
  const [mode, setMode] = useState(null)
  const timer = useRef(null)

  useEffect(() => {
    const unsubscribe = onModeSwitched(next => {
      setMode(next)
      AccessibilityInfo.announceForAccessibility?.(modeSwitchMessage(next))
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setMode(null), MODE_TOAST_MS)
    })
    return () => { unsubscribe(); clearTimeout(timer.current) }
  }, [])

  if (!mode) return null
  const theme = modeTheme(mode)
  return (
    <View pointerEvents="none" style={[styles.wrap, { top: insets.top + 8 }]}>
      <View style={[styles.toast, { backgroundColor: theme.dark }]}>
        <Icon name={MODE_ICONS[mode]} size={16} color={theme.onPrimary} />
        <Text style={[styles.text, { color: theme.onPrimary }]}>{modeSwitchMessage(mode)}</Text>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap:  { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 1000, elevation: 10 },
  toast: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 20 },
  text:  { fontSize: 14, fontWeight: '700' },
})
