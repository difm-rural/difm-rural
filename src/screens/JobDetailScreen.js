import PausedJob from '../components/PausedJob'
import AgreedPriceCard from '../components/AgreedPriceCard'
import { UnreadMessages, useUnreadThreads } from '../components/UnreadMessages'
import {JobArrangementSummary,JobStatusNotice} from '../components/JobArrangementSummary'
import {JobPrivateGallery} from '../components/JobPrimaryImage'
import {jobGpsLine,jobLocationNote,jobMapTarget} from '../../shared/jobMapTarget'
import {acceptanceDetails,pricingGuidance,formatOfferAvailability,fixedJobAmount,setOfferAmount,addOfferLine,OFFER_PERIODS,OFFER_CHAT_HINT} from '../../shared/offers'
import {formatDate as nzDate,formatMoney as nzMoney} from '../../shared/formatting.js'
import {toLocalIsoDate} from '../../shared/dates'
import {useOfferDraft} from '../../shared/useOfferDraft'
import {newJobId} from '../lib/draftId'
import { NOT_INTERESTED, PASSED_CHOICE, canPassOnJob, hasPassed } from '../../shared/notInterested'
import { withdrawalSummary, NOT_SELECTED, isNotSelectedView } from '../../shared/notSelected'
import {ANSWER_PLACEHOLDER, FOLLOW_UP_FIELD_LABEL, FOLLOW_UP_LABEL, FOLLOW_UP_PREFIX, NEW_ANSWER_LABEL, canAddFollowUp, canAskNewQuestion, followUpContext, questionThreads, QUESTION_MAX_LENGTH, REMOVED_QUESTION_TEXT, newAnswerQuestionIds, REMOVE_QUESTION_CONFIRM, isEditedQuestion, isRemovedQuestion, liveQuestions, questionAuthorActions, questionAuthorName, questionByline, questionTextError} from '../../shared/jobQuestions'
import {offerDefaultDay, requestedLabel} from '../../shared/requestedDate'
import { localDate } from '../lib/quickPickDates'
import { useIsFocused } from '@react-navigation/native'
import { respondToJobInvitation } from '../lib/invites'
import { fetchMyReferral, updateReferralStatus } from '../lib/referrals'
import { firstName, OPEN_TO_RECOMMENDATIONS_PROMPT } from '../../shared/referrals'
import RecommendSheet from '../components/referrals/RecommendSheet'
import JobRecommendations from '../components/referrals/JobRecommendations'
import { ACTIVE_JOB_INVITATIONS } from '../../shared/jobInvitations'
import React, { useEffect, useRef, useState } from 'react'
import { nzCalendarDay, nzToday } from '../../shared/postingDates'
import { Alert, AppState, Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import DateChips from '../components/DateChips'
import NativeDateTimePicker, { openDateTimePicker } from '../components/NativeDateTimePicker'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { supabase } from '../lib/supabase'
import { loadOwnProfile } from '../lib/ownProfile'
import { jobStatusLabel } from '../lib/lifecycle'
import { jobNextMove } from '../lib/nextMove'
import { markJobComplete, acceptBid } from '../lib/jobActions'
import { initialOfferLines, updateOfferPricingDescription, editOfferPriceDescription, OFFER_PRICING_TYPES, OFFER_MATERIALS_OPTIONS, QUOTE_SENT_VIA_OPTIONS, SEPARATE_QUOTE, SEPARATE_QUOTE_HELP, SEPARATE_QUOTE_MESSAGE_PLACEHOLDER, isSeparateQuote, offerQuoteLine, separateQuoteInput, OFFER_MATERIALS_LABELS, formatOfferAmount, offerStatusLabel } from '../lib/offers'
import { jobReviewStatus, reviewVisibility } from '../../shared/jobReviewStatus'
import ReceivedReview from '../components/ReceivedReview'
import Icon from '../components/Icon'
import SideHeader from '../components/SideHeader'
import EmptyState from '../components/EmptyState'
import Button from '../components/Button'
import { colors, spacing, radius, touchTarget, typography } from '../theme/tokens'
import PressableCard from '../components/PressableCard'
import ReviewModal from '../components/ReviewModal'
import { trackEvent } from '../lib/analytics'
import { confirmContactDetails } from '../lib/contactWarning'
import { addToWatchlist, removeFromWatchlist } from '../lib/watchlist'
import { loadReview, saveReview, skipReviewPrompt } from '../lib/reviews'
import { fetchProviderStats } from '../lib/providerStats'
import LocationMap from '../components/LocationMap'
import { jobDisplayLocation } from '../../shared/displayLocation'
import { coarseSuburb, stripPlusCode } from '../lib/location'
import { canProvide } from '../lib/roles'
import { useUser } from '../context/UserContext'
import { recordJobProviderView } from '../lib/listingPerformance'
import WorkScheduleCard from '../components/WorkScheduleCard'
import NextMoveBanner from '../components/NextMoveBanner'
import ArrivalWindowModal from '../components/ArrivalWindowModal'
import {JobCompletion, useJobCompletion} from '../components/JobCompletion'
import JobPaymentHandoff from '../components/JobPaymentHandoff'
import { paymentAcknowledgementAvailable } from '../../shared/paymentAcknowledgement'
import MarkCompleteSheet from '../components/MarkCompleteSheet'
import CancelModal from '../components/CancelModal'
import ConfirmJobSheet from '../components/ConfirmJobSheet'
import {
  formatArrivalWindow,
  addWorkToPhoneCalendar,
  fetchWorkSchedule,
  saveArrivalWindow,
  arrivalErrorMessage,
  sendRunningLate,
} from '../lib/workSchedule'
import { BID_COLUMNS, JOB_PUBLIC_COLUMNS, LIST_LIMIT } from '../../shared/selectColumns'
import { providerQuestionStates } from '../../shared/providerQuestions'
import { requestBadgeRefresh } from '../lib/badgeEvents'

const MATERIALS_LABELS = {
  none:      'No materials needed',
  requester: 'Requester supplies materials',
  provider:  'Provider to supply materials',
}
const ACCESS_LABELS = {
  park_and_walk:  'Park and walk in',
  '4wd_required': '4WD required',
  dogs_on_property: 'Dogs on property',
  livestock_nearby: 'Livestock nearby',
  electric_fences: 'Electric fences',
  contact_before_arrival: 'Contact before arrival',
}

function jobBudget(job) {
  return job.price_type === 'fixed' ? `${nzMoney(job.price)}`
    : job.price_type === 'unpaid' ? 'Free / in-kind'
    : 'Open to offers'
}

function jobLocation(job) {
  return stripPlusCode(job.location_name) || job.location_area || "Location shared once you're accepted"
}

// When the requester asked for the job — every schedule type:
// "Sat 15 Nov" | "15–18 Nov" | "Flexible" | "As soon as possible" (+ " (passed)").
function jobRequested(job) {
  return requestedLabel(job, toLocalIsoDate(new Date()))
}

export default function JobDetailScreen({ route, navigation }) {
  const threads = useUnreadThreads()
  const insets = useSafeAreaInsets()
  const { job: initialJob } = route.params
  // When the owner drilled in here from Manage job (to review offers / Q&A),
  // hide the "Manage job" shortcut so Back returns straight to Manage rather
  // than stacking another management screen.
  const fromManage = route.params?.fromManage === true
  const { refreshProfile } = useUser()
  const [job, setJob] = useState(initialJob)
  const [bids, setBids] = useState([])
  const [loading, setLoading] = useState(false)
  // Set once the first load has worked out who you are on this job, so an
  // accepted/completed job never flashes the general job layout first.
  const [roleKnown, setRoleKnown] = useState(false)
  const [currentUser, setCurrentUser] = useState(null)
  const completion = useJobCompletion(job, currentUser?.id)
  const [profile, setProfile] = useState(null)
  const submittingBidRef = useRef(false)
  const questionGuard = useRef(false)
  const [offerFeedback, setOfferFeedback] = useState('')
  const [alreadyBid, setAlreadyBid] = useState(false)
  const [myBid, setMyBid] = useState(null)
  const [requesterProfile, setRequesterProfile] = useState(null)
  const focused = useIsFocused()
  const [verifiedJobId, setVerifiedJobId] = useState(null)
  const [withdrawal, setWithdrawal] = useState(null)
  const [jobUnavailable, setJobUnavailable] = useState(false)
  const [myInvite, setMyInvite] = useState(null)
  // Referrals: "Know someone?" (anyone but the owner) and the recommended person's banner.
  const [myReferral, setMyReferral] = useState(null)
  const [recommendVisible, setRecommendVisible] = useState(false)
  const [referralFeedback, setReferralFeedback] = useState('')
  const [isWatched, setIsWatched] = useState(false)
  const [requesterReview, setRequesterReview] = useState(undefined)
  const [reviewVisible, setReviewVisible] = useState(false)
  const [savingReview, setSavingReview] = useState(false)
  const [receivedReview, setReceivedReview] = useState(undefined)
  const savingReviewRef = useRef(false)
  const savingArrivalRef = useRef(false)
  const completingRef = useRef(false)
  const acceptingOfferRef = useRef(false)
  const [acceptingBidId, setAcceptingBidId] = useState(null)

  // Requester-side: review the provider after provider-led completion.
  const [providerReview, setProviderReview] = useState(undefined)
  const [providerReviewVisible, setProviderReviewVisible] = useState(false)
  const [savingProviderReview, setSavingProviderReview] = useState(false)
  const [workSchedule, setWorkSchedule] = useState(null)
  const justConfirmed = useRef(null)
  const [arrivalModalVisible, setArrivalModalVisible] = useState(false)
  const [confirmJobVisible, setConfirmJobVisible] = useState(false)
  const [completeVisible, setCompleteVisible] = useState(false)
  const [completing, setCompleting] = useState(false)
  const [completeError, setCompleteError] = useState('')
  const [savingArrival, setSavingArrival] = useState(false)

  // Bid form state (Features 3 & 4)
  const [editingBid,        setEditingBid]        = useState(false)
  const [lineItems,         setLineItems]         = useState(initialOfferLines)
  const [bidMessage,        setBidMessage]        = useState('')
  const [availableFrom,     setAvailableFrom]     = useState(null)
  const [showDatePicker,    setShowDatePicker]    = useState(false)
  const [availableTime, setAvailableTime] = useState('')
  const [availablePeriod, setAvailablePeriod] = useState('')

  const amountInput = useRef(null)
  const defaultedJobId = useRef(null)
  // The requested day the new-offer date was prefilled with, so the label can say it is a default.
  const offerDateDefault = useRef(null)

  const [estimatedDuration, setEstimatedDuration] = useState('')
  const [bidPricingType,    setBidPricingType]    = useState('fixed')
  const [bidMaterials,      setBidMaterials]      = useState('included')
  // "Quote provided separately": optional total + how it was sent.
  const [quoteTotal,        setQuoteTotal]        = useState('')
  const [quoteSentVia,      setQuoteSentVia]      = useState(null)

  function availabilityPickerOptions() {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    return { value: availableFrom || today, minimumDate: today, onSelect: setAvailableFrom }
  }

  function openAvailabilityDatePicker() {
    openDateTimePicker({ ...availabilityPickerOptions(), onShow: () => setShowDatePicker(true) })
  }

  // Q&A state (Feature 2)
  const [questions,    setQuestions]    = useState([])
  const [askText,      setAskText]      = useState('')
  // Follow-up under your own question: which thread's box is open, and its text.
  const [followUpParentId, setFollowUpParentId] = useState(null)
  const [followUpText, setFollowUpText] = useState('')
  // "No change needed" after an answer to your question (job_answer_checks).
  const [answerCheckedAt, setAnswerCheckedAt] = useState(null)
  // Your questions answered since you last looked (unread question_answered notices).
  const [newAnswerIds, setNewAnswerIds] = useState(() => new Set())
  // Your private choice on this job: 'no_change', or 'not_offering' ("Not interested").
  const [answerChoice, setAnswerChoice] = useState(null)
  const [savingAnswerCheck, setSavingAnswerCheck] = useState(false)
  const [highlightQuestionId, setHighlightQuestionId] = useState(null)
  const [showAskInput, setShowAskInput] = useState(false)
  const [answeringId,  setAnsweringId]  = useState(null)
  const [answerText,   setAnswerText]   = useState('')
  const [submittingQ,  setSubmittingQ]  = useState(false)
  // Editing your own question inline (edit_job_question / remove_job_question).
  const [editingQuestionId, setEditingQuestionId] = useState(null)
  const [editQuestionText,  setEditQuestionText]  = useState('')

  const [detailsExpanded, setDetailsExpanded] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [withdrawVisible, setWithdrawVisible] = useState(false)
  const openJobScrollRef = useRef(null)
  const questionFocusPending = useRef(false)
  const bidMessageRef = useRef(null)

  // Even if a load fails, stop showing "Loading job…" (the screen then falls back to what it has).
  useEffect(() => { if (focused) Promise.resolve(fetchData()).catch(() => {}).finally(() => setRoleKnown(true)) }, [initialJob.id, focused])

  useEffect(() => {
    if (job.status !== 'completed' || !currentUser?.id || myBid?.status !== 'accepted') return
    fetchRequesterReview()
    fetchReceivedReview(job.requester_id, 'requester')
  }, [job.status, currentUser?.id, myBid?.id, myBid?.status])

  useEffect(() => {
    const isOwner = currentUser?.id === job.requester_id
    if (!isOwner || job.status !== 'completed' || !currentUser?.id) return
    fetchProviderReview()
    const providerId = bids.find(bid => bid.status === 'accepted')?.provider_id
    if (providerId) fetchReceivedReview(providerId, 'provider')
  }, [job.status, currentUser?.id, bids])

  async function fetchData() {
    const { data: { user } } = await supabase.auth.getUser()
    setCurrentUser(user)

    // Read through jobs_public so the exact address stays masked for viewers who
    // aren't the owner or the accepted provider (can_see_job_location decides).
    const [{ data: latestJob, error: jobError }, { data: receipt, error: receiptError }] = await Promise.all([
      supabase.from('jobs_public').select(JOB_PUBLIC_COLUMNS).eq('id', initialJob.id).maybeSingle(),
      supabase.from('job_withdrawals').select('reason').eq('provider_id', user.id).eq('job_id', initialJob.id).maybeSingle(),
    ])
    if (jobError || receiptError) { setJobUnavailable(true); return }
    if (receipt && !latestJob) setWithdrawal({ id: initialJob.id, reason: receipt.reason, status: null })
    if (!latestJob) { setJobUnavailable(true); setMyInvite(null); return }
    setJobUnavailable(false)
    if (receipt) {
      const { data: newerOffer, error } = await supabase.from('bids').select('id').eq('job_id', latestJob.id).eq('provider_id', user.id).maybeSingle()
      if (error) { setJobUnavailable(true); return }
      if (!newerOffer) {
        setMyBid(null)
        setJob(latestJob)
        setWithdrawal({ id: latestJob.id, reason: receipt.reason, status: latestJob.status })
        return
      }
    }
    setWithdrawal(null)
    const currentJob = latestJob
    setJob(currentJob)
    setVerifiedJobId(currentJob.id)

    trackEvent('job_viewed', { job_id: currentJob.id, category: currentJob.category })
    recordJobProviderView(currentJob.id)

    // Independent reads in one parallel round (they used to run one after another).
    const [{ data: profileData }, schedule, { data: bidsData }, { data: reqProfile }] = await Promise.all([
      loadOwnProfile(supabase, user.id),
      fetchWorkSchedule({ jobId: currentJob.id }),
      supabase
        .from('bids')
        .select(BID_COLUMNS)
        .eq('job_id', currentJob.id)
        .order('created_at', { ascending: false }).limit(LIST_LIMIT),
      supabase.from('profiles_public').select('id, full_name, avatar_url').eq('id', currentJob.requester_id).single(),
    ])
    setProfile(profileData)
    setRequesterProfile(reqProfile)
    const confirmed = justConfirmed.current
    setWorkSchedule(schedule || (confirmed?.jobId === currentJob.id ? confirmed.arrival : null))
    if (schedule && confirmed?.jobId === currentJob.id) justConfirmed.current = null

    if (bidsData && bidsData.length > 0) {
      const providerIds = [...new Set(bidsData.map(b => b.provider_id))]
      const [{ data: providerProfiles }, stats] = await Promise.all([
        supabase.from('profiles_public').select('id, full_name, avatar_url').in('id', providerIds),
        fetchProviderStats(providerIds),
      ])
      setBids(bidsData.map(bid => ({
        ...bid,
        profiles: providerProfiles?.find(p => p.id === bid.provider_id),
        stats: stats[bid.provider_id] || { ratingAvg: 0, ratingCount: 0, jobsDone: 0 },
      })))
    } else {
      setBids([])
    }

    const existingBid = bidsData?.find(b => b.provider_id === user.id)
    if (existingBid) {
      setAlreadyBid(true)
      setMyBid(existingBid)
      setLineItems(initialOfferLines(existingBid))
      setBidMessage(existingBid.message || '')
      setEstimatedDuration(existingBid.estimated_duration || '')
      setBidPricingType(existingBid.pricing_type || 'fixed')
      setBidMaterials(existingBid.materials || 'included')
      setQuoteTotal(isSeparateQuote(existingBid.pricing_type) && existingBid.amount != null ? String(existingBid.amount) : '')
      setQuoteSentVia(existingBid.quote_sent_via || null)
      setAvailableFrom(localDate(existingBid.available_from))
      setAvailablePeriod(existingBid.available_period || '')
      setAvailableTime(existingBid.available_time?.slice(0,5) || '')
    } else {
      setAlreadyBid(false)
      setMyBid(null)
      // New offer: start "Available from" on the requested (first) date when it
      // is today or later. Once only, so clearing or changing it sticks.
      if (defaultedJobId.current !== currentJob.id) {
        defaultedJobId.current = currentJob.id
        setLineItems(initialOfferLines(undefined, fixedJobAmount(currentJob.price_type,currentJob.price)))
        const requestedDay = offerDefaultDay(currentJob, toLocalIsoDate(new Date()))
        offerDateDefault.current = requestedDay || null
        if (requestedDay) setAvailableFrom(current => current || localDate(requestedDay))
      }
    }

    setRoleKnown(true)

    // Invited-provider context: show the "you were invited" banner, and mark the
    // invite seen so the requester can tell it's been opened.
    if (currentJob.status === 'open' && currentJob.requester_id !== user.id) {
      const { data: inv } = await supabase
        .from('job_invites')
        .select('id, status, revision')
        .in('status', ACTIVE_JOB_INVITATIONS)
        .eq('job_id', currentJob.id)
        .eq('provider_id', user.id)
        .maybeSingle()
      setMyInvite(inv || null)
      if (inv && inv.status === 'pending') {
        respondToJobInvitation(inv, 'view').then(() => {})
      }
    } else {
      setMyInvite(null)
    }

    // Recommended for this job: show the banner, and mark it viewed.
    if (currentJob.status === 'open' && currentJob.requester_id !== user.id) {
      const referral = await fetchMyReferral(currentJob.id, user.id).catch(() => null)
      setMyReferral(referral)
      if (referral?.status === 'suggested') updateReferralStatus(referral.id, 'viewed').then(() => {}, () => {})
    } else {
      setMyReferral(null)
    }

    const { data: watchData } = await supabase
      .from('watchlist').select('id').eq('user_id', user.id).eq('job_id', currentJob.id).maybeSingle()
    setIsWatched(!!watchData)

    // Best-effort: none yet if the table isn't there.
    if (currentJob.requester_id !== user.id) {
      try {
        const { data: check } = await supabase.from('job_answer_checks').select('checked_at, choice')
          .eq('provider_id', user.id).eq('job_id', currentJob.id).maybeSingle()
        setAnswerCheckedAt(check?.checked_at || null)
        setAnswerChoice(check?.choice || null)
      } catch { /* ignore */ }
      // Answers to your questions you haven't seen: badge them for this visit,
      // then mark their notices read (the visit is the "seen").
      try {
        const { data: notices } = await supabase.from('notifications').select('id, metadata')
          .eq('user_id', user.id).eq('read', false).eq('type', 'question_answered').eq('metadata->>job_id', currentJob.id)
        if (notices?.length) {
          const ids = newAnswerQuestionIds(notices)
          setNewAnswerIds(prev => new Set([...prev, ...ids]))
          await supabase.from('notifications').update({ read: true }).in('id', notices.map(n => n.id)).eq('user_id', user.id)
          requestBadgeRefresh()
        }
      } catch { /* best effort */ }
    }

    // Q&A fetch (Feature 2)
    try {
      const { data: qs } = await supabase
        .from('job_questions_public').select('*').eq('job_id', currentJob.id).order('created_at', { ascending: true })
      if (qs?.length > 0) {
        const askerIds = [...new Set(qs.map(q => q.asker_id).filter(Boolean))]
        const { data: askerProfiles } = await supabase.from('profiles_public').select('id, full_name').in('id', askerIds)
        setQuestions(qs.map(q => ({
          ...q,
          askerName: askerProfiles?.find(p => p.id === q.asker_id)?.full_name || null,
        })))
      } else {
        setQuestions(qs || [])
      }
    } catch { /* table may not exist yet */ }
  }

  async function fetchRequesterReview() {
    try {
      const review = await loadReview({ jobId: job.id, reviewerId: currentUser.id, reviewerRole: 'provider' })
      setRequesterReview(review)
    } catch { }
  }

  // The requester's review of me (the provider), shown on the completed job.
  async function fetchReceivedReview(participantId, role) {
    try {
      const { data, error } = await supabase
        .from('reviews')
        .select('rating, comment')
        .eq('job_id', job.id)
        .eq('reviewee_id', currentUser.id)
        .eq('reviewer_id', participantId)
        .eq('reviewer_role', role)
        .maybeSingle()
      setReceivedReview(error ? undefined : data || null)
    } catch { }
  }

  async function fetchProviderReview() {
    try {
      const review = await loadReview({ jobId: job.id, reviewerId: currentUser.id, reviewerRole: 'requester' })
      setProviderReview(review)
    } catch { }
  }

  // "Skip this review": the dismissal Home's "Not reviewing" used, then back.
  async function skipReview(viewerRole, close) {
    try {
      await skipReviewPrompt({ kind: 'job', id: job.id, viewerRole })
      close()
      navigation.goBack()
    } catch { Alert.alert('Could not skip', 'Check your connection and try again.') }
  }

  async function handleSubmitProviderReview({ rating, comment }) {
    const accepted = bids.find(b => b.status === 'accepted')
    if (!currentUser?.id || !accepted?.provider_id) return
    if (savingReviewRef.current) return
    savingReviewRef.current = true
    setSavingProviderReview(true)
    try {
      const review = await saveReview({
        jobId: job.id, reviewerId: currentUser.id, revieweeId: accepted.provider_id,
        reviewerRole: 'requester', revieweeRole: 'provider', rating, comment,
      })
      setProviderReview(review)
      setProviderReviewVisible(false)
      fetchReceivedReview(accepted.provider_id, 'provider')
      Alert.alert('Review saved', 'Thanks for your feedback.')
    } catch (error) {
      Alert.alert('Could not save review', error.message)
    } finally {
      savingReviewRef.current = false
      setSavingProviderReview(false)
    }
  }

  async function handleWatchToggle() {
    if (!currentUser) return
    if (isWatched) {
      setIsWatched(false)
      await removeFromWatchlist(currentUser.id, job.id)
      Alert.alert('Removed from saved jobs')
    } else {
      setIsWatched(true)
      await addToWatchlist(currentUser.id, job.id)
      Alert.alert('Job saved')
    }
  }

  function getBidTotal() {
    return lineItems.reduce((sum, li) => sum + (parseFloat(li.amount) || 0), 0)
  }

  function updateLineItem(index, field, value) {
    setLineItems(prev => prev.map((li, i) => {
      if (i !== index) return li
      return field === 'label' ? editOfferPriceDescription(li, value) : setOfferAmount(li, value)
    }))
  }

  function changeBidPricingType(pricingType) {
    setBidPricingType(pricingType)
    setLineItems(prev => updateOfferPricingDescription(prev, pricingType, suggested))
  }

  function removeLineItem(index) {
    setLineItems(prev => prev.filter((_, i) => i !== index))
  }

  function addLineItem() {
    setLineItems(addOfferLine)
  }

  function buildLineItemsPayload() {
    return lineItems
      .filter(li => li.amount || (!li.automaticLabel && li.label))
      .map(li => ({ label: li.label, amount: parseFloat(li.amount) || 0 }))
  }

  function handleEnableProviding() {
    Alert.alert(
      'Enable providing?',
      'This lets you make offers on jobs and advertise what you offer. You can still request help as usual.',
      [
        { text: 'Not now', style: 'cancel' },
        {
          text: 'Enable',
          onPress: async () => {
            const { error } = await supabase
              .from('profiles')
              .update({ primary_role: 'both', role: 'provider' })
              .eq('id', currentUser.id)
            if (error) { Alert.alert('Could not enable', error.message); return }
            await refreshProfile()   // update the tabs
            await fetchData()        // refresh this screen's profile → reveals the offer form
          },
        },
      ]
    )
  }

  // The price part of the offer: price lines, or (separate quote) an optional
  // total + how it was sent. Null (after an alert) when something is missing.
  function offerPricePayload() {
    if (isSeparateQuote(bidPricingType)) {
      const quote = separateQuoteInput(quoteTotal, quoteSentVia)
      if (!quote.ok) { Alert.alert('Check your quote', quote.error); return null }
      return { amount: quote.amount, line_items: null, pricing_type: SEPARATE_QUOTE, quote_sent_via: quote.quote_sent_via, materials: null }
    }
    const total = getBidTotal()
    if (!total || total <= 0) { Alert.alert('Missing Amount', 'Please enter an offer amount'); return null }
    return { amount: total, line_items: buildLineItemsPayload(), pricing_type: bidPricingType, quote_sent_via: null,
      materials: job.materials_type === 'provider' ? bidMaterials : null }
  }

  async function handlePlaceBid() {
    if(!draft.ready||draft.busy)return
    if(availableFrom&&toLocalIsoDate(availableFrom)<nzToday()){
      Alert.alert('Check availability','Choose today or a later date before sending.')
      return
    }
    const price = offerPricePayload()
    if (!price) return
    // Claim the submit synchronously — setState is async, so without this a fast
    // double-tap can insert two offers (same bug that duplicated posted jobs).
    if (submittingBidRef.current) return
    submittingBidRef.current = true
    setLoading(true)
    setOfferFeedback('')
    try {
      const sendId=await draft.write('post')
      if(!sendId){Alert.alert('Offer not sent','Check the draft status before trying again.');return}
      let { data, error } = await supabase.from('bids').insert({
        id:sendId,
        job_id:             job.id,
        provider_id:        currentUser.id,
        ...price,
        message:            bidMessage,
        status:             'pending',
        available_from:     toLocalIsoDate(availableFrom),
        available_period:   availablePeriod || null,
        available_time:     availableFrom ? availableTime || null : null,
        estimated_duration: estimatedDuration || null,
      }).select('id, amount, status, message, line_items, available_from, available_time, available_period, estimated_duration, pricing_type, quote_sent_via, materials').single()
      if (error || !data) {
        setOfferFeedback('Checking whether your offer was sent…')
        const saved=await supabase.from('bids')
          .select('id, amount, status, message, line_items, available_from, available_time, available_period, estimated_duration, pricing_type, quote_sent_via, materials')
          .eq('id',sendId).eq('provider_id',currentUser.id).eq('job_id',job.id).maybeSingle()
        data=saved.data
        error=saved.error
        setOfferFeedback('')
      }
      if (error || !data) {
        draft.reopen()
        Alert.alert('Check Activity', 'Could not confirm your offer. Check Activity before retrying from this draft.')
      } else {
        trackEvent('bid_placed', { job_id: job.id, amount: price.amount, pricing_type: price.pricing_type })
        setMyBid(data)
        setOfferFeedback('Offer sent.')
        setAlreadyBid(true)
        setEditingBid(false)
        void fetchData().catch(() => {})
      }
    } catch (e) {
      draft.reopen()
      setOfferFeedback('')
      Alert.alert('Check Activity','Could not confirm your offer. Check Activity before retrying from this draft.')
    } finally {
      setLoading(false)
      submittingBidRef.current = false
    }
  }

  async function handleUpdateBid() {
    if (!myBid || submittingBidRef.current) return
    const price = offerPricePayload()
    if (!price) return
    submittingBidRef.current = true
    setLoading(true)
    try {
      const { data, error } = await supabase.from('bids').update({
        ...price,
        message:            bidMessage,
        available_from:     toLocalIsoDate(availableFrom),
        available_period:   availablePeriod || null,
        available_time:     availableFrom ? availableTime || null : null,
        estimated_duration: estimatedDuration || null,
      }).eq('id', myBid.id).eq('status', 'pending').select('id').maybeSingle()
      if (error || !data) {
        Alert.alert('Could not update offer', error?.message || 'This offer has changed. Check the job before trying again.')
      } else {
        Alert.alert('Offer updated', 'Your changes have been saved.')
        setEditingBid(false)
        fetchData()
      }
    } catch (e) {
      Alert.alert("Couldn't send offer", e?.message || 'Something went wrong. Please try again.')
    } finally {
      setLoading(false)
      submittingBidRef.current = false
    }
  }

  async function handleAskQuestion() {
    if (!askText.trim() || submittingQ || questionGuard.current) return
    questionGuard.current = true
    if (!(await confirmContactDetails(askText, { context: 'question', jobId: job.id }))) { questionGuard.current = false; return }
    setSubmittingQ(true)
    try {
      const { error } = await supabase.from('job_questions').insert({
        job_id:   job.id,
        asker_id: currentUser.id,
        question: askText.trim(),
      })
      if (error) { Alert.alert('Error', error.message); return }
      // The job owner is notified by a database trigger.
      setAskText('')
      setShowAskInput(false)
      fetchData()
    } finally {
      setSubmittingQ(false)
      questionGuard.current = false
    }
  }

  // A follow-up under your own question (one level; the database checks it's
  // yours). It's a new unanswered row, so the requester answers it as usual.
  async function handleFollowUp(parentId) {
    const text = followUpText.trim()
    if (!text || questionTextError(text) || submittingQ || questionGuard.current) return
    questionGuard.current = true
    if (!(await confirmContactDetails(text, { context: 'question', jobId: job.id }))) { questionGuard.current = false; return }
    setSubmittingQ(true)
    try {
      const { error } = await supabase.from('job_questions').insert({
        job_id:    job.id,
        asker_id:  currentUser.id,
        question:  text,
        parent_id: parentId,
      })
      if (error) { Alert.alert("Couldn't post your follow-up", error.message); return }
      setFollowUpText('')
      setFollowUpParentId(null)
      fetchData()
    } finally {
      setSubmittingQ(false)
      questionGuard.current = false
    }
  }

  // Your own question: edit it (only while unanswered) or remove it. The
  // database checks you're the author; neither sends a notification.
  async function handleSaveQuestionEdit(questionId) {
    if (questionTextError(editQuestionText) || submittingQ || questionGuard.current) return
    questionGuard.current = true
    if (!(await confirmContactDetails(editQuestionText, { context: 'question', jobId: job.id }))) { questionGuard.current = false; return }
    setSubmittingQ(true)
    try {
      const { error } = await supabase.rpc('edit_job_question', { p_question_id: questionId, p_question: editQuestionText.trim() })
      if (error) { Alert.alert("Couldn't save your question", error.message); fetchData(); return }
      setEditingQuestionId(null)
      setEditQuestionText('')
      fetchData()
    } finally {
      setSubmittingQ(false)
      questionGuard.current = false
    }
  }

  function handleRemoveQuestion(questionId) {
    if (submittingQ || questionGuard.current) return
    Alert.alert(REMOVE_QUESTION_CONFIRM.title, REMOVE_QUESTION_CONFIRM.body, [
      { text: REMOVE_QUESTION_CONFIRM.keep, style: 'cancel' },
      { text: REMOVE_QUESTION_CONFIRM.remove, style: 'destructive', onPress: async () => {
        if (questionGuard.current) return
        questionGuard.current = true
        setSubmittingQ(true)
        try {
          const { error } = await supabase.rpc('remove_job_question', { p_question_id: questionId })
          if (error) { Alert.alert("Couldn't remove your question", error.message); return }
          if (editingQuestionId === questionId) { setEditingQuestionId(null); setEditQuestionText('') }
          fetchData()
        } finally {
          setSubmittingQ(false)
          questionGuard.current = false
        }
      } },
    ])
  }

  async function handleAnswerQuestion(questionId) {
    if (!answerText.trim() || submittingQ || questionGuard.current) return
    questionGuard.current = true
    if (!(await confirmContactDetails(answerText, { context: 'answer', jobId: job.id }))) { questionGuard.current = false; return }
    setSubmittingQ(true)
    try {
      const { error } = await supabase.from('job_questions').update({
        answer:      answerText.trim(),
        answered_at: new Date().toISOString(),
      }).eq('id', questionId)
      if (error) { Alert.alert('Error', error.message); return }
      // The asker is notified by a database trigger.
      setAnsweringId(null)
      setAnswerText('')
      fetchData()
    } finally {
      setSubmittingQ(false)
      questionGuard.current = false
    }
  }

  async function handleAcceptBid(bid) {
    if (acceptingOfferRef.current) return
    Alert.alert('Accept Offer', `Accept the offer from ${bid.profiles?.full_name || 'this provider'}?\n\n${acceptanceDetails(bid)}\n\nOther pending offers will be declined. The accepted provider can see your exact job location.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Accept',
        onPress: async () => {
          if (acceptingOfferRef.current) return
          acceptingOfferRef.current = true
          setAcceptingBidId(bid.id)
          try {
            const { error } = await acceptBid(job, bid)
            if (error) {
              Alert.alert('Could not accept offer', error.message)
              if (error.code === 'stale') fetchData()
              return
            }
            trackEvent('bid_accepted', { job_id: job.id, provider_id: bid.provider_id })
            setJob(current => ({ ...current, status: 'accepted' }))
            setBids(current => current.map(offer => offer.id === bid.id ? { ...offer, status: 'accepted' } : offer))
            setOfferFeedback('Offer accepted.')
            void fetchData().catch(() => {})
          } catch (error) {
            Alert.alert('Could not accept offer', error?.message || 'Please try again.')
          } finally {
            acceptingOfferRef.current = false
            setAcceptingBidId(null)
          }
        },
      },
    ])
  }

  async function handleSubmitRequesterReview({ rating, comment }) {
    if (!currentUser?.id || !job.requester_id) return
    if (savingReviewRef.current) return
    savingReviewRef.current = true
    setSavingReview(true)
    try {
      const review = await saveReview({
        jobId: job.id, reviewerId: currentUser.id, revieweeId: job.requester_id,
        reviewerRole: 'provider', revieweeRole: 'requester', rating, comment,
      })
      setRequesterReview(review)
      setReviewVisible(false)
      fetchReceivedReview(job.requester_id, 'requester')
      Alert.alert('Review saved', 'Thanks for leaving feedback.')
    } catch (error) {
      Alert.alert('Could not save review', error.message)
    } finally {
      savingReviewRef.current = false
      setSavingReview(false)
    }
  }

  function handleDeclineInvite() {
    if (!myInvite) return
    Alert.alert(
      'Decline this invitation?',
      "It'll be removed from your invites. You can still be invited again later.",
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Decline',
          style: 'destructive',
          onPress: async () => {
            const { error } = await respondToJobInvitation(myInvite, 'decline')
            if (error) { Alert.alert('Could not decline', error.message); return }
            navigation.goBack()
          },
        },
      ]
    )
  }

  const isJobOwner        = currentUser?.id === job.requester_id
  const canRecommend = !!currentUser && !isJobOwner && job.status === 'open' && job.visibility !== 'invite_only'

  useEffect(() => {
    if (!referralFeedback) return undefined
    const timer = setTimeout(() => setReferralFeedback(''), 4000)
    return () => clearTimeout(timer)
  }, [referralFeedback])

  function respondToReferral(status) {
    const referral = myReferral
    if (!referral) return
    setMyReferral(null)
    updateReferralStatus(referral.id, status).then(() => {}, () => {})
    if (status === 'responded') setTimeout(() => openJobScrollRef.current?.scrollToEnd({ animated: true }), 50)
  }
  const requesterOpen = isJobOwner && job.status === 'open'
  // Filled by someone else and your offer was declined (shared/notSelected): never name the winner.
  const notSelected = isNotSelectedView({ own: isJobOwner, offerStatus: myBid?.status, jobStatus: job.status })
  const requesterAccepted = isJobOwner && job.status === 'accepted'
  const compactRequesterDetails = requesterOpen || requesterAccepted

  useEffect(() => {
    if (!requesterAccepted || offerFeedback !== 'Offer accepted.') return
    const timer = setTimeout(() => setOfferFeedback(''), 4000)
    return () => clearTimeout(timer)
  }, [requesterAccepted, offerFeedback])
  // Your own question on this job: answered after your offer (or with no offer
  // yet) → make or update the offer, or "No change needed" (shared/providerQuestions).
  const myQuestionState = !isJobOwner && currentUser?.id && job.status === 'open'
    ? providerQuestionStates(questions.filter(q => q.asker_id === currentUser.id), [job.id],
        myBid ? [{ ...myBid, job_id: job.id }] : [], answerCheckedAt ? [{ job_id: job.id, checked_at: answerCheckedAt, choice: answerChoice }] : [])[0] || null
    : null
  const answerNeedsCheck = myQuestionState?.state === 'answered'
  // choice: 'no_change' ("No change needed", you have an offer) or
  // 'not_offering' ("Not making an offer", you have none). Either clears Home's
  // "Question answered" item; making an offer later still works as usual.
  async function saveAnswerChoice(choice) {
    if (savingAnswerCheck) return
    setSavingAnswerCheck(true)
    try {
      const { data, error } = await supabase.from('job_answer_checks')
        .upsert({ provider_id: currentUser.id, job_id: job.id, choice }, { onConflict: 'provider_id,job_id' })
        .select('checked_at').single()
      if (error) throw error
      setAnswerCheckedAt(data?.checked_at || new Date().toISOString())
      setAnswerChoice(choice)
      requestBadgeRefresh()
    } catch {
      Alert.alert('Could not save', 'Check your connection and try again.')
    } finally {
      setSavingAnswerCheck(false)
    }
  }
  // "Not interested" (shared/notInterested): private, the requester isn't told.
  function confirmNotInterested() {
    Alert.alert(NOT_INTERESTED.confirmTitle, NOT_INTERESTED.confirmBody, [
      { text: NOT_INTERESTED.cancel, style: 'cancel' },
      { text: NOT_INTERESTED.confirm, onPress: () => saveAnswerChoice(PASSED_CHOICE) },
    ])
  }
  async function undoNotInterested() {
    if (savingAnswerCheck) return
    setSavingAnswerCheck(true)
    try {
      const { error } = await supabase.from('job_answer_checks').delete()
        .eq('provider_id', currentUser.id).eq('job_id', job.id).eq('choice', PASSED_CHOICE)
      if (error) throw error
      setAnswerCheckedAt(null)
      setAnswerChoice(null)
      requestBadgeRefresh()
    } catch {
      Alert.alert('Could not save', 'Check your connection and try again.')
    } finally {
      setSavingAnswerCheck(false)
    }
  }

  // From Home / a notice: scroll to your question (focus=question) or its answer
  // (focus=answer, the offer action is just below), highlighted briefly.
  const focusQuestionParam = ['question', 'answer'].includes(route.params?.focus) || route.params?.focusQuestions === true
  const qaSectionY = useRef(0)
  const questionCardY = useRef({})
  const questionScrollPending = useRef(focusQuestionParam)
  function onQuestionCardLayout(id, event) {
    questionCardY.current[id] = event.nativeEvent.layout.y
    if (!questionScrollPending.current || isJobOwner || !currentUser?.id) return
    const mine = questions.filter(q => q.asker_id === currentUser.id)
    const target = mine.some(q => q.id === route.params?.questionId) ? route.params.questionId
      : (route.params?.focus === 'answer' ? mine.filter(q => q.answer).at(-1) : mine.at(-1))?.id
    if (id !== target) return
    questionScrollPending.current = false
    setTimeout(() => {
      openJobScrollRef.current?.scrollTo({ y: Math.max(0, qaSectionY.current + questionCardY.current[id] - 12), animated: true })
      setHighlightQuestionId(id)
      setTimeout(() => setHighlightQuestionId(current => (current === id ? null : current)), 1500)
    }, 50)
  }

  const unansweredQuestions = liveQuestions(questions).filter(question => !question.answer)
  const answeredQuestions = liveQuestions(questions).filter(question => !!question.answer)
  const focusQuestions = route.params?.focusQuestions === true

  // The requester answers questions inline on Manage job now (the separate
  // Q&A view is retired): any old link that opened it lands there instead.
  // Providers keep focusQuestions here (an answer to their own question).
  useEffect(() => {
    if (!focused || !focusQuestions || !isJobOwner || job.status !== 'open') return
    questionFocusPending.current = true
    navigation.replace('ManageTask', { job, bidCount: bids.length, focus: 'questions' })
  }, [focused, focusQuestions, isJobOwner, job.status])

  const canProvideJobs    = canProvide(profile)
  const canBid            = !isJobOwner && job.status === 'open' && canProvideJobs
  const draft=useOfferDraft({useState,useRef,useEffect},roleKnown&&canBid&&!alreadyBid?currentUser?.id:undefined,job.id,()=>supabase,newJobId,
    {items:lineItems,pricing:bidPricingType,materials:bidMaterials,message:bidMessage,quoteTotal,
      quoteVia:quoteSentVia||'',available:toLocalIsoDate(availableFrom)||'',period:availablePeriod,duration:estimatedDuration},
    value=>{
      setLineItems(value.items);setBidPricingType(value.pricing);setBidMaterials(value.materials)
      setBidMessage(value.message);setQuoteTotal(value.quoteTotal);setQuoteSentVia(value.quoteVia||null)
      setAvailableFrom(localDate(value.available));setAvailablePeriod(value.period);setEstimatedDuration(value.duration)
    })
  useEffect(()=>{
    if(!draft.ready||!AppState)return
    const subscription=AppState.addEventListener('change',()=>draft.flush())
    return ()=>subscription.remove()
  },[draft])
  const resumeOffer=useRef(route.params?.focus==='offer')
  async function saveOfferAndExit(){
    if(!await draft.write('save'))return
    if(navigation.getState().routeNames.includes('JobsBoard'))navigation.popTo('JobsBoard')
    else {
      const tabs=navigation.getParent()
      navigation.goBack()
      tabs?.navigate('Jobs',{screen:'JobsBoard'})
    }
  }
  // Requester-only account looking at an open job they don't own: offer needs
  // them to enable providing first.
  const needsProviderOptIn = !isJobOwner && job.status === 'open' && !!profile && !canProvideJobs
  const isAcceptedProvider = !isJobOwner && myBid?.status === 'accepted'
  // Confirmed once the provider has set BOTH the arrival time and how to be paid.
  const jobConfirmed = isAcceptedProvider && !!workSchedule?.arrival_start_at
  // Hidden-location job seen by anyone who isn't the owner or the accepted
  // provider: show the suburb only and no navigation, so location stays discreet.
  const discreetHouseSit = job.hide_exact_location && !isJobOwner && !isAcceptedProvider
  // jobs_public gives non-participants a locality and ~1 km coordinates only.
  const approximateLocation = job.location_exact === false && !isJobOwner && !isAcceptedProvider
  // Exact pin only when jobs_public says this viewer may see the location
  // (owner / awarded provider / admin); otherwise the public area or polygon.
  const displayLocation = jobDisplayLocation(job)
  const locationText = discreetHouseSit ? (coarseSuburb(job.location_area || job.location_name) || job.location_area || 'Area shared privately') : jobLocation(job)
  const addressPrivate = discreetHouseSit || approximateLocation || (job.hide_exact_location && !job.location_name)
  const ADDRESS_PRIVATE_NOTE = 'Exact address is shared once your offer is accepted.'
  const openJobMap = () => navigation.navigate('JobMap', { job, requesterName: requesterProfile?.full_name || 'Requester' })

  const summary = withdrawal?.id === initialJob.id && withdrawalSummary(withdrawal.reason, withdrawal.status)
  useEffect(() => {
    if (!focused || withdrawal?.status !== 'open') return
    const timer = setInterval(() => { void fetchData().catch(() => {}) }, 30000)
    return () => clearInterval(timer)
  }, [focused, initialJob.id, withdrawal?.status])

  const headerJSX = (
    <View>
    <SideHeader kind="job" label="JOB" topInset={insets.top} />
    <View style={[styles.header, { paddingTop: 6 }]}>
      <View style={styles.headerTopRow}>
        <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          accessibilityRole="button" accessibilityLabel="Go back">
          <Icon name="chevron-back" size={18} color={colors.primary} /><Text style={styles.backBtnText}>Back</Text>
        </TouchableOpacity>
        {!isAcceptedProvider && currentUser && !isJobOwner && (
          <TouchableOpacity style={[styles.watchBtn, isWatched && styles.watchBtnActive]}
            onPress={handleWatchToggle}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel={isWatched ? 'Remove saved job' : 'Save job'}>
            <Icon name={isWatched ? 'bookmark' : 'bookmark-outline'} size={18} color={isWatched ? colors.primary : colors.textMuted} />
          </TouchableOpacity>
        )}
      </View>
      <Text style={[styles.headerTitle, (requesterAccepted || (isAcceptedProvider && ['accepted', 'completed'].includes(job.status))) && styles.acceptedTitle]} numberOfLines={requesterAccepted ? 3 : undefined} accessibilityLabel={requesterAccepted || (isAcceptedProvider && ['accepted', 'completed'].includes(job.status)) ? job.title : undefined} accessibilityRole="header">{job.title}</Text>
      {job.status==='completed'&&isJobOwner&&<JobStatusNotice>Job completed.</JobStatusNotice>}
      {((offerFeedback==='Offer sent.'&&job.status==='open')||(offerFeedback==='Offer accepted.'&&job.status==='accepted'))&&<JobStatusNotice>{offerFeedback}</JobStatusNotice>}
    </View>
    </View>
  )

  // ─── Provider accepted view ───────────────────────────────────────────────────
  if (summary) {
    return <View style={{ flex: 1, backgroundColor: colors.background }}>
      <SideHeader kind="job" label="JOB" topInset={insets.top} />
      <ScrollView style={styles.container}>
        <TouchableOpacity accessibilityRole="button" style={styles.backBtn} onPress={() => navigation.goBack()}>
          <Text style={styles.backBtnText}>Back</Text>
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{job.title}</Text>
        <View style={styles.notSelectedBanner} accessibilityLiveRegion="polite">
          <Text style={styles.notSelectedEyebrow}>Offer withdrawn</Text>
          <Text style={styles.notSelectedTitle}>{summary.title}</Text>
          <Text style={styles.notSelectedBody}>Your reason · {summary.reason}</Text>
          <Text style={styles.notSelectedBody}>{summary.message}</Text>
        </View>
        <Button title="Refresh" onPress={() => fetchData().catch(() => Alert.alert('Could not refresh'))} />
      </ScrollView>
    </View>
  }
  if (jobUnavailable || (initialJob.visibility === 'invite_only' && verifiedJobId !== initialJob.id)) {
    return <View style={styles.container}>{headerJSX}<Text style={styles.title}>{jobUnavailable ? 'This job is unavailable.' : 'Loading job…'}</Text></View>
  }

  if (job.status === 'paused') {
    return <View style={{flex:1}}>{headerJSX}
      <ScrollView style={styles.container}>
        {isJobOwner ? <Button title="Manage paused job" onPress={()=>navigation.navigate('ManageTask',{job})}/>
          : <PausedJob key={job.id} job={job} onRefresh={fetchData}/>}
        <Text style={styles.sectionTitle}>Original job</Text><Text>{job.description}</Text>
      </ScrollView>
    </View>
  }

  // Opened from Home / Activity with only an id and title: until the first load
  // knows your role, show a brief loading state rather than the wrong layout.
  if (!roleKnown && (initialJob._viewerRole === 'provider' || (initialJob.status && initialJob.status !== 'open'))) {
    return <View style={styles.container}>{headerJSX}<Text style={styles.title} accessibilityRole="progressbar">Loading job…</Text></View>
  }

  if (isAcceptedProvider) {
    const requesterFirstName = requesterProfile?.full_name?.split(' ')[0] || 'the requester'
    const otherBidCount = Math.max(0, bids.length - 1)
    const budgetText = jobBudget(job)
    const isCompleted = job.status === 'completed'
    const isCancelled = job.status === 'cancelled'

    function handleChat() {
      navigation.navigate('Chat', {
        jobId: job.id, jobTitle: job.title,
        otherUserId: job.requester_id,
        otherUserName: requesterProfile?.full_name || 'Requester',
      })
    }

    // The requester decides whether to re-list after withdrawal.
    async function withdrawFromJob(reason, note) {
      const { error } = await supabase.rpc('withdraw_from_accepted_job', {
        p_job_id: job.id, p_reason: note ? `${reason} (${note.slice(0, 300)})` : reason,
      })
      if (error) { Alert.alert('Could not withdraw', 'Check your connection and try again.'); return }
      setWithdrawVisible(false)
      setWithdrawal({ id: job.id, reason: note ? `${reason} (${note.slice(0, 300)})` : reason, status: null })
      await fetchData().catch(() => Alert.alert('You withdrew. Refresh to check the job status.'))
    }

    function handleMarkComplete() {
      setCompleteError('')
      setCompleteVisible(true)
    }

    async function completeJob(details) {
      if (completingRef.current) return
      completingRef.current = true
      setCompleting(true); setCompleteError('')
      try {
        // Save latency investigation (fence test: 3–7 s): logged in dev builds.
        const started = Date.now()
        const { error } = await markJobComplete(job.id, details)
        if (typeof __DEV__ !== 'undefined' && __DEV__) console.log(`[timing] markJobComplete ${Date.now() - started}ms`)
        if (error) {
          setCompleteError(error.message || 'Could not update. Please try again.')
          if (error.code === 'stale') fetchData()
          return
        }
        trackEvent('job_marked_complete', { job_id: job.id })
        setCompleteVisible(false)
        setJob(prev => ({ ...prev, status: 'completed' }))
        setDetailsExpanded(false)
      } catch (e) {
        setCompleteError(e?.message || 'Could not update. Please try again.')
      } finally {
        completingRef.current = false
        setCompleting(false)
      }
    }

    async function handleSaveArrivalWindow(start, end, expectedComplete) {
      if (savingArrivalRef.current) return
      savingArrivalRef.current = true
      setSavingArrival(true)
      try {
        const { data, error } = await saveArrivalWindow({ jobId: job.id, start, end, expectedComplete })
        if (error) {
          Alert.alert("Couldn't save arrival time", arrivalErrorMessage(error))
          return
        }
        setWorkSchedule(data)
        setArrivalModalVisible(false)
        Alert.alert('Arrival time saved', `${requesterFirstName} has been notified.`)
      } catch (e) {
        Alert.alert("Couldn't save arrival time", e?.message || 'Something went wrong. Please try again.')
      } finally {
        savingArrivalRef.current = false
        setSavingArrival(false)
      }
    }

    function handleRunningLate() {
      Alert.alert('How late are you running?', `${requesterFirstName} will be notified immediately.`, [
        { text: '15 minutes', onPress: () => submitLateNotice(15) },
        { text: '30 minutes', onPress: () => submitLateNotice(30) },
        { text: 'Cancel', style: 'cancel' },
      ])
    }

    async function submitLateNotice(minutes) {
      try {
        const { error } = await sendRunningLate({ jobId: job.id, minutes })
        if (error) {
          Alert.alert('Notice not sent', error.message || 'Please try again.')
          return
        }
        Alert.alert('Update sent', `${requesterFirstName} has been told you are about ${minutes} minutes late.`)
      } catch (e) {
        Alert.alert('Notice not sent', e?.message || 'Please try again.')
      }
    }

    const offerDate = localDate(myBid?.available_from)
    const arrivalSuggestion = offerDate && offerDate > new Date()
      ? myBid.available_from
      : job.scheduled_date || job.date_from

    // Header label: whose turn + what's next ("Waiting on you to confirm") rather
    // than the bare status; completed / cancelled keep their status word.
    const providerMove = jobNextMove(job, 'provider', {
      otherName: requesterProfile?.full_name,
      hasArrival: !!workSchedule?.arrival_start_at,
      arrivalAt: workSchedule?.arrival_start_at,
    })

    const providerPaymentJSX = (
      <>
          {isAcceptedProvider && isCompleted && completion && !completion.error && myBid?.id ? (
            <JobPaymentHandoff
              bidId={myBid.id}
              total={completion.final_total ?? (myBid.pricing_type === 'fixed' ? myBid.amount : null)}
              method={myBid.payment_method || null}
              sortedAt={myBid.payment_sorted_at || null}
              sortedBy={myBid.payment_sorted_by || null}
              requesterId={job.requester_id}
              providerId={currentUser?.id}
              requesterName={requesterProfile?.full_name}
              providerName={profile?.full_name}
              canUpdate={paymentAcknowledgementAvailable(job.status, myBid.status, isAcceptedProvider ? 'provider' : null, myBid.payment_sorted_at)}
              canEditMethod={false /* method changes are agreed in chat */}
              onChanged={fetchData}
            />
          ) : null}
      </>
    )

    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        {headerJSX}
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} enabled={Platform.OS === 'android'}>
        <ScrollView style={styles.container} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets={true}>
          <UnreadMessages threads={threads} navigation={navigation} jobId={job.id} title={job.title}/>

          {['accepted', 'completed'].includes(job.status) ? <>
          {/* Finished work gets a clear banner rather than a small status chip. */}
          {isCompleted && <View style={styles.completedBanner} accessibilityRole="header"
            accessibilityLabel={`Work completed. ${requesterReview ? 'You have reviewed this job.' : `Leave a review for ${requesterFirstName}.`}`}>
            <Icon name="checkmark-circle" size={32} color={colors.white} />
            <View style={{ flex: 1 }}>
              <Text style={styles.completedBannerTitle}>Work completed</Text>
              <Text style={styles.completedBannerText}>{requesterReview ? 'Thanks — your review is in.' : `Leave a review for ${requesterFirstName} below.`}</Text>
            </View>
          </View>}
          {isCompleted && <JobCompletion record={completion} />}
          <AgreedPriceCard bidId={myBid.id} viewerRole="provider" onSaved={fetchData}/>
          {providerPaymentJSX}
          <View style={styles.acceptedCard}>
            {!isCompleted && <View style={styles.acceptedCardHeader}>
              <View style={styles.acceptedBadge}>
                <Text style={styles.acceptedBadgeText}>{jobConfirmed ? 'Scheduled' : 'Confirm your arrival time'}</Text>
              </View>
            </View>}
            {/* The name opens their profile and the address opens directions, so
                neither needs its own button. */}
            <TouchableOpacity onPress={() => navigation.navigate('RequesterProfile', { requesterId: job.requester_id })}
              accessibilityRole="button" accessibilityLabel={`View ${requesterProfile?.full_name || 'requester'}'s profile`} style={styles.summaryLink}>
              <Text style={styles.summaryLine}>Requester: <Text style={styles.summaryLinkText}>{requesterProfile?.full_name || 'Requester'}</Text></Text>
              <Icon name="chevron-forward" size={16} color={colors.textMuted} />
            </TouchableOpacity>
            <Text style={styles.summaryLine}>Original offer: {formatOfferAmount(myBid.amount, myBid.pricing_type)}{isSeparateQuote(myBid.pricing_type) ? ` · ${offerQuoteLine(myBid)}` : ''}</Text>
            {workSchedule?.arrival_start_at
              ? <Text style={styles.summaryLine}>Arrival: {formatArrivalWindow(workSchedule)}</Text>
              : !isCompleted&&(myBid.available_from||myBid.available_period)&&<Text style={styles.summaryLine}>Proposed start: {formatOfferAvailability(myBid.available_from,myBid.available_time,myBid.available_period)}</Text>}
            {!!myBid.estimated_duration&&<Text style={styles.summaryLine}>Estimated duration: {myBid.estimated_duration}</Text>}
            {!isCompleted&&jobConfirmed&&providerMove?.detail&&<Text style={styles.summaryLine}>Next · Complete the work, then mark it complete.</Text>}
            {jobMapTarget(job) && !isCompleted
              ? <TouchableOpacity onPress={() => navigation.navigate('JobMap', { job, requesterName: requesterProfile?.full_name || 'Requester' })}
                  accessibilityRole="button" accessibilityLabel={`Directions to ${jobLocation(job)}`} style={styles.summaryLink}>
                  <Text style={[styles.location, { flex: 1, marginBottom: 0 }]}>{jobLocation(job)}</Text>
                  <Icon name="navigate-outline" size={16} color={colors.primary} />
                </TouchableOpacity>
              : <Text style={styles.location}>{jobLocation(job)}</Text>}
          </View>

          {!isCompleted && !jobConfirmed && <View style={styles.section}>
            <Button title="Confirm job" onPress={() => setConfirmJobVisible(true)} accessibilityLabel="Confirm the job" />
          </View>}
          {isCompleted && <View style={styles.section}>
            <Button title={requesterReview ? `Edit review (${requesterReview.rating}/5)` : 'Review requester'}
              variant={requesterReview ? 'secondary' : 'primary'} onPress={() => setReviewVisible(true)}
              accessibilityLabel={requesterReview ? 'Edit requester review' : 'Review requester'} />
            {/* Completing doesn't close the chat (shared/chatWindow); ChatScreen
                shows it read-only once the window after payment has passed. */}
            <Button title={`Chat with ${requesterFirstName}`} icon="chatbubble-ellipses-outline" variant="secondary" size="sm" style={{ marginTop: 10 }}
              onPress={handleChat} accessibilityLabel={`Chat with ${requesterFirstName}`} />
            {requesterReview !== undefined && !receivedReview && <Text style={styles.detailLabel}>{reviewVisibility}</Text>}
            <ReceivedReview review={receivedReview} fromLabel={requesterProfile?.full_name?.trim() || 'The requester'} forTitle={job.title} />
          </View>}
          {/* One main action per stage; Chat and Directions sit side by side. */}
          {!isCompleted && (() => {
            const arrivalDay = nzCalendarDay(workSchedule?.arrival_start_at)
            const workDay = jobConfirmed && !!arrivalDay && arrivalDay <= nzToday()
            const directions = jobMapTarget(job)
            return <View style={styles.section}>
              {workDay && <Button title="Mark as completed" icon="checkmark" onPress={handleMarkComplete} accessibilityLabel="Mark job as completed" />}
              {jobConfirmed && !workDay && <Button title={`Chat with ${requesterFirstName}`} icon="chatbubble-ellipses-outline" onPress={handleChat} accessibilityLabel={`Chat with ${requesterFirstName}`} />}
              {/* Once confirmed, Mark as completed is always a full button (main on the
                  arrival day, outlined before it), never hidden under More. */}
              {jobConfirmed && !workDay && <Button title="Finished early?" icon="checkmark" variant="secondary" onPress={handleMarkComplete} accessibilityLabel="Mark job as completed" style={{ marginTop: 10, marginBottom: 0 }} />}
              <View style={styles.actionRow}>
                {(!jobConfirmed || workDay) && <Button title="Chat" icon="chatbubble-ellipses-outline" variant="secondary" size="sm" style={styles.actionRowBtn}
                  onPress={handleChat} accessibilityLabel={`Chat with ${requesterFirstName}`} />}
                {directions && <Button title="Directions" icon="navigate-outline" variant="secondary" size="sm" style={styles.actionRowBtn}
                  onPress={() => navigation.navigate('JobMap', { job, requesterName: requesterProfile?.full_name || 'Requester' })} />}
                {jobConfirmed && <Button title={moreOpen ? 'Less' : 'More'} icon={moreOpen ? 'chevron-up' : 'ellipsis-horizontal'} variant="secondary" size="sm" style={styles.actionRowBtn}
                  onPress={() => setMoreOpen(open => !open)} accessibilityLabel={moreOpen ? 'Hide more actions' : 'More actions'} />}
              </View>
              {jobConfirmed && moreOpen && <View style={styles.moreActions}>
                <Button title="Change arrival time" variant="secondary" onPress={() => setArrivalModalVisible(true)} />
                <Button title="Add to phone calendar" variant="secondary" onPress={() => addWorkToPhoneCalendar({
                  title: job.title, schedule: workSchedule, location: jobLocation(job), otherPartyName: requesterProfile?.full_name,
                })} />
                <Button title="Withdraw from this job" variant="secondary" onPress={() => setWithdrawVisible(true)} accessibilityLabel="Withdraw from this job" />
              </View>}
              {!jobConfirmed && job.status === 'accepted' && <Button title="Withdraw from this job" variant="secondary" size="sm" style={{ marginTop: 10 }}
                onPress={() => setWithdrawVisible(true)} accessibilityLabel="Withdraw from this job" />}
            </View>
          })()}

          <Button title="Create business record" variant="secondary"
            onPress={()=>navigation.getParent()?.navigate('Home',{screen:'MyBusiness',params:{sourceJob:job.id}})}/>
          <View style={styles.section}>
            <TouchableOpacity style={styles.detailsToggle} accessibilityRole="button" accessibilityLabel="Job details"
              accessibilityState={{ expanded: detailsExpanded }} onPress={() => setDetailsExpanded(value => !value)}>
              <View style={{ flex: 1 }}><Text style={styles.detailsTitle}>Job details</Text>
                <Text style={styles.locationNote}>{job.category}{' \u00b7 '}{jobRequested(job)}</Text></View>
              <Icon name={detailsExpanded ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textMuted} />
            </TouchableOpacity>
            {detailsExpanded && <>
              <Text style={styles.description}>{job.description}</Text>
              <Text style={styles.detailValue}>Budget: {budgetText}</Text>
              <Text style={styles.detailValue}>Original offer: {formatOfferAmount(myBid.amount, myBid.pricing_type)}</Text>
              {isSeparateQuote(myBid.pricing_type) && <Text style={styles.detailValue}>{offerQuoteLine(myBid)}</Text>}
              {!!myBid.message && <Text style={styles.detailValue}>{myBid.message}</Text>}
              {myBid.line_items?.map((item, index) => <Text key={index} style={styles.detailValue}>{item.label}: {nzMoney(item.amount)}</Text>)}
              {!!myBid.estimated_duration && <Text style={styles.detailValue}>Estimated duration: {myBid.estimated_duration}</Text>}
              {!!job.materials_type && <Text style={styles.detailValue}>{MATERIALS_LABELS[job.materials_type] || job.materials_type}</Text>}
              {!!myBid.materials && <Text style={styles.detailValue}>{OFFER_MATERIALS_LABELS[myBid.materials] || myBid.materials}</Text>}
              {!!job.access_conditions?.length && <Text style={styles.detailValue}>{job.access_conditions.map(value => ACCESS_LABELS[value] || value).join(', ')}</Text>}
              <LocationMap
                location={displayLocation}
                kind="job"
                badge={job.area_hectares && displayLocation?.polygon ? `${job.area_hectares} ha` : null}
                onPress={displayLocation?.mode === 'exact' ? openJobMap : undefined}
                accessibilityLabel={displayLocation?.mode === 'exact' ? 'View job location pin on map' : undefined}
                fallback={<Text style={styles.detailValue}>{jobLocation(job)}</Text>}
              />
              {!!jobGpsLine(job) && <Text style={styles.detailValue}>{jobGpsLine(job)}</Text>}
              {!!job.location_note && <Text style={styles.detailValue}>Location note: {job.location_note}</Text>}
              {!!jobLocationNote(job, true) && <Text style={styles.locationNote}>{jobLocationNote(job, true)}</Text>}
              <JobPrivateGallery key={job.id} jobId={job.id} revision={focused} style={{ width: '100%', height: 200 }} />
              {job.photos?.map((url, index) => <Image key={index} source={{ uri: url }} style={styles.mapThumbImg} />)}
            </>}
          </View>
          </> : <>
          <JobPrivateGallery key={job.id} jobId={job.id} revision={focused} style={{width:'100%',height:200}}/>
          {!isCancelled&&<JobArrangementSummary arrival={workSchedule?.arrival_start_at} duration={myBid?.estimated_duration} offer={myBid}/>}
          <View style={styles.acceptedCard}>
            <View style={styles.acceptedCardHeader}>
              <Text style={[styles.category, styles.acceptedCategory]}>Category: {job.category}</Text>
              <View style={[styles.acceptedBadge, isCancelled && styles.cancelledBadge]}>
                <Text style={[styles.acceptedBadgeText, isCancelled && styles.cancelledBadgeText]}>
                  {providerMove?.badge || jobStatusLabel(job.status)}
                </Text>
              </View>
            </View>

            <Text style={styles.location}><Icon name="location-outline" size={13} color={colors.textMuted} /> Location: {jobLocation(job)}</Text>
            {isCancelled ? (
              <View style={styles.cancelBox}>
                <Text style={styles.cancelBoxTitle}>This job was cancelled by the requester</Text>
                {job.cancellation_reason ? (
                  <Text style={styles.cancelBoxText}>Reason: {job.cancellation_reason}</Text>
                ) : null}
                {job.cancellation_note ? (
                  <Text style={styles.cancelBoxNote}>“{job.cancellation_note}”</Text>
                ) : null}
              </View>
            ) : (
              <View style={styles.infoBoxGreen}>
                <Text style={styles.infoBoxGreenText}>
                  {isCompleted
                    ? `This job is complete. You can now review ${requesterFirstName}.`
                    : `This job has been awarded to you for ${formatOfferAmount(myBid.amount, myBid.pricing_type)}. Use chat to confirm timing and details with ${requesterFirstName}.`}
                </Text>
              </View>
            )}
          </View>

          {(!isCompleted && !isCancelled) ? (
            <TouchableOpacity style={styles.chatBanner} onPress={handleChat} activeOpacity={0.85}
              accessibilityRole="button" accessibilityLabel={`Chat with ${requesterFirstName}`}>
              <Icon name="chatbubble-ellipses-outline" size={26} color={colors.white} style={styles.chatBannerIcon} />
              <View style={styles.chatBannerContent}>
                <Text style={styles.chatBannerTitle}>Chat with {requesterFirstName}</Text>
                <Text style={styles.chatBannerSubtitle}>Confirm timing and details</Text>
              </View>
              <Icon name="chevron-forward" size={24} color="rgba(255,255,255,0.7)" />
            </TouchableOpacity>
          ) : null}

          {(!isCompleted && !isCancelled) ? (
            jobConfirmed ? (
              <WorkScheduleCard
                schedule={workSchedule}
                canSetWindow
                onSetWindow={() => setArrivalModalVisible(true)}
                onAddCalendar={() => addWorkToPhoneCalendar({
                  title: job.title,
                  schedule: workSchedule,
                  location: jobLocation(job),
                  otherPartyName: requesterProfile?.full_name,
                })}
                onRunningLate={handleRunningLate}
              />
            ) : (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Confirm the job</Text>
                <Text style={styles.confirmBody}>Set your arrival time and how you&apos;d like to be paid — {requesterFirstName} will be notified.</Text>
                <Button title="Confirm job" onPress={() => setConfirmJobVisible(true)} accessibilityLabel="Confirm the job" />
              </View>
            )
          ) : null}

          {isCompleted && <>
            {jobReviewStatus(requesterReview === undefined ? undefined : !!requesterReview, receivedReview === undefined ? undefined : !!receivedReview).filter(Boolean).map(label => <Text key={label} style={styles.detailLabel}>{label}</Text>)}
            <ReceivedReview review={receivedReview} fromLabel={requesterProfile?.full_name?.trim() || 'The requester'} forTitle={job.title} />
          </>}

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Job details</Text>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Category</Text>
              <Text style={styles.detailValue}>{job.category}</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Location</Text>
              <Text style={styles.detailValue}>Location: {jobLocation(job)}</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Budget</Text>
              <Text style={styles.detailValue}>{budgetText}</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Your offer</Text>
              <Text style={[styles.detailValue, { color: colors.primary, fontWeight: '700' }]}>{formatOfferAmount(myBid.amount, myBid.pricing_type)}{isSeparateQuote(myBid.pricing_type) ? ` · ${offerQuoteLine(myBid)}` : ''}</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Requested</Text>
              <Text style={styles.detailValue}>{jobRequested(job)}</Text>
            </View>
            {job.description ? (
              <View style={[styles.detailRow, { borderBottomWidth: 0 }]}>
                <Text style={styles.detailLabel}>Details</Text>
                <Text style={[styles.detailValue, { flex: 1 }]} numberOfLines={4}>{job.description}</Text>
              </View>
            ) : null}
          </View>

          {isCompleted && <JobCompletion record={completion} />}
          <AgreedPriceCard bidId={myBid.id} viewerRole="provider" onSaved={fetchData}/>
          {providerPaymentJSX}
          {['accepted','in_progress','awaiting_completion','completed'].includes(job.status)&&
           <Button title="Create business record" variant="secondary"
            onPress={()=>navigation.getParent()?.navigate('Home',{screen:'MyBusiness',params:{sourceJob:job.id}})}/>}

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Actions</Text>
            {jobMapTarget(job) && !isCompleted && !isCancelled && (
              <Button
                icon="navigate-outline"
                title={jobMapTarget(job)?.kind==='address'?'Navigate to job':'View job pin'}
                onPress={() => navigation.navigate('JobMap', { job, requesterName: requesterProfile?.full_name || 'Requester' })}
                style={{ marginBottom: 10 }}
              />
            )}
            {/* Only once the job is confirmed (arrival time set), as in the main layout. */}
            {(!isCompleted && !isCancelled && jobConfirmed) ? (
              <Button
                icon="checkmark"
                title="Mark as completed"
                onPress={handleMarkComplete}
                style={{ marginBottom: 10 }}
                accessibilityLabel="Mark job as completed"
              />
            ) : null}
            {isCompleted ? (
              <Button
                title={requesterReview ? `Edit review (${requesterReview.rating}/5)` : 'Review requester'}
                onPress={() => setReviewVisible(true)}
                style={{ marginBottom: 10 }}
                accessibilityLabel={requesterReview ? 'Edit requester review' : 'Review requester'}
              />
            ) : null}
            <Button
              variant="secondary"
              title="View requester profile"
              onPress={() => navigation.navigate('RequesterProfile', { requesterId: job.requester_id })}
            />
          </View>

          {!isCancelled && (
            <View style={styles.infoBoxBlue}>
              <Text style={styles.infoBoxBlueText}>
                {otherBidCount > 0
                  ? `${otherBidCount} other offer${otherBidCount !== 1 ? 's were' : ' was'} not accepted. Your offer was selected.`
                  : `Your offer was accepted.`}
              </Text>
            </View>
          )}
          </>}
          <View style={{ height: insets.bottom + 24 }} />
        </ScrollView>
        <ReviewModal
          visible={reviewVisible}
          title={requesterReview ? 'Edit requester review' : 'Review requester'}
          subtitle={`How was working with ${requesterProfile?.full_name || requesterFirstName}?`}
          forTitle={job?.title}
          initialRating={requesterReview?.rating || 0}
          initialComment={requesterReview?.comment || ''}
          saving={savingReview}
          onClose={() => setReviewVisible(false)}
          onSubmit={handleSubmitRequesterReview}
          onSkip={requesterReview ? undefined : () => skipReview('provider', () => setReviewVisible(false))}
        />
        <ArrivalWindowModal
          visible={arrivalModalVisible}
          schedule={workSchedule}
          suggestedDate={arrivalSuggestion}
          job={job}
          offerDay={myBid?.available_from}
          saving={savingArrival}
          onClose={() => setArrivalModalVisible(false)}
          onSave={handleSaveArrivalWindow}
        />
        <CancelModal
          visible={withdrawVisible}
          type="job_withdraw"
          title="Withdraw from this job"
          subtitle={job.title}
          providerName={requesterFirstName}
          onClose={() => setWithdrawVisible(false)}
          onConfirm={withdrawFromJob}
        />
        <MarkCompleteSheet jobDetails key={job.id}
          visible={completeVisible}
          otherFirstName={requesterFirstName}
          arrivalAt={workSchedule?.arrival_start_at}
          busy={completing}
          error={completeError}
          onClose={() => { if (!completing) setCompleteVisible(false) }}
          onConfirm={completeJob}
        />
        <ConfirmJobSheet
          visible={confirmJobVisible}
          bidId={myBid?.id}
          jobTitle={job.title}
          requesterFirst={requesterFirstName}
          job={job}
          availableFrom={myBid?.available_from}
          availableTime={myBid?.available_time}
          availablePeriod={myBid?.available_period}
          amount={myBid?.amount}
          pricingType={myBid?.pricing_type}
          onClose={() => setConfirmJobVisible(false)}
          onConfirmed={arrival => {
            justConfirmed.current = { jobId: job.id, arrival }
            setWorkSchedule(arrival)
            setConfirmJobVisible(false)
            fetchData()
            Alert.alert('Job confirmed', `${requesterFirstName} has been notified.`)
          }}
        />
        </KeyboardAvoidingView>
      </View>
    )
  }

  // ─── Normal view (requester + open provider) ──────────────────────────────────
  const bidTotal = getBidTotal()
  const acceptedBid = bids.find(b => b.status === 'accepted')
  const acceptedNextMove = requesterAccepted ? jobNextMove(job, 'requester', {
    otherName: acceptedBid?.profiles?.full_name,
    hasArrival: !!workSchedule?.arrival_start_at,
    arrivalAt: workSchedule?.arrival_start_at,
  }) : null
  const acceptedProviderName = acceptedBid?.profiles?.full_name || 'the provider'

  const pendingOffer = !isJobOwner && currentUser && job.status === 'open' && myBid?.status === 'pending'
  const openQuoteChat = () => navigation.navigate('Chat', {
    quoteHelp:true, jobId:job.id, jobTitle:job.title, otherUserId:job.requester_id, otherUserName:requesterProfile?.full_name || 'Requester',
  })
  const suggested = myBid ? '' : fixedJobAmount(job.price_type, job.price)
  const bidFormJSX = (
    <>
      <View style={styles.privacyNote}>
        <Icon name="lock-closed-outline" size={14} color={colors.primary} />
        <Text style={styles.privacyNoteText}>
          {editingBid?'Only you and the requester see your offer.':'The requester only sees your offer when you send it.'}
        </Text>
      </View>

      <Text style={styles.offerLabel}>How do you charge?</Text>
      <View style={styles.offerSegRow}>
        {OFFER_PRICING_TYPES.map(o => (
          <TouchableOpacity
            key={o.id}
            style={[styles.offerSeg, bidPricingType === o.id && styles.offerSegActive]}
            onPress={() => changeBidPricingType(o.id)}
            accessibilityRole="button"
            accessibilityState={{ selected: bidPricingType === o.id }}>
            <Text style={[styles.offerSegText, bidPricingType === o.id && styles.offerSegTextActive]}>{o.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {!!pricingGuidance(bidPricingType) && <Text style={styles.offersHint}>{pricingGuidance(bidPricingType)}</Text>}
      {/* Quote provided separately: no price lines or materials; optional total, how it was sent. */}
      {isSeparateQuote(bidPricingType) ? <>
        <Text style={styles.offersHint}>{SEPARATE_QUOTE_HELP}</Text>
        <Text style={styles.offerLabel}>Quote total (optional)</Text>
        <TextInput
          style={[styles.input, styles.quoteTotalInput]}
          placeholder="$0"
          value={quoteTotal}
          onChangeText={setQuoteTotal}
          keyboardType="numeric"
          accessibilityLabel="Quote total, optional"
        />
        <Text style={styles.offerLabel}>How was it sent?</Text>
        <View style={styles.offerSegRow} accessibilityRole="radiogroup" accessibilityLabel="How was the quote sent?">
          {QUOTE_SENT_VIA_OPTIONS.map(o => (
            <TouchableOpacity
              key={o.id}
              style={[styles.offerSeg, quoteSentVia === o.id && styles.offerSegActive]}
              onPress={() => setQuoteSentVia(o.id)}
              accessibilityRole="radio"
              accessibilityLabel={`Quote sent by ${o.label.toLowerCase()}`}
              accessibilityState={{ checked: quoteSentVia === o.id }}>
              <Text style={[styles.offerSegText, quoteSentVia === o.id && styles.offerSegTextActive]}>{o.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </> : <>
      {!!suggested && bidPricingType === 'fixed' && <View style={{marginBottom:12}}>
        <Text style={styles.offerLabel}>Requester’s fixed price · {formatOfferAmount(suggested,'fixed')}</Text>
        {lineItems.length === 1 && (Number(lineItems[0].amount) === Number(suggested)
          ? <><Text style={styles.bidMeta}>Your offer matches.</Text>
              <Button variant="secondary" title="Other amount" onPress={()=>{
                setLineItems([setOfferAmount(lineItems[0],'')])
                amountInput.current?.focus()
              }}/></>
          : <Button variant="secondary" title={'Use '+formatOfferAmount(suggested,'fixed')}
              onPress={()=>setLineItems([{...lineItems[0], amount:suggested, automaticAmount:true}])}/>)}
      </View>}
      {lineItems.map((li, idx) => (
        <View key={idx} style={styles.lineItemRow}>
          <TextInput
            style={[styles.input, styles.lineItemLabel]}
            placeholder="e.g. Labour"
            value={li.label}
            onChangeText={v => updateLineItem(idx, 'label', v)}
            accessibilityLabel={`Line item ${idx + 1} description`}
          />
          <TextInput
            ref={idx===0 ? amountInput : undefined}
            style={[styles.input, styles.lineItemAmount]}
            placeholder="$0"
            value={li.amount}
            onChangeText={v => updateLineItem(idx, 'amount', v)}
            keyboardType="numeric"
            accessibilityLabel={`Line item ${idx + 1} amount`}
          />
          {lineItems.length > 1 && (
            <TouchableOpacity accessibilityRole="button" style={{minWidth:44,minHeight:44,alignItems:'center',justifyContent:'center'}} onPress={() => removeLineItem(idx)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityLabel={'Remove line item '+(idx+1)}>
              <Icon name="close" size={18} color={colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>
      ))}
      <TouchableOpacity accessibilityRole="button" onPress={addLineItem} style={styles.addLineItemBtn}>
        <Text style={styles.addLineItemText}>+ Add line item</Text>
      </TouchableOpacity>
      {bidTotal > 0 && (
        <View style={styles.bidTotalRow}>
          <Text style={styles.bidTotalLabel}>Your offer</Text>
          <Text style={styles.bidTotalAmount}>{formatOfferAmount(bidTotal.toFixed(2),bidPricingType)}</Text>
        </View>
      )}
      </>}

      {job.materials_type === 'provider' && !isSeparateQuote(bidPricingType) && (
        <>
          <Text style={styles.offerLabel}>This job needs you to supply materials — how are they priced?</Text>
          <View style={styles.offerSegRow}>
            {OFFER_MATERIALS_OPTIONS.map(o => (
              <TouchableOpacity
                key={o.id}
                style={[styles.offerSeg, bidMaterials === o.id && styles.offerSegActive]}
                onPress={() => setBidMaterials(o.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: bidMaterials === o.id }}>
                <Text style={[styles.offerSegText, bidMaterials === o.id && styles.offerSegTextActive]}>{o.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </>
      )}

      <TextInput
        ref={bidMessageRef}
        style={[styles.input, styles.multiline]}
        placeholder={isSeparateQuote(bidPricingType) ? SEPARATE_QUOTE_MESSAGE_PLACEHOLDER : 'Add a message (optional)'}
        value={bidMessage}
        onChangeText={setBidMessage}
        multiline numberOfLines={3}
        textAlignVertical="top"
        autoCapitalize="sentences"
        returnKeyType="done"
        accessibilityLabel="Message to requester, optional"
      />

      <DateChips value={availableFrom} requestedLabel={jobRequested(job)} onSelect={setAvailableFrom} onOpen={openAvailabilityDatePicker} />
      <TouchableOpacity style={styles.availabilityBtn} onPress={openAvailabilityDatePicker}
        accessibilityRole="button" accessibilityLabel="Set availability date">
        <Text style={styles.availabilityBtnText}>
          <Icon name="calendar-outline" size={14} color={colors.textSecondary} /> {availableFrom
            ? `Available from${!editingBid && offerDateDefault.current && toLocalIsoDate(availableFrom) === offerDateDefault.current ? ' (start of job window)' : ''} ${formatOfferAvailability(toLocalIsoDate(availableFrom))}`
            : 'Set availability date (optional)'}
        </Text>
        {availableFrom && (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Clear available date" style={{minHeight:44,justifyContent:'center'}} onPress={() => {setAvailableFrom(null);setAvailableTime('')}}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Icon name="close" size={16} color={colors.textMuted} />
          </TouchableOpacity>
        )}
      </TouchableOpacity>
      <NativeDateTimePicker
        visible={showDatePicker}
        {...availabilityPickerOptions()}
        onDone={() => setShowDatePicker(false)}
      />
      <Text style={styles.offerLabel}>Time of day (optional)</Text>
      <View style={styles.offerSegRow}>
        {OFFER_PERIODS.map(option => (
          <TouchableOpacity key={option} accessibilityRole="button" accessibilityState={{selected:availablePeriod===option}}
            style={[styles.offerSeg,{minHeight:44,justifyContent:'center'},availablePeriod===option && styles.offerSegActive]}
            onPress={()=>{setAvailableTime('');setAvailablePeriod(availablePeriod===option?'':option)}}>
            <Text style={[styles.offerSegText,availablePeriod===option && styles.offerSegTextActive]}>{option}</Text>
          </TouchableOpacity>
        ))}
      </View>
      {!!availableTime && <>
        <Text style={styles.bidMeta}>Previously proposed: {formatOfferAvailability(toLocalIsoDate(availableFrom),availableTime)}</Text>
        <Button variant="secondary" title="Clear time" onPress={()=>setAvailableTime('')}/>
      </>}
      <Text style={styles.offersHint}>{OFFER_CHAT_HINT}</Text>

      <TextInput
        style={styles.input}
        placeholder="Estimated duration (e.g. 1 day, 3 hours) — optional"
        value={estimatedDuration}
        onChangeText={setEstimatedDuration}
        accessibilityLabel="Estimated duration"
      />

      <View style={{flexDirection:'row',gap:10,flexWrap:'wrap'}}>
      {!editingBid&&<Button variant="secondary" title="Save draft" accessibilityLabel="Save draft"
        style={{flexGrow:1,flexBasis:120}} disabled={loading||draft.busy} onPress={saveOfferAndExit}/>}
      <Button style={{flexGrow:1,flexBasis:120}} disabled={draft.busy}
        title={editingBid ? 'Update Offer' : 'Send offer'}
        onPress={editingBid ? handleUpdateBid : handlePlaceBid}
        loading={loading}
        accessibilityLabel={editingBid ? 'Update offer' : 'Submit offer'}
      />
      </View>
      {editingBid && (
        <TouchableOpacity accessibilityRole="button" style={styles.cancelEditBtn} onPress={() => setEditingBid(false)}>
          <Text style={styles.cancelEditBtnText}>Cancel</Text>
        </TouchableOpacity>
      )}
    </>
  )

  // nested: shown under its parent in a thread; otherwise a follow-up says what it follows.
  const renderQuestion = (q, nested = false) => isRemovedQuestion(q) ? (
    // A removed question keeps its place as one muted line: no author, no answer.
    <View key={q.id} style={styles.questionRemoved} onLayout={event => onQuestionCardLayout(q.id, event)}>
      <Text style={styles.questionRemovedText}>{REMOVED_QUESTION_TEXT}</Text>
    </View>
  ) : (

              <View key={q.id} style={[styles.questionCard, highlightQuestionId === q.id && styles.questionHighlight]}
                onLayout={event => onQuestionCardLayout(q.id, event)}>
                <View style={styles.questionRow}>
                  <Text style={styles.questionAsker}>
                    {q.parent_id ? `${FOLLOW_UP_PREFIX} · ` : ''}{questionByline(questionAuthorName(q.asker_id, currentUser?.id, q.askerName), nzDate(new Date(q.created_at)), isEditedQuestion(q))}
                  </Text>
                  {q.answer && q.asker_id === currentUser?.id && newAnswerIds.has(q.id) && (
                    <View style={styles.newAnswerBadge}><Text style={styles.newAnswerBadgeText}>{NEW_ANSWER_LABEL}</Text></View>
                  )}
                </View>
                {!nested && !!followUpContext(q, questions) && (
                  <Text style={styles.followUpContext} numberOfLines={2}>Following up: {followUpContext(q, questions)}</Text>
                )}
                {editingQuestionId === q.id ? (
                  <View style={styles.answerInputBlock}>
                    <TextInput
                      style={[styles.input, styles.multiline]}
                      value={editQuestionText}
                      onChangeText={setEditQuestionText}
                      multiline numberOfLines={3}
                      maxLength={QUESTION_MAX_LENGTH}
                      textAlignVertical="top"
                      autoFocus
                      accessibilityLabel="Edit your question"
                    />
                    <Text style={styles.questionPublicHint}>{job.visibility==='invite_only'?'Anyone who can view this job can see questions and answers.':'Questions and answers are public.'} Keep phone numbers, exact addresses and other private details out of them.</Text>
                    <View style={styles.qaActionRow}>
                      <Button
                        size="sm"
                        title="Save"
                        onPress={() => handleSaveQuestionEdit(q.id)}
                        loading={submittingQ}
                        disabled={!!questionTextError(editQuestionText)}
                        accessibilityLabel="Save your question"
                      />
                      <TouchableOpacity onPress={() => { setEditingQuestionId(null); setEditQuestionText('') }}
                        accessibilityRole="button" accessibilityLabel="Cancel editing">
                        <Text style={styles.cancelEditBtnText}>Cancel</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : (
                  <Text style={styles.questionText}>{q.question}</Text>
                )}
                {editingQuestionId !== q.id && (questionAuthorActions(q, currentUser?.id).edit || questionAuthorActions(q, currentUser?.id).remove) && (
                  <View style={styles.questionOwnActions}>
                    {questionAuthorActions(q, currentUser?.id).edit && (
                      <TouchableOpacity style={styles.questionOwnBtn} disabled={submittingQ}
                        onPress={() => { setEditingQuestionId(q.id); setEditQuestionText(q.question || '') }}
                        accessibilityRole="button" accessibilityLabel="Edit your question" accessibilityState={{ disabled: submittingQ }}>
                        <Text style={styles.questionOwnBtnText}>Edit</Text>
                      </TouchableOpacity>
                    )}
                    <TouchableOpacity style={styles.questionOwnBtn} disabled={submittingQ}
                      onPress={() => handleRemoveQuestion(q.id)}
                      accessibilityRole="button" accessibilityLabel="Remove your question" accessibilityState={{ disabled: submittingQ }}>
                      <Text style={styles.questionOwnBtnText}>Remove</Text>
                    </TouchableOpacity>
                  </View>
                )}
                {q.answer ? (
                  <View style={styles.answerBlock}>
                    <Text style={styles.answerLabel}>Answer:</Text>
                    <Text style={styles.answerText}>{q.answer}</Text>
                    {/* Your answered question with no offer yet: make one, or say you won't. */}
                    {answerNeedsCheck && myQuestionState.questionId === q.id && canBid && !alreadyBid && (
                      <View style={styles.offerActionRow}>
                        <TouchableOpacity style={styles.noChangeBtn} accessibilityRole="button" accessibilityLabel="Make an offer"
                          onPress={() => openJobScrollRef.current?.scrollToEnd({ animated: true })}>
                          <Text style={styles.makeOfferLink}>Make an offer</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.noChangeBtn} onPress={confirmNotInterested} disabled={savingAnswerCheck}
                          accessibilityRole="button" accessibilityLabel={NOT_INTERESTED.action} accessibilityState={{ disabled: savingAnswerCheck }}>
                          <Text style={styles.noChangeText}>{NOT_INTERESTED.action}</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                ) : isJobOwner ? (
                  answeringId === q.id ? (
                    <View style={styles.answerInputBlock}>
                      <TextInput
                        style={[styles.input, styles.multiline]}
                        placeholder={ANSWER_PLACEHOLDER}
                        value={answerText}
                        onChangeText={setAnswerText}
                        multiline numberOfLines={3}
                        textAlignVertical="top"
                        autoFocus
                        accessibilityLabel="Answer"
                      />
                      <View style={styles.qaActionRow}>
                        <Button
                          size="sm"
                          title="Post answer"
                          onPress={() => handleAnswerQuestion(q.id)}
                          loading={submittingQ}
                        />
                        <TouchableOpacity accessibilityRole="button" onPress={() => { setAnsweringId(null); setAnswerText('') }}>
                          <Text style={styles.cancelEditBtnText}>Cancel</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ) : (
                    <TouchableOpacity onPress={() => { setAnsweringId(q.id); setAnswerText('') }}
                      style={requesterOpen ? styles.requesterAnswerBtn : styles.answerBtn}
                      accessibilityRole="button" accessibilityLabel={`Answer this question: ${q.question}`}>
                      <Text style={requesterOpen ? styles.requesterAnswerBtnText : styles.answerBtnText}>Answer this question</Text>
                    </TouchableOpacity>
                  )
                ) : (
                  <Text style={styles.pendingAnswerText}>Awaiting answer from requester</Text>
                )}
              </View>
  )
  // Your question with its follow-ups under it; "Add a follow-up" once it's all answered.
  const renderThread = thread => (
    <View key={thread.question.id}>
      {renderQuestion(thread.question)}
      {thread.followUps.length > 0 && (
        <View style={styles.followUps}>
          {thread.followUps.map(followUp => renderQuestion(followUp, true))}
        </View>
      )}
      {canAddFollowUp(thread, currentUser?.id, job.status === 'open') && (
        followUpParentId === thread.question.id ? (
          <View style={[styles.followUps, styles.answerInputBlock]}>
            <TextInput
              style={[styles.input, styles.multiline]}
              value={followUpText}
              onChangeText={setFollowUpText}
              multiline numberOfLines={3}
              maxLength={QUESTION_MAX_LENGTH}
              textAlignVertical="top"
              autoFocus
              accessibilityLabel={FOLLOW_UP_FIELD_LABEL}
            />
            <Text style={styles.questionPublicHint}>{job.visibility==='invite_only'?'Anyone who can view this job can see questions and answers.':'Questions and answers are public.'} Keep phone numbers, exact addresses and other private details out of them.</Text>
            <View style={styles.qaActionRow}>
              <Button size="sm" title="Post follow-up" onPress={() => handleFollowUp(thread.question.id)}
                loading={submittingQ} disabled={!!questionTextError(followUpText)} accessibilityLabel="Post follow-up" />
              <TouchableOpacity onPress={() => { setFollowUpParentId(null); setFollowUpText('') }}
                accessibilityRole="button" accessibilityLabel="Cancel follow-up">
                <Text style={styles.cancelEditBtnText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <TouchableOpacity style={[styles.followUps, styles.noChangeBtn]} onPress={() => { setFollowUpParentId(thread.question.id); setFollowUpText('') }}
            accessibilityRole="button" accessibilityLabel={FOLLOW_UP_LABEL}>
            <Text style={styles.makeOfferLink}>{FOLLOW_UP_LABEL}</Text>
          </TouchableOpacity>
        )
      )}
    </View>
  )
  const questionsJSX = (
    <>
        {/* Feature 2: Q&A section */}
        {job.status === 'open' && (
          <View style={styles.section} onLayout={event => { qaSectionY.current = event.nativeEvent.layout.y }}>
            <Text style={styles.sectionTitle}>Questions & Answers</Text>
            {!pendingOffer && !isJobOwner && currentUser && job.status === 'open' && (
              myBid || myInvite || questions.some(q => q.asker_id === currentUser.id && !q.removed_at)
                ? <><Text style={styles.questionPublicHint}>Need photos, measurements or access details? Ask the requester in a private message.</Text>
                  <Button title="Message privately" variant="secondary" onPress={openQuoteChat}/></>
                : <Text style={styles.questionPublicHint}>You can message privately once invited or after posting a question or making an offer.</Text>
            )}
            {questions.length === 0 && (
              <EmptyState
                compact
                icon="chatbubbles-outline"
                title="No questions yet"
                body="Questions about this job will show up here."
              />
            )}
            {requesterOpen ? unansweredQuestions.map(q => renderQuestion(q)) : questionThreads(questions).map(renderThread)}
            {/* Once you have a question here, further ones go under it as follow-ups. */}
            {!isJobOwner && currentUser && canAskNewQuestion(questions, currentUser.id) && (
              showAskInput ? (
                <View>
                  <TextInput
                    style={[styles.input, styles.multiline]}
                    placeholder="Ask the requester a question about this job..."
                    value={askText}
                    onChangeText={setAskText}
                    multiline numberOfLines={3}
                    textAlignVertical="top"
                    autoFocus
                    accessibilityLabel="Your question"
                  />
                  <Text style={styles.questionPublicHint}>{job.visibility==='invite_only'?'Anyone who can view this job can see questions and answers.':'Questions and answers are public.'} Keep phone numbers, exact addresses and other private details out of them.</Text>
                  <View style={styles.qaActionRow}>
                    <Button
                      size="sm"
                      title="Post question"
                      onPress={handleAskQuestion}
                      loading={submittingQ}
                      disabled={!askText.trim()}
                    />
                    <TouchableOpacity accessibilityRole="button" onPress={() => { setShowAskInput(false); setAskText('') }}>
                      <Text style={styles.cancelEditBtnText}>Cancel</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                <Button
                  variant="secondary"
                  icon="help-circle-outline"
                  title={job.visibility==='invite_only'?'Ask a question':'Ask publicly'}
                  onPress={() => setShowAskInput(true)}
                  style={{ marginTop: 8 }}
                />
              )
            )}
          </View>
        )}

    </>
  )
  const offerDetails = bid => (
    <>
                {isSeparateQuote(bid.pricing_type) && <Text style={styles.quoteLine}>{offerQuoteLine(bid)}</Text>}
                {bid.line_items?.length > 0 && (
                  <View style={styles.lineItemsBreakdown}>
                    {bid.line_items.map((li, i) => (
                      <View key={i} style={styles.breakdownRow}>
                        <Text style={styles.breakdownLabel}>{li.label || 'Work'}</Text>
                        <Text style={styles.breakdownAmount}>{nzMoney(li.amount)}</Text>
                      </View>
                    ))}
                  </View>
                )}
                {bid.message ? <Text style={styles.bidMessage}>{bid.message}</Text> : null}
                {(bid.available_from || bid.available_period) && (
                  <Text style={styles.bidMeta}><Icon name="calendar-outline" size={12} color={colors.textMuted} /> {bid.available_from?'Available from':'Time of day'}: {formatOfferAvailability(bid.available_from,bid.available_time,bid.available_period)}</Text>
                )}
                {!requesterAccepted && bid.estimated_duration && (
                  <Text style={styles.bidMeta}><Icon name="time-outline" size={12} color={colors.textMuted} /> Est. duration: {bid.estimated_duration}</Text>
                )}
                {bid.materials && (
                  <Text style={styles.bidMeta}><Icon name="construct-outline" size={12} color={colors.textMuted} /> {OFFER_MATERIALS_LABELS[bid.materials] || bid.materials}</Text>
                )}
                {!requesterAccepted && <Text style={styles.bidStatus}>Status: {bid.status.toUpperCase()}</Text>}
    </>
  )
  const offersJSX = (
    <>
        {/* Bids list for job owner */}
        {isJobOwner && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              {requesterAccepted ? 'Your provider' : bids.length === 0 ? 'Offers' : `${bids.length} Offer${bids.length > 1 ? 's' : ''} Received`}
            </Text>
            {!requesterAccepted && bids.length > 0 && (
              <Text style={styles.offersHint}>Private to you. Choose the right fit — reputation, location, availability and price.</Text>
            )}
            {!requesterAccepted && bids.length === 0 && (
              <EmptyState
                compact
                icon="pricetag-outline"
                title="No offers yet"
                body="When providers make an offer on your job, it'll appear here."
              />
            )}
            {(requesterAccepted ? bids.filter(bid => bid.status === 'accepted') : bids).map(bid => (
              <PressableCard key={bid.id} style={styles.bidCard}>
                <View style={requesterAccepted ? styles.acceptedProviderHeader : styles.bidHeader}>
                  <TouchableOpacity
                    style={styles.bidProvider}
                    onPress={() => navigation.navigate('ProviderProfile', { providerId: bid.provider_id })}
                    accessibilityRole="button"
                    accessibilityLabel={`View ${bid.profiles?.full_name || 'provider'}'s profile`}>
                    {bid.profiles?.avatar_url ? (
                      <Image source={{ uri: bid.profiles.avatar_url }} style={styles.bidAvatar} />
                    ) : (
                      <View style={styles.bidAvatarFallback}>
                        <Text style={styles.bidAvatarInitials}>
                          {(bid.profiles?.full_name || '?').trim().charAt(0).toUpperCase()}
                        </Text>
                      </View>
                    )}
                    <View style={{ flex: 1 }}>
                      <Text style={styles.bidName} numberOfLines={requesterAccepted ? undefined : 1}>{bid.profiles?.full_name || 'Provider'}</Text>
                      <Text style={styles.bidProviderMeta} numberOfLines={requesterAccepted ? undefined : 1}>
                        {bid.stats?.ratingCount > 0
                          ? `★ ${bid.stats.ratingAvg.toFixed(1)} (${bid.stats.ratingCount})`
                          : 'New provider'}
                        {requesterAccepted || bid.stats?.jobsDone > 0 ? ` · ${bid.stats?.jobsDone || 0} done` : ''}
                      </Text>
                    </View>
                  </TouchableOpacity>
                  <Text style={styles.bidAmount}>{requesterAccepted ? 'Original offer: ' : ''}{formatOfferAmount(bid.amount, bid.pricing_type)}</Text>
                </View>
                {!requesterAccepted && offerDetails(bid)}
                {bid.status === 'pending' && job.status === 'open' && (
                  <Button
                    icon="checkmark"
                    title={acceptingBidId === bid.id ? 'Saving…' : 'Accept This Offer'}
                    disabled={!!acceptingBidId}
                    onPress={() => handleAcceptBid(bid)}
                    style={{ marginTop: 4 }}
                    accessibilityLabel={`Accept offer from ${bid.profiles?.full_name}`}
                  />
                )}
                {bid.status === 'accepted' && (
                  <>
                    <Button
                      variant={requesterAccepted ? 'primary' : 'secondary'}
                      icon="chatbubble-ellipses-outline"
                      title="Chat with Provider"
                      onPress={() => navigation.navigate('Chat', {
                        jobId: job.id, jobTitle: job.title,
                        otherUserId: bid.provider_id,
                        otherUserName: bid.profiles?.full_name || 'Provider',
                      })}
                      style={{ marginTop: 6 }}
                      accessibilityLabel={`Chat with ${bid.profiles?.full_name}`}
                    />
                    <Button
                      variant="secondary"
                      title="View provider profile"
                      onPress={() => navigation.navigate('ProviderProfile', { providerId: bid.provider_id })}
                      style={{ marginTop: 6 }}
                      accessibilityLabel={`View ${bid.profiles?.full_name}'s profile`}
                    />
                  </>
                )}
              </PressableCard>
            ))}
          </View>
        )}
    </>
  )
  const jobDetailsJSX = (
    <>
        {/* Job card */}
        <View style={styles.card}>
          {!compactRequesterDetails && <View style={styles.cardHeader}>
            <Text style={styles.category}>Category: {job.category}</Text>
            <Text style={styles.price}>
              {jobBudget(job)}
            </Text>
          </View>}
          {!compactRequesterDetails && isJobOwner && <Text style={styles.title} accessibilityRole="header">{job.title}</Text>}
          <Text style={styles.description}>{job.description}</Text>

          {/* Feature 1: materials/access */}
          {job.materials_type && (
            <View style={styles.accessRow}>
              <Icon name="construct-outline" size={14} color={colors.textSecondary} />
              <Text style={styles.accessText}>{MATERIALS_LABELS[job.materials_type] || job.materials_type}</Text>
            </View>
          )}
          {job.access_conditions?.length > 0 && (
            <View style={styles.accessRow}>
              <Icon name="car-outline" size={14} color={colors.textSecondary} />
              <Text style={styles.accessText}>{job.access_conditions.map(c => ACCESS_LABELS[c] || c).join(', ')}</Text>
            </View>
          )}
          {job.location_note && !requesterAccepted ? (
            <View style={styles.accessRow}>
              <Icon name="document-text-outline" size={14} color={colors.textSecondary} />
              <Text style={styles.accessText}>{job.location_note}</Text>
            </View>
          ) : null}

          <JobPrivateGallery key={job.id} jobId={job.id} revision={focused} style={{width:'100%',height:200}}/>
          {job.photos?.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.photoStrip} style={styles.photoStripWrap}>
              {job.photos.map((url, i) => (
                <Image key={i} source={{ uri: url }} style={styles.photoStripImg} />
              ))}
            </ScrollView>
          )}

          <LocationMap
            location={displayLocation}
            kind="job"
            badge={job.area_hectares && displayLocation?.polygon ? `${job.area_hectares} ha` : null}
            onPress={displayLocation?.mode === 'exact' ? openJobMap : undefined}
            accessibilityLabel={displayLocation?.mode === 'exact' ? 'View job location pin on map' : undefined}
            note={addressPrivate ? ADDRESS_PRIVATE_NOTE : null}
            fallback={<>
              <Text style={styles.location}><Icon name="location-outline" size={13} color={colors.textMuted} /> Location: {locationText}</Text>
              {addressPrivate ? (
                <Text style={styles.locationNote}><Icon name="lock-closed-outline" size={12} color={colors.textMuted} /> {ADDRESS_PRIVATE_NOTE}</Text>
              ) : null}
            </>}
          />

          {job.location_note ? <Text style={styles.locationNote}><Icon name="document-text-outline" size={12} color={colors.textMuted} /> {job.location_note}</Text> : null}
          <Text style={styles.locationNote}><Icon name="calendar-outline" size={12} color={colors.textMuted} /> Requested: {jobRequested(job)}</Text>
          {!requesterAccepted && <Text style={styles.status}>Status: {job.status.toUpperCase()}</Text>}
        </View>

    </>
  )

  const paymentJSX = job.status === 'completed' && completion && !completion.error && acceptedBid ? (
            <JobPaymentHandoff
              bidId={acceptedBid.id}
              total={completion.final_total ?? (acceptedBid.pricing_type === 'fixed' ? acceptedBid.amount : null)}
              method={acceptedBid.payment_method}
              onMessages={() => navigation.navigate('Chat', {
                jobId: job.id, jobTitle: job.title, otherUserId: acceptedBid.provider_id,
                otherUserName: acceptedBid.profiles?.full_name || 'Provider',
              })}
              sortedAt={acceptedBid.payment_sorted_at}
              sortedBy={acceptedBid.payment_sorted_by}
              requesterId={job.requester_id}
              providerId={acceptedBid.provider_id}
              providerName={acceptedBid.profiles?.full_name}
              canUpdate={false /* requester sees the status only */}
              onChanged={fetchData}
            />
  ) : null

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      {headerJSX}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} enabled={Platform.OS === 'android'}>
      <ScrollView ref={openJobScrollRef} style={styles.container} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets={true}>
          <UnreadMessages threads={threads} navigation={navigation} jobId={job.id} title={job.title}/>

        {pendingOffer && <View style={styles.pendingOffer}>
          <Text accessibilityRole="header" style={styles.pendingOfferTitle}>{jobNextMove(job,'provider',{hasPendingBid:true}).detail}</Text>
          <Text style={styles.pendingOfferHint}>Private messaging is now available. Ask the requester any follow-up questions.</Text>
          <Button title="Message privately" onPress={openQuoteChat}/>
        </View>}
        {isJobOwner && acceptedBid && ['accepted','in_progress','awaiting_completion','completed'].includes(job.status) &&
          <AgreedPriceCard bidId={acceptedBid.id} viewerRole="requester" onSaved={fetchData}/>}
        {notSelected && <>
          <View style={styles.notSelectedBanner} accessibilityRole="summary">
            <Text style={styles.notSelectedEyebrow}>{NOT_SELECTED.eyebrow}</Text>
            <Text style={styles.notSelectedTitle}>{NOT_SELECTED.title}</Text>
            <Text style={styles.notSelectedBody}>{NOT_SELECTED.body}</Text>
          </View>
          {/* Your offer, open rather than tucked away. */}
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Your offer</Text>
            <View style={styles.myBidSummary}>
              <Text style={styles.myBidAmount}>{formatOfferAmount(myBid.amount, myBid.pricing_type)}</Text>
              {isSeparateQuote(myBid.pricing_type) && <Text style={styles.quoteLine}>{offerQuoteLine(myBid)}</Text>}
              {myBid.line_items?.map((item,i) => <Text key={i}>{item.label || 'Work'} · {nzMoney(item.amount)}</Text>)}
              {myBid.message ? <Text style={styles.myBidMessage}>{myBid.message}</Text> : null}
              <Text style={styles.myBidStatus}>{offerStatusLabel(myBid.status)}</Text>
            </View>
          </View>
        </>}

        {myInvite && (
          <View style={styles.invitedBanner}>
            <Icon name="mail-open-outline" size={20} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.invitedBannerTitle}>{myInvite.status === 'accepted' ? 'Invitation accepted' : 'Invitation received'}</Text>
              <Text style={styles.invitedBannerSub}>
                {(requesterProfile?.full_name?.split(' ')[0] || 'The requester')} invited you directly. You can make an offer below.
              </Text>
            </View>
            {myInvite.status !== 'accepted' && <TouchableOpacity accessibilityRole="button" onPress={async () => {
              const { error } = await respondToJobInvitation(myInvite, 'accept')
              if (error) Alert.alert('Could not accept invitation', error.message)
              else setMyInvite({ ...myInvite, status: 'accepted' })
            }}><Text style={styles.declineLink}>Accept</Text></TouchableOpacity>}
            <TouchableOpacity
              onPress={handleDeclineInvite}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Decline this invitation">
              <Text style={styles.declineLink}>Decline</Text>
            </TouchableOpacity>
          </View>
        )}

        {myReferral && (
          <View style={styles.invitedBanner}>
            <Icon name="people-outline" size={20} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.invitedBannerTitle}>
                {firstName(myReferral.referrerName, 'A member')} recommended you{myReferral.note ? ':' : ''}
              </Text>
              {!!myReferral.note && <Text style={styles.invitedBannerSub}>“{myReferral.note}”</Text>}
              <View style={styles.referralActions}>
                {canBid && <TouchableOpacity accessibilityRole="button" onPress={() => respondToReferral('responded')}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <Text style={styles.referralAction}>Make an offer</Text>
                </TouchableOpacity>}
                <TouchableOpacity accessibilityRole="button" onPress={() => respondToReferral('dismissed')}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityLabel="Dismiss this recommendation">
                  <Text style={styles.referralDismiss}>Dismiss</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}

        {compactRequesterDetails ? <>
          {requesterOpen && unansweredQuestions.length > 0 && questionsJSX}
          {requesterAccepted && <NextMoveBanner nextMove={{ ...acceptedNextMove,
            label: acceptedNextMove?.label || 'Provider accepted',
            detail: `Provider accepted. ${acceptedNextMove?.detail || ''}`.trim(),
          }} style={{ marginBottom: spacing.md }} />}
          {offersJSX}
          <JobRecommendations job={job} ownerId={currentUser?.id} navigation={navigation} focused={focused}
            sectionStyle={styles.section} titleStyle={styles.sectionTitle} />
          {requesterAccepted && <>
            <JobArrangementSummary arrival={workSchedule?.arrival_start_at} duration={acceptedBid?.estimated_duration} offer={acceptedBid} />
            <JobCompletion record={completion} />
            {paymentJSX}
          </>}
          <View style={styles.section}>
            <TouchableOpacity style={styles.detailsToggle} accessibilityRole="button" accessibilityLabel="Job details"
              accessibilityState={{ expanded: detailsExpanded }} onPress={() => setDetailsExpanded(value => !value)}>
              <View style={{ flex: 1 }}>
                <Text style={styles.detailsTitle}>Job details</Text>
                <Text style={styles.locationNote}>{job.category}{' \u00b7 '}{jobBudget(job)}</Text>
              </View>
              <Icon name={detailsExpanded ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textMuted} />
            </TouchableOpacity>
            {detailsExpanded && <>
              {jobDetailsJSX}
              {requesterAccepted && acceptedBid && offerDetails(acceptedBid)}
              {requesterOpen && answeredQuestions.length > 0 && <View>
                <Text style={styles.sectionTitle}>Answered questions</Text>
                {answeredQuestions.map(q => renderQuestion(q))}
              </View>}
            </>}
          </View>
        </> : jobDetailsJSX}

        {/* Owner shortcut to the management screen (edit / share / cancel / delete).
            Hidden when we arrived from Manage, so Back just returns there. */}
        {isJobOwner && !fromManage && (
          <Button
            icon="settings-outline"
            title="Manage job"
            onPress={() => navigation.navigate('ManageTask', { job, bidCount: bids.length })}
            style={{ marginBottom: 16 }}
            accessibilityLabel="Manage this job"
          />
        )}

        {isJobOwner && acceptedBid && ['in_progress', 'awaiting_completion', 'completed'].includes(job.status) && (
          <>
            <JobArrangementSummary arrival={workSchedule?.arrival_start_at}
              duration={acceptedBid.estimated_duration} offer={acceptedBid}/>
            <JobCompletion record={completion} />
            {paymentJSX}
          </>
        )}

        {/* Requester: completed — leave / edit the provider review */}
        {isJobOwner && job.status === 'completed' && acceptedBid && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Reviews</Text>
            {jobReviewStatus(providerReview === undefined ? undefined : !!providerReview, !!receivedReview).map(label =>
              <Text key={label} style={styles.detailLabel}>{label}</Text>)}
            <ReceivedReview review={receivedReview} fromLabel={acceptedProviderName || 'The provider'} forTitle={job.title} />
            <Button
              title={providerReview ? `Edit review (${providerReview.rating}/5)` : `Review ${acceptedProviderName}`}
              onPress={() => setProviderReviewVisible(true)}
              accessibilityLabel={providerReview ? 'Edit provider review' : 'Review provider'}
            />
          </View>
        )}

        {!requesterOpen && questionsJSX}

        {/* Features 3 & 4: Bid section for providers */}
        {canBid && (
          <View style={styles.section} onLayout={event=>{
            if(!resumeOffer.current||!draft.ready)return
            resumeOffer.current=false
            openJobScrollRef.current?.scrollTo({y:Math.max(0,event.nativeEvent.layout.y-12),animated:true})
          }}>
            {alreadyBid && !editingBid ? (
              <>
                <Text style={styles.sectionTitle}>Your offer</Text>
                <View style={styles.myBidSummary}>
                  <Text style={styles.myBidAmount}>{formatOfferAmount(myBid?.amount, myBid?.pricing_type)}</Text>
                  {isSeparateQuote(myBid?.pricing_type) && <Text style={styles.quoteLine}>{offerQuoteLine(myBid)}</Text>}
                  {myBid?.line_items?.length > 0 && (
                    <View style={styles.lineItemsBreakdown}>
                      {myBid.line_items.map((li, i) => (
                        <View key={i} style={styles.breakdownRow}>
                          <Text style={styles.breakdownLabel}>{li.label || 'Work'}</Text>
                          <Text style={styles.breakdownAmount}>{nzMoney(li.amount)}</Text>
                        </View>
                      ))}
                    </View>
                  )}
                  {myBid?.message ? <Text style={styles.myBidMessage}>{myBid.message}</Text> : null}
                  {(myBid?.available_from || myBid?.available_period) && (
                    <Text style={styles.myBidMeta}><Icon name="calendar-outline" size={12} color={colors.textMuted} /> {myBid.available_from?'Available from':'Time of day'}: {formatOfferAvailability(myBid.available_from,myBid.available_time,myBid.available_period)}</Text>
                  )}
                  {myBid?.estimated_duration && (
                    <Text style={styles.myBidMeta}><Icon name="time-outline" size={12} color={colors.textMuted} /> Est. duration: {myBid.estimated_duration}</Text>
                  )}
                  {myBid?.materials && (
                    <Text style={styles.myBidMeta}><Icon name="construct-outline" size={12} color={colors.textMuted} /> {OFFER_MATERIALS_LABELS[myBid.materials] || myBid.materials}</Text>
                  )}
                  <Text style={styles.myBidStatus}>{offerStatusLabel(myBid?.status)}</Text>
                  {myBid?.status==='pending'&&<Text style={styles.myBidMeta}>Waiting for the requester to choose. If accepted, you confirm arrival.</Text>}
                </View>
                {myBid?.status === 'pending' && answerNeedsCheck && (
                  <Text style={styles.answerCheckHint}>Your question was answered. Update your offer if anything changes.</Text>
                )}
                {myBid?.status === 'pending' && (
                  <View style={styles.offerActionRow}>
                    <Button
                      size="sm"
                      title="Edit offer"
                      onPress={() => setEditingBid(true)}
                      style={{ marginTop: 4 }}
                      accessibilityLabel="Edit your offer"
                    />
                    {/* Clears Home's "Question answered" item without changing the offer. */}
                    {answerNeedsCheck && (
                      <TouchableOpacity style={styles.noChangeBtn} onPress={() => saveAnswerChoice('no_change')} disabled={savingAnswerCheck}
                        accessibilityRole="button" accessibilityLabel="No change needed to your offer"
                        accessibilityState={{ disabled: savingAnswerCheck }}>
                        <Text style={styles.noChangeText}>No change needed</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}
              </>
            ) : !editingBid && hasPassed(answerChoice, alreadyBid) ? (
              <View style={styles.passedRow}>
                <Text style={styles.passedText}>{NOT_INTERESTED.passed}</Text>
                <TouchableOpacity onPress={undoNotInterested} disabled={savingAnswerCheck} style={styles.noChangeBtn}
                  accessibilityRole="button" accessibilityLabel={`${NOT_INTERESTED.undo}: ${NOT_INTERESTED.passed}`} accessibilityState={{ disabled: savingAnswerCheck }}>
                  <Text style={styles.makeOfferLink}>{NOT_INTERESTED.undo}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <>
                <Text style={styles.sectionTitle}>{editingBid ? 'Edit your offer' : 'Make an Offer'}</Text>
                {!editingBid&&!draft.ready?<View>
                  <Text style={styles.offersHint}>{draft.failure||'Checking for a private draft…'}</Text>
                  {!!draft.failure&&<Button title="Retry" onPress={draft.retry}/>}
                </View>:<View pointerEvents={loading||draft.busy?'none':'auto'}>
                  {bidFormJSX}
                  {!editingBid&&(draft.warning||(loading&&offerFeedback))&&<>
                    <Text accessibilityLiveRegion="polite" style={styles.offersHint}>{loading&&offerFeedback?offerFeedback:draft.warning}</Text>
                    {draft.status?.startsWith('Draft not saved')&&<Button title="Retry saving" disabled={loading||draft.busy} onPress={()=>draft.write('save')}/>}
                  </>}
                </View>}
                {!editingBid && canPassOnJob({ own: isJobOwner, hasOffer: alreadyBid, status: job.status }) && (
                  <TouchableOpacity onPress={confirmNotInterested} disabled={savingAnswerCheck} style={styles.notInterestedBtn}
                    accessibilityRole="button" accessibilityLabel={NOT_INTERESTED.action} accessibilityState={{ disabled: savingAnswerCheck }}>
                    <Text style={styles.noChangeText}>{NOT_INTERESTED.action}</Text>
                  </TouchableOpacity>
                )}
              </>
            )}
          </View>
        )}

        {/* Requester-only account: prompt to enable providing before offering */}
        {needsProviderOptIn && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Make an offer</Text>
            <Text style={styles.optInBody}>
              Offering on jobs is a provider feature. Enable providing on your account to make an offer — you can still request help as usual.
            </Text>
            <Button
              title="Enable providing"
              icon="briefcase-outline"
              onPress={handleEnableProviding}
              style={{ marginTop: 12 }}
              accessibilityLabel="Enable providing to make an offer"
            />
          </View>
        )}

        {/* Referrals: anyone but the owner can recommend someone for an open job. */}
        {canRecommend && (
          <View style={styles.recommendBlock}>
            {job.open_to_recommendations ? (
              <TouchableOpacity style={styles.recommendPrompt} onPress={() => setRecommendVisible(true)}
                accessibilityRole="button" accessibilityLabel={OPEN_TO_RECOMMENDATIONS_PROMPT}>
                <Icon name="people-outline" size={22} color={colors.primary} />
                <Text style={styles.recommendPromptText}>{OPEN_TO_RECOMMENDATIONS_PROMPT}</Text>
                <Icon name="chevron-forward" size={18} color={colors.primary} />
              </TouchableOpacity>
            ) : (
              <Button variant="secondary" icon="people-outline" title="Know someone?"
                onPress={() => setRecommendVisible(true)}
                accessibilityLabel="Know someone? Recommend someone for this job" />
            )}
            {!!referralFeedback && <Text style={styles.recommendFeedback} accessibilityRole="alert">{referralFeedback}</Text>}
          </View>
        )}

        {!compactRequesterDetails && offersJSX}
        <View style={{ height: insets.bottom + 24 }} />
      </ScrollView>
      </KeyboardAvoidingView>
      {canRecommend && <RecommendSheet visible={recommendVisible} job={job} viewerId={currentUser?.id}
        onClose={() => setRecommendVisible(false)}
        onSent={message => { setRecommendVisible(false); setReferralFeedback(message) }} />}
      <ReviewModal
        visible={providerReviewVisible}
        title={providerReview ? 'Edit provider review' : 'Review provider'}
        subtitle={`How was working with ${acceptedProviderName}?`}
        forTitle={job?.title}
        initialRating={providerReview?.rating || 0}
        initialComment={providerReview?.comment || ''}
        saving={savingProviderReview}
        onClose={() => setProviderReviewVisible(false)}
        onSubmit={handleSubmitProviderReview}
        onSkip={providerReview ? undefined : () => skipReview('requester', () => setProviderReviewVisible(false))}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background, padding: 16 },

  header: {
    backgroundColor: colors.background,
    paddingHorizontal: 20,
    paddingBottom: 14,
  },
  headerTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  backBtn:     { minHeight: 36, justifyContent: 'center', flexDirection: 'row', alignItems: 'center' },
  backBtnText: { color: colors.primary, fontSize: 15, fontWeight: '600' },
  kicker:      { fontSize: 13, fontWeight: '700', color: colors.accent, marginBottom: 8 },
  headerTitle: { fontSize: 34, lineHeight: 38, fontWeight: '700', color: colors.textPrimary },

  watchBtn:       { width: 40, height: 40, borderRadius: 20, backgroundColor: '#f0f0f0', alignItems: 'center', justifyContent: 'center', opacity: 0.55 },
  watchBtnActive: { backgroundColor: '#ede7f6', opacity: 1 },
  watchBtnText:   { fontSize: 18 },

  invitedBanner: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, backgroundColor: colors.primaryLight, borderRadius: 12, padding: 14, marginBottom: 16 },
  invitedBannerTitle: { fontSize: 14, fontWeight: '700', color: colors.primary },
  invitedBannerSub:   { fontSize: 12.5, color: colors.textSecondary, marginTop: 3, lineHeight: 18 },
  declineLink:        { fontSize: 13, fontWeight: '700', color: colors.danger },
  referralActions:    { flexDirection: 'row', gap: 18, marginTop: 8 },
  referralAction:     { fontSize: 13, fontWeight: '700', color: colors.primary },
  referralDismiss:    { fontSize: 13, fontWeight: '700', color: colors.textSecondary },
  recommendBlock:     { marginBottom: 16 },
  recommendPrompt:    { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 12, borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.primaryLight },
  recommendPromptText: { flex: 1, fontSize: 15, lineHeight: 21, fontWeight: '700', color: colors.primary },
  recommendFeedback:  { fontSize: 13, fontWeight: '600', color: colors.primary, marginTop: 8, textAlign: 'center' },

  card: { backgroundColor: colors.white, borderRadius: 12, padding: 16, marginBottom: 16, borderWidth: 1, borderColor: colors.border },
  cardHeader:  { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  category:    { backgroundColor: colors.primaryLight, color: colors.primary, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, fontSize: 13, fontWeight: '600' },
  price:       { fontWeight: 'bold', color: colors.primary, fontSize: 15 },
  title:       { fontSize: 20, fontWeight: 'bold', color: colors.textPrimary, marginBottom: 8 },
  description: { color: colors.textSecondary, fontSize: 15, marginBottom: 10, lineHeight: 24 },
  location:    { color: colors.textMuted, fontSize: 14, marginBottom: 6 },
  status:      { color: colors.textMuted, fontSize: 13 },

  // Feature 1: materials/access
  accessRow:  { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginBottom: 5 },
  accessIcon: { fontSize: 14 },
  accessText: { fontSize: 13, color: colors.textSecondary, flex: 1, lineHeight: 18 },

  section:      { backgroundColor: colors.white, borderRadius: 12, padding: 16, marginBottom: 16, borderWidth: 1, borderColor: colors.border },
  sectionTitle: { fontSize: 18, fontWeight: 'bold', color: colors.textPrimary, marginBottom: 14 },
  confirmBody: { fontSize: 13, lineHeight: 19, color: colors.textSecondary, marginTop: -4, marginBottom: 14 },
  optInBody: { fontSize: 14, color: colors.textSecondary, lineHeight: 20 },

  input:     { backgroundColor: colors.background, borderRadius: 8, padding: 14, fontSize: 16, borderWidth: 1, borderColor: colors.border, marginBottom: 10 },
  multiline: { height: 90, textAlignVertical: 'top' },

  // Feature 4: line items
  lineItemRow:     { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  lineItemLabel:   { flex: 1, marginBottom: 0 },
  lineItemAmount:  { width: 90, marginBottom: 0 },
  removeItemBtn:   { color: colors.textMuted, fontSize: 18, paddingHorizontal: 4 },
  addLineItemBtn:  { minHeight:44, justifyContent:'center', paddingVertical: 6, marginBottom: 4 },
  addLineItemText: { color: colors.primary, fontSize: 14, fontWeight: '600' },
  bidTotalRow:     { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderTopWidth: 1, borderTopColor: '#e8e8e8', marginBottom: 10 },
  bidTotalLabel:   { fontSize: 14, fontWeight: '700', color: colors.textPrimary },
  bidTotalAmount:  { fontSize: 16, fontWeight: '700', color: colors.primary },

  // Offer pricing/materials segmented controls
  offerLabel:        { fontSize: 13, fontWeight: '700', color: colors.textSecondary, marginBottom: 8, marginTop: 4 },
  offerSegRow:       { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  offerSeg:          { borderWidth: 1, borderColor: colors.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: colors.white },
  offerSegActive:    { borderColor: colors.primary, backgroundColor: colors.primaryLight },
  offerSegText:      { fontSize: 13, fontWeight: '600', color: colors.textSecondary },
  offerSegTextActive:{ color: colors.primary },
  privacyNote:       { flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: colors.primaryLight, borderRadius: 8, padding: 10, marginBottom: 14 },
  privacyNoteText:   { flex: 1, fontSize: 12, color: colors.primary, lineHeight: 17 },
  offersHint:        { fontSize: 12, color: colors.textMuted, marginTop: -8, marginBottom: 12, lineHeight: 17 },

  availabilityBtn:     { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.background, borderRadius: 8, padding: 14, borderWidth: 1, borderColor: colors.border, marginBottom: 10 },
  availabilityBtnText: { color: colors.textSecondary, fontSize: 14, flex: 1 },
  clearDateBtn:        { color: colors.textMuted, fontSize: 16 },

  // Feature 3: editable bids
  myBidSummary: { backgroundColor: '#f9f9f9', borderRadius: 10, padding: 12, marginBottom: 10 },
  myBidAmount:  { fontSize: 18, fontWeight: '700', color: colors.primary, marginBottom: 4 },
  myBidMessage: { fontSize: 14, color: colors.textSecondary, marginBottom: 4 },
  myBidMeta:    { fontSize: 13, color: colors.textMuted, marginBottom: 2 },
  myBidStatus:  { fontSize: 12, color: colors.textMuted, marginTop: 4 },
  cancelEditBtn:   { paddingVertical: 12, alignItems: 'center', marginTop: 4 },
  cancelEditBtnText: { color: colors.textMuted, fontSize: 14 },

  // Line items breakdown (bid display)
  lineItemsBreakdown: { marginVertical: 6, paddingVertical: 6, borderTopWidth: 1, borderBottomWidth: 1, borderColor: '#e8e8e8' },
  breakdownRow:       { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 },
  breakdownLabel:     { fontSize: 13, color: colors.textSecondary },
  breakdownAmount:    { fontSize: 13, color: colors.textPrimary, fontWeight: '600' },

  // Bids list
  bidCard:    { backgroundColor: '#f9f9f9', borderRadius: 10, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: colors.border },
  bidHeader:  { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  bidProvider: { flexDirection: 'row', alignItems: 'center', flex: 1, marginRight: 8 },
  bidAvatar:   { width: 38, height: 38, borderRadius: 19, marginRight: 10, backgroundColor: '#eee' },
  bidAvatarFallback: { width: 38, height: 38, borderRadius: 19, marginRight: 10, backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center' },
  bidAvatarInitials: { color: colors.primary, fontWeight: '700', fontSize: 15 },
  bidProviderMeta:   { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  bidName:    { fontWeight: 'bold', fontSize: 16, color: colors.textPrimary },
  bidAmount:  { fontWeight: 'bold', fontSize: 16, color: colors.primary },
  quoteLine:  { fontSize: 13, color: colors.textSecondary, marginTop: 2 },
  quoteTotalInput: { maxWidth: 160 },
  bidMessage: { color: colors.textSecondary, fontSize: 14, marginBottom: 6 },
  bidMeta:    { fontSize: 13, color: colors.textMuted, marginBottom: 2 },
  bidStatus:  { color: colors.textMuted, fontSize: 13, marginBottom: 8, marginTop: 4 },

  // Photos
  photoStripWrap: { marginBottom: 10, marginHorizontal: -4 },
  photoStrip:     { gap: 8, paddingHorizontal: 4, paddingVertical: 2 },
  photoStripImg:  { width: 100, height: 100, borderRadius: 8, backgroundColor: '#f0f0f0' },

  // Map thumbnail
  mapThumbImg:       { width: '100%', height: 130, backgroundColor: '#e0e0e0' },
  locationNote:      { color: colors.textMuted, fontSize: 13, marginBottom: 6, lineHeight: 18 },

  acceptedTitle: { fontSize: typography.sizeXxl, lineHeight: spacing.xxxl },
  acceptedProviderHeader: { gap: spacing.sm, marginBottom: spacing.sm },
  detailsToggle: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: touchTarget.minHeight },
  detailsTitle: { color: colors.textPrimary, fontSize: typography.sizeLg, fontWeight: '700', marginBottom: spacing.sm },
  requesterAnswerBtn: { backgroundColor: colors.primary, padding: spacing.md, borderRadius: radius.md, minHeight: touchTarget.minHeight, justifyContent: 'center', alignItems: 'center' },
  requesterAnswerBtnText: { color: colors.white, fontSize: typography.sizeSm, fontWeight: '700' },

  // Feature 2: Q&A
  questionCard:    { backgroundColor: '#f9f9f9', borderRadius: 10, padding: 12, marginBottom: 10, borderWidth: 1, borderColor: '#e8e8e8' },
  questionHighlight: { backgroundColor: colors.warningLight },
  offerActionRow:  { flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
  noChangeBtn:     { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8, marginTop: 4 },
  noChangeText:    { fontSize: 14, color: colors.textSecondary, textDecorationLine: 'underline' },
  makeOfferLink:   { fontSize: 14, fontWeight: '700', color: colors.primary },
  answerCheckHint: { fontSize: 13, color: colors.textSecondary, marginBottom: 6 },
  questionPublicHint: { fontSize: 12, color: colors.textMuted, lineHeight: 17, marginTop: 6 },
  questionRow:     { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  questionAsker:   { fontSize: 13, fontWeight: '700', color: colors.textPrimary },
  questionText:    { fontSize: 14, color: '#333', lineHeight: 20, marginBottom: 8 },
  answerBlock:     { backgroundColor: '#f0faf5', borderRadius: 8, padding: 10, borderLeftWidth: 3, borderLeftColor: colors.primary },
  passedRow:       { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  passedText:      { fontSize: 14, color: colors.textSecondary, flex: 1 },
  notInterestedBtn: { alignSelf: 'center', minHeight: touchTarget.minHeight, justifyContent: 'center', paddingHorizontal: spacing.md, marginTop: spacing.sm },
  newAnswerBadge:  { backgroundColor: colors.warningLight, borderRadius: radius.full, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  newAnswerBadgeText: { fontSize: 12, fontWeight: '700', color: colors.warning },
  answerLabel:     { fontSize: 12, fontWeight: '700', color: colors.primary, marginBottom: 4 },
  answerText:      { fontSize: 14, color: '#333', lineHeight: 20 },
  pendingAnswerText: { fontSize: 13, color: colors.textMuted, fontStyle: 'italic' },
  answerBtn:         { paddingVertical: 6 },
  answerBtnText:     { fontSize: 13, color: colors.primary, fontWeight: '600' },
  answerInputBlock:  { marginTop: 8 },
  qaActionRow:       { flexDirection: 'row', gap: 12, alignItems: 'center', marginTop: 8 },
  questionOwnActions: { flexDirection: 'row', gap: spacing.md, marginBottom: spacing.xs },
  questionOwnBtn:     { minHeight: touchTarget.minHeight, justifyContent: 'center', paddingRight: spacing.sm },
  questionOwnBtnText: { fontSize: typography.sizeSm, color: colors.primary, fontWeight: '600' },
  pendingOffer: { backgroundColor:'#ffedc2', borderLeftWidth:5, borderLeftColor:'#ba7517', borderRadius:radius.md, padding:spacing.md, marginBottom:spacing.md },
  pendingOfferTitle: { color:'#613c00', fontSize:17, fontWeight:'700', marginBottom:4 },
  pendingOfferHint: { color:'#613c00', fontSize:14, lineHeight:21, marginBottom:12 },
  notSelectedBanner: { backgroundColor: colors.white, borderLeftWidth: 4, borderLeftColor: colors.border, borderRadius: radius.md, padding: spacing.md, marginBottom: spacing.md },
  notSelectedEyebrow: { fontSize: 12, fontWeight: '700', color: colors.textMuted, textTransform: 'uppercase', marginBottom: 4 },
  notSelectedTitle: { fontSize: 16, fontWeight: '800', color: colors.textPrimary },
  notSelectedBody: { fontSize: 14, color: colors.textSecondary, marginTop: 2 },
  followUps:       { marginLeft: spacing.lg, paddingLeft: spacing.md, borderLeftWidth: 2, borderLeftColor: colors.border },
  followUpContext: { fontSize: 12, color: colors.textMuted, fontStyle: 'italic', marginBottom: 6 },
  questionRemoved:    { paddingVertical: spacing.sm, marginBottom: 10 },
  questionRemovedText: { fontSize: typography.sizeSm, color: colors.textMuted, fontStyle: 'italic' },

  // Provider accepted view
  completedBanner:      { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.primary, borderRadius: 12, padding: 18, marginBottom: 12 },
  completedBannerTitle: { fontSize: 22, fontWeight: '800', color: colors.white },
  completedBannerText:  { fontSize: 15, color: colors.white, marginTop: 2 },
  summaryLink:        { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 2 },
  summaryLinkText:    { color: colors.primary, fontWeight: '700' },
  actionRow:          { flexDirection: 'row', gap: 8, marginTop: 10 },
  actionRowBtn:       { flex: 1, marginBottom: 0 },
  moreActions:        { gap: 8, marginTop: 10 },
  acceptedCard:       { backgroundColor: colors.white, borderRadius: 12, padding: 16, marginBottom: 12, borderWidth: 1.5, borderColor: colors.primary },
  acceptedCategory: { flexShrink: 1, minWidth: 0, maxWidth: '100%' },
  acceptedCardHeader: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10, gap: spacing.sm },
  acceptedBadge:      { backgroundColor: colors.primaryLight, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 4, flexShrink: 1, minWidth: 0, maxWidth: '100%' },
  acceptedBadgeText:  { fontSize: 12, fontWeight: '700', color: colors.primary, flexShrink: 1 },
  infoBoxGreen:       { backgroundColor: colors.primaryLight, borderRadius: 8, padding: 12, marginTop: 10 },
  infoBoxGreenText:   { fontSize: 14, color: colors.primary, lineHeight: 20 },

  cancelledBadge:     { backgroundColor: '#fee2e2' },
  cancelledBadgeText: { color: '#991b1b' },
  cancelBox:          { backgroundColor: '#fef2f2', borderRadius: 8, padding: 12, marginTop: 10, borderWidth: 1, borderColor: '#fecaca' },
  cancelBoxTitle:     { fontSize: 14, fontWeight: '700', color: '#991b1b', marginBottom: 4 },
  cancelBoxText:      { fontSize: 14, color: '#7f1d1d', lineHeight: 20, marginTop: 2 },
  cancelBoxNote:      { fontSize: 14, color: '#7f1d1d', lineHeight: 20, marginTop: 4, fontStyle: 'italic' },

  chatBanner:         { backgroundColor: colors.primary, borderRadius: 12, marginBottom: 16, flexDirection: 'row', alignItems: 'center', paddingVertical: 18, paddingHorizontal: 18, minHeight: 72 },
  chatBannerIcon:     { fontSize: 26, marginRight: 14 },
  chatBannerContent:  { flex: 1 },
  chatBannerTitle:    { fontSize: 16, fontWeight: '700', color: colors.white, marginBottom: 2 },
  chatBannerSubtitle: { fontSize: 13, color: 'rgba(255,255,255,0.8)' },
  chatBannerArrow:    { fontSize: 30, color: 'rgba(255,255,255,0.7)', fontWeight: '300', marginLeft: 8 },

  detailRow:   { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: '#f2f2f2' },
  detailLabel: { fontSize: 13, color: colors.textMuted, fontWeight: '600', flex: 0, marginRight: 12 },
  summaryLine: { fontSize: 14, color: colors.textPrimary, fontWeight: '500', marginBottom: 4 },
  detailValue: { fontSize: 13, color: colors.textPrimary, fontWeight: '500', textAlign: 'right', flex: 1 },


  awaitingBox:     { backgroundColor: '#fef3c7', borderRadius: 10, padding: 14, marginBottom: 10 },
  awaitingBoxText: { fontSize: 14, color: '#92400e', lineHeight: 20, textAlign: 'center', fontWeight: '600' },

  infoBoxBlue:     { backgroundColor: colors.infoLight, borderRadius: 10, padding: 14, marginBottom: 16 },
  infoBoxBlueText: { fontSize: 14, color: colors.info, lineHeight: 20 },
})
