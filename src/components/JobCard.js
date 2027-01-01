import {formatMoney as nzMoney,formatDistance} from '../../shared/formatting.js'
import React from 'react'
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { cardMedia, colors, touchTarget } from '../theme/tokens'
import { jobBoardStatusLabel } from '../lib/lifecycle'
import { stripPlusCode, coarseSuburb } from '../lib/location'
import { categoryImage } from '../lib/categoryImages'
import { postedAgo } from '../lib/jobDiscovery'
import { categoryVisual } from './JobServiceCard'
import Icon from './Icon'
import JobPrimaryImage from './JobPrimaryImage'
import ThumbImage from './ThumbImage'
import { OPEN_TO_RECOMMENDATIONS_LABEL } from '../../shared/referrals'
import { formatOfferAmount, isSeparateQuote } from '../lib/offers'

// Compact horizontal board card: category thumbnail + title + a single meta line
// + budget, with the watchlist bookmark tucked top-right.
export default function JobCard({ job, draft = false, onPress, style, isWatched, onWatchToggle, distanceKm = null, offered = false, offerAmount = null, offerPricingType = null }) {
  const isOpen     = job.status === 'open'
  const paidAmount = job.completedAmount ?? job.acceptedBidAmount
  const budgetText = draft && job.priceLabel ? job.priceLabel
    : job.status === 'completed' && paidAmount != null
    ? `Paid · ${nzMoney(paidAmount)}`
    : draft && job.price_type === 'fixed' && job.price == null ? 'Budget to set'
    : job.price_type === 'fixed' ? `${nzMoney(job.price)}`
    : job.price_type === 'unpaid' ? 'Free'
    : 'Open to offers'

  const photoUrl = Array.isArray(job.photos) && job.photos.length > 0 ? job.photos[0] : null
  const cat      = categoryVisual(job.category)
  const catImg   = categoryImage(job.category)

  // A private job draft has only a local cover. Offer drafts reference a published job.
  const jobId = draft ? job.jobId : job.id
  const fallback = draft && job.cover ? (
          <Image source={{uri: job.cover}} style={styles.mediaFill} resizeMode="cover" />
        ) : photoUrl ? (
          <ThumbImage uri={photoUrl} style={styles.mediaFill} resizeMode="cover"
            fallback={catImg ? <Image source={catImg} style={styles.mediaFill} resizeMode="cover" /> : null} />
        ) : catImg ? (
          <Image source={catImg} style={styles.mediaFill} resizeMode="cover" />
        ) : (
          <View style={[StyleSheet.absoluteFill, styles.thumbPlaceholder, { backgroundColor: cat.bg }]}>
            <Icon name={cat.icon} size={34} color={cat.fg} />
          </View>
        )

  const locText = job.hide_exact_location
    ? (coarseSuburb(job.location_area || job.location_name) || job.location_area || 'Area only')
    : (stripPlusCode(job.location_name) || job.location_area || 'Location shared on accept')
  const meta = draft ? job.location_area : [
    locText,
    job.hide_exact_location ? 'exact address hidden' : null,
    distanceKm != null ? `About ${formatDistance(distanceKm)}${job.discovery_location_approximate ? " (town area)" : ""}` : null,
    postedAgo(job.created_at),
  ].filter(Boolean).join(' · ')

  return (
    <TouchableOpacity
      style={[styles.card, style]}
      disabled={draft && job.closed}
      onPress={onPress}
      activeOpacity={0.75}
      accessibilityRole={draft && job.closed ? 'text' : 'button'}
      accessibilityLabel={draft && job.closed ? `Private draft, ${job.title}, ${budgetText}` : draft ? `Edit private draft, ${job.title}, ${budgetText}` : `${job.title}, ${job.category}${offered ? ', offer sent' : ''}`}>

      {/* Fixed-width frame: the image fills it absolutely, so a bundled image's
          built-in size (960x720) can't set the card's height. */}
      <View style={styles.media} accessible={false}>
        {jobId ? <JobPrimaryImage key={jobId} jobId={jobId} style={styles.mediaFill}>{fallback}</JobPrimaryImage> : fallback}
      </View>

      <View style={[styles.content, onWatchToggle && styles.contentWithWatch]}>
        <View style={styles.tagRow}>
          <View style={styles.sideTag}><Text style={styles.sideTagText}>{draft ? 'Draft' : 'Job'}</Text></View>
          {!!(job.kindLabel || job.category) && <Text style={styles.tagCategory} numberOfLines={1}>{job.kindLabel || job.category}</Text>}
        </View>
        {job.open_to_recommendations && isOpen && (
          <View style={styles.recommendTag}><Text style={styles.recommendTagText}>{OPEN_TO_RECOMMENDATIONS_LABEL}</Text></View>
        )}
        <Text style={styles.title} numberOfLines={2}>{job.title}</Text>
        {draft && !!job.description && <Text style={styles.meta} numberOfLines={1}>{job.description}</Text>}
        {!!meta && <Text style={styles.meta} numberOfLines={1}>{meta}</Text>}
        <View style={styles.bottomRow}>
          <Text style={styles.budget}>{budgetText}</Text>
          {draft ? !job.closed && (
            <View style={styles.offerPill}><Text style={styles.offerPillText}>Only you · Tap to edit</Text></View>
          ) : offered ? (
            <View style={styles.offerPill}>
              <Text style={styles.offerPillText}>Offer sent{offerAmount != null || isSeparateQuote(offerPricingType) ? ` · ${formatOfferAmount(offerAmount, offerPricingType)}` : ''}</Text>
            </View>
          ) : !isOpen ? (
            <View style={styles.statusPill}>
              <Text style={styles.statusPillText}>{jobBoardStatusLabel(job.status)}</Text>
            </View>
          ) : null}
        </View>
      </View>

      {onWatchToggle && (
        <TouchableOpacity
          style={styles.watchBtn}
          onPress={() => onWatchToggle(job.id, isWatched)}
          accessibilityRole="button"
          accessibilityLabel={isWatched ? 'Remove saved job' : 'Save job'}>
          <Icon name={isWatched ? 'bookmark' : 'bookmark-outline'} size={18} color={isWatched ? colors.primary : colors.textMuted} />
        </TouchableOpacity>
      )}
    </TouchableOpacity>
  )
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 0,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    padding: 0,
    overflow: 'hidden',
    minHeight: cardMedia.minHeight,
    marginBottom: 10,
  },
  media: {
    width: cardMedia.width,
    alignSelf: 'stretch',
    flexShrink: 0,
    backgroundColor: colors.background,
    overflow: 'hidden',
  },
  // Explicit width/height: a bundled image otherwise keeps its built-in
  // 960x720 size, which overrides absoluteFill's right/bottom.
  mediaFill: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  thumbPlaceholder: { alignItems: 'center', justifyContent: 'center' },

  content: { flex: 1, minWidth: 0, padding: 12 },
  contentWithWatch: { paddingRight: 40 },
  tagRow:  { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  sideTag: { backgroundColor: colors.jobFill, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 },
  sideTagText: { fontSize: 11, fontWeight: '700', color: colors.jobInk },
  // Display-only: white with a border (UI_PATTERNS), in the jobs colour.
  recommendTag: { alignSelf: 'flex-start', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 1, marginBottom: 4 },
  recommendTagText: { fontSize: 11, fontWeight: '700', color: colors.jobInk },
  tagCategory: { flexShrink: 1, fontSize: 11, color: colors.textMuted, textTransform: 'capitalize' },
  title:   { fontSize: 15, fontWeight: '700', color: colors.textPrimary, marginBottom: 3 },
  meta:    { fontSize: 12, color: colors.textMuted, marginBottom: 8 },

  bottomRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  budget:    { flexShrink: 1, fontSize: 13, fontWeight: '700', color: colors.jobInk },

  offerPill:     { backgroundColor: colors.primaryLight, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  offerPillText: { fontSize: 11, fontWeight: '700', color: colors.primary },
  statusPill:     { backgroundColor: colors.background, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  statusPillText: { fontSize: 11, fontWeight: '700', color: colors.textSecondary },

  watchBtn: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: touchTarget.minWidth,
    height: touchTarget.minHeight,
    alignItems: 'center',
    justifyContent: 'center',
  },
})
