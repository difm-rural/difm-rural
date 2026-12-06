import React from 'react'
import { StyleSheet, Text, View } from 'react-native'
import Icon from './Icon'
import { colors } from '../theme/tokens'

// Owner-only counts for a service listing (lib/listingPerformance). Styled like
// ListingPerformanceCard (jobs) so both read the same way.
function Metric({ value, label }) {
  return (
    <View style={styles.metric}>
      <Text style={styles.metricValue}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
    </View>
  )
}

// A 4th metric (website clicks) shows once there are any, or when the listing
// sends customers to the provider's own website (hasWebsite).
export default function ServicePerformanceCard({ performance, hasWebsite = false, style }) {
  if (!performance) return null
  const { views, viewsThisWeek, enquiries, bookings } = performance
  const websiteClicks = performance.websiteClicks || 0
  const showWebsite = websiteClicks > 0 || hasWebsite
  return (
    <View style={[styles.card, style]} accessibilityLabel={`Offering performance: ${views} views, ${enquiries} enquiries, ${bookings} bookings`}>
      <View style={styles.headingRow}>
        <View>
          <Text style={styles.eyebrow}>OFFERING PERFORMANCE</Text>
          {viewsThisWeek > 0 && <Text style={styles.week}>{viewsThisWeek} new view{viewsThisWeek === 1 ? '' : 's'} this week</Text>}
        </View>
        <Icon name="analytics-outline" size={22} color={colors.primary} />
      </View>
      <View style={styles.metrics}>
        <Metric value={views} label={`view${views === 1 ? '' : 's'}`} />
        <View style={styles.metricDivider} />
        <Metric value={enquiries} label={enquiries === 1 ? 'enquiry' : 'enquiries'} />
        <View style={styles.metricDivider} />
        <Metric value={bookings} label={`booking${bookings === 1 ? '' : 's'}`} />
        {showWebsite && <View style={styles.metricDivider} />}
        {showWebsite && <Metric value={websiteClicks} label={`website click${websiteClicks === 1 ? '' : 's'}`} />}
      </View>
      <Text style={styles.note}>Views count signed-in members who opened this offering, once each.</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.white, borderRadius: 12, borderWidth: 1, borderColor: colors.border, marginBottom: 16, overflow: 'hidden' },
  headingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', padding: 16, paddingBottom: 12 },
  eyebrow: { color: colors.accent, fontSize: 11, fontWeight: '800', letterSpacing: 0.9 },
  week: { color: colors.primary, fontSize: 13, fontWeight: '600', marginTop: 5 },
  metrics: { flexDirection: 'row', marginHorizontal: 16, borderRadius: 10, backgroundColor: colors.primaryLight, paddingVertical: 12 },
  metric: { flex: 1, alignItems: 'center', paddingHorizontal: 8 },
  metricValue: { color: colors.primary, fontSize: 24, fontWeight: '800' },
  metricLabel: { color: colors.textSecondary, fontSize: 12, marginTop: 2, textAlign: 'center' },
  metricDivider: { width: 1, backgroundColor: colors.border },
  note: { color: colors.textMuted, fontSize: 11, lineHeight: 16, paddingHorizontal: 16, paddingTop: 9, paddingBottom: 12 },
})
