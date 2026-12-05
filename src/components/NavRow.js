import React from 'react'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import Icon from './Icon'
import { colors } from '../theme/tokens'

// A tappable row that opens somewhere else: light green fill (= "tap me"),
// leading icon, title, optional subtitle, chevron. Home's "My Property Network"
// row and its "On the go" items use it, so they look and press the same.
export default function NavRow({ icon, title, subtitle, onPress, accessibilityLabel, style }) {
  return (
    <TouchableOpacity style={[styles.row, style]} accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || (subtitle ? `${title}. ${subtitle}` : title)} onPress={onPress}>
      <Icon name={icon} size={20} color={colors.primary} />
      <View style={styles.text}>
        <Text style={styles.title} numberOfLines={1}>{title}</Text>
        {!!subtitle && <Text style={styles.subtitle} numberOfLines={1}>{subtitle}</Text>}
      </View>
      <Icon name="chevron-forward" size={18} color={colors.primary} />
    </TouchableOpacity>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 14, backgroundColor: colors.primaryLight, borderRadius: 12 },
  text: { flex: 1, minWidth: 0 },
  title: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  subtitle: { fontSize: 13, color: colors.textSecondary, marginTop: 2 },
})
