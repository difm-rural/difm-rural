import React, { useEffect, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { supabase } from '../lib/supabase'
import { colors } from '../theme/tokens'

// "Recently filled near you": one total line, then one chip per category with
// its count ("Buildings & Maintenance · 4"), all over the last 30 days. The
// total is the sum of the chips, so the two always agree. Counts only, from a
// privacy-safe RPC (coarse grid, no addresses). Not tappable. Renders nothing
// when there's nothing to show.
//
// point / radius come from useNearbyBrowsing(): point may be null, radius may be 'any'.
export default function FilledNearbySummary({ point, radius }) {
  const [rows, setRows] = useState([])
  const near = !!point && radius !== 'any'

  useEffect(() => {
    let alive = true
    const geo = near ? { p_lat: point.latitude, p_lng: point.longitude, p_radius_km: radius } : {}
    supabase.rpc('filled_jobs_by_category', { ...geo, p_days: 30 }).then(({ data, error }) => {
      if (!alive) return
      if (!error && Array.isArray(data)) setRows(data.filter(r => r?.category && Number(r.filled) > 0))
    }).catch(() => {})
    return () => { alive = false }
  }, [near, point?.latitude, point?.longitude, radius])

  if (!rows.length) return null

  const count = rows.reduce((sum, r) => sum + Number(r.filled), 0)
  const summary = 'Filled in the last 30 days: ' + rows.map(r => `${r.category.replace(/&/g, 'and')} ${r.filled}`).join(', ')

  return (
    <View style={styles.wrap} accessible accessibilityLabel={summary}>
      <Text style={styles.title}>{near ? 'Recently filled near you' : 'Recently filled'}</Text>
      <Text style={styles.total}>
        {`${count} job${count === 1 ? '' : 's'} filled ${near ? 'near you' : 'across New Zealand'} in the last 30 days`}
      </Text>
      <View style={styles.chips}>
        {/* A View around one-line Text: a padded, bordered Text chip mis-measures on Android and
            grows taller, which squeezed the Home heading. */}
        {rows.map(r => <View key={r.category} style={styles.chip}>
          <Text style={styles.chipText} numberOfLines={1}>{`${r.category} · ${r.filled}`}</Text>
        </View>)}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap:  { marginTop: 12 },
  title: { fontSize: 16, fontWeight: '700', color: colors.textPrimary },
  total: { fontSize: 13, color: colors.textSecondary, marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  chipText: { fontSize: 12, color: colors.textSecondary },
  chip:  {
    // White, not green: these chips aren't tappable, and light green means "press me".
    backgroundColor: colors.white,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 6,
    paddingHorizontal: 12,
  },
})
