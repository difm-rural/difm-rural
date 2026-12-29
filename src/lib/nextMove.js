import {activityPages,activityRelated} from '../../shared/activityPages'
import { supabase } from './supabase'
import { BOOKING_ACTIVE_STATUSES, JOB_ACTIVE_STATUSES } from './lifecycle'
import { jobNextMove, bookingNextMove } from '../../shared/nextMove'
import { loadReviewPrompts } from '../../shared/reviewPrompts'
import { BOOKING_COLUMNS, JOB_LIST_COLUMNS, JOB_PUBLIC_LIST_COLUMNS } from '../../shared/selectColumns'
import { uninvitedRecommendationCounts } from '../../shared/recommendationCounts'
import { providerQuestionStates, questionNextMove, questionFocus } from '../../shared/providerQuestions'

// Pure next-step logic now lives in shared/nextMove.ts (UI-free, reused by
// provider-web). Re-exported here so existing mobile imports from
// '../lib/nextMove' keep working unchanged.
export { jobNextMove, bookingNextMove }

// Home's "Needs attention" only needs items where the signed-in user must act.
export async function fetchActionableNextMoves(userId, isProvider) {
  return (await fetchActiveNextMoves(userId, isProvider)).filter(item => item.nextMove.needsAction)
}

// Everything in flight with a next move — your active jobs, your pending offers
// on open jobs, jobs you're doing, and bookings on either side. Home's "On the
// go" ranks these (shared/onTheGo). Each item carries `updatedAt`: the
// timestamps that mark activity on it (there is no updated_at column).
export async function fetchActiveNextMoves(userId, isProvider, {strict=false}={}) {
  if (!userId) return []

  const [jobsResult, requesterBookingsResult, providerBookingsResult, providerJobBidsResult] = await Promise.all([
    activityPages(supabase
      .from('jobs')
      .select(JOB_LIST_COLUMNS)
      .eq('requester_id', userId)
      .in('status', JOB_ACTIVE_STATUSES)
      .order('created_at', { ascending: false }).order('id')),
    activityPages(supabase
      .from('bookings')
      .select(`${BOOKING_COLUMNS}, services:services_public(*)`)
      .eq('requester_id', userId)
      .in('status', BOOKING_ACTIVE_STATUSES)
      .order('created_at', { ascending: false }).order('id')),
    isProvider
      ? activityPages(supabase
          .from('bookings')
          .select(`${BOOKING_COLUMNS}, services:services_public(*)`)
          .eq('provider_id', userId)
          .in('status', BOOKING_ACTIVE_STATUSES)
          .order('created_at', { ascending: false }).order('id'))
      : Promise.resolve({ data: [] }),
    // Jobs the user is the accepted provider on. The embed reads base jobs, which
    // is allowed here because it's filtered to the viewer's own accepted bids.
    // Anyone can make an offer, so this isn't limited to provider accounts.
    activityPages(supabase
      .from('bids')
      .select(`id, job_id, created_at, payment_method, payment_sorted_at, payment_details_sent_at, jobs!inner(${JOB_LIST_COLUMNS})`)
      .eq('provider_id', userId)
      .eq('status', 'accepted')
      .eq('jobs.status', 'accepted').order('id')),
  ])

  const jobs = jobsResult.data || []
  // Pending offers: ids first, then the public job view (never embed base jobs
  // for offers that haven't been accepted — see CLAUDE.md location privacy).
  // Your own questions on jobs (best-effort): asked → On the go, answered after
  // your offer → Needs attention (shared/providerQuestions).
  const [{ data: pendingBids,error: pendingOffersError }, myQuestions] = await Promise.all([
    activityPages(supabase.from('bids').select('id, job_id, created_at, edited_at').eq('provider_id', userId).eq('status', 'pending').order('id')),
    activityPages(supabase.from('job_questions').select('id, job_id, answer, answered_at, created_at').eq('asker_id', userId).order('id'))
      .then(({ data, error }) => (error ? [] : data || []), () => []),
  ])
  const pendingJobIds = [...new Set((pendingBids || []).map(bid => bid.job_id).filter(Boolean))]
  const questionJobIds = [...new Set(myQuestions.map(q => q.job_id).filter(Boolean))]
  const openJobIds = [...new Set([...pendingJobIds, ...questionJobIds])]
  const { data: pendingJobsData,error: pendingJobsError } = openJobIds.length
    ? await activityRelated(openJobIds, ids=>supabase.from('jobs_public').select(JOB_PUBLIC_LIST_COLUMNS).in('id', ids).eq('status', 'open').order('id'))
    : { data: [] }
  const pendingJobs = new Map((pendingJobsData || []).map(job => [job.id, job]))
  const questionJobs = [...pendingJobs.values()].filter(job => job.requester_id !== userId && questionJobIds.includes(job.id))
  const [questionBids, answerChecks] = questionJobs.length ? await Promise.all([
    activityRelated(questionJobs.map(job => job.id), ids=>supabase.from('bids').select('id, job_id, status, created_at, edited_at').eq('provider_id', userId).in('job_id', ids).order('id'))
      .then(({ data, error }) => (error ? [] : data || []), () => []),
    // "No change needed" (job_answer_checks); none yet if the table isn't there.
    activityPages(supabase.from('job_answer_checks').select('job_id, checked_at, choice').eq('provider_id', userId).order('job_id'),'job_id')
      .then(({ data, error }) => (error ? [] : data || []), () => []),
  ]) : [[], []]
  const questionStates = providerQuestionStates(myQuestions, questionJobs.map(job => job.id), questionBids, answerChecks)
  const questionJobIdsShown = new Set(questionStates.map(state => state.jobId))
  const requesterBookings = requesterBookingsResult.data || []
  const providerBookings = providerBookingsResult.data || []
  const providerJobs = (providerJobBidsResult.data || [])
    .map(bid => ({ bid, job: bid.jobs }))
    .filter(entry => entry.job)
  const jobIds = jobs.map(job => job.id)
  const awardedJobIds = jobs.filter(job => job.status === 'accepted').map(job => job.id)
  const scheduledIds=[...new Set([...awardedJobIds,...providerJobs.map(({job})=>job.id)])]
  const schedules=scheduledIds.length
    ? await activityRelated(scheduledIds, ids=>supabase.from('work_schedules').select('job_id,arrival_start_at').in('job_id',ids).order('job_id'), 'job_id')
    : {data:[]}
  if(strict&&([jobsResult,requesterBookingsResult,providerBookingsResult,providerJobBidsResult,schedules].some(result=>result.error)
    ||pendingOffersError||pendingJobsError))throw new Error('Could not load active work')
  const arrivals=new Map((schedules.data||[]).map(row=>[row.job_id,row.arrival_start_at]))
  const confirmation=id=>schedules.error?{}:{hasArrival:!!arrivals.get(id),arrivalAt:arrivals.get(id)}
  const otherIds = [
    ...requesterBookings.map(booking => booking.provider_id),
    ...providerBookings.map(booking => booking.requester_id),
    ...providerJobs.map(entry => entry.job.requester_id),
    ...[...pendingJobs.values()].map(job => job.requester_id),
  ].filter(Boolean)

  // Requester side: who the accepted provider is, for their name in the badge.
  const { data: awardedBids } = awardedJobIds.length
    ? await activityRelated(awardedJobIds, ids=>supabase.from('bids').select('id, job_id, provider_id, payment_method, payment_sorted_at, payment_details_sent_at').in('job_id', ids).eq('status', 'accepted').order('id'))
    : { data: [] }
  otherIds.push(...(awardedBids || []).map(bid => bid.provider_id).filter(Boolean))

  const openIds = jobs.filter(job => job.status === 'open').map(job => job.id)
  const [bidsResult, questionsResult, profilesResult, recommended] = await Promise.all([
    jobIds.length
      ? activityRelated(jobIds, ids=>supabase.from('bids').select('id, job_id').in('job_id', ids).eq('status', 'pending').order('id'))
      : Promise.resolve({ data: [] }),
    jobIds.length
      ? activityRelated(jobIds, ids=>supabase.from('job_questions').select('id, job_id').in('job_id', ids).is('answer', null).is('removed_at', null).order('id'))
      : Promise.resolve({ data: [] }),
    otherIds.length
      ? activityRelated([...new Set(otherIds)], ids=>supabase.from('profiles_public').select('id, full_name').in('id', ids).order('id'))
      : Promise.resolve({ data: [] }),
    uninvitedRecommendationCounts(supabase, openIds),
  ])

  const bidCounts = {}
  ;(bidsResult.data || []).forEach(row => { bidCounts[row.job_id] = (bidCounts[row.job_id] || 0) + 1 })
  const questionCounts = {}
  ;(questionsResult.data || []).forEach(row => { questionCounts[row.job_id] = (questionCounts[row.job_id] || 0) + 1 })
  const names = {}
  ;(profilesResult.data || []).forEach(profile => { names[profile.id] = profile.full_name })
  // Payment state + provider on the requester's own awarded jobs (the accepted bid).
  const payByJob = {}
  ;(awardedBids || []).forEach(row => {
    payByJob[row.job_id] = { method: row.payment_method, sorted: row.payment_sorted_at, sent: row.payment_details_sent_at, provider: row.provider_id }
  })

  const items = []

  jobs.forEach(job => {
    const pay = payByJob[job.id] || {}
    const nextMove = jobNextMove(job, 'requester', {
      ...confirmation(job.id),
      otherName: pay.provider ? names[pay.provider] : null,
      bidCount: bidCounts[job.id] || 0,
      unansweredQuestionCount: questionCounts[job.id] || 0,
      recommendationCount: recommended.get(job.id) || 0,
      paymentMethod: pay.method,
      paymentSortedAt: pay.sorted,
    })
    if (nextMove) {
      items.push({
        id: `next-job-${job.id}`,
        arrivalAt: arrivals.get(job.id),
        entityType: 'job',
        entityId: job.id,
        viewerRole: 'requester',
        title: job.title,
        item: { ...job, bidCount: bidCounts[job.id] || 0, unansweredQuestionCount: questionCounts[job.id] || 0, _viewerRole: 'requester' },
        nextMove,
        createdAt: job.created_at,
        updatedAt: [job.created_at, job.accepted_at, pay.sent, pay.sorted],
      })
    }
  })

  // One row per job: a question state replaces the plain "offer sent" row.
  questionStates.forEach(state => {
    const job = pendingJobs.get(state.jobId)
    items.push({
      id: `next-question-${job.id}`,
      kind: 'question',
      focus: questionFocus(state.state),
      questionId: state.questionId,
      otherName: names[job.requester_id] || null,
      entityType: 'job',
      entityId: job.id,
      viewerRole: 'provider',
      title: job.title,
      item: { ...job, _viewerRole: 'provider' },
      nextMove: questionNextMove(state.state, names[job.requester_id]),
      createdAt: state.at || job.created_at,
      updatedAt: [state.at],
    })
  })

  ;(pendingBids || []).forEach(bid => {
    const job = pendingJobs.get(bid.job_id)
    if (!job || questionJobIdsShown.has(job.id)) return
    const nextMove = jobNextMove(job, 'provider', { otherName: names[job.requester_id], hasPendingBid: true })
    if (nextMove) {
      items.push({
        id: `next-offer-${bid.id}`,
        kind: 'offer',
        otherName: names[job.requester_id] || null,
        entityType: 'job',
        entityId: job.id,
        viewerRole: 'provider',
        title: job.title,
        item: { ...job, _viewerRole: 'provider' },
        nextMove,
        createdAt: bid.created_at,
        updatedAt: [bid.created_at, bid.edited_at],
      })
    }
  })

  providerJobs.forEach(({ bid, job }) => {
    const nextMove = jobNextMove(job, 'provider', {
      ...confirmation(job.id),
      otherName: names[job.requester_id],
      paymentMethod: bid.payment_method,
      paymentSortedAt: bid.payment_sorted_at,
    })
    if (nextMove) {
      items.push({
        id: `next-provider-job-${job.id}`,
        arrivalAt: arrivals.get(job.id),
        entityType: 'job',
        entityId: job.id,
        viewerRole: 'provider',
        title: job.title,
        item: { ...job, _viewerRole: 'provider' },
        nextMove,
        createdAt: job.created_at,
        updatedAt: [bid.created_at, job.accepted_at, bid.payment_details_sent_at, bid.payment_sorted_at],
      })
    }
  })

  requesterBookings.forEach(booking => {
    const enriched = { ...booking, service: booking.services }
    const nextMove = bookingNextMove(enriched, 'requester', { otherName: names[booking.provider_id] })
    if (nextMove) {
      items.push({
        id: `next-requester-booking-${booking.id}`,
        entityType: 'booking',
        entityId: booking.id,
        viewerRole: 'requester',
        title: booking.services?.title || 'Service booking',
        item: enriched,
        nextMove,
        createdAt: booking.created_at,
        updatedAt: [booking.created_at, booking.quote_sent_at, booking.quote_accepted_at],
      })
    }
  })

  providerBookings.forEach(booking => {
    const enriched = { ...booking, service: booking.services }
    const nextMove = bookingNextMove(enriched, 'provider', { otherName: names[booking.requester_id] })
    if (nextMove) {
      items.push({
        id: `next-provider-booking-${booking.id}`,
        entityType: 'booking',
        entityId: booking.id,
        viewerRole: 'provider',
        title: booking.services?.title || 'Service booking',
        item: enriched,
        nextMove,
        createdAt: booking.created_at,
        updatedAt: [booking.created_at, booking.quote_sent_at, booking.quote_accepted_at],
      })
    }
  })

  // Completed work you haven't reviewed yet stays until you do (best-effort).
  const reviews = await loadReviewPrompts(supabase, userId).catch(() => [])
  ;(reviews || []).forEach(prompt => {
    items.push({
      review: true,
      id: prompt.key,
      entityType: prompt.kind,
      entityId: prompt.id,
      viewerRole: prompt.viewerRole,
      title: prompt.title,
      item: { id: prompt.id, title: prompt.title, status: 'completed', _viewerRole: prompt.viewerRole },
      nextMove: prompt.next,
      createdAt: prompt.updatedAt[0],
      updatedAt: prompt.updatedAt,
    })
  })

  return items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
}
