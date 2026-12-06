import {readableRate} from '../../shared/findLocalHelp'
import {listingCardCopy} from '../../shared/listingCardCopy'
import {LISTING_KINDS} from '../../shared/listingPricing'
import {listingCardName} from '../../shared/profileName'
import {websitePriceLabel} from '../../shared/listingWebsite'
import {formatMoney as nzMoney,formatDistance} from '../../shared/formatting.js'
import ThumbImage from './ThumbImage'
import React from 'react'
import { Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { cardMedia, colors } from '../theme/tokens'
import { categoryImage } from '../lib/categoryImages'
import { categoryVisual, applyVariantHeadline } from './JobServiceCard'
import Icon from './Icon'
import { availabilityDisplay } from '../lib/providerAvailability'
import { listingAvailability } from '../../shared/listingAvailability'

function servicePrice(item) {
  if (item.website_url) return websitePriceLabel(item.website_url)
  const { pricing_type, rate, unit_label } = item
  if(pricing_type!=='quote_required' && String(rate??'').trim()!=='' && Number(rate)===0)return applyVariantHeadline(item,Number(item.min_charge)>0?`Minimum ${nzMoney(item.min_charge)}`:'Free')
  let baseLabel
  switch (pricing_type) {
    case 'quote_required': baseLabel = 'Quote required'; break
    case 'hourly':   baseLabel = `${nzMoney(rate)}/hr`; break
    case 'day_rate': baseLabel = `${nzMoney(rate)}/day`; break
    case 'per_unit': baseLabel = `${nzMoney(rate)}/${unit_label || 'unit'}`; break
    case 'fixed':    baseLabel = `${nzMoney(rate)}`; break
    default:         baseLabel = rate ? `${nzMoney(rate)}` : 'POA'
  }
  return applyVariantHeadline(item, baseLabel)
}

// Full-width horizontal service card for the Services list (category thumbnail +
// title + provider + rating/price). Mirrors the compact JobCard layout.
export default function ServiceListCard({ item, onPress }) {
  const profile   = item.profile || item.profiles || {}
  const copy=listingCardCopy(item.title,item.card_headline,item.card_supporting_text,item.description)
  const photoUrl  = Array.isArray(item.photos) && item.photos.length > 0 ? item.photos[0] : null
  const cat       = categoryVisual(item.category)
  const catImg    = categoryImage(item.category)
  const price     = item.kind==='grazing'?readableRate(item.pricing_type,item.rate,item.unit_label,item.min_charge,item.website_url):servicePrice(item)
  const ratingCount  = item.ratingCount || 0
  const ratingText   = ratingCount > 0 ? `★ ${Number(item.ratingAverage || 0).toFixed(1)} (${ratingCount})` : '★ New'
  // Business name when the provider has one (listings only), else their name.
  const providerName = listingCardName(profile)
  const paused    = item.is_active === false
  const listingTiming = listingAvailability(item).card
  const availability = availabilityDisplay(
    profile.availability_status,
    profile.availability_until,
    profile.availability_updated_at,
  )

  return (
    <TouchableOpacity
      style={styles.card}
      onPress={onPress}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel={[`${item.title} by ${providerName}`, ...listingTiming].join(', ')}>

      {/* Fixed-width frame: the image fills it absolutely, so a bundled image's
          built-in size (960x720) can't set the card's height. */}
      <View style={styles.media} accessible={false}>
        {photoUrl ? (
          <ThumbImage uri={photoUrl} style={styles.mediaFill} resizeMode="cover" />
        ) : catImg ? (
          <Image source={catImg} style={styles.mediaFill} resizeMode="cover" />
        ) : (
          <View style={[StyleSheet.absoluteFill, styles.thumbPlaceholder, { backgroundColor: cat.bg }]}>
            <Icon name={cat.icon} size={34} color={cat.fg} />
          </View>
        )}
      </View>

      <View style={styles.content}>
        <View style={styles.tagRow}>
          <View style={styles.sideTag}><Text style={styles.sideTagText}>Offering</Text></View>
          <Text style={styles.tagKind} numberOfLines={1}>{LISTING_KINDS.find(k => k.id === (item.kind || 'service'))?.label || 'Service'}</Text>
        </View>
        <Text style={styles.title} numberOfLines={2} ellipsizeMode="tail">{item.title}</Text>
        {listingTiming.map(line => <Text key={line} style={styles.listingTiming}>{line}</Text>)}
        <Text style={[styles.provider, !!copy.headline && styles.cardHeadlineCompact]} numberOfLines={1}>
          {copy.headline || providerName}
        </Text>
        {(item._distanceKm != null || item.location_name) && <Text style={styles.location} numberOfLines={1}>{item._distanceKm != null ? `About ${formatDistance(item._distanceKm)} away` : item.location_name}</Text>}
        <View style={styles.bottomRow}>
          <Text style={styles.rating}>{ratingText}</Text>
          <Text style={styles.price}>{price}</Text>
          {!availability.stale && (
            <View style={[
              styles.availabilityPill,
              availability.tone === 'limited' && styles.availabilityPillLimited,
              !availability.active && styles.availabilityPillMuted,
            ]}>
              <View style={[
                styles.availabilityDot,
                availability.tone === 'limited' && { backgroundColor: colors.warning },
                !availability.active && { backgroundColor: colors.textMuted },
              ]} />
              <Text style={[
                styles.availabilityText,
                availability.tone === 'limited' && { color: colors.warning },
                !availability.active && { color: colors.textMuted },
              ]} numberOfLines={1}>
                {availability.label}
              </Text>
            </View>
          )}
          {paused && (
            <View style={styles.pausedPill}>
              <Text style={styles.pausedPillText}>Paused</Text>
            </View>
          )}
        </View>
      </View>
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

  content:  { flex: 1, minWidth: 0, padding: 12 },
  listingTiming: {color: colors.listingInk, fontWeight: '700', marginBottom: 3},
  tagRow:   { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  sideTag:  { backgroundColor: colors.listingFill, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 },
  sideTagText: { fontSize: 11, fontWeight: '700', color: colors.listingInk },
  tagKind:  { flexShrink: 1, fontSize: 11, color: colors.textMuted },
  title:    { lineHeight:20, minHeight:40, fontSize: 15, fontWeight: '700', color: colors.textPrimary, marginBottom: 2 },
  provider: { fontSize: 12, color: colors.textSecondary, marginBottom: 8 },
  location: { fontSize: 12, color: colors.textSecondary, marginBottom: 8 },
  cardHeadlineCompact: { color: colors.primary, fontWeight: '700' },

  bottomRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  rating:    { fontSize: 12, fontWeight: '700', color: colors.textPrimary },
  price:     { fontSize: 13, fontWeight: '700', color: colors.listingInk },
  availabilityPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.primaryLight, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 3 },
  availabilityPillLimited: { backgroundColor: colors.warningLight },
  availabilityPillMuted: { backgroundColor: colors.background },
  availabilityDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: colors.primary },
  availabilityText: { fontSize: 10, fontWeight: '700', color: colors.primary },

  pausedPill:     { backgroundColor: colors.background, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  pausedPillText: { fontSize: 11, fontWeight: '700', color: colors.textMuted },
})
