import React, { useEffect, useState } from 'react'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { colors } from '../theme/tokens'
import Icon from './Icon'
import { capabilityGroups, isGroupExpanded, selectedSkillGroups } from '../lib/capabilityGroups'

// Provider capability selector — the detailed skill layer, grouped by the shared
// browse category. Selected capabilities are stored in profiles.skills (text[]).
//
// collapsible: each category gets a "Category · X selected" header that opens
//   and closes it; it starts open when something in it is selected or `query`
//   is set.
// query: filters capabilities across every category (lib/capabilityGroups).
export default function CapabilityPicker({ selected = [], onToggle, collapsible = false, query = '' }) {
  const [overrides, setOverrides] = useState({})
  // A new search starts from the defaults again (matching groups open).
  useEffect(() => { setOverrides({}) }, [query])
  const groups = capabilityGroups(selected, query)

  if (!groups.length) {
    return <Text style={styles.empty}>No skills match “{query.trim()}”.</Text>
  }

  return (
    <View>
      {groups.map(group => {
        const open = !collapsible || isGroupExpanded(group, overrides)
        return (
          <View key={group.category} style={styles.group}>
            {collapsible ? (
              <TouchableOpacity
                style={styles.groupHeader}
                onPress={() => setOverrides(o => ({ ...o, [group.category]: !open }))}
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
                accessibilityLabel={`${group.category}, ${group.selectedCount} selected`}>
                <Text style={styles.groupTitle}>
                  {group.category}
                  <Text style={styles.groupCount}> · {group.selectedCount} selected</Text>
                </Text>
                <Icon name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textMuted} />
              </TouchableOpacity>
            ) : (
              <Text style={[styles.groupTitle, styles.groupTitleStatic]}>{group.category}</Text>
            )}
            {open && (
              <View style={styles.chipGrid}>
                {group.caps.map(cap => {
                  const isSel = selected.includes(cap)
                  return (
                    <TouchableOpacity
                      key={cap}
                      style={[styles.chip, isSel && styles.chipSelected]}
                      onPress={() => onToggle(cap)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: isSel }}
                      accessibilityLabel={cap}>
                      {isSel && <Icon name="checkmark" size={14} color={colors.white} />}
                      <Text style={[styles.chipText, isSel && styles.chipTextSelected]}>{cap}</Text>
                    </TouchableOpacity>
                  )
                })}
              </View>
            )}
          </View>
        )
      })}
    </View>
  )
}

// Read-only: only the selected skills, grouped by category, as compact chips.
export function CapabilitySummary({ selected = [] }) {
  return (
    <View>
      {selectedSkillGroups(selected).map(group => (
        <View key={group.category} style={styles.summaryGroup}>
          <Text style={styles.summaryTitle}>{group.category}</Text>
          <View style={styles.summaryGrid}>
            {group.caps.map(cap => (
              <View key={cap} style={styles.summaryChip}><Text style={styles.summaryChipText}>{cap}</Text></View>
            ))}
          </View>
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  group:            { marginBottom: 12 },
  groupHeader:      { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44, gap: 8 },
  groupTitle:       { flex: 1, fontSize: 14, fontWeight: '700', color: colors.textPrimary },
  groupTitleStatic: { color: colors.primary, fontSize: 13, marginBottom: 8 },
  groupCount:       { fontWeight: '500', color: colors.textMuted },
  chipGrid:         { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  // Unselected: outline. Selected: solid brand green, white text + tick
  // (white on #2d6a4f is about 6.7:1, above the 4.5:1 AA minimum).
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 36,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 18,
    backgroundColor: colors.white,
    borderWidth: 1.5,
    borderColor: colors.border,
  },
  chipSelected:     { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText:         { fontSize: 13, color: colors.textPrimary, fontWeight: '600' },
  chipTextSelected: { color: colors.white },
  empty:            { fontSize: 14, color: colors.textMuted, paddingVertical: 8 },

  summaryGroup:     { marginBottom: 10 },
  summaryTitle:     { fontSize: 12, fontWeight: '700', color: colors.textMuted, marginBottom: 6 },
  summaryGrid:      { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  summaryChip:      { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14, backgroundColor: colors.primaryLight },
  summaryChipText:  { fontSize: 12, fontWeight: '600', color: colors.primaryDark },
})
