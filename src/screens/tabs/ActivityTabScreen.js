import { UnreadMessages, useUnreadThreads } from '../../components/UnreadMessages'
import { activityPages, activityRelated } from '../../../shared/activityPages'
import { historyOptions, reviewsDue, pastOffers, outcomeLabel } from '../../../shared/workHistory'
import { formatDate } from '../../../shared/formatting.js'
import { bookingPricingType } from '../../lib/listingEstimate'
import React, { useCallback, useRef, useState } from 'react'
import {
  Alert,
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native'
import { useFocusEffect } from '@react-navigation/native'
import {activeBucket,activeFilters,homeUpcoming,homeWorkFocus,homeWorkLabel} from '../../../shared/homeSummary'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { supabase } from '../../lib/supabase'
import { recommendedCounts } from '../../../shared/referrals'
import { JOB_ACTIVE_STATUSES, BOOKING_ACTIVE_STATUSES, BOOKING_TERMINAL_STATUSES, isJobAwarded, isBookingWithdrawable, isBookingUnderway } from '../../lib/lifecycle'
import {
  declineBooking as apiDeclineBooking,
  confirmBookingCancellation as apiConfirmBookingCancellation,
  cancelBookingByRequester as apiCancelBookingByRequester,
} from '../../lib/bookingActions'
import { colors } from '../../theme/tokens'
import { useModeTheme } from '../../theme/modeTheme'
import ModeStrip from '../../components/ModeStrip'
import { useMode } from '../../context/ModeContext'
import { HOME_MODES, homeRole } from '../../../shared/homeMode'
import Icon from '../../components/Icon'
import JobServiceCard, { CARD_WIDTH } from '../../components/JobServiceCard'
import ReviewModal from '../../components/ReviewModal'
import CancelModal from '../../components/CancelModal'
import EmptyState from '../../components/EmptyState'
import Loading from '../../components/Loading'
import { loadReview, saveReview, skipReviewPrompt } from '../../lib/reviews'
import { canProvide } from '../../lib/roles'
import { markNotificationsReadFor } from '../../lib/notifications'
import { onBadgeRefresh } from '../../lib/badgeEvents'
import { bookingNextMove, jobNextMove } from '../../lib/nextMove'
import { BID_COLUMNS, BOOKING_COLUMNS, JOB_LIST_COLUMNS, JOB_PUBLIC_LIST_COLUMNS } from '../../../shared/selectColumns'

function BookingWorkCard({
  booking,
  viewerRole,
  fullWidth=false,
  detailsOnly=false,
  onPress,
  onDecline,
  onReady,
  onCancelRequest,
  onConfirmCancellation,
  onReview,
}) {
  const serviceItem = {
    ...(booking.service || {}),
    _type: 'service',
    location_name: booking.location_name,
    profile: {
      full_name: viewerRole === 'provider' ? booking.requesterName : booking.providerName,
    },
  }
  // Completed work goes to History and reviews; cancellation is only for
  // requests and work that has not been completed.
  const canRequesterCancel = viewerRole === 'requester'
    && ['pending', 'quote_sent', 'confirmed', 'in_progress'].includes(booking.status)
  const providerNeedsQuote = viewerRole === 'provider' && booking.status === 'pending' && bookingPricingType(booking) === 'quote_required'
  const providerPending = viewerRole === 'provider' && booking.status === 'pending' && !providerNeedsQuote
  const providerActive = viewerRole === 'provider' && serviceItem.kind !== 'grazing' && isBookingUnderway(booking.status)
  const providerCanConfirmCancellation = viewerRole === 'provider' && booking.status === 'cancellation_requested'
  const canReview = booking.status === 'completed' && !!onReview
  const otherName = viewerRole === 'provider' ? booking.requesterName : booking.providerName
  const nextMove = bookingNextMove(booking, viewerRole, { otherName })

  return (
    <View style={[styles.bookingWorkWrap,(fullWidth||viewerRole==='requester')&&{width:'100%'}]}>
      <JobServiceCard
        fullWidth={fullWidth||viewerRole==='requester'}
        item={serviceItem}
        showStatusBadge
        status={booking.status}
        onPress={onPress}
        nextMove={nextMove}
      />

      {detailsOnly && <TouchableOpacity style={styles.miniPrimaryBtn} onPress={onPress}
        accessibilityRole="button" accessibilityLabel="View booking details">
        <Text style={styles.miniPrimaryText}>View booking details →</Text>
      </TouchableOpacity>}

      {!detailsOnly && providerPending && (
        <View style={styles.miniActionRow}>
          <TouchableOpacity
            style={styles.miniDangerBtn}
            onPress={onDecline}
            accessibilityRole="button"
            accessibilityLabel="Decline booking">
            <Text style={styles.miniDangerText}>Decline</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.miniPrimaryBtn}
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel={'Review request · '+(booking.service?.title||'Booking')}>
            <Text style={styles.miniPrimaryText}>Review request</Text>
          </TouchableOpacity>
        </View>
      )}

      {!detailsOnly && providerNeedsQuote && (
        <View style={styles.miniActionRow}>
          <TouchableOpacity
            style={styles.miniDangerBtn}
            onPress={onDecline}
            accessibilityRole="button"
            accessibilityLabel="Decline booking">
            <Text style={styles.miniDangerText}>Decline</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.miniPrimaryBtn}
            onPress={onPress}
            accessibilityRole="button"
            accessibilityLabel="Send quote">
            <Text style={styles.miniPrimaryText}>Quote</Text>
          </TouchableOpacity>
        </View>
      )}

      {!detailsOnly && providerActive && (
        <TouchableOpacity
          style={styles.miniPrimaryBtn}
          onPress={onReady}
          accessibilityRole="button"
          accessibilityLabel="Mark booking complete">
          <Text style={styles.miniPrimaryText}>Mark complete</Text>
        </TouchableOpacity>
      )}

      {!detailsOnly && providerCanConfirmCancellation && (
        <TouchableOpacity
          style={styles.miniDangerBtn}
          onPress={onConfirmCancellation}
          accessibilityRole="button"
          accessibilityLabel="Confirm cancellation">
          <Text style={styles.miniDangerText}>Confirm cancel</Text>
        </TouchableOpacity>
      )}

      {viewerRole === 'requester' && booking.status === 'cancellation_requested' && (
        <Text style={styles.bookingHint}>Waiting for provider</Text>
      )}

      {!detailsOnly && canReview && (
        <TouchableOpacity
          style={styles.miniPrimaryBtn}
          onPress={onReview}
          accessibilityRole="button"
          accessibilityLabel={(viewerRole === 'requester' ? 'Review provider' : 'Review requester')+' · '+(booking.service?.title||'Booking')}>
          <Text style={styles.miniPrimaryText}>
            {viewerRole === 'requester' ? 'Review provider' : 'Review requester'}
          </Text>
        </TouchableOpacity>
      )}
    </View>
  )
}

export default function ActivityTabScreen({ navigation,route }) {
  const threads = useUnreadThreads()
  const insets = useSafeAreaInsets()
  // Mode palette (MODE layer): page colour, plus this tab's main buttons, selected
  // pills and chips (primary/onPrimary filled, tint/ink soft). Cards keep type colours.
  const theme = useModeTheme()
  const modePage = { backgroundColor: theme.page }
  // Soft mode chips (My jobs, Messages, Show all activity) and the selected Active/History pill.
  const chip = { backgroundColor: theme.tint, borderWidth: 1, borderColor: theme.tintBorder }
  const chipText = { color: theme.ink }
  const [profile, setProfile] = useState(null)
  const [unreadCount, setUnreadCount] = useState(0)

  // Requester data
  const [activeJobs, setActiveJobs]   = useState([])
  const [myBookings, setMyBookings]   = useState([])

  // Provider data
  const [activeBidJobs, setActiveBidJobs]         = useState([])
  const [providerBookings, setProviderBookings]   = useState([])

  const [historyFilter, setHistoryFilter] = useState('all')
  const [pastJobs, setPastJobs] = useState([])
  const [pastBookings, setPastBookings] = useState([])
  const [activityView, setActivityView] = useState('progress')  // 'progress' | 'history'
  // Home mode decides what this tab shows (approved mode table): Property =
  // jobs you posted and bookings you made; Work = your offers, jobs you're doing
  // and requests on your listings. Sections are hidden, not removed; the header,
  // bell, Active/History switch, Messages and My jobs always show.
  const { mode, setMode } = useMode()
  const propertyMode = mode === 'property'
  // Focused views (from Home's My Work summary, or Listings' "Booking requests")
  // are Work-only. 'requests' = received requests and bookings on your listings.
  const requestedFocus=route.params?.homeFocus
  const focus=propertyMode?null:requestedFocus==='requests'?'requests':homeWorkFocus(requestedFocus)
  const focusLabel=focus==='requests'?'Booking requests':focus?homeWorkLabel(focus):''
  const [arrivalError,setArrivalError]=useState(false)
  const [loading, setLoading]     = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [reviewContext, setReviewContext] = useState(null)
  const [savingReview, setSavingReview] = useState(false)
  const [cancelBookingTarget, setCancelBookingTarget] = useState(null)

  const [historyError, setHistoryError] = useState(false)
  const historyRequest = useRef(0)
  const member = useRef(null)
  const [activeFilter,setActiveFilter]=useState('all')
  const [requesterArrivalError,setRequesterArrivalError]=useState(false)
  const [fallbackCount,setUnreadMessages]=useState(0)
  const unreadMessages = threads?.reduce((sum,t)=>sum+t.count,0) ?? fallbackCount
  const [unavailable,setUnavailable] = useState([])
  const [historyLimit,setHistoryLimit] = useState(50)


  useFocusEffect(useCallback(() => {
    if(route.params?.showHistory){
      navigation.setParams({showHistory:undefined})
      if(activityView!=='history'){setActivityView('history');setLoading(true);return}
    }
    if(focus)setActivityView('progress')
    setLoading(true)
    setHistoryLimit(50)
    load()
    const {data:{subscription}}=supabase.auth.onAuthStateChange((event, session)=>{
      if (event==='SIGNED_OUT' || (event==='SIGNED_IN' && member.current && member.current!==session?.user.id)) {
        historyRequest.current++
        clearMember()
        setLoading(false)
        setRefreshing(false)
        setUnavailable(['Activity'])
        setHistoryError(true)
      }
    })
    return () => { historyRequest.current++; subscription.unsubscribe() }
  }, [focus, mode, activityView, route.params?.showHistory]))
  useFocusEffect(useCallback(() => {
    let active = true
    const unsubscribe = onBadgeRefresh(async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!active || !user) return
      const { count, error } = await supabase.from('notifications').select('id', { count: 'exact', head: true })
        .eq('user_id', user.id).eq('read', false)
      if (active && !error) setUnreadCount(count || 0)
    })
    return () => { active = false; unsubscribe() }
  }, []))

  function clearMember() {
    member.current=null
    setProfile(null)
    setActiveJobs([]); setActiveBidJobs([]); setMyBookings([]); setProviderBookings([])
    setPastJobs([]); setPastBookings([])
    setUnreadCount(0); setUnreadMessages(0)
    setCancelBookingTarget(null); setReviewContext(null)
    setArrivalError(false); setRequesterArrivalError(false)
  }

  async function load() {
    const request = ++historyRequest.current
    const current = () => request === historyRequest.current
    const history = !focus && activityView === 'history'
    const failures = []
    async function section(label, fetchRows, clear) {
      try {
        await fetchRows()
      } catch {
        if (current()) { clear([]); failures.push(label) }
      }
    }
    try {
      const {data: {user}, error} = await supabase.auth.getUser()
      if (!current()) return
      if (error || !user) throw error || new Error('Sign in again')
      const uid = user.id
      if (member.current && member.current!==uid) clearMember()
      member.current=uid
      supabase.from('notifications').select('id',{count:'exact',head:true})
        .eq('user_id',uid).eq('read',false)
        .then(({count})=>{if(current())setUnreadCount(count||0)},()=>{})
      supabase.from('notifications').select('id',{count:'exact',head:true})
        .eq('user_id',uid).eq('read',false).eq('type','new_message')
        .then(({count})=>{if(current())setUnreadMessages(count||0)},()=>{})
      if (history) {
        await fetchHistory(uid, request)
        return
      }
      const {data: prof,error: profileError} = await supabase.from('profiles')
        .select('primary_role, role, full_name').eq('id', uid).single()
      if (!current()) return
      if (profileError || !prof) throw profileError || new Error('Missing profile')
      setProfile(prof)
      if (!propertyMode && !canProvide(prof)) {
        setActiveBidJobs([])
        setProviderBookings([])
      } else {
        await Promise.all(propertyMode ? [
          section('Your jobs', () => fetchRequesterData(uid,current), rows=>{setActiveJobs(rows);setRequesterArrivalError(false)}),
          section('Your bookings', () => fetchRequesterBookings(uid,current), setMyBookings),
        ] : [
          section('Your offers', () => fetchProviderData(uid,current), rows=>{setActiveBidJobs(rows);setArrivalError(false)}),
          section('Booking requests', () => fetchProviderBookings(uid,current), setProviderBookings),
        ])
      }
      if (current()) setUnavailable(failures)
    } catch {
      if (!current()) return
      clearMember()
      if (history) setHistoryError(true)
      else setUnavailable(['Activity'])
    } finally {
      if (current()) { setLoading(false); setRefreshing(false) }
    }
  }

  function checked(result) {
    if (result.error || !result.data) throw result.error || new Error('Missing activity')
    return result
  }

  function profilesFor(ids) {
    return activityRelated(ids, batch => supabase.from('profiles_public').select('id, full_name').in('id', batch).order('id'))
  }

  async function fetchRequesterData(uid,current) {
    // Active posted jobs
    const { data: jobsData } = checked(await activityPages(supabase
      .from('jobs')
      .select(JOB_LIST_COLUMNS)
      .eq('requester_id', uid)
      .in('status', JOB_ACTIVE_STATUSES)
      .order('created_at', { ascending: false }).order('id')))
    if (!current()) return

    const rawJobs = jobsData || []
    if (rawJobs.length > 0) {
      const openIds = rawJobs.filter(j => j.status === 'open').map(j => j.id)
      const awardedIds = rawJobs.filter(j => isJobAwarded(j.status)).map(j => j.id)
      let bidCountMap = {}
      let questionCountMap = {}
      let acceptedProviderMap = {}
      let paymentMap = {}

      const [bidsResult, questionsResult, acceptedResult, referralsResult, scheduleResult] = await Promise.all([
        openIds.length
          ? activityRelated(openIds, batch => supabase.from('bids').select('id,job_id').in('job_id', batch).eq('status', 'pending').order('id'))
          : Promise.resolve({ data: [] }),
        openIds.length
          ? activityRelated(openIds, batch => supabase.from('job_questions').select('id,job_id').in('job_id', batch).is('answer', null).is('removed_at', null).order('id'))
          : Promise.resolve({ data: [] }),
        awardedIds.length
          ? activityRelated(awardedIds, batch => supabase.from('bids').select('id,job_id, provider_id, payment_method, payment_sorted_at').in('job_id', batch).eq('status', 'accepted').order('id'))
          : Promise.resolve({ data: [] }),
        openIds.length
          ? activityRelated(openIds, batch => supabase.from('referrals').select('id,job_id, referred_user_id, status').in('job_id', batch).not('referred_user_id', 'is', null).order('id'))
          : Promise.resolve({ data: [] }),
        awardedIds.length
          ? activityRelated(awardedIds, batch => supabase.from('work_schedules').select('job_id,arrival_start_at').in('job_id',batch).order('job_id'), 'job_id')
          : Promise.resolve({data:[]}),
      ])
      ;[bidsResult, questionsResult, acceptedResult, referralsResult].forEach(checked)
      const recommendedMap = recommendedCounts(referralsResult?.data)
      ;(bidsResult.data || []).forEach(b => { bidCountMap[b.job_id] = (bidCountMap[b.job_id] || 0) + 1 })
      ;(questionsResult.data || []).forEach(q => { questionCountMap[q.job_id] = (questionCountMap[q.job_id] || 0) + 1 })

      const acceptedBids = acceptedResult.data || []
      acceptedBids.forEach(bid => { paymentMap[bid.job_id] = { method: bid.payment_method, sorted: bid.payment_sorted_at } })
      const providerIds = [...new Set(acceptedBids.map(b => b.provider_id).filter(Boolean))]
      if (providerIds.length > 0) {
        const { data: providers } = checked(await profilesFor(providerIds))
        const providerNames = {}
        ;(providers || []).forEach(provider => { providerNames[provider.id] = provider.full_name })
        acceptedBids.forEach(bid => { acceptedProviderMap[bid.job_id] = providerNames[bid.provider_id] || 'the provider' })
      }

      if (!current()) return
      setRequesterArrivalError(!!scheduleResult.error)
      const arrivals=new Map((scheduleResult.data||[]).map(row=>[row.job_id,row.arrival_start_at]))
      setActiveJobs(rawJobs.map(j => ({
        ...j,
        bidCount: bidCountMap[j.id] || 0,
        unansweredQuestionCount: questionCountMap[j.id] || 0,
        recommendedCount: recommendedMap[j.id] || 0,
        providerName: acceptedProviderMap[j.id],
        _arrivalAt: arrivals.get(j.id)||null,
        _paymentMethod: paymentMap[j.id]?.method || null,
        _paymentSortedAt: paymentMap[j.id]?.sorted || null,
      })))
    } else {
      setRequesterArrivalError(false)
      setActiveJobs([])
    }

  }

  async function fetchRequesterBookings(uid,current) {
    const { data: bookingsData } = checked(await activityPages(supabase
      .from('bookings')
      .select(`${BOOKING_COLUMNS}, services:services_public(*)`)
      .eq('requester_id', uid)
      .in('status', BOOKING_ACTIVE_STATUSES)
      .order('created_at', { ascending: false }).order('id')))
    if (!current()) return

    const rawBookings = bookingsData || []
    if (rawBookings.length > 0) {
      const providerIds = [...new Set(rawBookings.map(b => b.provider_id).filter(Boolean))]
      const { data: provProfiles } = checked(await profilesFor(providerIds))
      const profileMap = {}
      provProfiles?.forEach(p => { profileMap[p.id] = p })
      if (!current()) return
      setMyBookings(rawBookings.map(b => ({
        ...b,
        service: b.services,
        providerName: profileMap[b.provider_id]?.full_name || '—',
      })))
    } else {
      setMyBookings([])
    }
  }

  async function fetchProviderData(uid,current) {
    const { data: bids } = checked(await activityPages(supabase.from('bids').select(BID_COLUMNS)
      .eq('provider_id', uid).in('status', ['pending', 'accepted'])
      .order('created_at', { ascending: false }).order('id')))
    if (!current()) return
    const ids = [...new Set((bids || []).map(bid => bid.job_id))]
    const jobs = checked(await activityRelated(ids, batch =>
      supabase.from('jobs_public').select(JOB_PUBLIC_LIST_COLUMNS).in('id',batch).order('id')))
    if (!current()) return
    const jobsById = new Map(jobs.data.map(job=>[job.id,job]))
    const bidsData = (bids || []).map(bid => ({ ...bid, jobs: jobsById.get(bid.job_id) }))
    const activeBids = (bidsData || []).filter(b =>
      b.jobs && (
        (b.status === 'pending' && b.jobs.status === 'open')
        || (b.status === 'accepted' && isJobAwarded(b.jobs.status))
      )
    )
    const scheduledIds=activeBids.filter(b=>b.status==='accepted').map(b=>b.job_id)
    const schedules=scheduledIds.length?await activityRelated(scheduledIds, batch => supabase.from('work_schedules').select('job_id,arrival_start_at').in('job_id',batch).order('job_id'), 'job_id'):{data:[]}
    if (!current()) return
    setArrivalError(!!schedules.error)
    const arrivals=new Map((schedules.data||[]).map(row=>[row.job_id,row.arrival_start_at]))
    const requesterIds = [...new Set(activeBids.map(b => b.jobs?.requester_id).filter(Boolean))]
    let requesterNames = {}
    if (requesterIds.length > 0) {
      const { data: requesters } = checked(await profilesFor(requesterIds))
      ;(requesters || []).forEach(requester => { requesterNames[requester.id] = requester.full_name })
    }
    if (!current()) return
    setActiveBidJobs(activeBids.map(b => ({
      ...b.jobs,
      _bidAmount: b.amount,
      _bidStatus: b.status,
      _arrivalAt: arrivals.get(b.job_id) || null,
      _paymentMethod: b.payment_method || null,
      _paymentSortedAt: b.payment_sorted_at || null,
      requesterName: requesterNames[b.jobs.requester_id],
      bidCount: 0,
    })))

  }

  async function fetchProviderBookings(uid,current) {
    const { data: bookingsData } = checked(await activityPages(supabase
      .from('bookings')
      .select(`${BOOKING_COLUMNS}, services:services_public(*)`)
      .eq('provider_id', uid)
      .in('status', BOOKING_ACTIVE_STATUSES)
      .order('created_at', { ascending: false }).order('id')))
    if (!current()) return

    const rawBookings = bookingsData || []
    if (rawBookings.length > 0) {
      const requesterIds = [...new Set(rawBookings.map(b => b.requester_id).filter(Boolean))]
      const { data: reqProfiles } = checked(await profilesFor(requesterIds))
      const profileMap = {}
      reqProfiles?.forEach(p => { profileMap[p.id] = p })
      if (!current()) return
      setProviderBookings(rawBookings.map(b => ({
        ...b,
        service: b.services,
        requesterName: profileMap[b.requester_id]?.full_name || '—',
      })))
    } else {
      setProviderBookings([])
    }
  }

  async function fetchHistory(uid, request) {
    const role = homeRole(mode)
    const otherId = propertyMode ? 'provider_id' : 'requester_id'
    const [jobs, bookings] = await Promise.all([
      propertyMode
        ? activityPages(supabase.from('jobs').select(JOB_LIST_COLUMNS).eq('requester_id', uid).eq('status', 'completed')
            .order('created_at', { ascending: false }).order('id'))
        : fetchPastOffers(uid),
      activityPages(supabase.from('bookings').select(`${BOOKING_COLUMNS}, services:services_public(*)`)
        .eq(propertyMode ? 'requester_id' : 'provider_id', uid)
        .in('status', propertyMode ? ['completed'] : BOOKING_TERMINAL_STATUSES)
        .order('created_at', { ascending: false }).order('id')),
    ])
    const rows = bookings.data || []
    const ids = [...new Set(rows.map(b => b[otherId]).filter(Boolean))]
    const [profiles,due] = await Promise.all([
      profilesFor(ids),reviewsDue(supabase,uid,role,jobs.data||[],rows),
    ])
    if (request !== historyRequest.current) return
    const names = new Map((profiles.data || []).map(p => [p.id, p.full_name]))
    setPastBookings(rows.map(b => ({
      reviewDue:due?.has("booking:"+b.id),
      ...b, service: b.services, _viewerRole: role,
      [propertyMode ? 'providerName' : 'requesterName']: names.get(b[otherId]) || '—',
    })))
    setPastJobs((jobs.data || []).map(job => ({ ...job, reviewDue:due?.has("job:"+job.id), _viewerRole: role, bidCount: 0 })))
    setHistoryError(!!(!due || jobs.error || bookings.error || profiles.error))
  }

  async function fetchPastOffers(uid) {
    const [offers, receipts] = await Promise.all([
      activityPages(supabase.from('bids').select('id,job_id,status,amount').eq('provider_id', uid)
        .order('created_at', { ascending: false }).order('id')),
      activityPages(supabase.from('job_withdrawals').select('job_id,reason,withdrawn_at').eq('provider_id', uid)
        .order('withdrawn_at', { ascending: false }).order('job_id'), 'job_id'),
    ])
    if (offers.error || receipts.error) return { error: offers.error || receipts.error }
    const ids = [...new Set([...offers.data, ...receipts.data].map(row => row.job_id))]
    const jobs = await activityRelated(ids, batch =>
      supabase.from('jobs_public').select(JOB_PUBLIC_LIST_COLUMNS).in('id',batch).order('id'))
    if (jobs.error) return {error:jobs.error}
    const visible = new Map(jobs.data.map(job=>[job.id,job]))
    return { data: pastOffers(offers.data, receipts.data, visible).map(row => ({
      ...visible.get(row.id), ...row, _bidAmount: row.offer?.amount,
    })) }
  }

  function declineBooking(bookingId) {
    Alert.alert('Decline booking', 'Are you sure?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Decline',
        style: 'destructive',
        onPress: async () => {
          const { error } = await apiDeclineBooking(bookingId)
          if (error) Alert.alert('Could not decline booking', error.message)
          load()
        },
      },
    ])
  }

  function cancelRequesterBooking(booking) {
    setCancelBookingTarget(booking)
  }

  async function handleBookingCancelConfirm(reason, note) {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    const booking = cancelBookingTarget
    const { error, isPending } = await apiCancelBookingByRequester(booking, user.id, { reason, note })

    if (error) {
      Alert.alert(
        isPending ? 'Could not withdraw request' : 'Could not request cancellation',
        error.message
      )
    }
    setCancelBookingTarget(null)
    load()
  }

  async function confirmCancellation(bookingId) {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    const { error } = await apiConfirmBookingCancellation(bookingId, user.id)
    if (error) Alert.alert('Could not confirm cancellation', error.message)
    load()
  }

  async function openBookingReview(booking) {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return

    const reviewerRole = booking._viewerRole
    const revieweeId = reviewerRole === 'requester' ? booking.provider_id : booking.requester_id
    const revieweeRole = reviewerRole === 'requester' ? 'provider' : 'requester'
    const revieweeName = reviewerRole === 'requester' ? booking.providerName : booking.requesterName

    try {
      const existing = await loadReview({
        bookingId: booking.id,
        reviewerId: user.id,
        reviewerRole,
      })
      setReviewContext({ booking, existing, reviewerId: user.id, reviewerRole, revieweeId, revieweeRole, revieweeName })
    } catch (error) {
      Alert.alert('Reviews not ready', error.message)
    }
  }

  function clearBookingDue() {
    setPastBookings(rows=>rows.map(row=>row.id===reviewContext.booking.id && row._viewerRole===reviewContext.reviewerRole
      ? {...row,reviewDue:false} : row))
  }

  async function submitBookingReview({ rating, comment }) {
    if (!reviewContext) return
    setSavingReview(true)
    try {
      await saveReview({
        bookingId: reviewContext.booking.id,
        reviewerId: reviewContext.reviewerId,
        revieweeId: reviewContext.revieweeId,
        reviewerRole: reviewContext.reviewerRole,
        revieweeRole: reviewContext.revieweeRole,
        rating,
        comment,
      })
      clearBookingDue()
      setReviewContext(null)
      Alert.alert('Review saved', 'Thanks for leaving feedback.')
    } catch (error) {
      Alert.alert('Could not save review', error.message)
    } finally {
      setSavingReview(false)
    }
  }

  function onRefresh() { setRefreshing(true); return load() }

  const isRequester = true
  const isProvider  = canProvide(profile)
  // Per mode: the header count, the empty state and History cover this mode's side only.
  const failed = unavailable.length > 0
  const totalActive = propertyMode ? activeJobs.length + myBookings.length : activeBidJobs.length + providerBookings.length
  const roleJobs=pastJobs.filter(j=>j._viewerRole===homeRole(mode))
  const roleBookings=pastBookings.filter(b=>b._viewerRole===homeRole(mode))
  const dueCount=[...roleJobs,...roleBookings].filter(row=>row.reviewDue).length
  const matchesHistory = row => historyFilter==='reviews' ? row.reviewDue
    : historyFilter==='all' || historyFilter===(row.outcome||row.status)
  const historyJobs=roleJobs.filter(matchesHistory)
  const historyBookings=roleBookings.filter(matchesHistory)
  const historyCount = historyJobs.length + historyBookings.length
  const schedulesUnavailable=propertyMode?requesterArrivalError:arrivalError
  const jobMove=job=>schedulesUnavailable&&isJobAwarded(job.status)?null:jobNextMove(job,homeRole(mode),{
    otherName:propertyMode?job.providerName:job.requesterName,
    bidCount:job.bidCount,unansweredQuestionCount:job.unansweredQuestionCount,
    recommendationCount:propertyMode?job.recommendedCount:0,
    hasPendingBid:job._bidStatus==='pending',hasArrival:!!job._arrivalAt,arrivalAt:job._arrivalAt,
  })
  const jobGroup=job=>activeBucket(jobMove(job),job.status)
  const bookingGroup=b=>activeBucket(bookingNextMove(b,homeRole(mode)),b.status)
  const filters=activeFilters([
    ...(propertyMode?activeJobs:activeBidJobs).map(jobGroup),
    ...(propertyMode?myBookings:providerBookings).map(bookingGroup),
  ])
  const chosen=!focus&&!failed&&!schedulesUnavailable&&filters.some(f=>f.key===activeFilter)?activeFilter:'all'
  const showJob=job=>chosen==='all'||jobGroup(job)===chosen
  const showBooking=b=>chosen==='all'||bookingGroup(b)===chosen
  const shownJobs=activeJobs.filter(showJob),shownBookings=myBookings.filter(showBooking)
  const shownProviderJobs=focus?activeBidJobs.filter(job=>{
    if(focus==='requests')return false
    if(focus==='offers')return job._bidStatus==='pending'
    if(job._bidStatus!=='accepted')return false
    return focus==='work'||(job._arrivalAt&&homeUpcoming(jobNextMove(job,'provider',{hasArrival:true,arrivalAt:job._arrivalAt})?.tone||'','job',job._arrivalAt))
  }):activeBidJobs.filter(showJob)
  const shownProviderBookings=focus?providerBookings.filter(b=>focus!=='offers'&&BOOKING_ACTIVE_STATUSES.includes(b.status)&&
    (focus!=='upcoming'||bookingNextMove(b,'provider')?.tone==='scheduled')):providerBookings.filter(showBooking)

  if (loading) {
    return (
      <View style={[styles.screen, modePage]}>
        <ModeStrip topInset={insets.top} />
        <View style={[styles.header, modePage, { paddingTop: 18 }]}>
          <Text style={styles.brandLabel}>RURAL CONNECTIONS</Text>
          <Text style={styles.headerTitle}>Activity</Text>
        </View>
        <Loading label="Loading activity…" />
      </View>
    )
  }

  return (
    <View style={[styles.screen, modePage]}>
      <ModeStrip topInset={insets.top} />
      <View style={[styles.header, modePage, { paddingTop: 18 }]}>
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.brandLabel}>RURAL CONNECTIONS</Text>
            <Text style={styles.headerTitle} accessibilityRole="header">Activity</Text>
            <Text style={styles.headerSub}>
              {activityView === 'history'
                ? historyError ? 'History unavailable' : propertyMode ? `${historyCount} completed` : `${historyCount} past item${historyCount === 1 ? '' : 's'}`
                : failed ? 'Some activity unavailable' : totalActive > 0
                  ? `${totalActive} active item${totalActive === 1 ? '' : 's'}`
                  : 'No active items'}
            </Text>
          </View>
          <TouchableOpacity
            style={styles.bellBtn}
            onPress={() => navigation.navigate('Notifications')}
            accessibilityRole="button"
            accessibilityLabel={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}>
            <Icon name="notifications-outline" size={24} color={theme.primary} />
            {unreadCount > 0 && (
              <Image source={require('../../../assets/brand/barn-badge-red.png')} style={styles.bellBadge} />
            )}
          </TouchableOpacity>
          {isRequester && (
            <TouchableOpacity
              style={[styles.myJobsBtn, chip]}
              onPress={() => navigation.navigate('MyJobs')}
              accessibilityRole="button"
              accessibilityLabel="View all my jobs">
              <Text style={[styles.myJobsBtnText, chipText]}>My jobs</Text>
              <Icon name="chevron-forward" size={18} color={theme.ink} />
            </TouchableOpacity>
          )}
        </View>

        <View style={styles.segment} accessibilityRole="radiogroup" accessibilityLabel="Activity for">
          {HOME_MODES.map(({id,label}) => (
            <TouchableOpacity key={id} accessibilityRole="radio" accessibilityState={{checked: mode === id}}
              style={[styles.segmentBtn, mode === id && {backgroundColor: theme.primary}]}
              onPress={() => {
                if (mode === id) return
                setLoading(true)
                setHistoryFilter('all')
                setActiveFilter('all')
                if (requestedFocus) navigation.setParams({homeFocus:null})
                setMode(id, 'entry')
              }}>
              <Text style={[styles.segmentText, mode === id && {color: theme.onPrimary}]}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <View style={styles.segment}>
          {[['progress', 'Active'], ['history', 'History']].map(([id, label]) => (
            <TouchableOpacity
              key={id}
              style={[styles.segmentBtn, activityView === id && [styles.segmentBtnActive, { backgroundColor: theme.tint }]]}
              onPress={() => {if(focus)navigation.setParams({homeFocus:null});if(id!==activityView)setLoading(true);setActiveFilter('all');setActivityView(id)}}
              accessibilityRole="button"
              accessibilityState={{ selected: activityView === id }}>
              <Text style={[styles.segmentText, activityView === id && [styles.segmentTextActive, chipText]]}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: 20, paddingBottom: insets.bottom + 88 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.primary} colors={[theme.primary]} />}
        showsVerticalScrollIndicator={false}>

        <TouchableOpacity style={[styles.myJobsBtn, chip]} onPress={() => navigation.navigate('Messages')}
          accessibilityRole="button" accessibilityLabel={unreadMessages?'Messages, '+unreadMessages+' unread':'Messages: jobs, bookings and enquiries'}>
          <Icon name="chatbubbles-outline" size={20} color={theme.ink} />
          <Text style={[styles.myJobsBtnText, chipText]}>Messages{unreadMessages>0?' · '+unreadMessages+' unread':''}</Text>
          <Icon name="chevron-forward" size={18} color={theme.ink} />
        </TouchableOpacity>

        {!focus&&activityView==='progress'&&schedulesUnavailable&&<Text accessibilityRole="alert">Could not check confirmed arrivals. Pull down to refresh.</Text>}
        {!focus&&activityView==='progress'&&!failed&&!schedulesUnavailable&&filters.length>1&&<View style={styles.filters}>
          {filters.map(({key,label,count})=><TouchableOpacity key={key} accessibilityRole="button"
            accessibilityState={{selected:chosen===key}} onPress={()=>setActiveFilter(key)}
            style={[styles.filter,chosen===key&&chip]}>
            <Text style={[styles.segmentText,chosen===key&&chipText]}>{label} ({count})</Text>
          </TouchableOpacity>)}
        </View>}
        {activityView === 'progress' && failed && <View style={styles.cardSection}>
          <Text accessibilityRole="alert">Could not load {unavailable.join(' or ')}.</Text>
          <TouchableOpacity accessibilityRole="button" style={styles.myJobsBtn} onPress={onRefresh}>
            <Text style={styles.myJobsBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>}
        {focus&&<View style={styles.cardSection}>
          <Text accessibilityRole="header" style={styles.sectionLabel}>{focusLabel}</Text>
          <TouchableOpacity style={[styles.myJobsBtn, chip]} accessibilityRole="button" onPress={()=>navigation.setParams({homeFocus:null})}>
            <Text style={[styles.myJobsBtnText, chipText]}>Show all activity</Text>
          </TouchableOpacity>
          {focus==='upcoming'&&arrivalError?<Text accessibilityRole="alert">Could not load confirmed arrival times.</Text>:
           !failed&&!shownProviderJobs.length&&!shownProviderBookings.length&&<Text>No matching work is currently active.</Text>}
        </View>}
        {!focus&&activityView === 'progress' && !failed && totalActive === 0 && (
          <EmptyState theme={theme}
            tone="positive"
            icon="checkmark-circle-outline"
            title="All caught up"
            body={propertyMode
              ? 'Jobs you post and bookings you make will appear here.'
              : 'Your offers, jobs you’re doing and booking requests will appear here.'}
            actionLabel={propertyMode ? 'Post a job' : 'Browse jobs'}
            onAction={propertyMode
              ? () => navigation.navigate('PostJob', { origin: 'Activity' })
              : () => navigation.getParent()?.navigate('Jobs', { screen: 'JobsBoard' })}
          />
        )}

        {/* ── In-progress view ── */}
        {activityView === 'progress' && (
        <>
        {/* Requester: Posted tasks */}
        {!focus&&propertyMode&&isRequester && shownJobs.length > 0 && (
          <View style={styles.cardSection}>
            <Text style={styles.sectionLabel}>Posted jobs</Text>
            <View style={{paddingHorizontal:16,gap:12}}>{shownJobs.map(job=><View key={job.id} style={{width:'100%'}}>
                <UnreadMessages threads={threads} navigation={navigation} jobId={job.id} title={job.title}/>
                <JobServiceCard fullWidth
                  item={job}
                  showStatusBadge
                  status={job.status}
                  nextMove={jobMove(job)}
                  onPress={() => navigation.navigate('ManageTask', { job, bidCount: job.bidCount || 0, ...(job.status==='open'&&job.unansweredQuestionCount?{focus:'questions'}:job.status==='open'&&job.bidCount?{focus:'offers'}:{}) })}
                /></View>)}</View>
          </View>
        )}

        {/* Requester: Booked services */}
        {!focus&&propertyMode&&isRequester && shownBookings.length > 0 && (
          <View style={styles.cardSection}>
            <Text style={styles.sectionLabel}>Your requests and bookings</Text>
            <View style={{paddingHorizontal:16,gap:12}}>{shownBookings.map(b=><View key={b.id} style={{width:'100%'}}>
                <UnreadMessages threads={threads} navigation={navigation} bookingId={b.id}/>
                <BookingWorkCard
                  booking={b}
                  viewerRole="requester"
                  onPress={() => navigation.navigate('ServiceBookingDetail', { booking: b, viewerRole: 'requester' })}
                  onCancelRequest={() => cancelRequesterBooking(b)}
                /></View>)}</View>
          </View>
        )}

        {/* Provider: Jobs doing */}
        {!propertyMode && isProvider && shownProviderJobs.length > 0 && (
          <View style={styles.cardSection}>
            <Text style={styles.sectionLabel}>Your jobs and offers</Text>
            <View style={{paddingHorizontal:16,gap:12}}>{shownProviderJobs.map(job=><View key={`bid-job-${job.id}`} style={{width:'100%'}}>
                <UnreadMessages threads={threads} navigation={navigation} jobId={job.id} title={job.title}/>
                <JobServiceCard fullWidth
                  item={job}
                  showStatusBadge
                  status={job.status}
                  nextMove={jobMove(job)}
                  onPress={() => navigation.navigate('JobDetail', { job })}
                /></View>)}</View>
          </View>
        )}

        {/* Provider: Service bookings */}
        {!propertyMode && isProvider && shownProviderBookings.length > 0 && (
          <View style={styles.cardSection}>
            <Text style={styles.sectionLabel}>Received requests and bookings</Text>
            <View style={{paddingHorizontal:16,gap:12}}>{shownProviderBookings.map(b=><View key={`prov-booking-${b.id}`} style={{width:'100%'}}>
                <UnreadMessages threads={threads} navigation={navigation} bookingId={b.id}/>
                <BookingWorkCard
                  booking={b}
                  fullWidth
                  detailsOnly={!!focus}
                  viewerRole="provider"
                  onPress={() => navigation.navigate('ServiceBookingDetail', { booking: b, viewerRole: 'provider' })}
                  onDecline={() => declineBooking(b.id)}
                  onReady={() => navigation.navigate('ServiceBookingDetail', { booking: b, viewerRole: 'provider', finish: true })}
                  onConfirmCancellation={() => confirmCancellation(b.id)}
                /></View>)}</View>
          </View>
        )}

        </>
        )}

        {!focus && activityView === 'history' && (
          <View style={styles.filters}>
            {historyOptions(!propertyMode,historyError?null:dueCount).map(({ key, label }) => (
              <TouchableOpacity key={key} accessibilityRole="button" accessibilityState={{ selected: historyFilter === key }}
                onPress={() => {setHistoryFilter(key);setHistoryLimit(50)}} style={[styles.filter, historyFilter === key && chip]}>
                <Text style={[styles.segmentText, historyFilter === key && chipText]}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
        {!focus && activityView === 'history' && historyError &&
          <Text accessibilityRole="alert">Some history could not be loaded. Pull down to retry.</Text>}
        {!focus&&activityView === 'history' && (
          historyCount === 0 ? historyError ? null : historyFilter !== 'all' ? (
            <EmptyState theme={theme} icon="time-outline" title={`No matches for “${outcomeLabel(historyFilter)}”`} body="Choose All to see your full history." />
          ) : (
            <EmptyState theme={theme}
              tone="positive"
              icon="time-outline"
              title="No history yet"
              body={propertyMode
                ? 'Jobs and bookings you got help with will show up here once they’re done.'
                : 'Past offers, jobs and booking requests will appear here.'}
            />
          ) : (
            <>
              {historyJobs.length > 0 && (
                <View style={styles.cardSection}>
                  <Text style={styles.sectionLabel}>{propertyMode ? 'Completed jobs' : 'Your jobs and offers'}</Text>
                  <View style={{paddingHorizontal:16,gap:12}}>{historyJobs.slice(0,historyLimit).map(job=><View key={job.id+'-'+job._viewerRole} style={{width:'100%'}}>
                      {job.outcome && job.outcome !== 'completed' ? (
                        <TouchableOpacity accessibilityRole="button" style={styles.historyCard}
                          onPress={() => navigation.navigate('JobDetail', { job: { id: job.id, title: job.title, _viewerRole: 'provider' } })}>
                          <Text style={styles.historyTitle}>{job.title}</Text>
                          <Text style={[styles.segmentText, chipText]}>{outcomeLabel(job.outcome)}{job.withdrawnAt ? ' · ' + formatDate(job.withdrawnAt) : ''}</Text>
                          {!!job.reason && <Text style={styles.historyBody}>Your reason · {job.reason}</Text>}
                          {!!job.message && <Text style={styles.historyBody}>{job.message}</Text>}
                          <Text style={[styles.segmentText, chipText]}>View details →</Text>
                        </TouchableOpacity>
                      ) : <JobServiceCard fullWidth
                        item={job}
                        showStatusBadge
                        status="completed"
                        onPress={() => {
                          if (job._viewerRole === 'requester') navigation.navigate('ManageTask', { job, bidCount: 0 })
                          else navigation.navigate('JobDetail', { job })
                        }}
                      />}</View>)}</View>
                </View>
              )}

              {historyBookings.length > 0 && (
                <View style={styles.cardSection}>
                  <Text style={styles.sectionLabel}>{propertyMode ? 'Completed bookings' : 'Booking requests & bookings'}</Text>
                  <View style={{paddingHorizontal:16,gap:12}}>{historyBookings.slice(0,historyLimit).map(b=><View key={b.id+'-'+b._viewerRole} style={{width:'100%'}}>
                      <BookingWorkCard fullWidth
                        booking={b}
                        detailsOnly={b.status !== 'completed'}
                        viewerRole={b._viewerRole}
                        onPress={() => navigation.navigate('ServiceBookingDetail', { booking: b, viewerRole: b._viewerRole })}
                        onReview={() => openBookingReview(b)}
                      /></View>)}</View>
                </View>
              )}
            </>
          )
        )}
        {!focus && activityView === 'history' && Math.max(historyJobs.length,historyBookings.length)>historyLimit &&
          <TouchableOpacity accessibilityRole="button" style={styles.myJobsBtn} onPress={()=>setHistoryLimit(n=>n+50)}>
            <Text style={styles.myJobsBtnText}>Show more history</Text>
          </TouchableOpacity>}
      </ScrollView>
      <CancelModal
        visible={!!cancelBookingTarget}
        onClose={() => setCancelBookingTarget(null)}
        onConfirm={handleBookingCancelConfirm}
        title="Cancel booking"
        subtitle={cancelBookingTarget?.service?.title || 'Service booking'}
        type="booking"
      />
      <ReviewModal
        visible={!!reviewContext}
        title={reviewContext?.reviewerRole === 'requester' ? 'Review provider' : 'Review requester'}
        subtitle={reviewContext?.revieweeName ? `How was working with ${reviewContext.revieweeName}?` : 'How was this booking?'}
        forTitle={reviewContext?.booking?.service?.title}
        initialRating={reviewContext?.existing?.rating || 0}
        initialComment={reviewContext?.existing?.comment || ''}
        saving={savingReview}
        onClose={() => setReviewContext(null)}
        onSubmit={submitBookingReview}
        onSkip={reviewContext?.existing ? undefined : async () => {
          try { await skipReviewPrompt({ kind: 'booking', id: reviewContext.booking.id, viewerRole: reviewContext.reviewerRole }); clearBookingDue(); setReviewContext(null) }
          catch { Alert.alert('Could not skip', 'Check your connection and try again.') }
        }}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },

  header: {
    paddingHorizontal: 20,
    paddingBottom: 14,
    backgroundColor: colors.background,
  },
  headerRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
  myJobsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primaryLight,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 9,
    marginBottom: 2,
    gap: 4,
  },
  myJobsBtnText: { fontSize: 14, fontWeight: '700', color: colors.primary },
  bellBtn: { padding: 8, marginBottom: 2 },
  bellBadge: { position: 'absolute', top: -2, right: -2, width: 16, height: 16, borderRadius: 5 },
  myJobsArrow:   { fontSize: 18, color: colors.primary, lineHeight: 20 },
  brandLabel: { fontSize: 12, fontWeight: '700', color: colors.accent, letterSpacing: 1.5, textTransform: 'uppercase', marginBottom: 6 },
  headerTitle: {
    fontSize: 34,
    lineHeight: 38,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: 8,
    letterSpacing: 0,
  },
  headerSub: { fontSize: 15, lineHeight: 22, color: colors.textSecondary },

  body: { padding: 16 },

  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 10,
    marginTop: 4,
  },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 18 },
  filter: { justifyContent: 'center', minHeight: 44, paddingHorizontal: 13, borderWidth: 1, borderColor: colors.border, borderRadius: 24, backgroundColor: colors.white },
  historyCard: { padding: 16, gap: 8, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  historyTitle: { fontSize: 17, fontWeight: '700', color: colors.textPrimary },
  historyBody: { fontSize: 14, lineHeight: 20, color: colors.textSecondary },
  cardSection: { marginBottom: 20 },
  bookingWorkWrap: { width: CARD_WIDTH, gap: 8 },
  miniActionRow: { flexDirection: 'row', gap: 6 },
  miniPrimaryBtn: {
    flex: 1,
    minHeight: 36,
    borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  miniPrimaryText: {
    color: colors.white,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  miniDangerBtn: {
    flex: 1,
    minHeight: 36,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.danger,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  miniDangerText: {
    color: colors.danger,
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  bookingHint: {
    fontSize: 11,
    lineHeight: 15,
    color: colors.textMuted,
    textAlign: 'center',
  },

  // In progress / History segmented control
  segment: {
    flexDirection: 'row',
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    padding: 3,
    marginTop: 12,
  },
  segmentBtn:       { flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: 8 },
  segmentBtnActive: { backgroundColor: colors.primaryLight },
  segmentText:      { fontSize: 13, fontWeight: '700', color: colors.textMuted },
  segmentTextActive:{ color: colors.primary },
})
