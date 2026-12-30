import {reviewVisibility} from '../../shared/jobReviewStatus'
import { UnreadMessages, useUnreadThreads } from '../components/UnreadMessages'
import {repeatBooking} from '../../shared/repeatWork'
import SaveWork from '../components/SaveWork'
import {BOOKING_PRICING_EXPLANATION,BOOKING_ACCEPTED,GRAZING_COMPLETION,grazingCompletionFeedback,bookingAcceptanceMessage,savedBookingSummary} from '../../shared/bookingLifecycleUx'
import {durationPolicy} from '../../shared/bookingDuration'
import {bookingJobLocation,bookingLocationHelp,bookingPublicArea} from '../../shared/bookingLocation'
import {serviceCoverText} from '../../shared/displayLocation'
import LocationMap from '../components/LocationMap'
import {formatDateLabel,formatWorkDate} from '../../shared/formatting.js'
import {formatMoney as nzMoney} from '../../shared/formatting.js'
import React, { useCallback, useEffect, useState, useRef } from 'react'
import { useFocusEffect } from '@react-navigation/native'
import {
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { supabase } from '../lib/supabase'
import { fetchBookingDetail } from '../lib/bookingDetail'
import { bookingPricingType } from '../lib/listingEstimate'
import { BOOKING_ACTIVE_STATUSES, bookingStatusLabel, BOOKING_STATUS, isBookingUnderway, isBookingDismissable, isBookingWithdrawable } from '../lib/lifecycle'
import { colors } from '../theme/tokens'
import CancelModal from '../components/CancelModal'
import ReviewModal from '../components/ReviewModal'
import PropertyNetworkSuggestion from '../components/PropertyNetworkSuggestion'
import ReceivedReview from '../components/ReceivedReview'
import ReputationCard from '../components/ReputationCard'
import Icon from '../components/Icon'
import SideHeader from '../components/SideHeader'
import {historySeed,workSeed} from '../../shared/maintenance'
import Button from '../components/Button'
import NextMoveBanner from '../components/NextMoveBanner'
import { bookingNextMove } from '../lib/nextMove'
import { loadReview, skipReviewPrompt } from '../lib/reviews'
import {
  cancelBookingByRequester,
  updateBookingStatus,
  completeBooking,
  sendBookingQuote,
  acceptBookingQuote,
  dismissProviderBooking as dismissBookingApi,
  declineBooking as declineBookingApi,
  saveBookingReview,
} from '../lib/bookingActions'
import WorkScheduleCard from '../components/WorkScheduleCard'
import { BookingPaymentSheet, DeliveryConfirmSheet } from '../components/UpfrontBookingSheets'
import { agreedStartAt, deliveryLabel, preferredTimingLabel, scheduledLabel, upfrontStage, upfrontStatusText } from '../../shared/bookingPayment'
import { bookingTitle, displayName } from '../../shared/profileName'
import ArrivalWindowModal from '../components/ArrivalWindowModal'
import MarkCompleteSheet from '../components/MarkCompleteSheet'
import JobPaymentHandoff from '../components/JobPaymentHandoff'
import AgreedPriceCard from '../components/AgreedPriceCard'
import { estimateLabel, hasAgreedPrice } from '../../shared/agreedPrice'
import { workDatePrefill } from '../../shared/bookingCompletion'
import { bookingPaymentAcknowledgementAvailable } from '../../shared/paymentAcknowledgement'
import {
  addWorkToPhoneCalendar,
  fetchWorkSchedule,
  saveArrivalWindow,
  arrivalErrorMessage,
  sendRunningLate,
} from '../lib/workSchedule'

function formatMoney(amount, service) {
  if (amount != null) return `${nzMoney(amount)}`
  if (service?.pricing_type === 'quote_required') return 'Quote to be confirmed'
  if (amount == null) return 'Not set'
  return `${nzMoney(amount)}`
}

// muted: shown smaller, e.g. the "Original estimate" under an agreed price.
function DetailRow({ label, value, muted = false }) {
  if (value == null || value === '') return null
  return (
    <View style={styles.detailRow}>
      <Text style={[styles.detailLabel, muted && styles.mutedText]}>{label}</Text>
      <Text style={[styles.detailValue, muted && styles.mutedText]}>{value}</Text>
    </View>
  )
}

export default function ServiceBookingDetailScreen({ route, navigation }) {
  const threads = useUnreadThreads()
  const insets = useSafeAreaInsets()
  const initialBooking = route.params?.booking || null
  const [booking, setBooking] = useState(initialBooking)
  // Who you are on this booking comes from the booking itself once we know the
  // signed-in user; the caller's viewerRole is only a starting guess. This keeps
  // requester and provider actions from ever being shown to the wrong side.
  const [signedInId, setSignedInId] = useState(null)
  useEffect(() => { supabase.auth.getSession().then(({ data }) => setSignedInId(data?.session?.user?.id || null)).catch(() => {}) }, [])
  const viewerRole = signedInId && booking?.provider_id === signedInId ? 'provider'
    : signedInId && booking?.requester_id === signedInId ? 'requester'
    : route.params?.viewerRole || 'provider'
  const [cancelVisible,setCancelVisible]=useState(false)
  const [cancelling,setCancelling]=useState(false)
  const [savingArrangement, setSavingArrangement] = useState(false)
  const [quoteAmount, setQuoteAmount] = useState('')
  const [quoteNotes, setQuoteNotes] = useState('')
  const [savingQuote, setSavingQuote] = useState(false)
  const [listingLocation,setListingLocation]=useState(null)
  useEffect(()=>{setListingLocation(null);if(booking?.service_id&&viewerRole==='requester'&&['confirmed','in_progress','completed','cancellation_requested'].includes(booking.status)){supabase.from('service_private_locations').select('location_name,latitude,longitude').eq('service_id',booking.service_id).maybeSingle().then(({data,error})=>{if(!error)setListingLocation(data)})}},[booking?.id,booking?.status,viewerRole])
  const [otherStats, setOtherStats] = useState(null)
  const [otherReviews, setOtherReviews] = useState([])
  const [reviewVisible, setReviewVisible] = useState(false)
  const [myReview, setMyReview] = useState(null)
  const [receivedReview, setReceivedReview] = useState(null)
  const [savingReview, setSavingReview] = useState(false)
  const [reviewsLoaded,setReviewsLoaded]=useState(false)
  const [reviewLoadError,setReviewLoadError]=useState(false)
  const reviewBusy=useRef(false)
  const [workSchedule, setWorkSchedule] = useState(null)
  const [arrivalModalVisible, setArrivalModalVisible] = useState(false)
  // Paid-in-advance bookings: payment details, "I've paid", confirm with delivery.
  const [paymentSheetVisible, setPaymentSheetVisible] = useState(false)
  const [deliverySheetVisible, setDeliverySheetVisible] = useState(false)
  const [markingPaid, setMarkingPaid] = useState(false)
  const [savingArrival, setSavingArrival] = useState(false)
  // Mark complete: the same sheet as jobs, plus the day the work was done.
  const [completeVisible, setCompleteVisible] = useState(false)
  const [workDate, setWorkDate] = useState(null)
  const [completing, setCompleting] = useState(false)
  const [completeError, setCompleteError] = useState('')

  const [rebooking,setRebooking]=useState(false)
  const repeatLock=useRef(false)
  async function bookAgain(){
    if(repeatLock.current||!signedInId||!booking?.service_id)return
    repeatLock.current=true
    setRebooking(true)
    try{
      const [current,active]=await Promise.all([
        supabase.from('services_public').select('*').eq('id',booking.service_id).maybeSingle(),
        supabase.from('bookings').select('id').eq('requester_id',signedInId).eq('service_id',booking.service_id)
          .in('status',BOOKING_ACTIVE_STATUSES).limit(1),
      ])
      if(current.error||active.error)throw new Error()
      if(active.data?.length){
        Alert.alert('You already have an active request','Check it before requesting another booking.',[
          {text:'Close',style:'cancel'},
          {text:'View request',onPress:()=>navigation.push('ServiceBookingDetail',{booking:active.data[0],viewerRole:'requester'})},
        ])
        return
      }
      const listing=current.data
      const next=repeatBooking(booking,listing,signedInId)
      if(!next.ok){
        if(!listing?.is_active||listing.closed_at)Alert.alert('Booking unavailable',next.message)
        else if(navigation.getState().routeNames.includes('ServiceDetail'))navigation.push('ServiceDetail',{service:listing,resumeMessage:next.message})
        else navigation.getParent()?.navigate('Browse',{screen:'ServiceDetail',params:{service:listing,resumeMessage:next.message}})
        return
      }
      const params={service:listing,quantity:next.quantity,initialDuration:next.duration,
        selectedOption:next.index===null?null:listing.pricing_variants[next.index],
        previousAddress:booking.location_exact?booking.location_name||'':'',resumeMessage:next.message}
      if(navigation.getState().routeNames.includes('BookingConfirm'))navigation.push('BookingConfirm',params)
      else navigation.getParent()?.navigate('Browse',{screen:'BookingConfirm',params})
    }catch{Alert.alert('Could not check the offering','Check your connection and try again.')}
    finally{repeatLock.current=false;setRebooking(false)}
  }

  // Refetch whenever the screen comes back into view (e.g. from the chat or a
  // notification), so an arrival time the provider just set shows here.
  useFocusEffect(useCallback(() => {
    fetchBooking()
  }, [initialBooking?.id]))

  // Load the viewer's own review once the booking is completed.
  useEffect(() => {
    if (booking?.status !== 'completed' || !booking?.id) return
    loadMyReview()
  }, [booking?.status, booking?.id])

  async function loadMyReview() {
    setReviewLoadError(false)
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) throw new Error('Sign in to view your review.')
      const review = await loadReview({ bookingId: booking.id, reviewerId: user.id, reviewerRole: viewerRole })
      setMyReview(review)
      // The review the other party left about you (for this booking).
      const fromRole = viewerRole === 'provider' ? 'requester' : 'provider'
      const { data,error } = await supabase
        .from('reviews')
        .select('rating, comment')
        .eq('booking_id', booking.id)
        .eq('reviewee_id', user.id)
        .eq('reviewer_role', fromRole)
        .maybeSingle()
      if(error)throw error
      setReceivedReview(data || null)
    } catch {setReviewLoadError(true)}
    finally {setReviewsLoaded(true)}
  }

  // Reputation of the other party — the requester's rating/reviews for a
  // provider viewer, and vice versa. Visibility is enforced by the database.
  useEffect(() => {
    const otherId = viewerRole === 'provider' ? booking?.requester_id : booking?.provider_id
    if (otherId) fetchOtherReputation(otherId)
  }, [booking?.requester_id, booking?.provider_id, viewerRole])

  async function fetchOtherReputation(otherId) {
    const role = viewerRole === 'provider' ? 'requester' : 'provider'
    try {
      const { data } = await supabase
        .from('reviews')
        .select('rating, comment, created_at')
        .eq('reviewee_id', otherId)
        .eq('reviewee_role', role)
        .order('created_at', { ascending: false })
      const rows = data || []
      const count = rows.length
      const avg = count > 0 ? rows.reduce((sum, r) => sum + (r.rating || 0), 0) / count : 0
      setOtherStats({ ratingAvg: avg, ratingCount: count })
      setOtherReviews(rows.filter(r => r.comment).slice(0, 3))
    } catch {
      setOtherStats(null)
      setOtherReviews([])
    }
  }

  const finishRequested = useRef(route.params?.finish)
  async function fetchBooking() {
    if (!initialBooking?.id) return
    try {
      const data = await fetchBookingDetail(supabase, initialBooking.id)
      setBooking(previous => ({ ...previous, ...data,
        requester: data.requester || previous?.requester,
        provider: data.provider || previous?.provider,
      }))
      if (data.quote_amount != null) setQuoteAmount(String(data.quote_amount))
      if (data.quote_notes) setQuoteNotes(data.quote_notes)
      const schedule = await fetchWorkSchedule({ bookingId: initialBooking.id })
      setWorkSchedule(schedule)
      if (finishRequested.current && isBookingUnderway(data.status) && data.service?.kind !== 'grazing') {
        finishRequested.current = false
        setWorkDate(workDatePrefill(schedule?.arrival_start_at, data))
        setCompleteVisible(true)
      }
    } catch {
      Alert.alert('Could not load booking', 'Check your connection and try again.', [
        { text: 'Not now', style: 'cancel' },
        { text: 'Retry', onPress: fetchBooking },
      ])
    }
  }

  if (!booking) {
    return (
      <View style={styles.screen}>
        <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" style={styles.backBtn} onPress={() => navigation.goBack()}>
            <Icon name="chevron-back" size={18} color={colors.primary} /><Text style={styles.backText}>Back</Text>
          </TouchableOpacity>
          <Text style={styles.title}>Booking unavailable</Text>
        </View>
      </View>
    )
  }

  const service = booking.service || booking.services || {}
  const requester = booking.requester || { full_name: booking.requesterName }
  const provider = booking.provider || { full_name: booking.providerName }
  const otherUser = viewerRole === 'provider' ? requester : provider
  const reminder=viewerRole==='requester'&&booking.status==='completed'&&workSeed('booking',booking.id,service.title||'Service',booking.provider_id,provider?.full_name,service.category)
  const otherRoleLabel = viewerRole === 'provider' ? 'Requester' : 'Provider'
  const durationSummary=savedBookingSummary(booking)
  const showDuration=durationPolicy({...service,...booking.pricing_snapshot}).enabled||booking.expected_duration!=null
  const isQuoteRequired = bookingPricingType(booking) === 'quote_required'
  const grazingPrice=service.kind==='grazing'&&!isQuoteRequired
  const hasExpectedDuration=booking.expected_duration!=null
  const hideBaseEstimate=grazingPrice&&(!hasExpectedDuration||durationSummary.total!==null)
  const periodCost=durationSummary.periodAmount??(grazingPrice&&!hasExpectedDuration?booking.total_amount:null)
  const nextMove = bookingNextMove(booking, viewerRole, { otherName: otherUser?.full_name, arrivalAt: workSchedule?.arrival_start_at })
  const upfront = upfrontStage({ ...booking, service })
  // Inside a booking people are named in full (shared/profileName displayName).
  const otherFirst = displayName(otherUser?.full_name, viewerRole === 'provider' ? 'The requester' : 'The provider')
  // "<listing title> — <option label>", the option fixed when the booking was made.
  const workTitle = bookingTitle(service.title, booking.option_label ?? booking.pricing_snapshot?.option_label, 'Service booking')

  function openMap() {
    if (!booking.latitude || !booking.longitude) return
    const lat = Number(booking.latitude)
    const lng = Number(booking.longitude)
    const routeNames = navigation.getState()?.routeNames || []
    if (routeNames.includes('JobMap')) {
      navigation.navigate('JobMap', {
        job: {
          title: service.title || 'Booking location',
          latitude: booking.latitude,
          longitude: booking.longitude,
          location_name: booking.location_name,
          location_note: booking.location_note,
        },
        requesterName: otherUser?.full_name || otherRoleLabel,
        viewOnly: true,
      })
      return
    }
    // Fallback (e.g. Account stack, where JobMap isn't registered): open maps app.
    Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`)
  }

  function openChat() {
    navigation.navigate('Chat', {
      bookingId: booking.id,
      jobTitle: service.title || 'Service booking',
      otherUserId: viewerRole === 'provider' ? booking.requester_id : booking.provider_id,
      otherUserName: otherUser?.full_name || (viewerRole === 'provider' ? 'Requester' : 'Provider'),
    })
  }

  async function handleSaveArrivalWindow(start, end, expectedComplete) {
    setSavingArrival(true)
    const { data, error } = await saveArrivalWindow({ bookingId: booking.id, start, end, expectedComplete })
    setSavingArrival(false)
    if (error) {
      Alert.alert("Couldn't save arrival time", arrivalErrorMessage(error))
      return
    }
    setWorkSchedule(data)
    setArrivalModalVisible(false)
    Alert.alert('Arrival time confirmed', 'The requester has been notified.')
  }

  function handleRunningLate() {
    Alert.alert('How late are you running?', 'The other party will be notified immediately.', [
      { text: '15 minutes', onPress: () => submitLateNotice(15) },
      { text: '30 minutes', onPress: () => submitLateNotice(30) },
      { text: 'Cancel', style: 'cancel' },
    ])
  }

  async function submitLateNotice(minutes) {
    const { error } = await sendRunningLate({ bookingId: booking.id, minutes })
    if (error) {
      Alert.alert('Notice not sent', error.message || 'Please try again.')
      return
    }
    Alert.alert('Update sent', `The other party has been told you are about ${minutes} minutes late.`)
  }

  async function updateStatus(nextStatus, allowedStatuses, message,successTitle='Updated') {
    const { error } = await updateBookingStatus(booking.id, nextStatus, allowedStatuses)
    if (error) {
      Alert.alert('Could not update booking', error.message)
      if (error.code === 'stale') fetchBooking()   // re-sync so the UI reflects reality
      return
    }
    setBooking(prev => ({ ...prev, status: nextStatus }))
    if (message) Alert.alert(successTitle, message)
  }

  async function sendQuote() {
    const amount = Number(String(quoteAmount).replace(/[^0-9.]/g, ''))
    if (!Number.isFinite(amount) || amount <= 0) {
      Alert.alert('Add quote amount', 'Enter the amount you want the requester to approve.')
      return
    }

    setSavingQuote(true)
    const notes = quoteNotes.trim() || null
    const { error } = await sendBookingQuote(booking.id, booking.provider_id, { amount, notes })
    setSavingQuote(false)
    if (error) {
      Alert.alert('Could not send quote', error.message)
      if (error.code === 'stale') fetchBooking()
      return
    }

    setBooking(prev => ({ ...prev, status: 'quote_sent', quote_amount: amount, quote_notes: notes, total_amount: amount }))
    Alert.alert('Quote sent', 'The requester can now review and accept this quote.')
  }

  async function acceptQuote() {
    Alert.alert('Accept quote', `Accept this quote for ${formatMoney(booking.quote_amount || booking.total_amount, service)}?`, [
      { text: 'No', style: 'cancel' },
      {
        text: 'Accept',
        onPress: async () => {
          const { error } = await acceptBookingQuote(booking.id, booking.requester_id)
          if (error) {
            Alert.alert('Could not accept quote', error.message)
            if (error.code === 'stale') fetchBooking()
            return
          }
          setBooking(prev => ({ ...prev, status: 'confirmed' }))
          Alert.alert('Quote accepted', 'The provider can now proceed with the service.')
        },
      },
    ])
  }

  function confirmBooking() {
    Alert.alert('Accept booking request?',
      `${service.title || 'Booking request'}\n\n${bookingAcceptanceMessage(booking,requester?.full_name || booking.requesterName || 'Requester')}`, [
        {text:'Not now',style:'cancel'},
        {text:'Accept booking request',onPress:()=>updateStatus('confirmed', [BOOKING_STATUS.PENDING], BOOKING_ACCEPTED.message,BOOKING_ACCEPTED.title)},
      ])
  }

  // Requester: tell the provider they've paid (posts "I've paid ✓" in the chat).
  function markPaid() {
    Alert.alert("Tell " + otherFirst + " you've paid?", "They'll check their account, then confirm the booking and a date.", [
      { text: 'Not yet', style: 'cancel' },
      { text: "I've paid", onPress: async () => {
        setMarkingPaid(true)
        const { error } = await supabase.rpc('mark_booking_paid', { p_booking: booking.id })
        setMarkingPaid(false)
        if (error) { Alert.alert('Could not update', error.message); fetchBooking(); return }
        setBooking(prev => ({ ...prev, requester_paid_at: new Date().toISOString() }))
      } },
    ])
  }

  // Requester: take back "I've paid" (unmark_booking_paid posts "<name> undid 'I've paid'").
  async function undoPaid() {
    setMarkingPaid(true)
    const { error } = await supabase.rpc('unmark_booking_paid', { p_booking: booking.id })
    setMarkingPaid(false)
    if (error) { Alert.alert('Could not undo', error.message); fetchBooking(); return }
    setBooking(prev => ({ ...prev, requester_paid_at: null }))
  }

  function markReady() {
    // Prefill the work day from the agreed arrival / delivery / requested day.
    setWorkDate(workDatePrefill(workSchedule?.arrival_start_at, booking))
    setCompleteError('')
    setCompleteVisible(true)
  }

  async function confirmComplete(details = {}) {
    if (completing || !workDate) return
    setCompleting(true)
    setCompleteError('')
    const { error } = await completeBooking(booking.id, workDate, details).catch(error => ({error}))
    setCompleting(false)
    if (error) {
      setCompleteError(error.code === 'stale' ? error.message : 'Could not complete the booking. Please try again.')
      if (error.code === 'stale') fetchBooking()
      return
    }
    setCompleteVisible(false)
    setBooking(prev => ({ ...prev, status: 'completed', work_done_on: workDate,
      completion: {note: details.note}, agreed_price: details.final_total ?? prev.agreed_price }))
    await fetchBooking()
  }

  async function completeGrazing(relist) {
    if (savingArrangement) return
    setSavingArrangement(true)
    try {
      const { error } = await supabase.rpc('complete_grazing_arrangement', {
        p_booking_id: booking.id, p_relist: relist,
      })
      if (error) throw error
      await fetchBooking()
      const feedback=grazingCompletionFeedback(relist)
      Alert.alert(feedback.title,feedback.message)
    } catch (error) {
      Alert.alert('Could not complete arrangement', error.message || 'Check your connection and try again.')
    } finally { setSavingArrangement(false) }
  }

  function finishGrazing() {
    Alert.alert(GRAZING_COMPLETION.title,
      `${GRAZING_COMPLETION.message}

${GRAZING_COMPLETION.payment}

Complete & Relist: ${GRAZING_COMPLETION.relist}

Complete & Close: ${GRAZING_COMPLETION.close}`, [
        {text:'Cancel',style:'cancel'},
        {text:'Complete & Relist',onPress:()=>completeGrazing(true)},
        {text:'Complete & Close',onPress:()=>completeGrazing(false)},
      ])
  }

  async function relistGrazing() {
    if (savingArrangement) return
    setSavingArrangement(true)
    try {
      const { data, error } = await supabase.from('services')
        .update({ is_active: true, closed_at: null }).eq('id', service.id)
        .eq('provider_id', booking.provider_id).select('id')
      if (error) throw error
      if (!data?.length) throw new Error('This grazing is unavailable. Refresh and try again.')
      await fetchBooking()
      Alert.alert('Your grazing is live', 'Your grazing is available for new enquiries and booking requests.')
    } catch (error) { Alert.alert('Could not relist', error.message) }
    finally { setSavingArrangement(false) }
  }

  async function submitReview({ rating, comment }) {
    if(reviewBusy.current)return
    reviewBusy.current=true
    setSavingReview(true)
    try {
      const {data:{user}}=await supabase.auth.getUser()
      if(!user)throw new Error('Sign in to save your review.')
      const review = await saveBookingReview({ booking, viewerRole, reviewerId: user.id, rating, comment })
      if(!review?.id)throw new Error('Could not confirm your saved review. Refresh before trying again.')
      setMyReview(review)
      setReviewsLoaded(true)
      setReviewLoadError(false)
      setReviewVisible(false)
      loadMyReview()
      Alert.alert('Review saved', 'Thanks for your feedback.')
    } catch (e) {
      Alert.alert('Could not save review', e.message)
    } finally {
      reviewBusy.current=false
      setSavingReview(false)
    }
  }

  function confirmCancellation() {
    Alert.alert('Confirm cancellation', 'Confirm this service booking has been cancelled?', [
      { text: 'No', style: 'cancel' },
      {
        text: 'Confirm',
        style: 'destructive',
        onPress: () => updateStatus('cancelled', [BOOKING_STATUS.CANCELLATION_REQUESTED], 'The booking has been cancelled.'),
      },
    ])
  }

  async function dismissProviderBooking() {
    const { error } = await dismissBookingApi(booking.id, booking.provider_id)

    if (error) {
      Alert.alert('Could not dismiss booking', error.message)
      if (error.code === 'stale') fetchBooking()
      return
    }
    navigation.goBack()
  }

  function declineBooking() {
    Alert.alert('Decline booking', 'Decline this request? The requester will be notified.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Decline',
        style: 'destructive',
        onPress: async () => {
          const { error } = await declineBookingApi(booking.id)
          if (error) {
            Alert.alert('Could not decline booking', error.message)
            if (error.code === 'stale') fetchBooking()
            return
          }
          navigation.goBack()
        },
      },
    ])
  }

  const canRecoverMissingQuote = booking.status === 'confirmed' && booking.quote_amount == null && !booking.quote_sent_at
  const providerCanQuote = viewerRole === 'provider' && isQuoteRequired && (['pending', 'quote_sent'].includes(booking.status) || canRecoverMissingQuote)
  const requesterCanAcceptQuote = viewerRole === 'requester' && booking.status === 'quote_sent'
  const providerCanConfirm = viewerRole === 'provider' && !isQuoteRequired && booking.status === 'pending'
  const providerCanDecline = viewerRole === 'provider' && ['pending', 'quote_sent'].includes(booking.status)
  const providerCanReady = viewerRole === 'provider' && service.kind !== 'grazing' && isBookingUnderway(booking.status)
  const providerCanConfirmCancel = viewerRole === 'provider' && booking.status === 'cancellation_requested'
  const providerCanDismiss = viewerRole === 'provider' && isBookingDismissable(booking.status)
  const canReview = booking.status === 'completed'
  const activeGrazing=service.kind==='grazing'&&isBookingUnderway(booking.status)
  const completedGrazing=service.kind==='grazing'&&canReview
  // Service bookings: "Job location" is the requester's address (exact for the
  // provider once confirmed, the area before). The provider's own service area
  // is shown with the provider, not here.
  const isServiceKind=!['grazing','hire','for_sale','lease'].includes(service.kind)
  const providerFirstName=String(provider?.full_name||'').trim().split(/\s+/)[0]||null
  const jobLocation=isServiceKind?bookingJobLocation(booking,viewerRole,providerFirstName||'the provider'):null
  const providerCovers=isServiceKind?serviceCoverText(service,providerFirstName):null
  const hasPrivateLocation=!!(listingLocation?.location_name||listingLocation?.latitude!=null||booking.location_name||booking.latitude!=null)

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? insets.top : 0}
      enabled={Platform.OS === 'android'}>
      <SideHeader kind="listing" label="OFFERING" topInset={insets.top} />
      <View style={[styles.header, { paddingTop: 6 }]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Icon name="chevron-back" size={18} color={colors.primary} /><Text style={styles.backText}>Back</Text>
        </TouchableOpacity>
        <Text style={styles.kicker}>Service booking</Text>
        <Text style={styles.title} numberOfLines={2}>{workTitle}</Text>
        {!activeGrazing&&!completedGrazing&&<View style={styles.statusPill}>
          <Text style={styles.statusText}>{bookingStatusLabel(booking.status)}</Text>
        </View>}
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 180 }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets={true}>
        <UnreadMessages threads={threads} navigation={navigation} bookingId={booking.id} title={service.title}/>
        {completedGrazing&&<View style={styles.card}>
          <Text style={styles.completionTitle}>Grazing booking completed</Text>
          <Text style={styles.detailValue}>{viewerRole==='requester'?'The provider has marked this arrangement complete.':grazingCompletionFeedback(!!service.is_active&&!service.closed_at).message}</Text>
          {reviewLoadError?<Button variant="secondary" title="Retry loading review" onPress={loadMyReview}/>:!reviewsLoaded?<Text>Loading your review…</Text>:myReview?<>
            <Text style={styles.cardLabel}>Your review submitted</Text><Text style={styles.detailValue}>{myReview.rating} / 5 · {myReview.comment || 'No written comment.'}</Text>
            <Button variant="secondary" title="Edit review" onPress={()=>setReviewVisible(true)}/>
          </>:<Button title={viewerRole==='requester'?'Leave a review':'Review requester'} onPress={()=>setReviewVisible(true)}/>}
        </View>}
        {listingLocation&&!isServiceKind&&<View style={styles.card}><Text style={styles.cardLabel}>Private location · booking participants only</Text><Text>{listingLocation.location_name}</Text>{listingLocation.latitude!=null&&listingLocation.longitude!=null&&<Button variant="secondary" title={service.kind==='grazing'?'View grazing location':'View listing location'} onPress={()=>Linking.openURL('https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(listingLocation.latitude+','+listingLocation.longitude))}/>}</View>}
        {/* Just sent from the booking form (no separate success screen). */}
        {route.params?.justSent && viewerRole === 'requester' && booking.status === 'pending' && (
          <View style={styles.sentBanner} accessibilityRole="alert" accessibilityLiveRegion="polite">
            <Icon name="checkmark-circle" size={20} color={colors.primary} />
            <Text style={styles.sentBannerText}>Booking request sent. Nothing is booked or paid yet: {otherFirst} will accept or decline, and you'll get a notification either way. You can message them below, or withdraw until it's accepted.</Text>
          </View>
        )}
        <NextMoveBanner nextMove={nextMove} style={{ marginBottom: 14 }} />
        {!!upfront && viewerRole && (
          <View style={styles.noticeCard} accessibilityLabel={upfrontStatusText(upfront, viewerRole, otherFirst)}>
            <Text style={styles.noticeTitle}>Advance payment</Text>
            <Text style={styles.noticeText}>{upfrontStatusText(upfront, viewerRole, otherFirst)}</Text>
          </View>
        )}

        {service.kind !== 'grazing' && ['confirmed', 'in_progress'].includes(booking.status) ? (
          <WorkScheduleCard
            schedule={workSchedule}
            deliveryLabel={booking.delivery_date ? deliveryLabel(booking.delivery_date, booking.delivery_window) : ''}
            canSetWindow={viewerRole === 'provider'}
            onSetWindow={() => setArrivalModalVisible(true)}
            onAddCalendar={() => addWorkToPhoneCalendar({
              title: service.title || 'Service booking',
              schedule: workSchedule,
              location: booking.location_name,
              otherPartyName: otherUser?.full_name,
            })}
            onRunningLate={handleRunningLate}
          />
        ) : null}

        {booking.status === 'completed' && !!booking.completion?.note && (
          <View style={styles.card}><Text style={styles.completionTitle}>Completion note</Text>
            <Text style={styles.detailValue}>{booking.completion.note}</Text></View>
        )}
        {booking.status === 'completed' && !!booking.work_done_on && (
          <Text style={styles.noticeText}>Work done on {formatWorkDate(booking.work_done_on)}</Text>
        )}
        {booking.status === 'completed' && !!booking.provider_id && (
          <JobPaymentHandoff
            bookingId={booking.id}
            total={booking.agreed_price ?? (booking.quote_accepted_at ? booking.quote_amount : null)}
            customerPaidAt={booking.requester_paid_at}
            detailsSentAt={booking.payment_details_sent_at}
            method={booking.payment_method}
            sortedAt={booking.payment_received_at}
            sortedBy={booking.payment_received_by}
            requesterId={booking.requester_id}
            providerId={booking.provider_id}
            canUpdate={bookingPaymentAcknowledgementAvailable(booking.status, viewerRole)}
            canEditMethod={false}
            requesterName={requester?.full_name}
            providerName={provider?.full_name}
            onChanged={fetchBooking}
          />
        )}

        <ReputationCard
          label={otherRoleLabel}
          name={otherUser?.full_name
            || (viewerRole === 'provider' ? booking.requesterName : booking.providerName)
            || 'Name unavailable'}
          memberSince={otherUser?.created_at}
          onPressReviews={() => navigation.navigate('ReviewsList', {
            revieweeId: viewerRole === 'provider' ? booking.requester_id : booking.provider_id,
            revieweeName: otherUser?.full_name || otherRoleLabel,
            revieweeRole: viewerRole === 'provider' ? 'requester' : 'provider',
          })}
          ratingAvg={otherStats?.ratingAvg}
          ratingCount={otherStats?.ratingCount}
          reviews={otherReviews}
        />
        {viewerRole === 'requester' && !!providerCovers && <Text style={styles.providerCovers}>{providerCovers}</Text>}

        {canReview && (
          <ReceivedReview review={receivedReview} fromLabel={otherFirst} forTitle={workTitle} />
        )}
        {canReview && reviewsLoaded && !reviewLoadError && !receivedReview && (
          <Text style={styles.blindHint}>{reviewVisibility}</Text>
        )}

        {viewerRole==='requester'&&booking.status==='completed'&&signedInId===booking.requester_id&&<>
          {!!booking.service_id&&<Button title="Book again" loading={rebooking} onPress={bookAgain}/>}
          <SaveWork owner={signedInId} provider={booking.provider_id} navigation={navigation}
            reminder={reminder} history={historySeed(reminder,booking.agreed_price??(booking.quote_accepted_at?booking.quote_amount:null),booking.work_done_on||booking.completed_at,booking.completion?.note)}>
            {/* After the review: offer to add the provider to My Property Network. */}
            {viewerRole === 'requester' && booking.status === 'completed' && !!myReview && !!booking.provider_id && (
              <PropertyNetworkSuggestion
                providerId={booking.provider_id}
                workKey={'booking:' + booking.id}
                providerName={provider?.full_name}
                work={{ category: service.category, kind: service.kind, title: service.title }}
                onOpenNetwork={area => navigation.getParent()?.navigate('Home', { screen: 'PropertyNetwork', params: { area } })}
              />
            )}
          </SaveWork>
        </>}

        {jobLocation ? (
        <View style={styles.card}>
          <Text style={styles.cardLabel}>Job location</Text>
          <View style={styles.jobMap}>
            <LocationMap location={jobLocation.location} kind="job" note={jobLocation.caption}
              onPress={jobLocation.gps ? openMap : undefined}
              fallback={<Text style={styles.detailValueLeft}>{jobLocation.caption}</Text>} />
          </View>
          <DetailRow label={jobLocation.exact ? 'Address' : 'Area'} value={jobLocation.address || 'Not given'} />
          {jobLocation.gps ? (
            <TouchableOpacity
              style={styles.detailRow}
              onPress={openMap}
              accessibilityRole="button"
              accessibilityLabel="View job location on map">
              <Text style={styles.detailLabel}>Pin</Text>
              <Text style={[styles.detailValue, styles.linkValue]}>
                {`${jobLocation.gps.latitude.toFixed(5)}, ${jobLocation.gps.longitude.toFixed(5)} `}<Icon name="chevron-forward" size={13} color={colors.primary} />
              </Text>
            </TouchableOpacity>
          ) : null}
          <DetailRow label="Directions" value={jobLocation.note} />
        </View>
        ) : (
        <View style={styles.card}>
          <Text style={styles.cardLabel}>{service.kind==='grazing'?'Grazing area':service.kind==='hire'?'Collection / delivery':'Where'}</Text>
          {service.kind==='grazing'&&<Text style={styles.publicArea}>{bookingPublicArea(service.location_name)}</Text>}
          {['grazing','hire'].includes(service.kind)&&<Text style={styles.detailValue}>{bookingLocationHelp(service.kind,viewerRole,booking.status,service.location_name,hasPrivateLocation)}</Text>}
          <DetailRow label="Private booking location" value={booking.location_name} />
          {service.kind!=='grazing'&&<DetailRow label="Public area" value={service.location_name} />}
          {booking.latitude && booking.longitude ? (
            <TouchableOpacity
              style={styles.detailRow}
              onPress={openMap}
              accessibilityRole="button"
              accessibilityLabel="View location on map">
              <Text style={styles.detailLabel}>Pin</Text>
              <Text style={[styles.detailValue, styles.linkValue]}>
                {`${Number(booking.latitude).toFixed(5)}, ${Number(booking.longitude).toFixed(5)} `}<Icon name="chevron-forward" size={13} color={colors.primary} />
              </Text>
            </TouchableOpacity>
          ) : null}
          <DetailRow label="Pin note" value={booking.location_note} />
        </View>
        )}

        <AgreedPriceCard
          booking={booking}
          viewerRole={viewerRole}
          setByName={booking.agreed_price_set_by === booking.requester_id ? requester?.full_name : booking.agreed_price_set_by === booking.provider_id ? provider?.full_name : null}
          otherFirstName={otherFirst}
          onSaved={fetchBooking}
        />

        <View style={styles.card}>
          <Text style={styles.cardLabel}>Booking summary</Text>
          <DetailRow label="Service" value={service.title} />
          <DetailRow label="Category" value={service.category} />
          <DetailRow label="Selected rate" value={booking.option_label ?? booking.pricing_snapshot?.option_label} />
          <DetailRow label="Unit price" value={durationSummary.unitRate} />
          {!!booking.payment_details_sent_at && <DetailRow label="Payment" value={booking.requester_paid_at
            ? `${viewerRole === 'requester' ? 'You marked payment sent' : 'Customer marked payment sent'} (${formatDateLabel(booking.requester_paid_at.slice(0, 10))})`
            : 'Payment details sent'} />}
          {booking.delivery_date
            ? <DetailRow label="When" value={scheduledLabel(booking.delivery_date, booking.delivery_window)} />
            : <DetailRow label="Preferred timing" value={preferredTimingLabel(booking.scheduled_date)} />}
          <DetailRow label="Quantity" value={durationSummary.quantityLabel} />
          {durationSummary.charges?.map((a,i)=><DetailRow key={i} label={a.label} value={a.detail}/>)}
          {showDuration&&<><DetailRow label="Expected duration" value={durationSummary.duration}/>
            {(durationSummary.period||(grazingPrice&&!hasExpectedDuration))&&<DetailRow label={durationSummary.period?durationSummary.periodLabel:'Estimated weekly cost'} value={periodCost==null?'Not recorded':nzMoney(periodCost)}/>}
            <DetailRow muted={hasAgreedPrice(booking)} label={hasAgreedPrice(booking) ? 'Original estimate' : 'Estimated total'} value={durationSummary.totalLabel}/><Text style={styles.pricingExplanation}>{BOOKING_PRICING_EXPLANATION}</Text></>}
          {!showDuration&&!!durationSummary.charges?.length&&!isQuoteRequired&&<DetailRow label={estimateLabel(booking,'Estimated total')} value={durationSummary.totalLabel}/>}
          {(!hideBaseEstimate||booking.quote_amount!=null)&&<DetailRow muted={hasAgreedPrice(booking)} label={hasAgreedPrice(booking) ? 'Original estimate' : booking.quote_amount != null ? 'Quote' : durationSummary.charges?.length?'Base estimate':estimateLabel(booking)} value={isQuoteRequired && booking.quote_amount == null ? 'Quote required' : formatMoney(booking.quote_amount ?? booking.pricing_snapshot?.base_amount ?? booking.total_amount, service)} />}
          <DetailRow label="Quote note" value={booking.quote_notes} />
          <DetailRow label="Requester note" value={booking.notes} />
        </View>

        {providerCanQuote && (
          <View style={styles.card}>
            <Text style={styles.cardLabel}>Quote</Text>
            <View style={styles.inputBlock}>
              <Text style={styles.inputLabel}>Amount ($)</Text>
              <TextInput
                style={styles.input}
                value={quoteAmount}
                onChangeText={setQuoteAmount}
                keyboardType="decimal-pad"
                placeholder="e.g. 250"
                placeholderTextColor={colors.textMuted}
              />
            </View>
            <View style={styles.inputBlock}>
              <Text style={styles.inputLabel}>Message to requester</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                value={quoteNotes}
                onChangeText={setQuoteNotes}
                multiline
                placeholder="What is included in this quote?"
                placeholderTextColor={colors.textMuted}
              />
            </View>
          </View>
        )}

        {requesterCanAcceptQuote && (
          <View style={styles.noticeCard}>
            <Text style={styles.noticeTitle}>Quote ready</Text>
            <Text style={styles.noticeText}>
              Review the amount and notes. Accepting the quote confirms the booking with the provider.
            </Text>
          </View>
        )}

      </ScrollView>

      <View style={[styles.footer, (providerCanConfirm||completedGrazing||!!upfront)&&{flexWrap:'wrap'}, activeGrazing&&styles.stackedFooter, { paddingBottom: insets.bottom + 12 }]}>
        {providerCanConfirm&&!upfront&&<Button title="Accept booking request" onPress={confirmBooking} style={styles.acceptBookingBtn}/>}
        {viewerRole==='provider'&&upfront==='send_details'&&<Button title="Send payment details" onPress={()=>setPaymentSheetVisible(true)} style={styles.acceptBookingBtn}/>}
        {viewerRole==='provider'&&(upfront==='awaiting_payment'||upfront==='paid')&&<Button title="Confirm booking" onPress={()=>setDeliverySheetVisible(true)} style={styles.acceptBookingBtn}/>}
        {viewerRole==='requester'&&upfront==='awaiting_payment'&&<Button title="I've paid" onPress={markPaid} loading={markingPaid} style={styles.acceptBookingBtn}/>}
        {viewerRole==='requester'&&upfront==='paid'&&<Button variant="secondary" title="Undo I've paid" onPress={undoPaid} loading={markingPaid} style={styles.acceptBookingBtn}/>}
        <Button variant={activeGrazing?'primary':'secondary'} title={canReview?'View messages':'Chat'} onPress={openChat} style={activeGrazing?styles.stackedFooterBtn:completedGrazing?styles.acceptBookingBtn:styles.footerBtn} />
        {viewerRole==='requester'&&['pending','quote_sent','confirmed','in_progress'].includes(booking.status)&&<Button variant="secondary" title={isBookingWithdrawable(booking.status)?'Withdraw request':'Request cancellation'} onPress={()=>setCancelVisible(true)} style={activeGrazing?styles.stackedFooterBtn:styles.footerBtn}/>}
        {providerCanQuote && (
          <Button title={booking.status === 'quote_sent' ? 'Update quote' : 'Send quote'}
            onPress={sendQuote} loading={savingQuote} style={styles.footerBtn} />
        )}
        {providerCanDecline && (
          <Button variant="destructive" title="Decline" onPress={declineBooking} style={styles.footerBtn} />
        )}
        {requesterCanAcceptQuote && (
          <Button title="Accept quote" onPress={acceptQuote} style={styles.footerBtn} />
        )}
        {providerCanReady && (
          <Button title="Mark complete" onPress={markReady} style={styles.footerBtn} />
        )}
        {viewerRole === 'provider' && service.kind === 'grazing' && isBookingUnderway(booking.status) && (
          <Button variant="secondary" title="Complete booking" onPress={finishGrazing} loading={savingArrangement} style={styles.stackedFooterBtn} />
        )}
        {viewerRole === 'provider' && service.kind === 'grazing' && booking.status === 'completed' && service.closed_at && (
          <Button variant="secondary" title="Relist grazing" onPress={relistGrazing} loading={savingArrangement} style={styles.acceptBookingBtn} />
        )}

        {canReview && !completedGrazing && (
          <Button
            title={myReview ? 'Edit review' : `Review ${otherRoleLabel.toLowerCase()}`}
            onPress={() => setReviewVisible(true)}
            style={styles.footerBtn}
          />
        )}
        {providerCanConfirmCancel && (
          <Button variant="destructive" title="Confirm cancel" onPress={confirmCancellation} style={styles.footerBtn} />
        )}
        {providerCanDismiss && (
          <Button title="Dismiss" onPress={dismissProviderBooking} style={styles.footerBtn} />
        )}
      </View>

      <CancelModal visible={cancelVisible} type="booking" title={isBookingWithdrawable(booking.status)?'Withdraw request':'Request cancellation'} subtitle={workTitle} onClose={()=>setCancelVisible(false)} onConfirm={async(reason,note)=>{
        if(cancelling)return
        setCancelling(true)
        try{const {data:{user}}=await supabase.auth.getUser();if(!user)throw new Error('Sign in to manage your booking.');const {error}=await cancelBookingByRequester(booking,user.id,{reason,note});if(error)throw error;setCancelVisible(false);await fetchBooking()}
        catch(error){Alert.alert('Could not withdraw request',error.message)}finally{setCancelling(false)}
      }}/>
      <ReviewModal
        visible={reviewVisible}
        title={myReview ? 'Edit review' : `Review ${otherRoleLabel.toLowerCase()}`}
        subtitle={`How was working with ${otherUser?.full_name || otherRoleLabel}?`}
        forTitle={workTitle}
        initialRating={myReview?.rating || 0}
        initialComment={myReview?.comment || ''}
        saving={savingReview}
        onClose={() => setReviewVisible(false)}
        onSubmit={submitReview}
        onSkip={myReview ? undefined : async () => {
          try { await skipReviewPrompt({ kind: 'booking', id: booking.id, viewerRole }); setReviewVisible(false); navigation.goBack() }
          catch { Alert.alert('Could not skip', 'Check your connection and try again.') }
        }}
      />
      <BookingPaymentSheet
        visible={paymentSheetVisible}
        bookingId={booking.id}
        providerId={booking.provider_id}
        title={workTitle}
        requesterFirst={otherFirst}
        onClose={() => setPaymentSheetVisible(false)}
        onSent={fields => { setPaymentSheetVisible(false); setBooking(prev => ({ ...prev, ...fields })); Alert.alert('Payment details sent', otherFirst + " can see them in the chat. Confirm the booking once you've been paid.") }}
      />
      <DeliveryConfirmSheet
        visible={deliverySheetVisible}
        bookingId={booking.id}
        requesterFirst={otherFirst}
        paidSaid={upfront === 'paid'}
        requestedDate={booking.scheduled_date}
        onClose={() => setDeliverySheetVisible(false)}
        onConfirmed={fields => { setDeliverySheetVisible(false); setBooking(prev => ({ ...prev, ...fields })); Alert.alert('Booking confirmed', otherFirst + ' has been told the date.') }}
      />
      <MarkCompleteSheet jobDetails key={booking.id}
        visible={completeVisible}
        title="Mark this booking complete?"
        confirmLabel="Complete booking"
        body={booking.requester_paid_at
          ? 'The customer marked payment sent. Complete the work now and confirm receipt separately after checking your account.'
          : 'The customer can review the work. Confirm payment separately once you receive it.'}
        arrivalAt={agreedStartAt(workSchedule?.arrival_start_at, booking)}
        workDate={workDate}
        onWorkDateChange={setWorkDate}
        busy={completing}
        error={completeError}
        onClose={() => setCompleteVisible(false)}
        onConfirm={confirmComplete}
      />
      <ArrivalWindowModal
        visible={arrivalModalVisible}
        schedule={workSchedule}
        suggestedDate={booking.scheduled_date}
        saving={savingArrival}
        onClose={() => setArrivalModalVisible(false)}
        onSave={handleSaveArrivalWindow}
      />
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  sentBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, marginBottom: 14, borderRadius: 12, borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.white },
  sentBannerText: { flex: 1, fontSize: 14, fontWeight: '600', color: colors.textPrimary, lineHeight: 20 },
  blindHint: { fontSize: 13, color: colors.textSecondary, lineHeight: 19, marginBottom: 14 },
  completionTitle:{fontSize:20,fontWeight:'700',color:colors.textPrimary,marginBottom:10},
  publicArea:{fontSize:18,fontWeight:'700',color:colors.textPrimary,marginBottom:8},
  screen: { flex: 1, backgroundColor: colors.background },
  header: { backgroundColor: colors.background, paddingHorizontal: 20, paddingBottom: 14 },
  backBtn: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', marginBottom: 8, flexDirection: 'row', alignItems: 'center' },
  backText: { color: colors.primary, fontSize: 15, fontWeight: '700' },
  kicker: { fontSize: 13, fontWeight: '700', color: colors.accent, marginBottom: 8 },
  title: { fontSize: 30, lineHeight: 35, fontWeight: '700', color: colors.textPrimary },
  statusPill: { alignSelf: 'flex-start', backgroundColor: colors.primaryLight, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5, marginTop: 10 },
  statusText: { color: colors.primary, fontSize: 12, fontWeight: '700' },
  content: { padding: 16 },
  card: { backgroundColor: colors.white, borderRadius: 12, borderWidth: 1, borderColor: colors.border, paddingTop: 14, marginBottom: 14, overflow: 'hidden' },
  cardLabel: { fontSize: 11, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.8, paddingHorizontal: 16, marginBottom: 8 },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1, borderTopColor: '#f2f2f2' },
  detailLabel: { width: 92, fontSize: 13, color: colors.textMuted, fontWeight: '700' },
  pricingExplanation:{fontSize:12,lineHeight:18,fontWeight:'400',textAlign:'left',color:colors.textMuted,paddingHorizontal:16,marginTop:6,marginBottom:10},
  jobMap: { paddingHorizontal: 16 },
  detailValueLeft: { fontSize: 14, color: colors.textSecondary, lineHeight: 20, paddingBottom: 12 },
  providerCovers: { fontSize: 13, color: colors.textSecondary, marginTop: -6, marginBottom: 14, paddingHorizontal: 4 },
  mutedText: { fontSize: 12, fontWeight: '500', color: colors.textMuted },
  detailValue: { flex: 1, fontSize: 14, color: colors.textPrimary, fontWeight: '600', textAlign: 'right', lineHeight: 20 },
  linkValue: { color: colors.primary, fontWeight: '700' },

  inputBlock: { paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1, borderTopColor: '#f2f2f2' },
  inputLabel: { fontSize: 13, color: colors.textMuted, fontWeight: '700', marginBottom: 8 },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    minHeight: 46,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: colors.textPrimary,
    backgroundColor: colors.background,
  },
  textArea: { minHeight: 92, textAlignVertical: 'top' },
  noticeCard: { backgroundColor: colors.primaryLight, borderRadius: 12, padding: 16, marginBottom: 14 },
  noticeTitle: { fontSize: 15, fontWeight: '700', color: colors.primary, marginBottom: 6 },
  noticeText: { fontSize: 14, lineHeight: 20, color: colors.textSecondary },
  footer: { flexDirection: 'row', gap: 10, backgroundColor: colors.white, borderTopWidth: 1, borderTopColor: colors.border, paddingHorizontal: 16, paddingTop: 14 },
  footerBtn: { flex: 1 },
  stackedFooter:{flexDirection:'column',flexWrap:'nowrap',alignItems:'stretch'},
  stackedFooterBtn:{width:'100%',alignSelf:'stretch',flexGrow:0,flexShrink:0},
  acceptBookingBtn:{flexBasis:'100%',flexGrow:0,flexShrink:0},
})
