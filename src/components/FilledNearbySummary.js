import React, { useEffect, useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { supabase } from '../lib/supabase'
import { colors } from '../theme/tokens'

// "Recently filled near you": one total line, then one chip per category with
// its count ("Buildings & Maintenance · 4"). Counts only, from privacy-safe
// RPCs (coarse grid, no addresses). Not tappable. Renders nothing when there's
// nothing to show.
//
// point / radius come from useNearbyBrowsing(): point may be null, radius may be 'any'.
export default function FilledNearbySummary({ point, radius }) {
  const [rows, setRows] = useState([])
  const [count, setCount] = useState(0)
  const near = !!point && radius !== 'any'

  useEffect(() => {
    let alive = true
    const geo = near ? { p_lat: point.latitude, p_lng: point.longitude, p_radius_km: radius } : {}
    Promise.all([
      supabase.rpc('filled_jobs_by_category', geo),
      supabase.rpc('filled_jobs_count', geo),
    ]).then(([byCategory, total]) => {
      if (!alive) return
      if (!byCategory.error && Array.isArray(byCategory.data)) setRows(byCategory.data.filter(r => r?.category && Number(r.filled) > 0))
      if (!total.error && typeof total.data === 'number') setCount(total.data)
    }).catch(() => {})
    return () => { alive = false }
  }, [near, point?.latitude, point?.longitude, radius])

  if (!rows.length) return null

  const summary = 'Filled this month: ' + rows.map(r => `${r.category.replace(/&/g, 'and')} ${r.filled}`).join(', ')

  return (
    <View style={styles.wrap} accessible accessibilityLabel={summary}>
      <Text style={styles.title}>{near ? 'Recently filled near you' : 'Recently filled'}</Text>
      {count > 0 && (
        <Text style={styles.total}>
          {`${count} job${count === 1 ? '' : 's'} filled ${near ? 'near you' : 'across New Zealand'} this month`}
        </Text>
      )}
      <View style={styles.chips}>
        {rows.map(r => <Text key={r.category} style={styles.chip}>{`${r.category} · ${r.filled}`}</Text>)}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  wrap:  { marginTop: 12 },
  title: { fontSize: 16, fontWeight: '700', color: colors.textPrimary },
  total: { fontSize: 13, color: colors.textSecondary, marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  chip:  {
    fontSize: 12,
    color: colors.textSecondary,
    backgroundColor: colors.primaryLight,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 999,
    paddingVertical: 6,
    paddingHorizontal: 12,
    overflow: 'hidden',
  },
})
