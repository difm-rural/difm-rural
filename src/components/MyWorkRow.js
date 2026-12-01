import React from 'react'
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { colors, touchTarget } from '../theme/tokens'
import { categoryImage } from '../lib/categoryImages'
import { categoryVisual } from './JobServiceCard'
import JobPrimaryImage, { showJobPrimaryMedia } from './JobPrimaryImage'
import ThumbImage from './ThumbImage'
import Icon from './Icon'

// One status row for your own work on the Jobs tab ("Your open jobs" /
// "Your offers"): a small image, the title, where it stands and a status pill.
// Same idea as the "On the go" rows: where things stand, not browse info.
//
// pill.tone: 'action' (something to look at), 'muted' (nothing yet),
// 'offer' (your offer, waiting on the poster).
export default function MyWorkRow({ title, photoUrl, category, jobId, line, pill, subline, needsAction, onPress, isLast }) {
  const cat = categoryVisual(category)
  const catImg = categoryImage(category)
  const tone = TONES[pill?.tone] || TONES.muted

  return (
    <TouchableOpacity
      style={[styles.row, !isLast && styles.rowBorder]}
      onPress={onPress}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${pill?.label || ''}${subline ? ', ' + subline : ''}`}>

      <View style={styles.mediaWrap}>
        {/* Fixed-size frame; images fill it with explicit width/height so a
            bundled image's built-in size can't set the row's size. */}
        <View style={styles.media} accessible={false}>
          {photoUrl ? (
            <ThumbImage uri={photoUrl} style={styles.mediaFill} resizeMode="cover" />
          ) : (
            <>
              {catImg ? (
                <Image source={catImg} style={styles.mediaFill} resizeMode="cover" />
              ) : (
                <View style={[StyleSheet.absoluteFill, styles.iconTile, { backgroundColor: cat.bg }]}>
                  <Icon name={cat.icon} size={24} color={cat.fg} />
                </View>
              )}
              {/* Covers the art once the job's private primary photo loads. */}
              {showJobPrimaryMedia && !!jobId && <JobPrimaryImage jobId={jobId} style={styles.mediaFill} />}
            </>
          )}
        </View>
        {needsAction && <View style={styles.dot} />}
      </View>

      <View style={styles.content}>
        <Text style={styles.title} numberOfLines={1}>{title}</Text>
        {!!line && <Text style={styles.line} numberOfLines={1}>{line}</Text>}
        {!!pill?.label && (
          <View style={[styles.pill, { backgroundColor: tone.bg }]}>
            <Text style={[styles.pillText, { color: tone.fg }]} numberOfLines={1}>{pill.label}</Text>
          </View>
        )}
        {!!subline && <Text style={styles.line} numberOfLines={1}>{subline}</Text>}
      </View>

      <Icon name="chevron-forward" size={16} color={colors.textMuted} />
    </TouchableOpacity>
  )
}

const TONES = {
  action: { bg: colors.primaryLight, fg: colors.primary },
  muted:  { bg: colors.background,   fg: colors.textSecondary },
  offer:  { bg: colors.jobFill,      fg: colors.jobInk },
}

const MEDIA = 56

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: touchTarget.minHeight,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.border },

  mediaWrap: { width: MEDIA, height: MEDIA, flexShrink: 0 },
  media: {
    width: MEDIA,
    height: MEDIA,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: colors.background,
  },
  mediaFill: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  iconTile: { alignItems: 'center', justifyContent: 'center' },
  dot: {
    position: 'absolute',
    top: -3,
    left: -3,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 2,
    borderColor: colors.white,
    backgroundColor: colors.accent,
  },

  content: { flex: 1, minWidth: 0, gap: 3 },
  title: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  line: { fontSize: 12, color: colors.textSecondary },
  pill: { alignSelf: 'flex-start', borderRadius: 999, paddingVertical: 3, paddingHorizontal: 9 },
  pillText: { fontSize: 12, fontWeight: '700' },
})
