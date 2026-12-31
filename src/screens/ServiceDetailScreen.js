import {saveGuestIntent, GUEST_INTENT_KEY} from '../lib/guestIntent'
import {listingAvailability, PAUSED_REQUEST_MESSAGE} from '../../shared/listingAvailability'
import ListingAvailabilityCard from '../components/ListingAvailabilityCard'
import {formatMoney as nzMoney} from '../../shared/formatting.js'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import { useFocusEffect } from '@react-navigation/native'
import {
  Alert,
  Image,
  Linking,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { supabase } from '../lib/supabase'
import { colors } from '../theme/tokens'
import { fetchProviderStats } from '../lib/providerStats'
import { BOOKING_ACTIVE_STATUSES, isBookingWithdrawable } from '../lib/lifecycle'
import { cancelBookingByRequester } from '../lib/bookingActions'
import {bookingLocationPolicy} from '../../shared/bookingLocation'
import {previewCost} from '../../shared/bookingDuration'
import {readableRate,quantityUnit} from '../../shared/findLocalHelp'
import Icon from '../components/Icon'
import ServicePerformanceCard from '../components/ServicePerformanceCard'
import { fetchServiceListingPerformance, recordServiceView, recordServiceWebsiteClick } from '../lib/listingPerformance'
import { listingDetailName } from '../../shared/profileName'
import { paymentMethodsLabel, websiteDomain, websiteLinkWithUtm, websitePriceLabel } from '../../shared/listingWebsite'
import SideHeader from '../components/SideHeader'
import LocationMap from '../components/LocationMap'
import { listingDisplayLocation, serviceAreaLocation, serviceCoverText } from '../../shared/displayLocation'
import { listingShareText } from '../../shared/referrals'
import Button from '../components/Button'
import { KIND_ENQUIRY, KIND_ENQUIRY_ONLY, STANDARD_RATE_LABEL, quantityPrompt, withMaterials } from '../../shared/listingPricing'
import { listingChatParams, PENDING_LISTING_ENQUIRY_KEY } from '../lib/listingEnquiry'
import SignInPrompt from '../components/SignInPrompt'
import { listingEstimate, reviewBookingQuantity, formatExtraCharge, BASE_ESTIMATE_EXPLANATION, EXTRA_CHARGES_EXPLANATION, bookingQuantityLimits, clampBookingQuantity, canIncreaseBookingQuantity } from '../lib/listingEstimate'
import { BOOKING_COLUMNS } from '../../shared/selectColumns'

function getInitials(name) {
  if (!name) return '?'
  const parts = name.trim().split(/\s+/)
  if (parts.length === 1) return parts[0][0].toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

function formatPricingType(type) {
  switch (type) {
    case 'quote_required': return 'Quote required'
    case 'hourly':   return 'Hourly rate'
    case 'per_unit': return 'Per unit'
    case 'fixed':    return 'Fixed price'
    case 'day_rate': return 'Day rate'
    default:         return type
  }
}

// A single additional rate option (base rate is shown separately).
function formatVariantValue(v) {
  const token = String(v.rate??'').trim()!=='' && Number(v.rate)===0 && !(Number(v.min_charge)>0) ? 'Free' : v.pricing_type === 'hourly' ? `${nzMoney(v.rate)}/hr`
    : v.pricing_type === 'day_rate' ? `${nzMoney(v.rate)}/day`
    : v.pricing_type === 'per_unit' ? `${nzMoney(v.rate)}/${v.unit_label || 'unit'}`
    : `${nzMoney(v.rate)}`
  const bits = []
  if (v.min_units != null)  bits.push(`min ${v.min_units}`)
  if (v.min_charge != null) bits.push(`min ${nzMoney(v.min_charge)}`)
  return bits.length ? `${token} (${bits.join(', ')})` : token
}

const MATERIALS_LABELS = {
  included:           'Included',
  estimate:           'Plus materials',
  requester_supplies: 'Requester supplies',
}

function DetailRow({ label, value, last }) {
  return (
    <View style={[styles.detailRow, !last && styles.detailRowBorder]}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  )
}

function asNumber(value, fallback = 0) {
  const next = Number(value)
  return Number.isFinite(next) ? next : fallback
}


// Recurring cadence inferred from a unit label (grazing/lease), else null.
function cadenceFromUnit(u) {
  return /week/i.test(u || '') ? 'weekly' : /month/i.test(u || '') ? 'monthly' : null
}

export default function ServiceDetailScreen({ route, navigation }) {
  const insets = useSafeAreaInsets()
  const { service: initialService } = route.params
  const [service, setService] = useState(initialService)
  // Plain share (Referrals Phase 1): the listing title and its public page.
  async function shareListing() {
    try { await Share.share({ message: listingShareText(service.title, service.id) }) } catch { /* share sheet closed or unavailable */ }
  }
  const [profile, setProfile] = useState(initialService.profile || null)
  const [providerStats, setProviderStats] = useState(null)
  const [recentReviews, setRecentReviews] = useState([])
  const [quantity, setQuantity] = useState(initialService.minimum_units || 1)
  const [selectedVariantIndex, setSelectedVariantIndex] = useState(null) // null = base rate
  const [isBooked, setIsBooked] = useState(false)
  const [activeBooking, setActiveBooking] = useState(null)
  const [currentUserId, setCurrentUserId] = useState(null)
  const [openingEnquiry, setOpeningEnquiry] = useState(false)
  const [signIn, setSignIn] = useState(null)
  // The exact listing location, only when RLS returns it to this member
  // (owner, admin, or a requester with a confirmed or later booking).
  const [privateLocation, setPrivateLocation] = useState(null)

  const rate = asNumber(service.rate) // base rate — shown in the Service details card (unchanged)
  const variants = Array.isArray(service.pricing_variants) ? service.pricing_variants : []
  const selectedOption = selectedVariantIndex != null ? variants[selectedVariantIndex] : null
  // Effective option drives the estimator + what flows to the booking. Falls back
  // to the base service fields; note variant uses min_units, base uses minimum_units.
  const effectivePricingType = selectedOption ? selectedOption.pricing_type : service.pricing_type
  const quantityLimits = bookingQuantityLimits(service, selectedOption)
  const pricedQuantity = clampBookingQuantity(Number(quantity) || quantityLimits.minimum, quantityLimits)
  const review = reviewBookingQuantity(service, selectedOption, pricedQuantity)
  const estimate = listingEstimate(service, selectedOption, review.ok ? review.quantity : pricedQuantity)
  const preview=review.ok?previewCost(selectedOption?{...service,...selectedOption,minimum_units:selectedOption.min_units}:service,review.quantity,review.amount):null
  const atCapacity = !canIncreaseBookingQuantity(pricedQuantity, quantityLimits)
  const fractionalHead = quantityLimits.wholeHead && !Number.isInteger(pricedQuantity)
  const effectiveUnitLabel = effectivePricingType === 'hourly' ? 'hour'
    : effectivePricingType === 'day_rate' ? 'day'
    : (selectedOption ? (selectedOption.unit_label || 'unit') : (service.unit_label || 'unit'))
  const isEstimatable = ['hourly', 'per_unit', 'day_rate'].includes(effectivePricingType)
  // Per metre: the requester types approximate metres instead of tapping +/-.
  const typedQuantityLabel = quantityPrompt(effectivePricingType, effectiveUnitLabel)
  const isQuoteRequired = effectivePricingType === 'quote_required'
  const baseRateToken = service.pricing_type === 'quote_required'
    ? 'Quote required'
    : formatVariantValue({ pricing_type: service.pricing_type, rate: service.rate, unit_label: service.unit_label, min_units: service.minimum_units > 1 ? service.minimum_units : null, min_charge: service.min_charge })

  function selectOption(index) {
    setSelectedVariantIndex(index)
    const opt = index != null ? variants[index] : null
    setQuantity((opt ? opt.min_units : service.minimum_units) || 1) // reset qty to option min
  }

  useEffect(() => {
    if (route.params.resumeMessage) {
      Alert.alert('Review this offering', route.params.resumeMessage)
      navigation.setParams({resumeMessage:undefined})
    }
    fetchService()
    if (!profile) fetchProfile()
    fetchProviderExtras()
  }, [])

  // Views: a signed-in member other than the owner opening this listing counts
  // once per mount (the database counts each member once). The owner gets the
  // aggregate counts instead.
  const viewRecorded = useRef(false)
  const [ownerPerformance, setOwnerPerformance] = useState(null)
  useEffect(() => {
    if (!service?.id) return undefined
    let active = true
    supabase.auth.getUser().then(({ data }) => {
      const uid = data?.user?.id
      if (!active || !uid) return
      if (uid === service.provider_id) {
        fetchServiceListingPerformance(service.id).then(p => { if (active) setOwnerPerformance(p) })
      } else if (!viewRecorded.current) {
        viewRecorded.current = true
        recordServiceView(service.id)
      }
    }, () => {})
    return () => { active = false }
  }, [service?.id, service?.provider_id])

  // Returning from booking detail may follow a confirmation, completion or
  // cancellation. Refresh the active record instead of retaining its old state.
  useFocusEffect(useCallback(() => {
    fetchBookingStatus()
  }, [service.id, service.provider_id, service.kind]))

  async function fetchProviderExtras() {
    if (!service.provider_id) return
    const stats = await fetchProviderStats([service.provider_id])
    setProviderStats(stats[service.provider_id] || null)
    const { data } = await supabase
      .from('reviews')
      .select('rating, comment, created_at')
      .eq('reviewee_id', service.provider_id)
      .eq('reviewee_role', 'provider')
      .not('comment', 'is', null)
      .order('created_at', { ascending: false })
      .neq('comment', '')
      .limit(2)
    setRecentReviews(data || [])
  }

  async function fetchService() {
    if (!initialService?.id) return
    const { data } = await supabase
      .from('services_public')
      .select('*')
      .eq('id', initialService.id)
      .single()
    if (data) setService(prev => ({ ...prev, ...data }))
    fetchPrivateLocation()
  }

  async function fetchPrivateLocation() {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) { setPrivateLocation(null); return }
    const { data } = await supabase
      .from('service_private_locations')
      .select('location_name, latitude, longitude, service_latitude, service_longitude')
      .eq('service_id', initialService.id)
      .maybeSingle()
    setPrivateLocation(data || null)
  }

  async function fetchBookingStatus() {
    const { data: { user } } = await supabase.auth.getUser()
    setCurrentUserId(user?.id || null)
    if (!user) return
    if (KIND_ENQUIRY_ONLY.includes(service.kind)) {
      setActiveBooking(null)
      setIsBooked(false)
      return
    }
    if (user.id === service.provider_id) {
      setActiveBooking(null)
      setIsBooked(false)
      return
    }
    const { data } = await supabase
      .from('bookings')
      .select(BOOKING_COLUMNS)
      .eq('service_id', service.id)
      .eq('requester_id', user.id)
      .in('status', BOOKING_ACTIVE_STATUSES)
      .order('created_at', { ascending: false })
      .limit(1)
    const booking = data?.[0] || null
    setActiveBooking(booking)
    setIsBooked(!!booking)
  }

  async function openBooking() {
    if (listingAvailability(service).paused) { Alert.alert('Requests paused', PAUSED_REQUEST_MESSAGE); return }
    if (!review.ok) return
    try {
      const {data:{user},error}=await supabase.auth.getUser()
      if(error && error.name!=='AuthSessionMissingError') throw error
      if(user) { navigation.navigate('BookingConfirm', {service,quantity:estimate.quantity,...(selectedOption?{selectedOption}:{})}); return }
      setSignIn({
        title: 'Sign in to request a booking',
        message: 'Create a free account or sign in, then review and send your request.',
        save: () => saveGuestIntent(AsyncStorage, 'booking', service.id, {service, quantity:estimate.quantity, option:selectedOption}),
      })
    } catch { Alert.alert('Could not continue','Check your connection and try again.') }
  }

  async function handleEnquiry() {
    if (openingEnquiry) return
    setOpeningEnquiry(true)
    try {
      const { data: { user }, error } = await supabase.auth.getUser()
      // A guest has no session; other auth failures should remain retryable.
      if (error && error.name !== 'AuthSessionMissingError') throw error
      if (user) {
        navigation.navigate('Chat', listingChatParams(service, profile))
        return
      }
      setSignIn({
        title: 'Sign in to enquire',
        message: 'Sign in to message the person who listed this.',
        save: async () => {
          await AsyncStorage.setItem(PENDING_LISTING_ENQUIRY_KEY, JSON.stringify({
            service: { ...service, profile }, savedAt: Date.now(),
          }))
          // The most recently chosen guest action wins after sign-in.
          await AsyncStorage.multiRemove(['pendingJobView', GUEST_INTENT_KEY])
        },
      })
    } catch {
      Alert.alert('Could not open enquiry', 'Please check your connection and try again.')
    } finally {
      setOpeningEnquiry(false)
    }
  }

  function handleCancelBooking() {
    if (!activeBooking) return
    const isPendingBooking = isBookingWithdrawable(activeBooking.status)
    const message = isPendingBooking
      ? 'Withdraw this service request before the provider accepts it? The provider will be notified.'
      : 'Request cancellation? The provider will be asked to confirm.'

    Alert.alert(isPendingBooking ? 'Withdraw request' : 'Request cancellation', message, [
      { text: 'No', style: 'cancel' },
      {
        text: isPendingBooking ? 'Withdraw request' : 'Request cancellation',
        style: 'destructive',
        onPress: async () => {
          const { error } = await cancelBookingByRequester(activeBooking, activeBooking.requester_id)

          if (error) {
            Alert.alert(isPendingBooking ? 'Could not withdraw request' : 'Could not request cancellation', error.message)
            return
          }

          if (isPendingBooking) {
            // The provider is notified by a database trigger.
            setActiveBooking(null)
            setIsBooked(false)
            Alert.alert('Request withdrawn', 'The provider has been notified.')
          } else {
            setActiveBooking(prev => prev ? { ...prev, status: 'cancellation_requested' } : prev)
            Alert.alert('Cancellation requested', 'The provider will be asked to confirm the cancellation.')
          }
        },
      },
    ])
  }

  async function fetchProfile() {
    const { data } = await supabase
      .from('profiles_public')
      .select('id, full_name, business_name, avatar_url')
      .eq('id', service.provider_id)
      .single()
    if (data) setProfile(data)
  }

  const initials = getInitials(profile?.full_name)
  const unitLabel = service.pricing_type === 'hourly' ? 'hour'
    : service.pricing_type === 'day_rate' ? 'day'
    : (service.unit_label || 'unit')

  const availability = listingAvailability(service)
  const photos = Array.isArray(service.photos) ? service.photos : []
  const isOwnService = !!currentUserId && currentUserId === service.provider_id
  // Services: the area covered (town centre + radius), only when the offering
  // has a map point. Other kinds: exact pin for the owner / booked requester,
  // the public locality otherwise.
  const isServiceKind = (service.kind || 'service') === 'service'
  const providerFirst = String(profile?.full_name || '').trim().split(/\s+/)[0] || null
  const displayLocation = isServiceKind ? serviceAreaLocation(service, providerFirst) : listingDisplayLocation(service, privateLocation)
  // JobMap isn't registered in every stack (e.g. Account): no tap there.
  const canOpenMap = displayLocation?.mode === 'exact' && !!navigation.getState?.()?.routeNames?.includes('JobMap')
  const openListingMap = () => navigation.navigate('JobMap', {
    job: { title: service.title, latitude: displayLocation.lat, longitude: displayLocation.lng, location_name: displayLocation.label },
    requesterName: profile?.full_name || null,
    locationLabel: 'Location',
    viewOnly: true,
  })
  const isEnquiryKind = KIND_ENQUIRY_ONLY.includes(service.kind)
  // Payment row is kind-aware: bookable kinds keep upfront/on-completion; grazing
  // & lease show their recurring cadence (or nothing); for_sale shows nothing.
  const paymentValue = service.website_url ? null : !KIND_ENQUIRY.includes(service.kind)
    ? (service.payment_timing === 'upfront' ? 'Upfront' : 'On completion')
    : (service.kind === 'grazing' || service.kind === 'lease')
    ? ({ weekly: 'Paid weekly', monthly: 'Paid monthly' }[cadenceFromUnit(service.unit_label)] || null)
    : null

  // The provider takes bookings and payment on their own website (optional).
  const websiteUrl = service.website_url || null
  const takesValue = websiteUrl ? '' : paymentMethodsLabel(service.payment_methods)

  // Linking, not expo-web-browser (not a dependency; adding it needs a new build).
  function openProviderWebsite() {
    if (!websiteUrl) return
    Alert.alert(
      'Leaving Rural Connections',
      `You're going to ${websiteDomain(websiteUrl)} to book and pay. Rural Connections isn't part of that payment.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Continue',
          onPress: () => {
            recordServiceWebsiteClick(service.id) // not awaited; errors swallowed
            Linking.openURL(websiteLinkWithUtm(websiteUrl, service.id, 'app'))
              .catch(() => Alert.alert('Could not open the website', `Try ${websiteDomain(websiteUrl)} in your browser.`))
          },
        },
      ]
    )
  }

  function goToManageServices() {
    const routeNames = navigation.getState()?.routeNames || []
    if (routeNames.includes('MyServices')) {
      navigation.navigate('MyServices')
      return
    }
    navigation.getParent()?.navigate('Browse', { screen: 'MyServices' })
  }

  return (
    <View style={styles.screen}>
      <SideHeader kind="listing" label="OFFERING" topInset={insets.top}
        right={
          <TouchableOpacity style={styles.shareBtn} onPress={shareListing}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button" accessibilityLabel="Share this offering">
            <Icon name="share-outline" size={16} color={colors.primary} />
            <Text style={styles.shareText}>Share</Text>
          </TouchableOpacity>
        } />
      <View style={[styles.header, { paddingTop: 8 }]}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => navigation.goBack()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityRole="button"
          accessibilityLabel="Go back">
          <Icon name="chevron-back" size={18} color={colors.primary} /><Text style={styles.backBtnText}>Back</Text>
        </TouchableOpacity>


      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 80 }]}
        showsVerticalScrollIndicator={false}>

        <Text style={styles.headerTitle} accessibilityRole="header">{service.title}</Text>
        <Text style={[styles.headerSub,{color:colors.primary,fontWeight:'700',marginBottom:14}]}>{withMaterials(readableRate(service.pricing_type,service.rate,service.unit_label,service.min_charge),(service.kind||'service')==='service'?service.materials:null)}</Text>
        {isOwnService && (
          <View style={styles.previewNote}>
            <Text style={styles.previewNoteText}>
              <Icon name="eye-outline" size={14} color={colors.info} /> Requesters see this. It's a preview of your live offering — edit it from “Manage my offerings”.
            </Text>
          </View>
        )}
        {isOwnService && <ServicePerformanceCard performance={ownerPerformance} hasWebsite={!!websiteUrl} />}

        {photos.length > 0 && (
          <>
            <View style={styles.serviceHero}>
              <Image source={{ uri: photos[0] }} style={styles.serviceHeroPhoto} resizeMode="cover" />
              {!!service.card_headline && (
                <View style={[
                  styles.cardMessage,
                  service.card_style === 'bold' && styles.cardMessageBold,
                  service.card_style === 'clean' && styles.cardMessageClean,
                ]}>
                  <Text style={[styles.cardHeadline, service.card_style === 'clean' && styles.cardMessageTextClean]} numberOfLines={3}>
                    {service.card_headline}
                  </Text>
                  {!!service.card_supporting_text && (
                    <Text style={[styles.cardSupporting, service.card_style === 'clean' && styles.cardMessageTextClean]} numberOfLines={3}>
                      {service.card_supporting_text}
                    </Text>
                  )}
                </View>
              )}
            </View>
            {photos.length > 1 && (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.photoStrip}
                style={styles.photoStripWrap}>
                {photos.slice(1).map((url, i) => (
                  <Image key={`${url}-${i}`} source={{ uri: url }} style={styles.servicePhoto} resizeMode="cover" />
                ))}
              </ScrollView>
            )}
          </>
        )}

        {/* Provider section */}
        <View style={styles.card}>
          <Text style={styles.cardLabel}>Provider</Text>
          <TouchableOpacity
            style={styles.providerRow}
            onPress={() => navigation.navigate('ProviderProfile', { providerId: service.provider_id })}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel={`View ${listingDetailName(profile, 'provider')}'s profile`}>
            {profile?.avatar_url ? (
              <Image source={{ uri: profile.avatar_url }} style={styles.avatar} />
            ) : (
              <View style={styles.avatarFallback}>
                <Text style={styles.avatarInitials}>{initials}</Text>
              </View>
            )}
            <View style={styles.providerInfo}>
              <Text style={styles.providerName}>{listingDetailName(profile)}</Text>
              <Text style={styles.providerMeta}>
                {providerStats?.ratingCount > 0
                  ? `★ ${providerStats.ratingAvg.toFixed(1)} (${providerStats.ratingCount} review${providerStats.ratingCount === 1 ? '' : 's'})`
                  : '★ New provider'}
                {providerStats?.jobsDone > 0 ? `  ·  ${providerStats.jobsDone} done` : ''}
              </Text>
              {service.location_name ? (
                <Text style={styles.providerMeta}><Icon name="location-outline" size={12} color={colors.textMuted} /> {service.location_name}</Text>
              ) : null}
            </View>
            <Icon name="chevron-forward" size={20} color={colors.textMuted} />
          </TouchableOpacity>
        </View>

        {['for_sale','lease'].includes(service.kind)&&<View style={styles.card}><Text style={styles.cardLabel}>Location arrangements</Text><Text style={[styles.providerMeta,{paddingHorizontal:16,paddingBottom:14}]}>{bookingLocationPolicy(service.kind).help}</Text></View>}
        <ListingAvailabilityCard listing={service} />
        {/* Service details */}
        <View style={styles.card}>
          <Text style={styles.cardLabel}>Offering details</Text>
          {/* A website listing has no price here: it's on the provider's website. */}
          {websiteUrl ? <DetailRow label="Price" value={websitePriceLabel(websiteUrl)} /> : <>
          <DetailRow label="Pricing type" value={formatPricingType(service.pricing_type)} />
          <DetailRow
              label={variants.length ? STANDARD_RATE_LABEL : 'Rate'}
              value={service.pricing_type === 'quote_required'
              ? 'Quote required'
              : service.pricing_type === 'hourly'
              ? `${nzMoney(rate)}/hr`
              : service.pricing_type === 'day_rate'
              ? `${nzMoney(rate)}/day`
              : service.pricing_type === 'per_unit'
              ? `${nzMoney(rate)}/${service.unit_label || 'unit'}`
              : `${nzMoney(rate)} fixed`}
          />
          {service.max_units != null && (
            <DetailRow label="Capacity" value={`Grazing for up to ${service.max_units} head`} />
          )}
          {service.minimum_units > 1 && (
            <DetailRow
              label={`Minimum ${unitLabel}s`}
              value={`${service.minimum_units}`}
            />
          )}
          {service.min_charge != null && (
            <DetailRow label="Minimum charge" value={`${nzMoney(service.min_charge)}`} />
          )}
          {Array.isArray(service.pricing_variants) && service.pricing_variants.map((v, i) => (
            <DetailRow key={`variant-${i}`} label={v.label || 'Option'} value={formatVariantValue(v)} />
          ))}
          </>}
          {(service.kind||'service')==='service' && service.materials ? (
            <DetailRow label="Materials" value={MATERIALS_LABELS[service.materials] || service.materials} />
          ) : null}
          {isServiceKind && serviceCoverText(service) ? (
            <DetailRow label="Service area" value={serviceCoverText(service).replace(/^Covers: /, '')} />
          ) : service.travel_range_km ? (
            <DetailRow label="Travel range" value={`${service.travel_range_km} km`} />
          ) : null}
          {!!availability.legacy && <DetailRow label="Available from" value={availability.legacy} last={!paymentValue && !takesValue && !websiteUrl && !availability.season && !availability.hours} />}
          {!!availability.season && <DetailRow label="Season" value={availability.season.replace(/^Available until/, 'Until')} last={!paymentValue && !takesValue && !websiteUrl && !availability.hours} />}
          {!!availability.hours && <DetailRow label="Usual hours" value={service.working_hours.trim()} last={!paymentValue && !takesValue && !websiteUrl} />}
          {paymentValue && (
            <DetailRow label="Payment" value={paymentValue} last={!takesValue && !websiteUrl} />
          )}
          {!!takesValue && <DetailRow label="Takes" value={takesValue} last={!websiteUrl} />}
          {!!websiteUrl && <DetailRow label="Booking" value={`Book and pay on ${websiteDomain(websiteUrl)}`} last />}
        </View>

        {/* Extra charges (display-only) */}
        {!websiteUrl && Array.isArray(service.pricing_add_ons) && service.pricing_add_ons.length > 0 && (
          <View style={styles.card}>
            <Text style={styles.cardLabel}>Extra charges</Text>
            <Text style={styles.descText}>{EXTRA_CHARGES_EXPLANATION}</Text>
            {service.pricing_add_ons.map((a, i) => (
              <DetailRow
                key={i}
                label={`${a.label || 'Extra'}${a.optional ? ' (optional)' : ''}`}
                value={formatExtraCharge(a)}
                last={i === service.pricing_add_ons.length - 1}
              />
            ))}
          </View>
        )}
        {!websiteUrl && service.pricing_terms ? (
          <View style={styles.card}>
            <Text style={styles.cardLabel}>Terms &amp; conditions</Text>
            <Text style={styles.descText}>{service.pricing_terms}</Text>
          </View>
        ) : null}

        {/* Description */}
        {service.description ? (
          <View style={styles.card}>
            <Text style={styles.cardLabel}>About this offering</Text>
            <Text style={styles.descText}>{service.description}</Text>
          </View>
        ) : null}

        <LocationMap
          location={displayLocation}
          kind="listing"
          onPress={canOpenMap ? openListingMap : undefined}
          style={styles.locationMap}
        />

        {isBooked && (
          <View style={styles.bookedInfoBox}>
            <Icon name="checkmark-circle" size={18} color={colors.primary} />
            <Text style={styles.bookedInfoText}>
              {activeBooking?.status === 'cancellation_requested'
                ? 'Cancellation requested. Waiting for provider confirmation.'
                : isBookingWithdrawable(activeBooking?.status)
                  ? 'You have a booking request for this service.'
                  : 'You have an active booking for this service.'}
            </Text>
          </View>
        )}

        {/* Rate option selector */}
        {!websiteUrl && variants.length > 0 && !isOwnService && !isEnquiryKind && (
          <View style={styles.card}>
            <Text style={styles.cardLabel}>Choose a rate option</Text>
            {[null, ...variants.map((_, i) => i)].map(idx => {
              const opt = idx != null ? variants[idx] : null
              const selected = selectedVariantIndex === idx
              const label = opt ? (opt.label || 'Option') : 'Standard rate'
              const value = opt ? formatVariantValue(opt) : baseRateToken
              return (
                <TouchableOpacity
                  key={idx == null ? 'base' : `v-${idx}`}
                  style={styles.optionRow}
                  onPress={() => selectOption(idx)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`${label}: ${value}`}>
                  <Icon name={selected ? 'radio-button-on' : 'radio-button-off'} size={20} color={selected ? colors.primary : colors.textMuted} />
                  <View style={styles.optionText}>
                    <Text style={styles.optionLabel}>{label}</Text>
                    <Text style={styles.optionValue}>{value}</Text>
                  </View>
                </TouchableOpacity>
              )
            })}
          </View>
        )}

        {/* Cost estimator */}
        {!websiteUrl && !isQuoteRequired && !isEnquiryKind && (
          <View style={styles.card}>
            <Text style={styles.cardLabel}>Estimate your cost</Text>
            {isEstimatable && !!typedQuantityLabel && <View style={styles.typedQuantity}>
              <Text style={styles.estimateLabel}>{typedQuantityLabel}</Text>
              <TextInput
                style={styles.typedQuantityInput}
                value={String(quantity)}
                onChangeText={text => setQuantity(text.replace(/[^0-9.]/g, ''))}
                keyboardType="decimal-pad"
                accessibilityLabel={typedQuantityLabel}
              />
            </View>}
            {isEstimatable && !typedQuantityLabel && <View style={styles.estimatorRow}>
              <TouchableOpacity
                style={[styles.qtyBtn, fractionalHead && styles.qtyBtnDisabled]}
                disabled={fractionalHead}
                onPress={() => { if (!fractionalHead) setQuantity(clampBookingQuantity(estimate.quantity - 1, quantityLimits)) }}
                accessibilityRole="button"
                accessibilityState={{ disabled: fractionalHead }}
                accessibilityLabel="Decrease quantity">
                <Icon name="remove" size={22} color={colors.primary} />
              </TouchableOpacity>
              <View style={styles.qtyDisplay}>
                <Text style={styles.qtyNum}>{review.ok ? review.quantity : estimate.quantity}</Text>
                <Text style={styles.qtyUnit}>{quantityUnit(effectiveUnitLabel, review.ok ? review.quantity : estimate.quantity)}</Text>
              </View>
              <TouchableOpacity
                style={[styles.qtyBtn, (atCapacity || fractionalHead) && styles.qtyBtnDisabled]}
                disabled={atCapacity || fractionalHead}
                onPress={() => { if (!atCapacity && !fractionalHead) setQuantity(clampBookingQuantity(estimate.quantity + 1, quantityLimits)) }}
                accessibilityRole="button"
                accessibilityState={{ disabled: atCapacity || fractionalHead }}
                accessibilityLabel="Increase quantity">
                <Icon name="add" size={22} color={atCapacity || fractionalHead ? colors.textMuted : colors.primary} />
              </TouchableOpacity>
            </View>}
            <View style={styles.estimateResult}>
              <Text style={styles.estimateLabel}>{review.ok ? `Base estimate for ${review.quantity} ${quantityUnit(effectiveUnitLabel,review.quantity)}` : 'Base estimate'}</Text>
              <Text style={styles.estimateTotal}>{review.ok ? nzMoney(review.amount?.toFixed(2)) : '—'}</Text>
            </View>
            {!review.ok && !!review.message && <Text accessibilityRole="alert" style={styles.descText}>{review.message}</Text>}
            {estimate.minimumCharge > 0 && (
              <DetailRow label="Minimum charge included" value={`${nzMoney(estimate.minimumCharge.toFixed(2))}`} last />
            )}
            {!!preview?.charges.length&&<>
              {preview.charges.map((charge,i)=><DetailRow key={i} label={charge.label} value={charge.detail}/>)}
              {preview.total!=null&&<DetailRow label={preview.label} value={nzMoney(preview.total)}/>}
            </>}
            <Text style={styles.descText}>{BASE_ESTIMATE_EXPLANATION}</Text>
            {service.kind === 'grazing' && /\/(week|month)$/.test(effectiveUnitLabel || '') && (
              <Text style={styles.descText}>This estimate covers one {effectiveUnitLabel.endsWith('/week') ? 'week' : 'month'}. Agree the grazing duration and payment schedule with the provider.</Text>
            )}
            <Text style={styles.descText}>You arrange payment directly with the provider — Rural Connections doesn't handle payments.</Text>
            {!!websiteUrl && <Text style={styles.descText}>Book and pay on {websiteDomain(websiteUrl)}.</Text>}
          </View>
        )}
        {(recentReviews.length > 0 || providerStats?.ratingCount > 0) && (
          <View style={styles.card}>
            <Text style={styles.cardLabel}>Recent reviews</Text>
            {recentReviews.map((item,index) => (
              <Text key={index} style={styles.descText} numberOfLines={4}>★ {item.rating} · {item.comment}</Text>
            ))}
            <TouchableOpacity onPress={()=>navigation.navigate('ReviewsList',{revieweeId:service.provider_id,revieweeRole:'provider',revieweeName:profile?.full_name})} accessibilityRole="button"><Text style={styles.providerMeta}>★ {providerStats?.ratingAvg?.toFixed(1) || '—'} · {providerStats?.ratingCount || 0} reviews · Read all reviews →</Text></TouchableOpacity>
          </View>
        )}

      </ScrollView>

      {/* Book button */}
      <View style={[styles.bookFooter, { paddingBottom: insets.bottom + 12 }]}>
        {websiteUrl && !isOwnService && !isBooked && !isEnquiryKind ? (
          // Books and takes payment on their own website (even while paused here:
          // the provider manages their own site). Messaging stays available.
          <>
            <Button
              variant="primary"
              title="Book on website"
              onPress={openProviderWebsite}
              accessibilityLabel={`Book on ${websiteDomain(websiteUrl)}`}
            />
            <Button variant="secondary" title="Enquire" onPress={handleEnquiry}
              loading={openingEnquiry} style={{ marginTop: 10 }}
              accessibilityLabel="Enquire about this offering" />
          </>
        ) : !isOwnService && !isBooked && availability.paused && !isEnquiryKind ? (
          <>
            <Text accessibilityRole="alert" style={styles.providerMeta}>{PAUSED_REQUEST_MESSAGE}</Text>
            <Button title="Enquire" onPress={handleEnquiry} loading={openingEnquiry} />
          </>
        ) : isEnquiryKind && !isOwnService ? (
          <Button
            variant="primary"
            title="Enquire"
            onPress={handleEnquiry}
            loading={openingEnquiry}
            accessibilityLabel="Enquire about this offering"
          />
        ) : (
          <>
            <Button
              variant={!isOwnService && isBooked ? 'secondary' : 'primary'}
              title={isOwnService ? 'Manage my offerings' : isBooked ? 'View booking' : isQuoteRequired ? 'Request quote' : 'Request a booking'}
              onPress={isOwnService
                ? goToManageServices
                : isBooked
                ? () => navigation.navigate('ServiceBookingDetail', {
                    booking: { ...activeBooking, service, provider: profile },
                    viewerRole: 'requester',
                  })
                : openBooking}
              accessibilityLabel={isOwnService ? 'Manage my offerings' : isBooked ? 'View your booking' : 'Book this service'}
            />
            {service.kind === 'grazing' && !isOwnService && (
              <Button variant="secondary" title="Enquire" onPress={handleEnquiry}
                loading={openingEnquiry} style={{ marginTop: 10 }}
                accessibilityLabel="Enquire about this grazing" />
            )}
            {!isOwnService && isBooked && activeBooking?.status !== 'cancellation_requested' && (
              <Button
                variant="destructive"
                title={activeBooking?.status === 'pending' ? 'Withdraw request' : 'Request cancellation'}
                onPress={handleCancelBooking}
                style={{ marginTop: 10 }}
                accessibilityLabel={activeBooking?.status === 'pending' ? 'Withdraw service request' : 'Request cancellation'}
              />
            )}
          </>
        )}
      </View>
      <SignInPrompt prompt={signIn} navigation={navigation} onClose={() => setSignIn(null)} />
    </View>
  )
}

const styles = StyleSheet.create({
  shareBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 32 },
  shareText: { fontSize: 13, fontWeight: '700', color: colors.primary },
  screen: { flex: 1, backgroundColor: colors.background },

  header: {
    backgroundColor: colors.background,
    paddingHorizontal: 20,
    paddingBottom: 14,
  },
  backBtn:      { marginBottom: 4, minHeight: 36, justifyContent: 'center', alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center' },
  backBtnText:  { color: colors.primary, fontSize: 15, fontWeight: '700' },
  kicker: { fontSize: 13, fontWeight: '700', color: colors.accent, marginBottom: 8 },
  headerTitle: {
    fontSize: 32,
    lineHeight: 37,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: 6,
    letterSpacing: 0,
  },
  headerSub: { fontSize: 15, lineHeight: 22, color: colors.textSecondary },

  scroll:       { flex: 1 },
  scrollContent: { padding: 16 },
  photoStripWrap: { marginBottom: 14 },
  photoStrip: { gap: 10 },
  serviceHero: {
    width: '100%',
    aspectRatio: 16 / 9,
    position: 'relative',
    overflow: 'hidden',
    borderRadius: 16,
    backgroundColor: colors.border,
    marginBottom: 14,
  },
  serviceHeroPhoto: { width: '100%', height: '100%' },
  cardMessage: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingVertical: 13,
    backgroundColor: 'rgba(15,45,33,0.78)',
  },
  cardMessageBold: { top: 0, justifyContent: 'center', backgroundColor: 'rgba(15,45,33,0.60)' },
  cardMessageClean: { left: 12, right: 12, bottom: 12, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.90)' },
  cardHeadline: { color: colors.white, fontSize: 21, lineHeight: 25, fontWeight: '800' },
  cardSupporting: { color: colors.white, fontSize: 13, lineHeight: 18, marginTop: 6 },
  cardMessageTextClean: { color: colors.primaryDark },
  servicePhoto: {
    width: 260,
    height: 160,
    borderRadius: 16,
    backgroundColor: colors.border,
  },

  locationMap: { marginBottom: 14 },
  card: {
    backgroundColor: colors.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    marginBottom: 14,
    paddingTop: 14,
  },
  cardLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    paddingHorizontal: 16,
    marginBottom: 12,
  },

  providerRow:   { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingBottom: 16, gap: 14 },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 2,
    borderColor: colors.primary,
  },
  avatarFallback: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primaryLight,
    borderWidth: 2,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: { fontSize: 20, fontWeight: '700', color: colors.primary },
  providerInfo:    { flex: 1 },
  providerName:    { fontSize: 16, fontWeight: '700', color: colors.textPrimary, marginBottom: 3 },
  providerMeta:    { fontSize: 13, color: colors.textMuted, marginTop: 1 },
  providerChevron: { fontSize: 22, color: colors.textMuted, fontWeight: '300' },

  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    minHeight: 44,
  },
  detailRowBorder: { borderBottomWidth: 1, borderBottomColor: '#f2f2f2' },
  detailLabel: { fontSize: 14, color: colors.textMuted, fontWeight: '600', flex: 1 },
  detailValue: { fontSize: 14, color: colors.textPrimary, fontWeight: '500', textAlign: 'right', flex: 1 },

  descText: { fontSize: 14, color: colors.textSecondary, lineHeight: 22, paddingHorizontal: 16, paddingBottom: 16 },


  typedQuantity: { paddingHorizontal: 16, marginBottom: 16, gap: 6 },
  typedQuantityInput: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 16, color: colors.textPrimary },
  estimatorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 20,
    paddingHorizontal: 16,
    marginBottom: 16,
  },
  qtyBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.primary,
  },
  qtyBtnDisabled: { opacity: 0.4 },
  qtyBtnText:  { fontSize: 22, fontWeight: '700', color: colors.primary, lineHeight: 26 },
  qtyDisplay:  { alignItems: 'center', minWidth: 80 },
  qtyNum:      { fontSize: 32, fontWeight: 'bold', color: colors.primary },
  qtyUnit:     { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  estimateResult: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#f2f2f2',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  estimateLabel: { fontSize: 14, fontWeight: '600', color: colors.textMuted },
  estimateTotal: { fontSize: 20, fontWeight: 'bold', color: colors.primary },

  optionRow:   { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  optionText:  { flex: 1 },
  optionLabel: { fontSize: 15, fontWeight: '600', color: colors.textPrimary },
  optionValue: { fontSize: 13, color: colors.textSecondary, marginTop: 2 },

  previewNote: {
    backgroundColor: colors.infoLight,
    borderRadius: 12,
    padding: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: colors.info,
  },
  previewNoteText: { fontSize: 14, color: colors.info, fontWeight: '600', lineHeight: 20 },

  bookedInfoBox: {
    backgroundColor: colors.primaryLight,
    borderRadius: 12,
    padding: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  bookedInfoIcon: { fontSize: 18, color: colors.primary },
  bookedInfoText: { fontSize: 14, color: colors.primary, fontWeight: '600', flex: 1 },
  bookFooter: {
    backgroundColor: colors.white,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingHorizontal: 16,
    paddingTop: 14,
  },
})
