import React, { useEffect, useRef, useState } from 'react'
import { Animated, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import Icon from './Icon'
import NavRow from './NavRow'
import { colors, radius, spacing, touchTarget, typography } from '../theme/tokens'
import {
  PATCH_KINDS, PATCH_STAT_LABELS, patchAccessibilityLabel, patchFooter, patchVerdict, quietPatch,
} from '../../shared/patchSummary'

// "Your patch this week" (Home, My Work). A full-width Work card (white, card
// radius, hairline border — the same frame as Activity's posted-job card) in
// the jobs (wanted, amber) colours. Numbers come from useAreaSummary().
//
// Props: summary (shared/patchSummary AreaSummary), hasLocation, onOpenStat(kind),
// onOpenSettings(), plus loading / error / onRetry for the other states.
export default function PatchSummaryCard({ summary, loading, error, onRetry, hasLocation = true, onOpenStat, onOpenSettings }) {
  const [expanded,setExpanded] = useState(false)
  if (error && !summary) return <PatchSummaryError onRetry={onRetry} />
  if (loading || !summary) return <PatchSummarySkeleton />

  const quiet=quietPatch(summary,hasLocation)
  const values = { new: summary.new_nearby, offered: summary.offered, need_offer: summary.need_offer }
  return (
    <View style={styles.card}>
      <View style={styles.kickerRow} accessibilityRole="header">
        <Icon name="location-outline" size={15} color={colors.jobIcon} />
        <Text style={styles.kicker}>Your patch this week</Text>
      </View>
      <Text style={styles.verdict} accessibilityLabel={patchAccessibilityLabel(summary)}>
        {hasLocation ? patchVerdict(summary) : 'Add your location to see jobs near you'}
      </Text>

      {quiet&&<TouchableOpacity style={styles.toggle} accessibilityRole="button" accessibilityState={{expanded}}
        onPress={()=>setExpanded(!expanded)}>
        <Text style={styles.toggleText}>{expanded?'Hide details':'Show details'}</Text>
      </TouchableOpacity>}
      {(!quiet||expanded)&&<>
      <View style={styles.stats}>
        {PATCH_KINDS.map(kind => (
          <TouchableOpacity key={kind} style={styles.stat} onPress={() => onOpenStat?.(kind)} activeOpacity={0.8}
            accessibilityRole="button" accessibilityLabel={`${PATCH_STAT_LABELS[kind]}: ${values[kind]}. Show these jobs`}>
            <Text style={styles.statNumber}>{values[kind]}</Text>
            <Text style={styles.statLabel} numberOfLines={2}>{PATCH_STAT_LABELS[kind]}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <TouchableOpacity style={styles.footer} onPress={onOpenSettings} accessibilityRole="button"
        accessibilityLabel="Change your travel area and the work you do">
        <Text style={styles.footerText}>{patchFooter(summary)}</Text>
        <Icon name="chevron-forward" size={15} color={colors.jobInk} />
      </TouchableOpacity>
      </>}
    </View>
  )
}

// Shown instead of the card when the provider hasn't said what work they do
// and hasn't offered on anything lately.
export function PatchPromptCard({ onPress }) {
  return (
    <NavRow icon="construct-outline" title="Tell us what work you do to see local jobs" onPress={onPress}
      theme={{ tint: colors.jobFill, tintBorder: colors.jobLine, ink: colors.jobInk }} style={styles.prompt} />
  )
}

function Pulse({ style }) {
  const opacity = useRef(new Animated.Value(0.4)).current
  useEffect(() => {
    const anim = Animated.loop(Animated.sequence([
      Animated.timing(opacity, { toValue: 0.8, duration: 700, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 0.4, duration: 700, useNativeDriver: true }),
    ]))
    anim.start()
    return () => anim.stop()
  }, [])
  return <Animated.View style={[styles.bone, style, { opacity }]} />
}

export function PatchSummarySkeleton() {
  return (
    <View style={styles.card} accessible accessibilityLabel="Loading your patch this week">
      <Pulse style={{ width: 140, height: 12 }} />
      <Pulse style={{ width: '80%', height: 18, marginTop: spacing.md }} />
      <View style={styles.stats}>
        {PATCH_KINDS.map(kind => <Pulse key={kind} style={styles.statBone} />)}
      </View>
      <Pulse style={{ width: '60%', height: 12, marginTop: spacing.md }} />
    </View>
  )
}

function PatchSummaryError({ onRetry }) {
  return (
    <View style={[styles.card, styles.errorCard]}>
      <Icon name="cloud-offline-outline" size={18} color={colors.textSecondary} />
      <Text style={styles.errorText}>Couldn’t load jobs near you.</Text>
      <TouchableOpacity onPress={onRetry} style={styles.retry} accessibilityRole="button" accessibilityLabel="Try loading jobs near you again">
        <Text style={styles.retryText}>Retry</Text>
      </TouchableOpacity>
    </View>
  )
}

const styles = StyleSheet.create({
  card: {
    width: '100%',
    backgroundColor: colors.white,
    borderRadius: radius.card,
    borderWidth: 0.5,
    borderColor: colors.border,
    padding: spacing.lg,
    marginBottom: spacing.md,
  },
  kickerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  kicker: { fontSize: typography.sizeXs, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase', color: colors.jobInk },
  verdict: { fontSize: typography.sizeLg, fontWeight: '700', color: colors.textPrimary, marginTop: spacing.sm, lineHeight: 22 },

  toggle:{minHeight:touchTarget.minHeight,justifyContent:'center'},
  toggleText:{fontWeight:'600',color:colors.jobInk},
  stats: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  // Tappable, so filled (the jobs tint); display-only tiles would be white.
  stat: {
    flex: 1,
    minHeight: touchTarget.minHeight + 20,
    backgroundColor: colors.jobFill,
    borderWidth: 1,
    borderColor: colors.jobLine,
    borderRadius: radius.md,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    justifyContent: 'center',
  },
  statNumber: { fontSize: typography.sizeXl, fontWeight: '800', color: colors.jobInk },
  statLabel: { fontSize: typography.sizeXs, color: colors.textPrimary, marginTop: 2 },
  statBone: { flex: 1, height: touchTarget.minHeight + 20, borderRadius: radius.md },

  footer: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.md, minHeight: touchTarget.minHeight },
  footerText: { flex: 1, fontSize: typography.sizeSm, color: colors.jobInk, lineHeight: 18 },

  bone: { backgroundColor: colors.border, borderRadius: radius.sm },

  errorCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  errorText: { flex: 1, fontSize: typography.sizeSm, color: colors.textSecondary },
  retry: { minHeight: touchTarget.minHeight, paddingHorizontal: spacing.md, justifyContent: 'center' },
  retryText: { fontSize: typography.sizeSm, fontWeight: '700', color: colors.primary },

  prompt: { marginBottom: spacing.md },
})
