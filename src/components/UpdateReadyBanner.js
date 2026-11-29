import React, { useEffect, useRef, useState } from 'react'
import { AppState, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import * as Updates from 'expo-updates'
import { colors, spacing } from '../theme/tokens'
import { markRestartingForUpdate } from '../lib/restartFlag'
import { fetchUpdateIfAvailable, shouldCheckForUpdate } from '../lib/updateCheck'

// "Update ready – Restart": shown once a new app update has downloaded in the
// background (see lib/updateCheck.js). Restart applies it now; Later hides the
// banner until the app next comes back to the foreground. Off in development
// and in builds without updates.
export default function UpdateReadyBanner() {
  const insets = useSafeAreaInsets()
  const [ready, setReady] = useState(false)
  const [hidden, setHidden] = useState(false)
  const [restarting, setRestarting] = useState(false)
  const lastChecked = useRef(0)
  const readyRef = useRef(false)

  useEffect(() => {
    if (__DEV__ || !Updates.isEnabled) return undefined
    let alive = true
    async function check() {
      // Already downloaded: just show it again on return to the app.
      if (readyRef.current) { setHidden(false); return }
      const now = Date.now()
      if (!shouldCheckForUpdate(lastChecked.current, now)) return
      lastChecked.current = now
      const isReady = await fetchUpdateIfAvailable(Updates)
      if (alive && isReady) { readyRef.current = true; setReady(true); setHidden(false) }
    }
    check()
    const sub = AppState.addEventListener('change', state => { if (state === 'active') check() })
    return () => { alive = false; sub.remove() }
  }, [])

  if (!ready || hidden) return null

  async function restart() {
    if (restarting) return
    setRestarting(true)
    await markRestartingForUpdate()
    try { await Updates.reloadAsync() } catch { setRestarting(false) }
  }

  return (
    // Sits just above the tab bar (60 + bottom inset, see AppNavigator).
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: insets.bottom + 60 + spacing.sm }]}>
      <View style={styles.banner} accessibilityRole="alert">
        <Text style={styles.text}>Update ready</Text>
        <TouchableOpacity onPress={() => setHidden(true)} accessibilityRole="button" accessibilityLabel="Update later" style={styles.later}>
          <Text style={styles.laterText}>Later</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={restart} disabled={restarting} accessibilityRole="button" accessibilityLabel="Restart to update" style={styles.restart}>
          <Text style={styles.restartText}>{restarting ? 'Restarting…' : 'Restart'}</Text>
        </TouchableOpacity>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap:        { position: 'absolute', left: 0, right: 0, paddingHorizontal: 16 },
  banner:      { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.primaryDark, borderRadius: 12, paddingLeft: 16, paddingRight: 6, paddingVertical: 6, minHeight: 52, shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 4 },
  text:        { flex: 1, fontSize: 15, fontWeight: '600', color: colors.white },
  later:       { minHeight: 44, paddingHorizontal: 10, justifyContent: 'center' },
  laterText:   { fontSize: 14, color: colors.primaryMuted, fontWeight: '600' },
  restart:     { minHeight: 40, paddingHorizontal: 16, justifyContent: 'center', borderRadius: 8, backgroundColor: colors.white },
  restartText: { fontSize: 14, fontWeight: '700', color: colors.primaryDark },
})
