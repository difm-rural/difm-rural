import {formatDate} from '../../shared/formatting.js'
import { NOTIFICATION_ICON_KEYS } from '../../shared/notificationIcons'
import { Alert } from 'react-native'
import { supabase } from './supabase'
import { requestBadgeRefresh } from './badgeEvents'
import { ensureMode, modeForRole } from './modeSwitch'
import { BOOKING_COLUMNS, JOB_PUBLIC_COLUMNS } from '../../shared/selectColumns'

// Semantic icon keys are shared with provider-web (shared/notificationIcons.ts);
// this maps them onto Ionicons for the app.
const IONICON_FOR_KEY = {
  briefcase: 'briefcase-outline',
  cash:      'cash-outline',
  invite:    'mail-open-outline',
  trophy:    'trophy-outline',
  declined:  'close-circle-outline',
  alert:     'alert-circle-outline',
  bell:      'notifications-outline',
  done:      'checkmark-circle-outline',
  'done-all': 'checkmark-done-outline',
  star:      'star-outline',
  question:  'help-circle-outline',
  chat:      'chatbubble-ellipses-outline',
  document:  'document-text-outline',
  bookmark:  'bookmark-outline',
  calendar:  'calendar-outline',
  car:       'car-outline',
  card:      'card-outline',
  pricetag:  'pricetag-outline',
}

export const NOTIFICATION_ICONS = Object.fromEntries(
  Object.entries(NOTIFICATION_ICON_KEYS).map(([type, key]) => [type, IONICON_FOR_KEY[key]]),
)

export async function fetchNotifications(limit = 50) {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session?.user) return []
  const { data } = await supabase
    .from('notifications')
    .select('*')
    .eq('user_id', session.user.id)
    .order('created_at', { ascending: false })
    .limit(limit)
  return data || []
}

// Inbox filtering happens before limiting, and the count covers all unread events.
// countMessages: also count unread chat messages (Home names them on their own).
export async function fetchNotificationInbox({unreadOnly=false,limit=100,countMessages=false}={}) {
  const {data:{session},error:authError}=await supabase.auth.getSession()
  if(authError)throw authError
  if(!session?.user)return {items:[],unreadCount:0,unreadMessageCount:0}
  let rows=supabase.from('notifications').select('*').eq('user_id',session.user.id)
  if(unreadOnly)rows=rows.eq('read',false)
  const [list,count,messages]=await Promise.all([
    rows.order('created_at',{ascending:false}).order('id',{ascending:false}).limit(limit),
    supabase.from('notifications').select('id',{count:'exact',head:true}).eq('user_id',session.user.id).eq('read',false),
    countMessages
      ?supabase.from('notifications').select('id',{count:'exact',head:true}).eq('user_id',session.user.id).eq('read',false).eq('type','new_message')
      :Promise.resolve({count:0}),
  ])
  if(list.error||count.error)throw list.error||count.error
  return {items:list.data||[],unreadCount:count.count||0,unreadMessageCount:messages.error?0:messages.count||0}
}

// Marks the current user's unread notifications for a given job or booking as
// read — call when the user resolves the underlying item (e.g. confirms a
// booking) so stale "please confirm" prompts leave the Needs-attention feed.
export async function markNotificationsReadFor({ bookingId, jobId, serviceId, type, senderId, through } = {}) {
  try {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session?.user) return
    let q = supabase
      .from('notifications')
      .update({ read: true })
      .eq('user_id', session.user.id)
      .eq('read', false)
    if (bookingId) q = q.eq('metadata->>booking_id', bookingId)
    else if (jobId) q = q.eq('metadata->>job_id', jobId)
    else if (serviceId) q = q.eq('metadata->>service_id', serviceId).is('metadata->>booking_id',null).is('metadata->>job_id',null)
    else return
    if (type) q = q.eq('type', type)
    if (type === 'new_message' && (!senderId || !through)) return
    if (through) q = q.lte('created_at', through)
    if (senderId) q = q.eq('metadata->>sender_id', senderId)
    await q
    requestBadgeRefresh()
  } catch {
    // Best-effort — the badge catches up on the next refresh
  }
}

export async function markAllNotificationsRead(cutoff = new Date().toISOString()) {
  const {data:{session},error:authError}=await supabase.auth.getSession()
  if(authError)throw authError
  if(!session?.user)return false
  const {error}=await supabase.from('notifications').update({read:true})
    .eq('user_id',session.user.id).eq('read',false).neq('type','new_message').lte('created_at',cutoff)
  if(error)throw error
  requestBadgeRefresh()
  return true
}

// Navigates to whatever a notification is about, then marks it read — works
// from any stack that registers ServiceBookingDetail, ManageTask, JobDetail
// and Chat. Returns true if the notification was resolved (routed, or the
// target is genuinely gone, or it's purely informational). Returns false on a
// transient failure so the caller leaves it unread for the user to retry.
//
// Mark-read happens ONLY after we've actually routed (or confirmed there's
// nothing to route to) — never up front — so a notification can't disappear
// from the Needs-attention feed while taking the user nowhere.
export async function openNotificationTarget(navigation, userId, notification) {
  // A slow lookup must not pull the user back after they leave this screen.
  let cancelled = false
  const unsubscribe = navigation.addListener?.('blur', () => { cancelled = true })
  const isCurrent = () => !cancelled
  const meta = notification?.metadata || {}

  const markRead = () => {
    if (notification?.id && !notification.read) {
      supabase.from('notifications').update({ read: true }).eq('id', notification.id).eq('user_id',userId)
        .then(() => requestBadgeRefresh())
    }
  }

  // A target that was deleted will never open — clear it and say so, rather
  // than leaving an un-openable item stuck in the command center.
  const targetGone = (what) => {
    markRead()
    Alert.alert('No longer available', `This ${what} has been removed or is no longer shared with you.`)
    return true
  }

  try {
    if (notification.type === 'business_daily') {
      const tabs = navigation.getParent?.()
      if (!tabs) return false
      tabs.navigate('Home', { screen: 'MyBusiness' })
      markRead()
      return true
    }
    if (notification.type === 'property_weekly') {
      const tabs = navigation.getParent?.()
      if (!tabs) return false
      tabs.navigate('Home', { screen: 'MyProperty', params: { seed: { openWeek: notification.id } } })
      markRead()
      return true
    }
    if (notification.type === 'property_inbox') {
      const tabs = navigation.getParent?.()
      if (!tabs) return false
      tabs.navigate('Home', { screen: 'MyProperty', params:{openInbox:true} })
      markRead()
      return true
    }
    if (notification.type === 'maintenance_reminder') {
      const tabs = navigation.getParent?.()
      if (!tabs) return false
      tabs.navigate('Home', { screen: 'MyProperty', params: { seed: { openReminders: notification.id } } })
      markRead()
      return true
    }
    if (notification.type === 'availability_check' || meta.availability_prompt) {
      const tabs = navigation.getParent?.()
      tabs?.navigate('Account', {
        screen: 'AccountMain',
        params: { openAvailability: Date.now() },
      })
      if(notification.type!=='new_message')markRead()
      return true
    }

    // Chat-message notifications open the conversation directly, unless that
    // chat has closed (shared/chatWindow): then the job or booking opens below.
    if (notification.type === 'new_message' && meta.sender_id && !notification._chatClosed) {
      const { data: sender } = await supabase
        .from('profiles_public').select('full_name').eq('id', meta.sender_id).maybeSingle()
      if (!isCurrent()) return false
      const otherUserName = sender?.full_name || 'Chat'
      if (meta.booking_id) {
        const { data: booking, error: targetError } = await supabase
          .from('bookings').select('provider_id, service:services_public(title)').eq('id', meta.booking_id).maybeSingle()
      if (!isCurrent() || targetError) return false
        if(!booking)return targetGone('conversation')
        ensureMode(modeForRole(booking.provider_id === userId ? 'provider' : 'requester'))
        navigation.navigate('Chat', {
          bookingId:     meta.booking_id,
          jobTitle:      booking?.service?.title || 'Service booking',
          otherUserId:   meta.sender_id,
          otherUserName,
        })
        if(notification.type!=='new_message')markRead()
        return true
      }
      if (meta.job_id) {
        const { data: job, error: targetError } = await supabase
          .from('jobs_public').select('title, requester_id').eq('id', meta.job_id).maybeSingle()
      if (!isCurrent() || targetError) return false
        if(!job)return targetGone('conversation')
        ensureMode(modeForRole(job.requester_id === userId ? 'requester' : 'provider'))
        navigation.navigate('Chat', {
          jobId:         meta.job_id,
          jobTitle:      job?.title || 'Job',
          otherUserId:   meta.sender_id,
          otherUserName,
        })
        if(notification.type!=='new_message')markRead()
        return true
      }
      if (meta.service_id) {
        const { data: svc, error: targetError } = await supabase
          .from('services_public').select('title, provider_id').eq('id', meta.service_id).maybeSingle()
      if (!isCurrent() || targetError) return false
        if(!svc)return targetGone('conversation')
        ensureMode(modeForRole(svc.provider_id === userId ? 'provider' : 'requester'))
        navigation.navigate('Chat', {
          serviceId:     meta.service_id,
          jobTitle:      svc?.title || 'Offering',
          otherUserId:   meta.sender_id,
          otherUserName,
        })
        if(notification.type!=='new_message')markRead()
        return true
      }
    }

    if (meta.booking_id) {
      const { data: booking, error } = await supabase
        .from('bookings')
        .select(`${BOOKING_COLUMNS}, service:services_public(*), requester:requester_id(id, full_name, avatar_url), provider:provider_id(id, full_name, avatar_url)`)
        .eq('id', meta.booking_id)
        .maybeSingle()
      if (!isCurrent()) return false
      if (error) return false           // transient — keep unread, allow retry
      if (!booking) return targetGone('booking')
      const viewerRole = booking.provider_id === userId ? 'provider' : 'requester'
      ensureMode(modeForRole(viewerRole))
      navigation.navigate('ServiceBookingDetail', { booking, viewerRole })
      if(notification.type!=='new_message')markRead()
      return true
    }

    if (meta.job_id) {
      const { data: job, error } = await supabase
        .from('jobs_public')
        .select(JOB_PUBLIC_COLUMNS)
        .eq('id', meta.job_id)
        .maybeSingle()
      if (!isCurrent()) return false
      if (error) return false           // transient — keep unread, allow retry
      if (!job) return targetGone('job')
      // The owner answers questions inline on Manage job (scrolled to them);
      // an answer to your own question opens the job, at its Q&A.
      const isQuestion = ['new_question', 'question_asked', 'question_answered'].includes(notification.type)
      const ownerQuestion = job.requester_id === userId && notification.type === 'new_question'
      // Recommendations: the owner's go to their job screen, scrolled to
      // "Recommended"; the recommended person's open the job itself.
      const isReferral = ['referral_received', 'referral_joined', 'referral_hired', 'referral_suggested'].includes(notification.type)
      // Your own job = getting help (Property); anyone else's = offering help (Work).
      ensureMode(modeForRole(job.requester_id === userId ? 'requester' : 'provider'))
      if (ownerQuestion) navigation.navigate('ManageTask', { job, bidCount: 0, focus: 'questions', ...(meta.question_id ? { questionId: meta.question_id } : {}) })
      else if (job.requester_id === userId && ['referral_suggested', 'referral_joined'].includes(notification.type)) navigation.navigate('ManageTask', { job, bidCount: 0, focus: 'recommended' })
      else if (job.requester_id === userId && !isQuestion && !isReferral) navigation.navigate('ManageTask', { job, bidCount: 0, ...(['new_bid', 'bid_updated'].includes(notification.type) ? { focus: 'offers' } : {}) })
      // Your own question: open at it, or at the answer (offer action below).
      else navigation.navigate('JobDetail', { job, ...(isQuestion ? { focusQuestions: true,
        focus: notification.type === 'question_answered' ? 'answer' : 'question', ...(meta.question_id ? { questionId: meta.question_id } : {}) } : {}) })
      if(notification.type!=='new_message')markRead()
      return true
    }

    // Purely informational (no target to open) — acknowledge it on tap.
    markRead()
    return true
  } catch {
    // Unexpected/transient failure — keep it unread so the user can retry.
    return false
  } finally {
    unsubscribe?.()
  }
}

export function notificationTimeAgo(isoString) {
  const then = new Date(isoString).getTime()
  if (Number.isNaN(then)) return ''
  const mins = Math.floor((Date.now() - then) / 60000)
  if (mins < 1) return 'Just now'
  if (mins < 60) return `${mins}m ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days}d ago`
  return formatDate(isoString)
}
