import React from 'react'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import Icon from './Icon'
import { colors } from '../theme/tokens'

// A tappable row that opens somewhere else: light green fill (= "tap me"),
// leading icon, title, optional subtitle, chevron. Home's "My Property Network"
// row and the "On the go" items (Home, Jobs tab) use it, so they look and press
// the same, and so do the "Needs attention" items. `attention` adds the accent
// dot for "waiting on you". The title stays on one line (ellipsis); the
// subtitle wraps so the action or status is always readable. `theme` (a
// MODE_THEMES palette, from useModeTheme) recolours the row for the app frame:
// tint fill, tintBorder border, ink icon + title. Without it, brand green.
export default function NavRow({ icon, title, subtitle, attention = false, onPress, accessibilityLabel, style, theme }) {
  const iconColor = theme ? theme.ink : colors.primary
  return (
    <TouchableOpacity style={[styles.row, theme && { backgroundColor: theme.tint, borderWidth: 1, borderColor: theme.tintBorder }, style]} accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || (subtitle ? `${title}. ${subtitle}` : title)} onPress={onPress}>
      <Icon name={icon} size={20} color={iconColor} />
      <View style={styles.text}>
        <Text style={[styles.title, theme && { color: theme.ink }]} numberOfLines={1}>{title}</Text>
        {!!subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
      </View>
      {attention && <View style={styles.dot} accessibilityElementsHidden importantForAccessibility="no" />}
      <Icon name="chevron-forward" size={18} color={iconColor} />
    </TouchableOpacity>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 14, backgroundColor: colors.primaryLight, borderRadius: 12 },
  text: { flex: 1, minWidth: 0 },
  title: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  subtitle: { fontSize: 13, color: colors.textSecondary, marginTop: 2 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
})
