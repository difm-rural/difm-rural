import React from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Icon from './Icon'
import { HOME_MODES } from '../../shared/homeMode'
import { useMode } from '../context/ModeContext'
import { MODE_ICONS, modeTheme } from '../theme/modeTheme'

// Full-width bar at the top of the Jobs, Listings and Activity tabs saying
// which Home mode you're in ("MY WORK · Offering help"). Display only: the mode
// is switched on Home. Not on Home (its toggle does this) or Account (neutral).
//
//   topInset  safe-area height to pad above the bar. The band stays the page
//             colour so the dark status-bar icons stay readable on the notch.
export default function ModeStrip({ topInset = null }) {
  const { mode } = useMode()
  const theme = modeTheme(mode)
  const item = HOME_MODES.find(entry => entry.id === mode) || HOME_MODES[0]
  return (
    <View style={topInset != null ? { paddingTop: topInset, backgroundColor: theme.page } : null}>
      <View style={[styles.bar, { backgroundColor: theme.dark }]} accessible accessibilityRole="text" accessibilityLabel={item.strip}>
        <Icon name={MODE_ICONS[item.id]} size={14} color={theme.onPrimary} />
        <Text style={[styles.label, { color: theme.onPrimary }]}>{item.strip}</Text>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  bar:   { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 20, paddingVertical: 6, width: '100%' },
  label: { fontSize: 13, fontWeight: '600' },
})
