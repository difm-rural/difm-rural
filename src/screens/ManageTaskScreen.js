import ReceivedReview from '../components/ReceivedReview'
import PausedJob from '../components/PausedJob'
import AgreedPriceCard from '../components/AgreedPriceCard'
import { UnreadMessages, useUnreadThreads } from '../components/UnreadMessages'
import SaveWork from '../components/SaveWork'
import {JobArrangementSummary,JobStatusNotice} from '../components/JobArrangementSummary'
import { acceptanceDetails, formatOfferAvailability } from '../../shared/offers'
import {formatDate as nzDate,formatMoney as nzMoney} from '../../shared/formatting.js'
import React, { useCallback, useEffect, useRef, useState } from 'react'
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native'
import { useFocusEffect, useIsFocused } from '@react-navigation/native'
import JobRecommendations from '../components/referrals/JobRecommendations'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { supabase } from '../lib/supabase'
import { loadOwnJobLocation } from '../lib/ownProfile'
import { isJobActive, isJobAwarded, jobStatusLabel } from '../lib/lifecycle'
import { cancelJob, deleteJob, acceptBid as apiAcceptBid } from '../lib/jobActions'
import { OFFER_MATERIALS_LABELS, formatOfferAmount, isSeparateQuote, offerQuoteLine } from '../lib/offers'
import { colors, typography } from '../theme/tokens'
import ReviewModal from '../components/ReviewModal'
import PropertyNetworkSuggestion from '../components/PropertyNetworkSuggestion'
import CancelModal from '../components/CancelModal'
import Icon from '../components/Icon'
import SideHeader from '../components/SideHeader'
import {historySeed,workSeed} from '../../shared/maintenance'
import Button from '../components/Button'
import { jobReviewStatus } from '../../shared/jobReviewStatus'
import { removedQuestionsLine } from '../../shared/notSelected'
import { ANSWER_PLACEHOLDER, EDITED_LABEL, FOLLOW_UP_PREFIX, followUpContext, REMOVED_QUESTION_TEXT, isEditedQuestion, isRemovedQuestion, liveQuestions } from '../../shared/jobQuestions'
import {JobCompletion, useJobCompletion} from '../components/JobCompletion'
import {JobPrivateGallery} from '../components/JobPrimaryImage'
import JobPaymentHandoff from '../components/JobPaymentHandoff'
import { loadReview, saveReview, skipReviewPrompt } from '../lib/reviews'
import { fetchProviderStats } from '../lib/providerStats'
import { ACTIVE_JOB_INVITATIONS } from '../../shared/jobInvitations'
import { fetchInvitesForJob, inviteStatusLabel, respondToJobInvitation, sendJobInvitation } from '../lib/invites'
import { jobNextMove } from '../lib/nextMove'
import NextMoveBanner from '../components/NextMoveBanner'
import { markNotificationsReadFor } from '../lib/notifications'
import { requestBadgeRefresh } from '../lib/badgeEvents'
import { confirmContactDetails } from '../lib/contactWarning'
import ListingPerformanceCard from '../components/ListingPerformanceCard'
import { fetchJobListingPerformance } from '../lib/listingPerformance'
import WorkScheduleCard from '../components/WorkScheduleCard'
import ArrivalWindowModal from '../components/ArrivalWindowModal'
import {
  addWorkToPhoneCalendar,
  fetchWorkSchedule,
  saveArrivalWindow,
  arrivalErrorMessage,
  sendRunningLate,
} from '../lib/workSchedule'
import { JOB_COLUMNS } from '../../shared/selectColumns'

function timeAgo(isoString) {
  if (!isoString) return 'Unknown'
  const diffDays = Math.floor((Date.now() - new Date(isoString)) / 86400000)
  if (diffDays === 0) return 'Today'
  if (diffDays === 1) return 'Yesterday'
  return `${diffDays} days ago`
}

function getInitials(name) {
  if (!name) return '?'
  const parts = name.trim().split(/\s+/)
  if (parts.length === 1) return parts[0][0].toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

function SummaryRow({ icon, label, value, last }) {
  return (
    <View style={[styles.summaryRow, !last && styles.summaryRowBorder]}>
      <Icon name={icon} size={16} color={colors.textMuted} style={styles.summaryIcon} />
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={styles.summaryValue} numberOfLines={2}>{value}</Text>
    </View>
  )
}

function ActionRow({ emoji, iconBg, label, subtitle, onPress, last }) {
  return (
    <TouchableOpacity
      style={[styles.actionRow, !last && styles.actionRowBorder]}
      onPress={onPress}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={label}>
      <View style={[styles.actionIconCircle, { backgroundColor: iconBg }]}>
        <Icon name={emoji} size={20} color={colors.textSecondary} />
      </View>
      <View style={styles.actionContent}>
        <Text style={styles.actionLabel}>{label}</Text>
        <Text style={styles.actionSubtitle}>{subtitle}</Text>
      </View>
      <Icon name="chevron-forward" size={18} color={colors.textMuted} />
    </TouchableOpacity>
  )
}

export default function ManageTaskScreen({ navigation, route }) {
  const threads = useUnreadThreads()
  const insets = useSafeAreaInsets()
  const { job: initialJob, bidCount = 0, posted = null, focus: focusSection = null, questionId: focusQuestionId = null } = route.params
  // "Recommended": reloads on focus; a recommendation notification scrolls to it once.
  const focused = useIsFocused()
  const scrollRef = useRef(null)
  const scrolledToRecommended = useRef(false)
  function onRecommendedLayout(event) {
    const { y, height } = event.nativeEvent.layout
    if (focusSection !== 'recommended' || scrolledToRecommended.current || !height) return
    scrolledToRecommended.current = true
    scrollRef.current?.scrollTo({ y: Math.max(0, y - 12), animated: true })
  }
  const [job, setJob] = useState(initialJob)
  const [acceptedBid, setAcceptedBid] = useState(null)
  const [invites, setInvites] = useState([])
  const [requesterProfile, setRequesterProfile] = useState(null)
  const [loadingBid, setLoadingBid] = useState(false)
  const [bids, setBids] = useState([])
  const [loadingBids, setLoadingBids] = useState(false)
  const [currentUserId, setCurrentUserId] = useState(null)
  const completion = useJobCompletion(job, currentUserId)
  const [providerReview, setProviderReview] = useState(undefined)
  const [receivedReview, setReceivedReview] = useState(undefined)
  const reviewInFlight = useRef(false)
  const acceptingOfferRef = useRef(false)
  const answerGuard = useRef(false)
  const [acceptingBidId, setAcceptingBidId] = useState(null)
  const arrivalInFlight = useRef(false)
  const [reviewVisible, setReviewVisible] = useState(false)
  const [savingReview, setSavingReview] = useState(false)
  const [authChecked, setAuthChecked] = useState(false)
  const [showCancelModal, setShowCancelModal] = useState(false)
  const [detailsExpanded, setDetailsExpanded] = useState(false)
  const [moreExpanded, setMoreExpanded] = useState(false)
  // Provider questions, answered inline (the separate Q&A screen is retired).
  const [questions, setQuestions] = useState([])
  const [answerDrafts, setAnswerDrafts] = useState({})
  const [sendingAnswerId, setSendingAnswerId] = useState(null)
  const [answeredExpanded, setAnsweredExpanded] = useState(false)
  const [highlightQuestionId, setHighlightQuestionId] = useState(null)
  const [toast, setToast] = useState('')
  const [listingPerformance, setListingPerformance] = useState(null)
  const [workSchedule, setWorkSchedule] = useState(null)
  const [arrivalModalVisible, setArrivalModalVisible] = useState(false)
  const [savingArrival, setSavingArrival] = useState(false)

  useEffect(() => {
    async function loadCurrentUserAndJob() {
      const { data: { user } } = await supabase.auth.getUser()
      setCurrentUserId(user?.id || null)
      setAuthChecked(true)
      const { data: latestJob } = await supabase
        .from('jobs')
        .select(JOB_COLUMNS)
        .eq('id', initialJob.id)
        .single()
      if (latestJob) setJob(await loadOwnJobLocation(supabase, latestJob))
    }
    loadCurrentUserAndJob()
  }, [initialJob.id])

  // Re-read the job each time we return here (e.g. after accepting an offer
  // over on JobDetail) so this management screen is never a stale destination.
  useFocusEffect(useCallback(() => {
    let active = true
    ;(async () => {
      const { data: latestJob } = await supabase
        .from('jobs').select(JOB_COLUMNS).eq('id', initialJob.id).maybeSingle()
      if (active && latestJob) setJob(await loadOwnJobLocation(supabase, latestJob))
      const inv = await fetchInvitesForJob(initialJob.id)
      if (active) setInvites(inv)
      const performance = await fetchJobListingPerformance(initialJob.id)
      if (active) setListingPerformance(performance)
      const schedule = await fetchWorkSchedule({ jobId: initialJob.id })
      if (active) setWorkSchedule(schedule)
    })()
    return () => { active = false }
  }, [initialJob.id]))

  useEffect(() => {
    async function fetchRequesterProfile() {
      if (!job.requester_id) return
      const { data } = await supabase
        .from('profiles_public')
        .select('full_name, avatar_url')
        .eq('id', job.requester_id)
        .single()
      setRequesterProfile(data || null)
    }
    fetchRequesterProfile()
  }, [job.requester_id])

  const unansweredQuestions = liveQuestions(questions).filter(question => !question.answer)
  const answeredQuestions = liveQuestions(questions).filter(question => !!question.answer)
  // Answered and removed questions, in the order they were asked: a removed one
  // stays in its place as "A question was removed" (no author, no answer).
  const settledQuestions = questions.filter(question => isRemovedQuestion(question) || !!question.answer)
  // Closed job: removed questions fold into one muted "N removed" line.
  const removedSettledCount = job.status !== 'open' ? settledQuestions.filter(isRemovedQuestion).length : 0
  const shownSettled = removedSettledCount ? settledQuestions.filter(question => !isRemovedQuestion(question)) : settledQuestions
  const questionCount = unansweredQuestions.length

  // focus=questions (Home "Needs attention", a new_question notice): scroll to
  // the question (questionId, else the first unanswered) once it has laid out,
  // and highlight it briefly. The answer box is not focused for them.
  const needsSectionY = useRef(0)
  const questionY = useRef({})
  const questionFocusPending = useRef(focusSection === 'questions')
  function scrollToQuestion(id, highlight = false) {
    const y = questionY.current[id]
    if (y == null) return
    scrollRef.current?.scrollTo({ y: Math.max(0, needsSectionY.current + y - 12), animated: true })
    if (highlight) {
      setHighlightQuestionId(id)
      setTimeout(() => setHighlightQuestionId(current => (current === id ? null : current)), 1500)
    }
  }
  function onQuestionLayout(id, event) {
    questionY.current[id] = event.nativeEvent.layout.y
    if (!questionFocusPending.current) return
    const target = unansweredQuestions.some(q => q.id === focusQuestionId) ? focusQuestionId : unansweredQuestions[0]?.id
    if (id !== target) return
    questionFocusPending.current = false
    setTimeout(() => scrollToQuestion(id, true), 50)   // after the section's own layout
  }
  // focus=offers ("Review offers"): scroll to the Offers section once, no highlight.
  const offersFocusPending = useRef(focusSection === 'offers')
  useEffect(() => { if (focusSection === 'offers') offersFocusPending.current = true }, [focusSection])
  function onOffersLayout(event) {
    const { y, height } = event.nativeEvent.layout
    if (!offersFocusPending.current || !height) return
    offersFocusPending.current = false
    scrollRef.current?.scrollTo({ y: Math.max(0, y - 12), animated: true })
  }
  function showToast(message) {
    setToast(message)
    setTimeout(() => setToast(current => (current === message ? '' : current)), 2500)
  }

  useEffect(() => {
    if (isJobAwarded(job.status) || job.status === 'completed') {
      setLoadingBid(true)
      fetchAcceptedBid()
    }
    if (job.status === 'open') { fetchBids(); fetchQuestions() }
  }, [job.id, job.status])

  useEffect(() => {
    if (job.status !== 'completed' || !currentUserId || currentUserId !== job.requester_id || !acceptedBid?.providerId) return
    fetchProviderReview(acceptedBid.providerId)
  }, [job.id, job.status, job.requester_id, currentUserId, acceptedBid?.providerId])

  async function fetchAcceptedBid() {
    const { data: bidData } = await supabase
      .from('bids')
      .select('id, provider_id, amount, line_items, pricing_type, quote_sent_via, available_from, available_time, available_period, estimated_duration, materials, payment_method, payment_sorted_at, payment_sorted_by')
      .eq('job_id', job.id)
      .eq('status', 'accepted')
      .single()
    if (bidData) {
      const { data: provProfile } = await supabase
        .from('profiles_public')
        .select('full_name, avatar_url')
        .eq('id', bidData.provider_id)
        .single()
      setAcceptedBid({
        bidId: bidData.id,
        providerId: bidData.provider_id,
        providerName: provProfile?.full_name || 'Provider',
        avatarUrl: provProfile?.avatar_url || null,
        bidAmount: bidData.amount,
        lines: bidData.line_items,
        pricingType: bidData.pricing_type,
        quoteSentVia: bidData.quote_sent_via || null,
        duration: bidData.estimated_duration,
        terms: {available_from:bidData.available_from,available_time:bidData.available_time,available_period:bidData.available_period,
          amount:bidData.amount,pricing_type:bidData.pricing_type,quote_sent_via:bidData.quote_sent_via},
        materials: bidData.materials,
        paymentMethod: bidData.payment_method || null,
        paymentSortedAt: bidData.payment_sorted_at || null,
        paymentSortedBy: bidData.payment_sorted_by || null,
      })
    }
    setLoadingBid(false)
  }

  async function fetchBids() {
    setLoadingBids(true)
    try {
      const { data: bidsData, error } = await supabase
        .from('bids')
        .select('id, provider_id, amount, status, message, created_at, line_items, available_from, available_time, available_period, estimated_duration, pricing_type, quote_sent_via, materials, edited_at')
        .eq('job_id', job.id)
        .not('status', 'eq', 'rejected')
        .order('created_at', { ascending: false })   // newest first, not cheapest — fit over price
      if (error) throw error

      const providerIds = [...new Set(bidsData?.map(b => b.provider_id).filter(Boolean) || [])]
      const [{ data: providerProfiles }, stats] = await Promise.all([
        providerIds.length > 0
          ? supabase.from('profiles_public').select('id, full_name, avatar_url').in('id', providerIds)
          : Promise.resolve({ data: [] }),
        fetchProviderStats(providerIds),
      ])

      const bidsWithProfiles = bidsData?.map(bid => ({
        ...bid,
        provider: providerProfiles?.find(p => p.id === bid.provider_id) || null,
        stats: stats[bid.provider_id] || { ratingAvg: 0, ratingCount: 0, jobsDone: 0 },
      })) || []

      setBids(bidsWithProfiles)
    } catch (error) {
      console.log('Error fetching bids:', error)
    } finally {
      setLoadingBids(false)
    }
  }

  // Pull the latest job row so a raced action re-syncs this screen in place.
  async function resyncJob() {
    const { data: latestJobRow } = await supabase.from('jobs').select(JOB_COLUMNS).eq('id', job.id).maybeSingle()
    const latestJob = latestJobRow ? await loadOwnJobLocation(supabase, latestJobRow) : latestJobRow
    if (latestJob) setJob(latestJob)
  }

  async function acceptBid(bid) {
    if (acceptingOfferRef.current) return
    const provName = bid.provider?.full_name || 'this provider'
    Alert.alert(
      'Accept offer?',
      // The exact address is revealed to the accepted provider by the database
      // (jobs_public / can_see_job_location) — say so before they accept.
      `Accept ${provName}'s offer?\n\n${acceptanceDetails(bid)}\n\nOther pending offers will be declined. The accepted provider can see your exact job location.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Accept',
          onPress: async () => {
            if (acceptingOfferRef.current) return
            acceptingOfferRef.current = true
            setAcceptingBidId(bid.id)
            try {
              const { error } = await apiAcceptBid(job, bid)
              if (error) {
                Alert.alert('Could not accept offer', error.message)
                if (error.code === 'stale') { resyncJob(); fetchBids() }
                return
              }
              setJob(prev => ({ ...prev, status: 'accepted' }))
            } catch {
              Alert.alert('Could not accept offer', 'Refresh to check whether the offer was accepted before trying again.')
            } finally {
              acceptingOfferRef.current = false
              setAcceptingBidId(null)
            }
          },
        },
      ]
    )
  }

  async function fetchQuestions() {
    try {
      const { data, error } = await supabase
        .from('job_questions_public')
        .select('id, asker_id, question, answer, answered_at, created_at, edited_at, removed_at, parent_id')
        .eq('job_id', job.id)
        .order('created_at', { ascending: true })
      if (error || !data) return
      const askerIds = [...new Set(data.map(q => q.asker_id).filter(Boolean))]
      const { data: people } = askerIds.length
        ? await supabase.from('profiles_public').select('id, full_name, avatar_url').in('id', askerIds)
        : { data: [] }
      setQuestions(data.map(q => {
        const person = people?.find(item => item.id === q.asker_id)
        return { ...q, askerName: person?.full_name || 'Provider', askerAvatar: person?.avatar_url || null }
      }))
    } catch { /* keep what is shown */ }
  }

  // Same mutation as the old Q&A screen; the asker is notified by a trigger.
  async function sendAnswer(question) {
    const text = (answerDrafts[question.id] || '').trim()
    if (!text || sendingAnswerId || answerGuard.current) return
    answerGuard.current = true
    if (!(await confirmContactDetails(text, { context: 'answer', jobId: job.id }))) { answerGuard.current = false; return }
    setSendingAnswerId(question.id)
    try {
      const answeredAt = new Date().toISOString()
      const { data, error } = await supabase.from('job_questions')
        .update({ answer: text, answered_at: answeredAt })
        .eq('id', question.id)
        .select('id')
      if (error || !data?.length) {
        Alert.alert('Could not send answer', error?.message || 'Pull to refresh and try again.')
        return
      }
      setQuestions(list => list.map(item => (item.id === question.id ? { ...item, answer: text, answered_at: answeredAt } : item)))
      setAnswerDrafts(drafts => { const next = { ...drafts }; delete next[question.id]; return next })
      showToast('Answer sent')
      // Home "Needs attention" counts unanswered questions; clear the question
      // notices once none are left, and refresh the badges either way.
      if (unansweredQuestions.length <= 1) markNotificationsReadFor({ jobId: job.id, type: 'new_question' })
      else requestBadgeRefresh()
    } catch (e) {
      Alert.alert('Could not send answer', e?.message || 'Check your connection and try again.')
    } finally {
      setSendingAnswerId(null)
      answerGuard.current = false
    }
  }

  async function fetchProviderReview(providerId) {
    try {
      const review = await loadReview({
        jobId: job.id,
        reviewerId: currentUserId,
        reviewerRole: 'requester',
      })
      setProviderReview(review)
      const { data, error } = await supabase.from('reviews').select('rating,comment')
        .eq('job_id', job.id).eq('reviewee_id', currentUserId).eq('reviewer_id', providerId).eq('reviewer_role', 'provider').maybeSingle()
      setReceivedReview(error ? undefined : data)
    } catch {
      // If reviews is not provisioned yet, the submit path will show the user-facing error.
    }
  }

  // ─── Badge (used for non-accepted layout) ─────────────────────────
  function getBadge() {
    const label = jobStatusLabel(job.status, bidCount)
    switch (job.status) {
      case 'open':
        return bidCount > 0
          ? { label, color: '#92400e', bg: '#fef3c7' }
          : { label, color: '#166534', bg: '#dcfce7' }
      case 'accepted':
        return { label, color: '#1e40af', bg: '#dbeafe' }
      case 'completed':
        return { label, color: colors.textSecondary, bg: colors.border }
      case 'cancelled':
        return { label, color: '#991b1b', bg: '#fee2e2' }
      default:
        return { label, color: colors.textSecondary, bg: colors.border }
    }
  }

  const cancelModalType = isJobAwarded(job.status) ? 'job_accepted' : 'job_open'
  const cancelModalJSX = (
    <CancelModal
      visible={showCancelModal}
      onClose={() => setShowCancelModal(false)}
      onConfirm={async (reason, note) => {
        const { error } = await cancelJob(job.id, currentUserId, { reason, note })
        if (error) {
          Alert.alert('Could not cancel', error.message || 'Please try again')
          if (error.code === 'stale') { setShowCancelModal(false); resyncJob() }
          return
        }
        setShowCancelModal(false)
        navigation.goBack()
      }}
      title="Cancel job"
      subtitle={job.title}
      type={cancelModalType}
      bidCount={bidCount}
      providerName={acceptedBid?.providerName}
    />
  )

  const badge = getBadge()
  const budgetText = job.price_type === 'fixed' ? `${nzMoney(job.price)}` : 'Open to offers'
  // "$450/hr", or for a separate quote "$1,200 · Quote provided separately · Email"
  // ("See quote · …" without a total). Null when nothing is agreed yet.
  const agreedText = !acceptedBid ? null
    : isSeparateQuote(acceptedBid.pricingType)
      ? `${formatOfferAmount(acceptedBid.bidAmount, acceptedBid.pricingType)} · ${offerQuoteLine({ pricing_type: acceptedBid.pricingType, quote_sent_via: acceptedBid.quoteSentVia })}`
      : acceptedBid.bidAmount != null ? formatOfferAmount(acceptedBid.bidAmount, acceptedBid.pricingType) : null
  const isTaskOwner = !!currentUserId && job.requester_id === currentUserId
  const isAcceptedProvider = !!currentUserId && !!acceptedBid?.providerId && acceptedBid.providerId === currentUserId
  const jobConfirmed = !!workSchedule?.arrival_start_at
  const isAwarded = isJobAwarded(job.status)
  const nextMove = jobNextMove(job, isAcceptedProvider ? 'provider' : 'requester', {
    otherName: isAcceptedProvider ? requesterProfile?.full_name : acceptedBid?.providerName,
    bidCount: Math.max(bidCount || 0, bids.length),
    unansweredQuestionCount: questionCount,
    hasPendingBid: !isTaskOwner && !isAcceptedProvider,
    hasArrival: jobConfirmed,
    arrivalAt: workSchedule?.arrival_start_at,
  })

  if (job.status === 'open' && !questionCount && !bids.length && nextMove) nextMove.label = 'Waiting for offers'
  const focusedAccepted = isTaskOwner && job.status === 'accepted'
  const detailsJSX = <View style={styles.card}>
    <TouchableOpacity style={styles.actionRow} accessibilityRole="button" accessibilityLabel="Job details"
      accessibilityState={{ expanded: detailsExpanded }} onPress={() => setDetailsExpanded(value => !value)}>
      <View style={styles.actionContent}><Text style={styles.actionLabel}>Job details</Text>
        <Text style={styles.actionSubtitle}>{job.category}{' \u00b7 '}{budgetText}</Text></View>
      <Icon name={detailsExpanded ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textMuted} />
    </TouchableOpacity>
    {detailsExpanded && <>
      <SummaryRow icon="pricetag-outline" label="Category" value={job.category} />
      <SummaryRow icon="location-outline" label="Location" value={job.location_name} />
      <SummaryRow icon="cash-outline" label="Budget" value={budgetText} />
      {agreedText && <SummaryRow icon="checkmark-circle-outline" label="Original offer" value={agreedText} />}
      {acceptedBid?.lines?.map((line,i)=><Text key={i} style={styles.waitBody}>{line.label || 'Work'} · {nzMoney(line.amount)}</Text>)}
      <SummaryRow icon="calendar-outline" label="Posted" value={timeAgo(job.created_at)} />
      {!!job.description && <Text style={styles.waitBody}>{job.description}</Text>}
      <JobPrivateGallery key={job.id} jobId={job.id} style={{width:'100%',height:200}}/>
      {job.photos?.map((uri,i)=><Image key={i} source={{uri}} resizeMode="contain" style={{width:'100%',height:200}} accessibilityLabel={'Job photo '+(i+1)}/>)}
      {!!job.location_note && <Text style={styles.waitBody}>{job.location_note}</Text>}
      {!!(job.scheduled_date || job.date_from) && <SummaryRow icon="calendar-outline" label="Schedule" value={[job.scheduled_date || job.date_from, job.date_to].filter(Boolean).map(value => nzDate(value)).join(' – ')} />}
    </>}
  </View>

  function ensureTaskOwner() {
    if (isTaskOwner) return true
    Alert.alert('Not available', 'Only the requester who posted this job can manage or edit it.')
    return false
  }

  // ─── Handlers ─────────────────────────────────────────────────────
  function handleEdit() {
    if (!ensureTaskOwner()) return
    navigation.navigate('PostJob', { job, mode: 'edit', bidCount })
  }

  async function handleShare() {
    try {
      const priceStr = job.price_type === 'fixed' ? `${nzMoney(job.price)} fixed price` : 'Open to offers'
      await Share.share({
        message: `Check out this job on Rural Connections: ${job.title} in ${job.location_name}. ${priceStr}`,
      })
    } catch {}
  }

  function handleCancel() {
    if (!ensureTaskOwner()) return
    setShowCancelModal(true)
  }

  function handleDelete() {
    if (!ensureTaskOwner()) return
    Alert.alert('Delete job', 'Are you sure? This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const { error } = await deleteJob(job.id, currentUserId)
          if (error) {
            Alert.alert('Could not delete', error.message || 'Please try again', [{ text: 'OK' }])
            if (error.code === 'stale') resyncJob()   // e.g. now awarded → show that
            return
          }
          navigation.goBack()
        },
      },
    ])
  }

  // Offers are inline here: stay on Manage job, scrolled to them.
  function handleReviewBids() {
    if (!ensureTaskOwner()) return
    navigation.navigate('ManageTask', { job, bidCount, focus: 'offers' })
  }

  function handleLeaveReview() {
    if (!ensureTaskOwner()) return
    setReviewVisible(true)
  }

  // "Skip this review": same dismissal Home's "Not reviewing" used, then back.
  async function handleSkipReview() {
    try {
      await skipReviewPrompt({ kind: 'job', id: job.id, viewerRole: 'requester' })
      setReviewVisible(false)
      navigation.goBack()
    } catch { Alert.alert('Could not skip', 'Check your connection and try again.') }
  }

  async function handleSubmitReview({ rating, comment }) {
    if (!ensureTaskOwner()) return
    if (!currentUserId || !acceptedBid?.providerId) return
    if (reviewInFlight.current) return
    reviewInFlight.current = true
    setSavingReview(true)
    try {
      const review = await saveReview({
        jobId: job.id,
        reviewerId: currentUserId,
        revieweeId: acceptedBid.providerId,
        reviewerRole: 'requester',
        revieweeRole: 'provider',
        rating,
        comment,
      })
      setProviderReview(review)
      setReviewVisible(false)
      fetchProviderReview(acceptedBid.providerId)
      Alert.alert('Review saved', 'Thanks for leaving feedback.')
    } catch (error) {
      Alert.alert('Could not save review', error.message)
    } finally {
      reviewInFlight.current = false
      setSavingReview(false)
    }
  }

  function quoteChat(person, name) {
    const count = threads?.find(t => t.kind === 'job' && t.id === job.id && t.person === person)?.count
    return person && job.status === 'open' && isTaskOwner ? (
      <Button title={count ? count+' unread · Read and reply' : 'Message privately'} variant="secondary" size="sm" accessibilityLabel={count ? count+' unread messages from '+name+'. Read and reply' : 'Message '+name+' privately'}
        onPress={() => navigation.navigate('Chat', { jobId:job.id, jobTitle:job.title, otherUserId:person, otherUserName:name })}/>
    ) : null
  }

  function handleChat() {
    if (!acceptedBid) return
    const otherUserId = isAcceptedProvider ? job.requester_id : acceptedBid.providerId
    const otherUserName = isAcceptedProvider
      ? (requesterProfile?.full_name || 'Requester')
      : acceptedBid.providerName
    navigation.navigate('Chat', {
      jobId: job.id,
      jobTitle: job.title,
      otherUserId,
      otherUserName,
    })
  }

  async function handleSaveArrivalWindow(start, end, expectedComplete) {
    if (arrivalInFlight.current) return
    arrivalInFlight.current = true
    setSavingArrival(true)
    try {
      const { data, error } = await saveArrivalWindow({ jobId: job.id, start, end, expectedComplete })
      if (error) {
        Alert.alert("Couldn't save arrival time", arrivalErrorMessage(error))
        return
      }
      setWorkSchedule(data)
      setArrivalModalVisible(false)
      Alert.alert('Arrival time saved', 'The requester has been notified.')
    } catch (error) {
      Alert.alert("Couldn't save arrival time", arrivalErrorMessage(error))
    } finally {
      arrivalInFlight.current = false
      setSavingArrival(false)
    }
  }

  function handleRunningLate() {
    Alert.alert('How late are you running?', 'The other party will be notified immediately.', [
      { text: '15 minutes', onPress: () => submitLateNotice(15) },
      { text: '30 minutes', onPress: () => submitLateNotice(30) },
      { text: 'Cancel', style: 'cancel' },
    ])
  }

  async function submitLateNotice(minutes) {
    const { error } = await sendRunningLate({ jobId: job.id, minutes })
    if (error) {
      Alert.alert('Notice not sent', error.message || 'Please try again.')
      return
    }
    Alert.alert('Update sent', `The other party has been told you are about ${minutes} minutes late.`)
  }

  function handleRepeat(invite = false, revision = null) {
    if (!ensureTaskOwner()) return
    const params = {
      mode: 'repeat',
      repeatJob: revision ? {...job,relistRevision:revision} : job,
      ...(invite === true && acceptedBid?.providerId ? {
        inviteProviderId:acceptedBid.providerId, inviteProviderName:acceptedBid.providerName,
      } : {}),
      origin: 'Activity',
    }
    if(navigation.getState().routeNames.includes('PostJob'))navigation.push('PostJob',params)
    else navigation.getParent()?.navigate('Home',{screen:'PostJob',params})
  }

  // ─── Shared header JSX ────────────────────────────────────────────
  const headerJSX = (
    <View>
    <SideHeader kind="job" label="JOB" topInset={insets.top} />
    <View style={[styles.header, { paddingTop: 6 }]}>
      <TouchableOpacity
        style={[styles.backBtn, styles.backBtnRow]}
        onPress={() => navigation.goBack()}
        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        accessibilityRole="button"
        accessibilityLabel="Go back">
        <Icon name="chevron-back" size={18} color={colors.primary} />
        <Text style={styles.backBtnText}>Back</Text>
      </TouchableOpacity>
      <Text style={styles.kicker}>Manage job</Text>
      <Text style={styles.headerTitle} accessibilityRole="header" accessibilityLabel={job.title}>{job.title}</Text>
      {job.status==='completed'&&<JobStatusNotice>Job completed.</JobStatusNotice>}
      {/* Just posted (no "Job posted" step): a short confirmation here instead. */}
      {!!posted&&job.status==='open'&&<JobStatusNotice>{posted}</JobStatusNotice>}

    </View>
    </View>
  )

  if (!authChecked) {
    return (
      <View style={styles.screen}>
        {headerJSX}
        <View style={styles.center}>
          <Text style={styles.loadingText}>Loading job...</Text>
        </View>
      </View>
    )
  }

  if (job.status === 'paused' && isTaskOwner) {
    return <View style={styles.screen}>{headerJSX}
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <PausedJob key={job.id} job={job} onRefresh={resyncJob} onRelist={revision=>handleRepeat(false,revision)}/>
        <Text style={styles.cardTitle}>Original job</Text><Text>{job.description}</Text>
      </ScrollView>
    </View>
  }

  // Manage job is the requester's screen. The job's provider belongs on their
  // own job screen (provider actions: confirm, complete, review the requester),
  // never on Share / Repeat / Cancel / Review provider.
  if (currentUserId && !isTaskOwner && isAcceptedProvider) {
    return (
      <View style={styles.screen}>
        {headerJSX}
        <View style={[styles.scrollContent, { flex: 1 }]}>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>You're the provider on this job</Text>
            <Text style={styles.accessBody}>Job management is for the person who posted it. Your actions are on the job screen.</Text>
            <Button title="Open job" onPress={() => navigation.replace('JobDetail', { job })} style={{ marginHorizontal: 16, marginBottom: 10 }} />
          </View>
        </View>
      </View>
    )
  }

  if (currentUserId && !isTaskOwner && !isAcceptedProvider && !(isAwarded && (loadingBid || !acceptedBid))) {
    return (
      <View style={styles.screen}>
        {headerJSX}
        <View style={[styles.scrollContent, { flex: 1 }]}>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>View only</Text>
            <Text style={styles.accessBody}>
              This job was posted by another requester, so it cannot be edited or managed from your account.
            </Text>
            <Button
              title="View job details"
              onPress={() => navigation.replace('JobDetail', { job })}
              style={{ marginHorizontal: 16, marginBottom: 10 }}
            />
            <Button
              variant="secondary"
              title="View requester profile"
              onPress={() => navigation.navigate('RequesterProfile', { requesterId: job.requester_id })}
              style={{ marginHorizontal: 16, marginBottom: 16 }}
            />
          </View>
        </View>
      </View>
    )
  }

  // ─────────────────────────────────────────────────────────────────
  //  ACCEPTED / IN-PROGRESS LAYOUT
  // ─────────────────────────────────────────────────────────────────
  if (isAwarded) {
    const otherPartyName = isAcceptedProvider
      ? (requesterProfile?.full_name || 'Requester')
      : (acceptedBid?.providerName || 'Provider')
    const otherPartyFirstName = otherPartyName.split(' ')[0] || (isAcceptedProvider ? 'Requester' : 'Provider')
    const otherPartyAvatar = isAcceptedProvider ? requesterProfile?.avatar_url : acceptedBid?.avatarUrl
    const otherPartyInitials = getInitials(otherPartyName)
    const otherPartyRouteName = isAcceptedProvider ? 'RequesterProfile' : 'ProviderProfile'
    const otherPartyRouteParams = isAcceptedProvider
      ? { requesterId: job.requester_id }
      : { providerId: acceptedBid?.providerId }
    const otherPartyRoleLabel = isAcceptedProvider ? 'Requester' : 'Assigned provider'

    return (
      <View style={styles.screen}>
        {headerJSX}

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 112 }]}
          showsVerticalScrollIndicator={false}>

          <UnreadMessages threads={threads} navigation={navigation} jobId={job.id} title={job.title}/>
          {!!acceptedBid?.bidId&&job.status!=='cancelled'&&<AgreedPriceCard bidId={acceptedBid.bidId} viewerRole={isTaskOwner?'requester':'provider'} onSaved={fetchAcceptedBid}/>}
          <NextMoveBanner nextMove={nextMove} style={{ marginBottom: 12 }} />
          {!focusedAccepted&&job.status!=='cancelled'&&<JobArrangementSummary arrival={workSchedule?.arrival_start_at} duration={acceptedBid?.duration} offer={acceptedBid?.terms}/>}

          {job.status === 'accepted' ? (
            (isTaskOwner && !jobConfirmed) ? (
              null
            ) : (
              <WorkScheduleCard
                schedule={workSchedule}
                canSetWindow={isAcceptedProvider}
                onSetWindow={() => setArrivalModalVisible(true)}
                onAddCalendar={() => addWorkToPhoneCalendar({
                  title: job.title,
                  schedule: workSchedule,
                  location: job.location_name,
                  otherPartyName,
                })}
                onRunningLate={handleRunningLate}
              />
            )
          ) : null}

          {!focusedAccepted && <>
          <View style={styles.card}>
            <View style={styles.acceptedHeaderRow}>
              <Text style={styles.acceptedJobTitle} numberOfLines={3}>{job.title}</Text>
              <View style={styles.greenBadge}>
                <Text style={styles.greenBadgeText}>{nextMove?.badge || jobStatusLabel(job.status, bidCount)}</Text>
              </View>
            </View>
            <SummaryRow icon="location-outline" label="Location" value={job.location_name} />
            <SummaryRow icon="cash-outline" label="Budget"   value={budgetText} />
            <SummaryRow icon="pricetag-outline" label="Category" value={job.category} last />
          </View>

          </>}
          {/* Job participant */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{otherPartyRoleLabel}</Text>
            {loadingBid ? (
              <Text style={styles.loadingText}>Loading…</Text>
            ) : acceptedBid ? (
              <>
                <TouchableOpacity
                  style={[styles.providerRow, { borderBottomWidth: 0 }]}
                  onPress={() => navigation.navigate(otherPartyRouteName, otherPartyRouteParams)}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  accessibilityLabel={`View ${otherPartyName}'s profile`}>
                  {otherPartyAvatar ? (
                    <Image source={{ uri: otherPartyAvatar }} style={styles.providerAvatar} />
                  ) : (
                    <View style={styles.providerAvatarFallback}>
                      <Text style={styles.providerAvatarInitials}>{otherPartyInitials}</Text>
                    </View>
                  )}
                  <View style={styles.providerInfo}>
                    <Text style={styles.providerName}>{otherPartyName}</Text>
                    <Text style={styles.providerMeta}>{isAcceptedProvider ? 'Requester' : 'Provider'}</Text>
                  </View>
                  <Icon name="chevron-forward" size={18} color={colors.textMuted} />
                </TouchableOpacity>

                {focusedAccepted && <JobArrangementSummary arrival={workSchedule?.arrival_start_at} duration={acceptedBid?.duration} offer={acceptedBid?.terms} />}
              </>
            ) : null}
          </View>

          {/* One clear action: chat (the profile opens from the name above). */}
          {acceptedBid ? (
            <Button title={`Chat with ${otherPartyFirstName}`} icon="chatbubble-ellipses-outline" onPress={handleChat}
              accessibilityLabel={`Chat with ${otherPartyFirstName}`} style={{ marginBottom: 12 }} />
          ) : null}

          {focusedAccepted && detailsJSX}
          {/* Actions */}
          {/* Cancel job: the same card row as Edit / Share, still behind its own confirmation. */}
          {isTaskOwner && (
            <View style={styles.card}>
              <ActionRow emoji="close-circle-outline" iconBg={colors.warningLight} label="Cancel job"
                subtitle={acceptedBid ? `Close the job and let ${otherPartyFirstName} know` : 'Close the job'} onPress={handleCancel} last />
            </View>
          )}

          {!focusedAccepted && <>
          {/* Job details */}
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Job details</Text>
            <SummaryRow icon="pricetag-outline" label="Category" value={job.category} />
            <SummaryRow icon="location-outline" label="Location"  value={job.location_name} />
            <SummaryRow icon="cash-outline" label="Budget"    value={budgetText} />
            {agreedText ? (
              <SummaryRow icon="checkmark-circle-outline" label="Original offer" value={agreedText} />
            ) : null}
            <SummaryRow icon="calendar-outline" label="Posted" value={timeAgo(job.created_at)} last />
          </View>
          </>}

        </ScrollView>
        <ArrivalWindowModal
          visible={arrivalModalVisible}
          schedule={workSchedule}
          suggestedDate={job.scheduled_date || job.date_from}
          job={job}
          saving={savingArrival}
          onClose={() => setArrivalModalVisible(false)}
          onSave={handleSaveArrivalWindow}
        />
        {cancelModalJSX}
      </View>
    )
  }

  // ─────────────────────────────────────────────────────────────────
  //  OPEN / COMPLETED / CANCELLED LAYOUT (existing)
  // ─────────────────────────────────────────────────────────────────
  const showReviewBids = job.status === 'open' && bidCount > 0
  // Questions are answered inline here, so their "Waiting on you" card goes.
  const showQuestions  = isTaskOwner && job.status === 'open' && questionCount > 0
  const showEdit       = job.status === 'open'
  const showCancel     = isJobActive(job.status)
  const showDelete     = (job.status === 'open' && bidCount === 0) || job.status === 'cancelled'
  const showRepeat     = job.status === 'completed' || job.status === 'cancelled'
  const showCompletedActions = job.status === 'completed'
  const reminder=showCompletedActions&&isTaskOwner&&workSeed('job',job.id,job.title,acceptedBid?.providerId,acceptedBid?.providerName,job.category)

  const actionItems = [
    showCompletedActions && {
      key: 'reviewProvider',
      emoji: 'star-outline',
      iconBg: colors.primaryLight,
      label: providerReview ? 'Edit provider review' : 'Review provider',
      subtitle: acceptedBid
        ? providerReview
          ? `${providerReview.rating}/5 stars for ${acceptedBid.providerName}`
          : `Rate ${acceptedBid.providerName} and leave feedback`
        : 'Rate the provider and leave feedback',
      onPress: handleLeaveReview,
    },
    showReviewBids && {
      key: 'reviewBids',
      emoji: 'pricetag-outline',
      iconBg: '#fef3c7',
      label: 'Review offers',
      subtitle: `${bidCount} offer${bidCount > 1 ? 's' : ''} waiting for your review`,
      onPress: handleReviewBids,
    },
    showEdit && {
      key: 'edit',
      emoji: 'create-outline',
      iconBg: colors.primaryLight,
      label: 'Edit job details',
      subtitle: 'Update title, description, budget or schedule',
      onPress: handleEdit,
    },
    // Sharing only helps while the job is open to offers.
    job.status === 'open' && {
      key: 'share',
      emoji: 'share-social-outline',
      iconBg: colors.infoLight,
      label: 'Share job',
      subtitle: 'Send to someone who might help',
      onPress: handleShare,
    },
    showRepeat && {
      key: 'repeat',
      emoji: 'refresh-outline',
      iconBg: colors.primaryLight,
      label: 'Repeat this job',
      subtitle: 'Review a copy, update the date or details, then post it',
      onPress: handleRepeat,
    },
    showCancel && {
      key: 'cancel',
      emoji: 'close-circle-outline',
      iconBg: colors.warningLight,
      label: 'Cancel job',
      subtitle: 'Close job, notify interested providers',
      onPress: handleCancel,
    },
    showDelete && {
      key: 'delete',
      emoji: 'trash-outline',
      iconBg: colors.dangerLight,
      label: 'Delete job',
      subtitle: 'Permanently remove this job',
      onPress: handleDelete,
    },
  ].filter(Boolean)

  const needsAnswerJSX = showQuestions && (
    <View style={styles.card} onLayout={event => { needsSectionY.current = event.nativeEvent.layout.y }}>
      <View style={styles.cardHeaderRow}>
        <Text style={styles.cardTitle} accessibilityRole="header">Needs your answer</Text>
        <View style={[styles.statusBadge, styles.questionCountBadge]}>
          <Text style={[styles.statusBadgeText, styles.questionCountText]}>{`${questionCount} question${questionCount === 1 ? '' : 's'}`}</Text>
        </View>
      </View>
      {unansweredQuestions.map((question, idx) => {
        const draft = answerDrafts[question.id] || ''
        const sending = sendingAnswerId === question.id
        return (
          <View key={question.id} onLayout={event => onQuestionLayout(question.id, event)}
            style={[styles.bidCard, idx < unansweredQuestions.length - 1 && styles.bidCardBorder, highlightQuestionId === question.id && styles.questionHighlight]}>
            <View style={styles.bidHeader}>
              {question.askerAvatar
                ? <Image source={{ uri: question.askerAvatar }} style={styles.bidAvatar} />
                : <View style={styles.bidAvatarFallback}><Text style={styles.bidAvatarInitials}>{getInitials(question.askerName)}</Text></View>}
              <View style={styles.bidProviderInfo}>
                <Text style={styles.bidProviderName}>{question.askerName}</Text>
                <Text style={styles.bidProviderMeta}>{question.parent_id ? `${FOLLOW_UP_PREFIX} · ` : ''}{nzDate(question.created_at)}{isEditedQuestion(question) ? ` · ${EDITED_LABEL}` : ''}</Text>
              </View>
            </View>
            {/* A follow-up: what it follows, since it shows on its own here. */}
            {!!followUpContext(question, questions) && <Text style={styles.followUpContext} numberOfLines={2}>Following up: {followUpContext(question, questions)}</Text>}
            <Text style={styles.questionText}>{question.question}</Text>
            {quoteChat(question.asker_id, question.askerName)}
            <TextInput
              style={styles.answerInput}
              placeholder={ANSWER_PLACEHOLDER}
              placeholderTextColor={colors.textMuted}
              value={draft}
              onChangeText={text => setAnswerDrafts(drafts => ({ ...drafts, [question.id]: text }))}
              onFocus={() => setTimeout(() => scrollToQuestion(question.id), 250)}
              editable={!sending}
              multiline
              maxLength={2000}
              textAlignVertical="top"
              accessibilityLabel={`Your answer to ${question.askerName}`}
            />
            <Text style={styles.answerHelp}>Answers are public: anyone viewing this job sees them. Don't include exact addresses or gate codes.</Text>
            <Button
              title="Send answer"
              size="sm"
              onPress={() => sendAnswer(question)}
              loading={sending}
              disabled={!draft.trim() || (!!sendingAnswerId && !sending)}
              accessibilityLabel={`Send answer to ${question.askerName}`}
            />
          </View>
        )
      })}
    </View>
  )
  const answeredJSX = isTaskOwner && job.status === 'open' && settledQuestions.length > 0 && (
    <View style={styles.card}>
      <TouchableOpacity style={styles.actionRow} accessibilityRole="button" accessibilityLabel="Questions and answers"
        accessibilityState={{ expanded: answeredExpanded }} onPress={() => setAnsweredExpanded(value => !value)}>
        <View style={styles.actionContent}>
          <Text style={styles.actionLabel}>Questions & answers</Text>
          <Text style={styles.actionSubtitle}>{answeredQuestions.length ? `${answeredQuestions.length} answered` : REMOVED_QUESTION_TEXT}</Text>
        </View>
        <Icon name={answeredExpanded ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textMuted} />
      </TouchableOpacity>
      {answeredExpanded && shownSettled.map((question, idx) => isRemovedQuestion(question) ? (
        <View key={question.id} style={[styles.bidCard, idx < shownSettled.length - 1 && styles.bidCardBorder]}>
          <Text style={styles.questionRemovedText}>{REMOVED_QUESTION_TEXT}</Text>
        </View>
      ) : (
        <View key={question.id} style={[styles.bidCard, idx < shownSettled.length - 1 && styles.bidCardBorder]}>
          <Text style={styles.bidProviderMeta}>{question.parent_id ? `${FOLLOW_UP_PREFIX} · ` : ''}{question.askerName} · {nzDate(question.created_at)}{isEditedQuestion(question) ? ` · ${EDITED_LABEL}` : ''}</Text>
          <Text style={styles.questionText}>{question.question}</Text>
            {quoteChat(question.asker_id, question.askerName)}
          <Text style={styles.answerLabel}>Your answer</Text>
          <Text style={styles.answerText}>{question.answer}</Text>
        </View>
      ))}
      {answeredExpanded && removedSettledCount > 0 && (
        <Text style={[styles.bidCard, styles.questionRemovedText]}>{removedQuestionsLine(removedSettledCount)}</Text>
      )}
    </View>
  )

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      enabled={Platform.OS === 'ios'}>
      {headerJSX}

      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 112 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>

        <UnreadMessages threads={threads} navigation={navigation} jobId={job.id} title={job.title}/>
        {needsAnswerJSX || <NextMoveBanner nextMove={nextMove} style={{ marginBottom: 12 }} />}

        {/* Offers received — inline on open jobs */}
        {/* One card per offer under a shared header, so offers from different
            providers can't run together. */}
        {job.status === 'open' && (loadingBids || bids.length > 0) && (
          <View style={styles.offersSection} onLayout={onOffersLayout}>
            <View style={styles.offersHeader}>
              <Text style={[styles.cardTitle, styles.offersTitle]}>Offers received</Text>
              {bids.length > 0 && (
                <View style={[styles.statusBadge, { backgroundColor: '#fef3c7' }]}>
                  <Text style={[styles.statusBadgeText, { color: '#92400e' }]}>
                    {bids.length} offer{bids.length > 1 ? 's' : ''}
                  </Text>
                </View>
              )}
            </View>
            {loadingBids ? (
              <View style={styles.offerCard}><Text style={[styles.loadingText, { paddingTop: 16 }]}>Loading offers…</Text></View>
            ) : (
              bids.map(bid => {
                const provName = bid.provider?.full_name || 'Provider'
                const initials = getInitials(provName)
                return (
                  <View key={bid.id} style={styles.offerCard}>
                    <TouchableOpacity
                      style={styles.offerCardHeader}
                      onPress={() => navigation.navigate('ProviderProfile', { providerId: bid.provider_id })}
                      accessibilityRole="button"
                      accessibilityLabel={`View ${provName}'s profile`}>
                      {bid.provider?.avatar_url ? (
                        <Image source={{ uri: bid.provider.avatar_url }} style={styles.bidAvatar} />
                      ) : (
                        <View style={styles.bidAvatarFallback}>
                          <Text style={styles.bidAvatarInitials}>{initials}</Text>
                        </View>
                      )}
                      <View style={styles.bidProviderInfo}>
                        <Text style={styles.bidProviderName} numberOfLines={1}>{provName}</Text>
                        <Text style={styles.bidProviderMeta} numberOfLines={1}>
                          {bid.stats?.ratingCount > 0
                            ? `★ ${bid.stats.ratingAvg.toFixed(1)} (${bid.stats.ratingCount})`
                            : 'New provider'}
                          {bid.stats?.jobsDone > 0 ? ` · ${bid.stats.jobsDone} done` : ''}
                        </Text>
                      </View>
                      <View style={styles.offerPrice}>
                        <Text style={styles.bidAmount}>{formatOfferAmount(bid.amount, bid.pricing_type)}</Text>
                        {!!bid.edited_at && <Text style={styles.bidProviderMeta}>Edited</Text>}
                      </View>
                    </TouchableOpacity>
                    <View style={styles.offerCardBody}>
                    {isSeparateQuote(bid.pricing_type) && <Text style={[styles.bidProviderMeta, styles.offerQuoteNote]}>{offerQuoteLine(bid)}</Text>}
                    {(() => {
                      // Non-blocking: Accept stays available.
                      const asked = isTaskOwner && unansweredQuestions.find(question => question.asker_id === bid.provider_id)
                      return asked ? (
                        <TouchableOpacity style={styles.offerQuestionTag} onPress={() => scrollToQuestion(asked.id, true)}
                          accessibilityRole="button" accessibilityLabel={`${provName} asked a question. Answer before accepting?`}>
                          <Icon name="chatbubble-ellipses-outline" size={13} color={colors.primary} />
                          <Text style={styles.offerQuestionTagText}>{provName} asked a question — answer before accepting?</Text>
                        </TouchableOpacity>
                      ) : null
                    })()}
                    {bid.line_items?.length > 0 && (
                      <View style={[styles.lineItemsBreakdown, styles.offerBreakdown]}>
                        {bid.line_items.map((li, i) => (
                          <View key={i} style={styles.breakdownRow}>
                            <Text style={styles.breakdownLabel}>{li.label || 'Work'}</Text>
                            <Text style={styles.breakdownAmount}>{nzMoney(li.amount)}</Text>
                          </View>
                        ))}
                      </View>
                    )}
                    {!!bid.message && (
                      <Text style={styles.bidMessage}>{bid.message}</Text>
                    )}
                    {!!(bid.available_from || bid.available_period) && (
                      <View style={styles.bidMetaRow}>
                        <Icon name="calendar-outline" size={13} color={colors.textMuted} />
                        <Text style={styles.bidMeta}>{bid.available_from?'Available from':'Time of day'}: {formatOfferAvailability(bid.available_from,bid.available_time,bid.available_period)}</Text>
                      </View>
                    )}
                    {!!bid.estimated_duration && (
                      <View style={styles.bidMetaRow}>
                        <Icon name="time-outline" size={13} color={colors.textMuted} />
                        <Text style={styles.bidMeta}>Est. duration: {bid.estimated_duration}</Text>
                      </View>
                    )}
                    {!!bid.materials && (
                      <View style={styles.bidMetaRow}>
                        <Icon name="construct-outline" size={13} color={colors.textMuted} />
                        <Text style={styles.bidMeta}>{OFFER_MATERIALS_LABELS[bid.materials] || bid.materials}</Text>
                      </View>
                    )}
                    {quoteChat(bid.provider_id, provName)}
                    <TouchableOpacity
                      style={styles.acceptBidBtn}
                      onPress={() => acceptBid(bid)}
                      disabled={!!acceptingBidId}
                      accessibilityState={{ disabled: !!acceptingBidId, busy: acceptingBidId === bid.id }}
                      accessibilityRole="button"
                      accessibilityLabel={`Accept offer from ${provName}`}>
                      <Text style={styles.acceptBidBtnText}>{acceptingBidId === bid.id ? 'Saving…' : 'Accept offer'}</Text>
                    </TouchableOpacity>
                    </View>
                  </View>
                )
              })
            )}
          </View>
        )}

        {/* Members recommended for this job (Referrals). Renders nothing until there are some. */}
        {isTaskOwner && job.status !== 'cancelled' && (
          <View onLayout={onRecommendedLayout}>
            <JobRecommendations job={job} ownerId={currentUserId} navigation={navigation} focused={focused}
              sectionStyle={[styles.card, styles.recommendedCard]} titleStyle={[styles.cardTitle, styles.recommendedTitle]} />
          </View>
        )}

        {job.status === 'open' && <View style={styles.card}>
          <ActionRow emoji="create-outline" iconBg={colors.primaryLight} label="Edit job" subtitle="Update your job" onPress={handleEdit} />
          <ActionRow emoji="share-social-outline" iconBg={colors.infoLight} label="Share job" subtitle="Send to someone who might help" onPress={handleShare} last />
        </View>}

        {job.status === 'open' && !loadingBids && bids.length === 0 && !listingPerformance && <Text style={styles.waitBody}>No offers yet. Offers from providers will appear here.</Text>}
        {/* Open job: the full card (with listing tips) until offers arrive, then
            one line of counts so views stay visible without the tips. */}
        {job.status === 'open' ? (
          <ListingPerformanceCard
            compact={bids.length === 0}
            oneLine={bids.length > 0}
            offerCount={bids.length}
            job={job}
            performance={listingPerformance}
            onEdit={handleEdit}
            onConnections={() => navigation.getParent()?.navigate('Home', {
              screen: 'Connections',
              params: { inviteJob: { id: job.id, title: job.title } },
            })}
          />
        ) : null}

        {answeredJSX}

        {job.status !== 'open' && <>
        <View style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <Text style={styles.cardTitle}>Job summary</Text>
            <View style={[styles.statusBadge, { backgroundColor: badge.bg }]}>
              <Text style={[styles.statusBadgeText, { color: badge.color }]}>{nextMove?.badge || badge.label}</Text>
            </View>
          </View>
          <SummaryRow icon="pricetag-outline" label="Category" value={job.category} />
          <SummaryRow icon="location-outline" label="Location"  value={job.location_name} />
          <SummaryRow icon="cash-outline" label="Budget"    value={budgetText} />
          <SummaryRow icon="calendar-outline" label="Posted"    value={timeAgo(job.created_at)} last />
          {/* Cancelled: say so, with the reason given (tester: the reason vanished afterwards). */}
          {job.status === 'cancelled' && <View style={styles.cancelBox}>
            <Text style={styles.cancelBoxTitle}>{isTaskOwner ? 'You cancelled this job' : 'This job was cancelled by the requester'}</Text>
            {!!job.cancellation_reason && <Text style={styles.cancelBoxText}>Reason: {job.cancellation_reason}</Text>}
            {!!job.cancellation_note && <Text style={styles.cancelBoxNote}>“{job.cancellation_note}”</Text>}
          </View>}
          {showCompletedActions&&isTaskOwner&&!!acceptedBid?.bidId&&<AgreedPriceCard bidId={acceptedBid.bidId} viewerRole="requester" onSaved={fetchAcceptedBid}/>}
          {showCompletedActions && isTaskOwner && <JobCompletion record={completion} />}
        {showCompletedActions && isTaskOwner && completion && !completion.error && acceptedBid?.bidId && (
          <JobPaymentHandoff bidId={acceptedBid.bidId} method={acceptedBid.paymentMethod} onMessages={handleChat}
            total={completion.final_total ?? (acceptedBid.pricingType === 'fixed' ? acceptedBid.bidAmount : null)}
            sortedAt={acceptedBid.paymentSortedAt} sortedBy={acceptedBid.paymentSortedBy}
            requesterId={job.requester_id} providerId={acceptedBid.providerId}
            providerName={acceptedBid.providerName} canUpdate={false} onChanged={fetchAcceptedBid}/>
        )}
        {showCompletedActions && isTaskOwner && !!receivedReview &&
          <ReceivedReview review={receivedReview} fromLabel={acceptedBid?.providerName || 'The provider'} forTitle={job.title}/>}
        {showCompletedActions && isTaskOwner && jobReviewStatus(providerReview === undefined ? undefined : !!providerReview, !!receivedReview)
            .filter(Boolean).map(label => <Text key={label} style={styles.waitBody}>{label}</Text>)}
        </View>

        </>}
        {showCompletedActions&&isTaskOwner&&<>
          {!!acceptedBid?.providerId&&<Button title="Ask again" onPress={()=>handleRepeat(true)}/>}
          <SaveWork owner={currentUserId} provider={acceptedBid?.providerId} navigation={navigation}
            reminder={reminder} history={completion&&!completion.error&&historySeed(reminder,completion?.final_total??(acceptedBid?.pricingType==='fixed'?acceptedBid.bidAmount:null),job.completed_at,completion?.note||job.description)}>
            {/* After the review: offer to add the provider to My Property Network. */}
            {showCompletedActions && isTaskOwner && !!providerReview && !!acceptedBid?.providerId && (
              <PropertyNetworkSuggestion
                providerId={acceptedBid.providerId}
                workKey={'job:' + job.id}
                providerName={acceptedBid.providerName}
                work={{ category: job.category, title: job.title }}
                onOpenNetwork={area => navigation.getParent()?.navigate('Home', { screen: 'PropertyNetwork', params: { area } })}
              />
            )}
          </SaveWork>
        </>}

        {/* Offered to — providers this job was privately offered to */}
        {invites.length > 0 && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Invited providers</Text>
            {invites.map((inv, idx) => {
              const nm = inv.provider?.full_name || 'Provider'
              return (
                <View key={inv.id} style={[styles.bidCard, idx < invites.length - 1 && styles.bidCardBorder]}>
                  <TouchableOpacity
                    style={styles.bidHeader}
                    onPress={() => navigation.navigate('ProviderProfile', { providerId: inv.provider_id })}
                    accessibilityRole="button"
                    accessibilityLabel={`${nm}, ${inviteStatusLabel(inv)}`}>
                    {inv.provider?.avatar_url ? (
                      <Image source={{ uri: inv.provider.avatar_url }} style={styles.bidAvatar} />
                    ) : (
                      <View style={styles.bidAvatarFallback}>
                        <Text style={styles.bidAvatarInitials}>{getInitials(nm)}</Text>
                      </View>
                    )}
                    <View style={styles.bidProviderInfo}>
                      <Text style={styles.bidProviderName}>{nm}</Text>
                      <Text style={[styles.inviteStatus, inv.hasOffered && styles.inviteStatusStrong]}>
                        {inviteStatusLabel(inv)}
                      </Text>
                    </View>
                    <Icon name="chevron-forward" size={18} color={colors.textMuted} />
                  </TouchableOpacity>
                  {job.status === 'open' && <TouchableOpacity accessibilityRole="button" onPress={async () => {
                    const { error } = ACTIVE_JOB_INVITATIONS.includes(inv.status)
                      ? await respondToJobInvitation(inv, 'withdraw')
                      : await sendJobInvitation(job.id, inv.provider_id, inv.revision)
                    if (error) Alert.alert('Could not update invitation', error.message)
                    else setInvites(await fetchInvitesForJob(job.id))
                  }}><Text style={{ color: colors.primary }}>{ACTIVE_JOB_INVITATIONS.includes(inv.status) ? 'Withdraw invitation' : 'Invite again'}</Text></TouchableOpacity>}
                </View>
              )
            })}
          </View>
        )}


        {job.status === 'open' && detailsJSX}
        <View style={styles.card}>
          {job.status === 'open' ? <TouchableOpacity style={styles.actionRow} accessibilityRole="button" accessibilityLabel="More actions" accessibilityState={{ expanded: moreExpanded }} onPress={() => setMoreExpanded(value => !value)}><Text style={[styles.actionLabel, styles.actionContent]}>More actions</Text><Icon name={moreExpanded ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textMuted} /></TouchableOpacity> : <Text style={styles.cardTitle}>Actions</Text>}
          {actionItems.filter(item => job.status !== 'open' || (moreExpanded && ['cancel', 'delete'].includes(item.key))).map((item, idx) => (
            <ActionRow
              key={item.key}
              emoji={item.emoji}
              iconBg={item.iconBg}
              label={item.label}
              subtitle={item.subtitle}
              onPress={item.onPress}
              last={idx === actionItems.length - 1}
            />
          ))}
        </View>

      </ScrollView>
      {!!toast && <View style={[styles.toast, { bottom: insets.bottom + 24 }]} accessibilityLiveRegion="polite" accessibilityRole="alert">
        <Icon name="checkmark-circle" size={18} color={colors.white} />
        <Text style={styles.toastText}>{toast}</Text>
      </View>}
      {cancelModalJSX}
      <ReviewModal
        visible={reviewVisible}
        title={providerReview ? 'Edit provider review' : 'Review provider'}
        subtitle={acceptedBid ? `How was working with ${acceptedBid.providerName}?` : 'How was this provider?'}
        forTitle={job?.title}
        initialRating={providerReview?.rating || 0}
        initialComment={providerReview?.comment || ''}
        saving={savingReview}
        onClose={() => setReviewVisible(false)}
        onSubmit={handleSubmitReview}
        onSkip={providerReview ? undefined : handleSkipReview}
      />
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },

  // ─── Header ────────────────────────────────────────────────────
  header: {
    backgroundColor: colors.background,
    paddingHorizontal: 20,
    paddingBottom: 14,
  },
  backBtn: {
    marginBottom: 12,
    minHeight: 36,
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  backBtnText: { color: colors.primary, fontSize: 15, fontWeight: '600' },
  backBtnRow:  { flexDirection: 'row', alignItems: 'center' },
  kicker: { fontSize: 13, fontWeight: '700', color: colors.accent, marginBottom: 8 },
  headerTitle: { fontSize: 34, lineHeight: 38, fontWeight: '700', color: colors.textPrimary, flexShrink: 1, minWidth: 0 },
  headerSubtitle: { fontSize: 15, lineHeight: 22, color: colors.textSecondary, marginTop: 8 },

  // ─── Scroll ────────────────────────────────────────────────────
  scroll: { flex: 1 },
  scrollContent: { padding: 20, paddingBottom: 48 },

  // ─── Cards ─────────────────────────────────────────────────────
  card: {
    backgroundColor: colors.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
    marginBottom: 16,
    paddingTop: 16,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  recommendedCard: { paddingHorizontal: 12, paddingBottom: 12 },
  recommendedTitle: { paddingHorizontal: 4 },
  cardTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  accessBody: {
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 21,
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  waitBody: {
    fontSize: 14,
    color: colors.textSecondary,
    lineHeight: 21,
    paddingHorizontal: 16,
    paddingBottom: 16,
  },

  // ─── Status badge ───────────────────────────────────────────────
  statusBadge: { borderRadius: 20, paddingHorizontal: 10, paddingVertical: 4 },
  cancelBox: { backgroundColor: '#fef2f2', borderRadius: 8, padding: 12, marginTop: 10, borderWidth: 1, borderColor: '#fecaca' },
  cancelBoxTitle: { fontSize: 14, fontWeight: '700', color: '#991b1b', marginBottom: 4 },
  cancelBoxText: { fontSize: 14, color: '#7f1d1d', lineHeight: 20, marginTop: 2 },
  cancelBoxNote: { fontSize: 14, color: '#7f1d1d', lineHeight: 20, marginTop: 4, fontStyle: 'italic' },
  statusBadgeText: { fontSize: 13, fontWeight: '700' },

  // ─── Summary rows ───────────────────────────────────────────────
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    minHeight: 44,
    gap: 12,
  },
  summaryRowBorder: { borderBottomWidth: 1, borderBottomColor: '#f2f2f2' },
  summaryIcon:  { fontSize: 16, width: 22, textAlign: 'center' },
  summaryLabel: { fontSize: 14, fontWeight: '600', color: colors.textMuted, width: 72, flexShrink: 0 },
  summaryValue: { fontSize: 14, color: colors.textPrimary, fontWeight: '500', flex: 1, textAlign: 'right' },

  // ─── Action rows ────────────────────────────────────────────────
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    minHeight: 64,
    gap: 14,
  },
  actionRowBorder: { borderBottomWidth: 1, borderBottomColor: '#f2f2f2' },
  actionIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  actionEmoji:    { fontSize: 18 },
  actionContent:  { flex: 1 },
  actionLabel:    { fontSize: 15, fontWeight: '700', color: colors.textPrimary, marginBottom: 2 },
  actionSubtitle: { fontSize: 13, color: colors.textMuted, lineHeight: 18 },
  actionChevron:  { fontSize: 22, color: colors.textMuted, fontWeight: '300' },

  // ─── Accepted layout ────────────────────────────────────────────
  acceptedHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingHorizontal: 16,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#f2f2f2',
    gap: 12,
  },
  acceptedJobTitle: { flex: 1, fontSize: 18, fontWeight: '700', color: colors.textPrimary },
  greenBadge: {
    backgroundColor: colors.primaryLight,
    borderRadius: 20,
    paddingHorizontal: 10,
    paddingVertical: 4,
    flexShrink: 0,
  },
  greenBadgeText: { fontSize: 13, fontWeight: '700', color: colors.primary },

  // ─── Provider card ──────────────────────────────────────────────
  providerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#f2f2f2',
    gap: 14,
  },
  providerAvatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 2,
    borderColor: colors.primary,
  },
  providerAvatarFallback: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.primaryLight,
    borderWidth: 2,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  providerAvatarInitials: { fontSize: 18, fontWeight: '700', color: colors.primary },
  providerInfo: { flex: 1 },
  providerName: { fontSize: 16, fontWeight: '700', color: colors.textPrimary, marginBottom: 3 },
  providerMeta: { fontSize: 13, color: colors.textMuted },
  loadingText:  { fontSize: 14, color: colors.textMuted, paddingHorizontal: 16, paddingBottom: 16 },

  // ─── Info box ───────────────────────────────────────────────────
  infoBox: {
    marginHorizontal: 16,
    marginTop: 4,
    marginBottom: 16,
    backgroundColor: colors.primaryLight,
    borderRadius: 10,
    padding: 14,
  },
  infoBoxText: { fontSize: 14, color: colors.primary, lineHeight: 20 },

  // ─── Chat banner ────────────────────────────────────────────────
  chatBanner: {
    backgroundColor: colors.primary,
    borderRadius: 12,
    marginBottom: 16,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 18,
    paddingHorizontal: 18,
    minHeight: 72,
  },
  chatBannerIcon:     { fontSize: 26, marginRight: 14 },
  chatBannerContent:  { flex: 1 },
  chatBannerTitle:    { fontSize: 16, fontWeight: '700', color: colors.white, marginBottom: 2 },
  chatBannerSubtitle: { fontSize: 13, color: 'rgba(255,255,255,0.8)' },
  chatBannerArrow:    { fontSize: 30, color: 'rgba(255,255,255,0.7)', fontWeight: '300', marginLeft: 8 },

  // ─── Action buttons (accepted layout) ───────────────────────────
  actionBtns: { paddingHorizontal: 16, paddingBottom: 16, gap: 10 },

  // ─── Bids list ──────────────────────────────────────────────────
  bidCard: { paddingHorizontal: 16, paddingVertical: 14 },
  bidCardBorder: { borderBottomWidth: 1, borderBottomColor: '#f2f2f2' },
  bidHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 },
  // Offers received: a header, then one bordered card per offer with the
  // provider and price in a muted top band, so each offer reads as its own.
  offersSection: { marginBottom: 4 },
  offersHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, paddingHorizontal: 4 },
  offersTitle: { paddingHorizontal: 0 },
  offerCard: { backgroundColor: colors.white, borderRadius: 12, borderWidth: 1, borderColor: colors.border, overflow: 'hidden', marginBottom: 12 },
  offerCardHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: colors.surfaceMuted, borderBottomWidth: 1, borderBottomColor: colors.border },
  offerPrice: { alignItems: 'flex-end', flexShrink: 0, maxWidth: '45%' },
  offerCardBody: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 14 },
  offerQuoteNote: { marginBottom: 8 },
  // The header band already draws a line above, so the breakdown keeps only its lower one.
  offerBreakdown: { marginTop: 0, paddingTop: 0, borderTopWidth: 0 },
  bidAvatar: { width: 44, height: 44, borderRadius: 22, borderWidth: 1.5, borderColor: colors.primary },
  bidAvatarFallback: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primaryLight,
    borderWidth: 1.5,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bidAvatarInitials: { fontSize: 15, fontWeight: '700', color: colors.primary },
  bidProviderInfo: { flex: 1 },
  // Inline answers ("Needs your answer")
  questionCountBadge: { backgroundColor: colors.warningLight },
  questionCountText: { color: colors.warning },
  questionRemovedText: { fontSize: typography.sizeSm, color: colors.textMuted, fontStyle: 'italic' },
  questionHighlight: { backgroundColor: colors.warningLight },
  followUpContext: { fontSize: 13, color: colors.textMuted, fontStyle: 'italic', marginBottom: 4 },
  questionText: { fontSize: 15, color: colors.textPrimary, lineHeight: 21, marginBottom: 10 },
  answerInput: {
    minHeight: 76, borderWidth: 1, borderColor: colors.border, borderRadius: 10, backgroundColor: colors.white,
    paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, color: colors.textPrimary,
  },
  answerHelp: { fontSize: 12, color: colors.textMuted, lineHeight: 17, marginTop: 6, marginBottom: 10 },
  answerLabel: { fontSize: 12, fontWeight: '700', color: colors.textSecondary, marginBottom: 2 },
  answerText: { fontSize: 14, color: colors.textPrimary, lineHeight: 20 },
  offerQuestionTag: {
    flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginBottom: 8,
    backgroundColor: colors.primaryLight, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6,
  },
  offerQuestionTagText: { flexShrink: 1, fontSize: 12, fontWeight: '600', color: colors.primary },
  toast: {
    position: 'absolute', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: colors.textPrimary, borderRadius: 20, paddingHorizontal: 16, paddingVertical: 10,
  },
  toastText: { color: colors.white, fontSize: 14, fontWeight: '700' },
  bidProviderName: { fontSize: 15, fontWeight: '700', color: colors.textPrimary, marginBottom: 2 },
  bidProviderMeta: { fontSize: 12, color: colors.textMuted, marginBottom: 2 },
  inviteStatus:       { fontSize: 13, color: colors.textSecondary },
  inviteStatusStrong: { color: colors.primary, fontWeight: '700' },
  bidAmount: { fontSize: 17, fontWeight: 'bold', color: colors.primary },
  bidMessage: { fontSize: 14, color: colors.textSecondary, lineHeight: 20, marginBottom: 8, fontStyle: 'italic' },
  bidMeta:    { fontSize: 13, color: colors.textMuted },
  bidMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 4 },
  lineItemsBreakdown: { marginVertical: 6, paddingVertical: 6, borderTopWidth: 1, borderBottomWidth: 1, borderColor: '#e8e8e8', marginBottom: 8 },
  breakdownRow:    { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 3 },
  breakdownLabel:  { flex: 1, marginRight: 12, fontSize: 13, color: colors.textSecondary },
  breakdownAmount: { flexShrink: 0, fontSize: 13, color: colors.textPrimary, fontWeight: '600' },
  acceptBidBtn: {
    backgroundColor: colors.primary,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    minHeight: 44,
    justifyContent: 'center',
  },
  acceptBidBtnText: { color: colors.white, fontSize: 14, fontWeight: '700' },
})
