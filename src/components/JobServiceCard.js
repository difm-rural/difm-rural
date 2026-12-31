import JobPrimaryImage, {showJobPrimaryMedia} from './JobPrimaryImage'
import {readableRate} from '../../shared/findLocalHelp'
import {LISTING_KINDS} from '../../shared/listingPricing'
import {recommendedCountLabel} from '../../shared/referrals'
import {websitePriceLabel} from '../../shared/listingWebsite'
import {listingCardCopy} from '../../shared/listingCardCopy'
import {formatMoney as nzMoney,formatDistance} from '../../shared/formatting.js'
import {nextMoveHeading} from '../../shared/nextMove'
import {listingAvailability} from '../../shared/listingAvailability'
import React from 'react'
import { Alert, Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { colors } from '../theme/tokens'
import { statusLabel, statusTone } from '../lib/lifecycle'
import { stripPlusCode } from '../lib/location'
import { availabilityDisplay } from '../lib/providerAvailability'
import { categoryImage } from '../lib/categoryImages'
import Icon from './Icon'
import ThumbImage from './ThumbImage'

// ─── Constants ────────────────────────────────────────────────────────────────
// Legacy narrow rail mode — don't use in new UI; see docs/UI_PATTERNS.md.
export const CARD_WIDTH    = 155
export const CARD_GAP      = 10
export const SNAP_INTERVAL = CARD_WIDTH + CARD_GAP

// Colour + icon per category, keyed lowercase so both job ("Animal Care") and
// service ("Animal care") casings resolve. Used as the card placeholder when a
// listing has no photo.
// Filled Ionicons chosen to read as a category at a glance (fencing = horizontal
// wire lines, not a generic square). Used as the card placeholder when a listing
// has no photo.
// Filled Ionicons per unified category (keyed lowercase; see categoryVisual).
export const CATEGORY_VISUALS = {
  'fencing & gates':         { bg: '#d1fae5', fg: '#5a8a45', icon: 'reorder-four' },
  'animals & farm sitting':  { bg: '#fef3c7', fg: '#f57c00', icon: 'paw' },
  'water & drainage':        { bg: '#ccfbf1', fg: '#00897b', icon: 'water' },
  'spraying & pest control': { bg: '#e0f2fe', fg: '#0277bd', icon: 'rainy' },
  'land & vegetation':       { bg: '#dcfce7', fg: '#388e3c', icon: 'leaf' },
  'cropping, hay & feed':    { bg: '#fef9c3', fg: '#b7791f', icon: 'basket' },
  'earthworks & driveways':  { bg: '#efe3d0', fg: '#8a5a2b', icon: 'construct' },
  'machinery & repairs':     { bg: '#ede9fe', fg: '#7e57c2', icon: 'cog' },
  'buildings & maintenance': { bg: '#ffedd5', fg: '#fb8c00', icon: 'hammer' },
  'transport & delivery':    { bg: '#dbeafe', fg: '#1565c0', icon: 'car' },
  'property & house sitting':{ bg: '#e8f0fe', fg: '#3b6ea5', icon: 'home' },
  'general rural help':      { bg: '#f3f4f6', fg: '#546e7a', icon: 'people' },
  other:                     { bg: '#f3f4f6', fg: '#546e7a', icon: 'pricetag' },
}

export function categoryVisual(category) {
  return CATEGORY_VISUALS[String(category || '').toLowerCase()] || CATEGORY_VISUALS.other
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function formatPrice(item) {
  if (item._type === 'job' || item.itemType === 'task') {
    if (item.price_type === 'fixed') return `${nzMoney(item.price)}`
    if (item.price_type === 'unpaid') return 'Free'
    return 'Open'
  }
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

// Tier 3 headline: base rate + additional variants. Same pricing_type across all ->
// "from $<min>/<unit>"; mixed types (or a quote base) -> base label + " · more options".
// Empty/null variants -> unchanged.
export function applyVariantHeadline(item, baseLabel) {
  const variants = Array.isArray(item.pricing_variants) ? item.pricing_variants : []
  if (variants.length === 0) return baseLabel
  if (item.pricing_type === 'quote_required') return `${baseLabel} · more options`
  const types = new Set([item.pricing_type, ...variants.map(v => v.pricing_type)])
  if (types.size === 1) {
    const entries = [{ rate: item.rate, unit_label: item.unit_label }, ...variants]
    let min = entries[0]
    for (const e of entries) { if (Number(e.rate) < Number(min.rate)) min = e }
    const unit = item.pricing_type === 'hourly' ? '/hr'
      : item.pricing_type === 'day_rate' ? '/day'
      : item.pricing_type === 'per_unit' ? `/${min.unit_label || 'unit'}`
      : ''
    return Number(min.rate)===0 ? `${baseLabel} · more options` : `from ${nzMoney(min.rate)}${unit}`
  }
  return `${baseLabel} · more options`
}

function getInitials(name) {
  if (!name) return '?'
  const parts = name.trim().split(/\s+/)
  if (parts.length === 1) return parts[0][0].toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

function getFirstName(name) {
  if (!name) return 'User'
  return name.trim().split(/\s+/)[0]
}

// Badge colours per semantic tone (see statusTone in lifecycle). Language and
// stage→tone mapping live in lifecycle; only the palette lives here.
const STATUS_TONE_COLORS = {
  active:    { bg: '#e8f5e9', fg: colors.primary },
  waiting:   { bg: '#fff3e0', fg: '#fb8c00' },
  engaged:   { bg: '#e3f2fd', fg: '#1565c0' },
  attention: { bg: '#fff3e0', fg: '#fb8c00' },
  done:      { bg: '#f5f5f5', fg: '#757575' },
  muted:     { bg: '#f5f5f5', fg: '#757575' },
  cancelled: { bg: '#fdecea', fg: colors.danger },
}

function statusBadgeProps(status, bidCount) {
  if (!status) return null
  const tone = STATUS_TONE_COLORS[statusTone(status)] || STATUS_TONE_COLORS.muted
  return { label: statusLabel(status, bidCount), ...tone }
}

// ─── Component ────────────────────────────────────────────────────────────────
export default function JobServiceCard({
  item,
  onPress,
  onWatchlistToggle,
  isWatched = false,
  showStatusBadge = false,
  status,
  isGuest = false,
  onGuestAction,
  nextMove = null,
  fullWidth = false,
}) {
  const isDraft = status==='draft'
  const isService = item._type === 'service' || item.itemType === 'service'
  const listingTiming = isService && !showStatusBadge ? listingAvailability(item).card : []
  const profile   = isService ? (item.profile || {}) : (item.profiles || {})
  const availability = isService
    ? availabilityDisplay(profile.availability_status, profile.availability_until, profile.availability_updated_at)
    : null
  const photoUrl  = Array.isArray(item.photos) && item.photos.length > 0 ? item.photos[0] : null
  const copy=listingCardCopy(item.title,item.card_headline,item.card_supporting_text,item.description)
  const category  = item.category || 'Other'
  const cat       = categoryVisual(category)
  const catImg    = categoryImage(category)
  const initials  = getInitials(profile.full_name)
  const firstName = getFirstName(profile.full_name)
  const price     = fullWidth&&isService&&item.pricing_type&&item.rate!=null?readableRate(item.pricing_type,item.rate,item.unit_label,item.min_charge,item.website_url):formatPrice(item)
  const bidCount  = item.bidCount || 0

  const ratingCount = isService ? (item.ratingCount || 0) : 0
  const ratingAvg   = isService ? Number(item.ratingAverage || 0).toFixed(1) : null
  const ratingText  = ratingCount > 0 ? `★ ${ratingAvg} · ${ratingCount}` : '★ New'
  // Your own job / offer (status badge shown): where it stands, not browse info.
  const ownJobCard  = showStatusBadge && !isService
  const locationText = item._distanceKm != null
    ? `About ${formatDistance(item._distanceKm)}${item.discovery_location_approximate ? " · town area" : " away"}`
    : (stripPlusCode(item.location_name) || item.location_area || '')

  // Top label: whose turn + what's next when a next move is passed in
  // ("Waiting on you to confirm"); otherwise the plain status word, which is
  // also what terminal states (Completed, Cancelled, Declined) keep.
  const badge = isDraft ? {label:'Draft',bg:'#fff3d6',fg:'#794300'} : !showStatusBadge ? null
    : nextMove?.badge
      // This card is narrow (155pt), so it uses the short form: "Your turn" / "Sam's turn".
      ? { label: (fullWidth?nextMove.badge:nextMove.badgeShort) || nextMove.badge, ...(STATUS_TONE_COLORS[nextMove.badgeTone] || STATUS_TONE_COLORS.muted) }
      : statusBadgeProps(status || item.status, bidCount)
  // The badge already says "Waiting on …", so the box below drops that heading
  // and keeps the detail line (plus a schedule / state heading when there is one).
  const boxHeading = badge && nextMove?.badge ? nextMoveHeading(nextMove) : nextMove?.label
  const showHeart = !!onWatchlistToggle || isGuest

  function handleHeartPress() {
    if (isGuest) {
      if (onGuestAction) {
        onGuestAction('watchlist', item)
      } else {
        Alert.alert('Sign in required', 'Sign in to save this item.', [{ text: 'OK' }])
      }
    } else {
      onWatchlistToggle(item.id, isWatched)
    }
  }

  return (
    <TouchableOpacity
      style={[styles.card,fullWidth&&{width:'100%',minWidth:0}]}
      onPress={onPress}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel={isDraft?'Edit draft, '+item.title:[item.title || 'Offering', ...listingTiming].join(', ')}>

      {/* ── Image area ──────────────────────────────────────────────────────── */}
      <View style={[styles.imageBox,fullWidth&&{width:'100%'}]}>
        {isDraft && item.cover ? (
          <Image source={{uri:item.cover}} style={[styles.photo,{width:'100%'}]} resizeMode="cover" />
        ) : photoUrl ? (
          <ThumbImage uri={photoUrl} style={[styles.photo,fullWidth&&{width:'100%'}]} resizeMode="cover" />
        ) : !isDraft && !isService && showJobPrimaryMedia ? (
          <JobPrimaryImage key={item.id} jobId={item.id} fallback={catImg} style={[styles.photo,fullWidth&&{width:'100%'}]} />
        ) : catImg ? (
          <Image source={catImg} style={[styles.photo,fullWidth&&{width:'100%'}]} resizeMode="cover" />
        ) : (
          <View style={[styles.placeholder, { backgroundColor: cat.bg },fullWidth&&{width:'100%'}]}>
            <Icon name={cat.icon} size={40} color={cat.fg} />
          </View>
        )}

        {isService && photoUrl && !!copy.headline && !fullWidth && (
          <View style={[
            styles.cardMessage,
            item.card_style === 'bold' && styles.cardMessageBold,
            item.card_style === 'clean' && styles.cardMessageClean,
          ]}>
            <Text style={[styles.cardMessageText, item.card_style === 'clean' && styles.cardMessageTextClean]} numberOfLines={3}>
              {fullWidth?item.title:copy.headline}
            </Text>
          </View>
        )}

        {/* Watchlist heart */}
        {showHeart && (
          <TouchableOpacity
            style={styles.heartBtn}
            onPress={handleHeartPress}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel={isWatched ? 'Remove saved job' : 'Save'}>
            <Text style={[styles.heartIcon, isWatched && styles.heartActive]}>
              <Icon name={isWatched ? 'heart' : 'heart-outline'} size={14} color={isWatched ? '#e53935' : colors.textMuted} />
            </Text>
          </TouchableOpacity>
        )}

        {/* Status badge overlay (top-left) */}
        {badge && (
          <View style={[styles.overlayBadge, { backgroundColor: badge.bg },fullWidth&&{maxWidth:'95%',right:7}]}>
            <Text style={[styles.overlayBadgeText, { color: badge.fg },fullWidth&&{fontSize:12,lineHeight:18}]} numberOfLines={fullWidth?undefined:1} ellipsizeMode="tail">{badge.label}</Text>
          </View>
        )}

      </View>

      {/* ── Card body ───────────────────────────────────────────────────────── */}
      <View style={styles.body}>

        {/* Row 1: avatar + first name + price */}
        <View style={[styles.row1,fullWidth&&{flexWrap:'wrap'}]}>
          {!isDraft&&<View style={styles.miniAvatarWrap}>
            {!isService && item.hide_exact_location ? (
              <View style={styles.miniAvatarFallback} accessibilityLabel="House-sitting">
                <Icon name="home-outline" size={16} color={colors.primary} />
              </View>
            ) : profile.avatar_url ? (
              <Image source={{ uri: profile.avatar_url }} style={styles.miniAvatarImg} />
            ) : (
              <View style={styles.miniAvatarFallback}>
                <Text style={styles.miniAvatarInitials}>{initials}</Text>
              </View>
            )}
          </View>}
          <Text style={[styles.providerName,fullWidth&&{fontSize:14,minWidth:100}]} numberOfLines={fullWidth?undefined:1}>{isDraft?item.category||'Job':fullWidth?profile.full_name:firstName}</Text>
          <Text style={[styles.price,fullWidth&&{fontSize:14,flexShrink:1}]} numberOfLines={fullWidth?undefined:1}>{isDraft&&item.price_type==='fixed'&&item.price==null?'Budget to set':isDraft&&price==='Open'?'Open to offers':price}</Text>
        </View>

        {/* Row 2: service badge pill */}
        {isService && (
          <View style={styles.serviceMetaRow}>
            <View style={styles.servicePill}>
              <Text style={styles.servicePillText}>{LISTING_KINDS.find(kind=>kind.id===(item.kind||'service'))?.label||'Service'}</Text>
            </View>
            {availability && !availability.stale && (
              <View style={[styles.availabilityPill, availability.tone === 'limited' && styles.availabilityPillLimited]}>
                <View style={[styles.availabilityDot, availability.tone === 'limited' && { backgroundColor: colors.warning }]} />
                <Text style={[styles.availabilityPillText, availability.tone === 'limited' && { color: colors.warning }]} numberOfLines={1}>
                  {availability.label}
                </Text>
              </View>
            )}
          </View>
        )}

        {/* Owner's job: members recommended for it (Referrals). */}
        {ownJobCard && !!recommendedCountLabel(item.recommendedCount) && (
          <View style={styles.recommendTag}><Text style={styles.recommendTagText}>{recommendedCountLabel(item.recommendedCount)}</Text></View>
        )}

        {/* Row 3: title */}
        <Text style={[styles.title,fullWidth&&{fontSize:18,lineHeight:24}]} numberOfLines={fullWidth?undefined:2} ellipsizeMode="tail">{item.title}</Text>
        {isDraft&&!!item.description&&<Text style={styles.location} numberOfLines={2}>{item.description}</Text>}
        {isDraft&&<Text style={{color:colors.primary,fontWeight:'600',marginBottom:4}}>Only you · Tap to edit</Text>}
        {listingTiming.map(line => <Text key={line} style={{color: colors.listingInk, fontWeight: '700', fontSize: 12, marginBottom: 4}}>{line}</Text>)}

        {/* Row 4: location + distance. On your own job cards, hidden when
            there's no location rather than "Location TBC". */}
        {!(ownJobCard && !locationText) && (
          <Text style={styles.location} numberOfLines={1}>{locationText || 'Location TBC'}</Text>
        )}

        {/* Row 5: rating. Not on your own job cards, where it always read "New". */}
        {!ownJobCard && <Text style={styles.rating}>{ratingText}</Text>}

        {nextMove && (
          <View style={[
            styles.nextMove,
            nextMove.tone === 'attention' && styles.nextMoveAttention,
            nextMove.tone === 'scheduled' && styles.nextMoveScheduled,
            nextMove.tone === 'active' && styles.nextMoveActive,
          ]}>
            {boxHeading ? (
              <View style={styles.nextMoveHeading}>
                <Icon
                  name={nextMove.icon || 'time-outline'}
                  size={12}
                  color={nextMove.tone === 'attention' ? '#9a6700' : colors.primary}
                />
                <Text
                  style={[
                    styles.nextMoveLabel,
                    nextMove.tone === 'attention' && styles.nextMoveLabelAttention,
                  ]}
                  numberOfLines={1}>
                  {boxHeading}
                </Text>
              </View>
            ) : null}
            <Text style={[styles.nextMoveDetail, !boxHeading && styles.nextMoveDetailAlone,fullWidth&&{fontSize:14,lineHeight:20}]} numberOfLines={fullWidth?undefined:boxHeading ? 2 : 3}>{nextMove.detail}</Text>
          </View>
        )}
      </View>
    </TouchableOpacity>
  )
}

const styles = StyleSheet.create({
  card: {
    width: CARD_WIDTH,
    backgroundColor: colors.white,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 0.5,
    borderColor: colors.border,
  },

  // ─── Image area ─────────────────────────────────────────────────────────────
  imageBox: { width: CARD_WIDTH, height: 110, position: 'relative' },
  photo:    { width: CARD_WIDTH, height: 110, backgroundColor: colors.background },
  placeholder: {
    width: CARD_WIDTH,
    height: 110,
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderIcon: { fontSize: 34 },

  // Watchlist heart
  heartBtn: {
    position: 'absolute',
    top: 7,
    right: 7,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 3,
    elevation: 2,
  },
  heartIcon:   { fontSize: 13, color: colors.textMuted },
  heartActive: { color: '#e53935' },

  // Status overlay
  overlayBadge: {
    position: 'absolute',
    top: 7,
    left: 7,
    maxWidth: CARD_WIDTH - 14,
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  overlayBadgeText: { fontSize: 9, lineHeight: 12, fontWeight: '800', letterSpacing: 0.2 },
  cardMessage: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 8,
    paddingVertical: 7,
    backgroundColor: 'rgba(15,45,33,0.78)',
  },
  cardMessageBold: { top: 0, justifyContent: 'center', backgroundColor: 'rgba(15,45,33,0.60)' },
  cardMessageClean: { left: 6, right: 6, bottom: 6, borderRadius: 7, backgroundColor: 'rgba(255,255,255,0.90)' },
  cardMessageText: { color: colors.white, fontSize: 11, lineHeight: 14, fontWeight: '800' },
  cardMessageTextClean: { color: colors.primaryDark },

  // Bid bubble
  bidBubble: {
    position: 'absolute',
    top: 7,
    left: 7,
    backgroundColor: colors.white,
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 1,
  },
  bidBubbleText: { fontSize: 9, fontWeight: '800', color: colors.textPrimary },

  // ─── Body ───────────────────────────────────────────────────────────────────
  body: { padding: 8, paddingBottom: 10 },
  nextMove: {
    marginTop: 8,
    borderRadius: 8,
    backgroundColor: '#f2f5f3',
    paddingHorizontal: 7,
    paddingVertical: 6,
  },
  nextMoveAttention: { backgroundColor: '#fff4d6' },
  nextMoveScheduled: { backgroundColor: '#eaf2ff' },
  nextMoveActive: { backgroundColor: '#e8f5ee' },
  nextMoveHeading: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  nextMoveLabel: { flex: 1, fontSize: 9.5, lineHeight: 12, fontWeight: '800', color: colors.primary },
  nextMoveLabelAttention: { color: '#8a5d00' },
  nextMoveDetail: { marginTop: 2, fontSize: 8.5, lineHeight: 11, color: colors.textSecondary },
  nextMoveDetailAlone: { marginTop: 0, fontSize: 9, lineHeight: 12, color: colors.textPrimary },

  // Row 1
  row1: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 5 },
  miniAvatarWrap: { width: 20, height: 20, borderRadius: 10, overflow: 'hidden', flexShrink: 0 },
  miniAvatarImg: { width: 20, height: 20 },
  miniAvatarFallback: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniAvatarInitials: { fontSize: 7, fontWeight: '700', color: colors.primary },
  providerName: { flex: 1, fontSize: 11, color: colors.textSecondary, fontWeight: '500' },
  price:        { fontSize: 11, fontWeight: '700', color: colors.textPrimary, flexShrink: 0 },

  // Row 2: service pill
  // Same tag as JobCard's "Open to recommendations".
  recommendTag: { alignSelf: 'flex-start', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 1, marginBottom: 4 },
  recommendTagText: { fontSize: 11, fontWeight: '700', color: colors.jobInk },
  servicePill: {
    alignSelf: 'flex-start',
    backgroundColor: '#ede9fe',
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  servicePillText: { fontSize: 8, fontWeight: '700', color: '#5b21b6', letterSpacing: 0.5 },
  serviceMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 5, overflow: 'hidden', marginBottom: 4 },
  availabilityPill: { flexDirection: 'row', alignItems: 'center', gap: 3, flexShrink: 1, backgroundColor: colors.primaryLight, borderRadius: 999, paddingHorizontal: 5, paddingVertical: 2 },
  availabilityPillLimited: { backgroundColor: colors.warningLight },
  availabilityDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: colors.primary },
  availabilityPillText: { flexShrink: 1, fontSize: 7.5, fontWeight: '700', color: colors.primary },

  // Row 3: title
  title: {
    fontSize: 13,
    lineHeight: 18,
    minHeight: 36,
    fontWeight: '700',
    color: colors.textPrimary,
    lineHeight: 17,
    marginBottom: 4,
  },

  // Row 4: location
  location: { fontSize: 10, color: colors.textMuted, marginBottom: 3 },

  // Row 5: rating
  rating: { fontSize: 10, color: colors.textMuted },
})
