export const ACTIVE_JOBS = ['open', 'accepted', 'paused']
export const ACTIVE_BOOKINGS = ['pending', 'quote_sent', 'confirmed', 'in_progress', 'awaiting_completion', 'cancellation_requested']
// True while an agreed arrival time is still ahead (the request time on the
// server). Used by server components, which render once per request.
export function arrivalStillAhead(arrivalStart: string | null | undefined, now = Date.now()) {
  return !!arrivalStart && new Date(arrivalStart).getTime() > now
}

export function statusLabel(status: string) {
  return ({ pending: 'Booking request', quote_sent: 'Quote to review', confirmed: 'Confirmed', in_progress: 'In progress',
    cancellation_requested: 'Cancellation requested', completed: 'Completed', open: 'Open', paused: 'Paused', accepted: 'Accepted',
    cancelled: 'Cancelled', withdrawn: 'Withdrawn', declined: 'Declined' } as Record<string,string>)[status] || status.replaceAll('_', ' ')
}
// For someone who is not a party to the job (job board, saved jobs): an
// accepted job is simply taken — "Filled" rather than "Accepted".
export function jobBoardStatusLabel(status: string) {
  return status === 'accepted' ? 'Filled' : statusLabel(status)
}
export function messagePreview(content: string | null) {
  if (!content) return 'New message'
  try { const value = JSON.parse(content); if (value.type === 'photo') return value.caption || 'Photo'; if (value.type === 'location') return 'Shared location' } catch {}
  return content
}
export function notificationHref(notification: {type:string;metadata?:Record<string,unknown> | null}) {
  const m=notification.metadata || {}
  if(notification.type==='business_daily')return '/my-business'
  if(notification.type==='property_weekly')return '/my-property?week=1'
  if(notification.type==='maintenance_reminder')return '/my-property?reminders=1'
  if(notification.type==='property_inbox')return '/my-property?inbox=1'
  if(notification.type==='availability_check' || m.availability_prompt)return '/account/availability'
  if(notification.type==='new_message' && m.sender_id){
    const kind=m.booking_id?'booking':m.job_id?'job':m.service_id?'listing':null
    const id=m.booking_id || m.job_id || m.service_id
    // Job conversations live on the job workspace; listings/bookings stay in Messages.
    if(kind==='job' && id)return '/jobs/'+encodeURIComponent(String(id))+'?thread='+encodeURIComponent(String(m.sender_id))+'#conversation'
    if(kind==='booking' && id)return '/bookings/'+encodeURIComponent(String(id))+'#conversation'
    if(kind==='listing' && id)return '/listings/'+encodeURIComponent(String(id))+'?thread='+encodeURIComponent(String(m.sender_id))+'#enquiries'
  }
  if(notification.type==='new_message' && m.booking_id)return '/bookings/'+encodeURIComponent(String(m.booking_id))+'#conversation'
  if(notification.type==='new_message' && m.job_id)return '/jobs/'+encodeURIComponent(String(m.job_id))+'#conversation'
  if(notification.type==='new_message' && m.service_id && m.sender_id)return '/enquiries?s='+encodeURIComponent(String(m.service_id))+'&c='+encodeURIComponent(String(m.sender_id))
  if(m.booking_id)return '/bookings/'+encodeURIComponent(String(m.booking_id))+(['booking_completed','review_received'].includes(notification.type)?'#reviews':'#manage')
  if(m.job_id){
    const job='/jobs/'+encodeURIComponent(String(m.job_id))
    if(['new_question','question_asked','question_answered'].includes(notification.type))return job+(m.question_id?'#question-'+encodeURIComponent(String(m.question_id)):'#questions')
    if(['new_bid','bid_updated'].includes(notification.type))return job+'#offer'
    if(['referral_joined','referral_suggested'].includes(notification.type))return job+'#recommended'
    if(['job_completed','review_received'].includes(notification.type))return job+'#reviews'
    return job
  }
  if(m.saved_interest_id)return '/jobs?interest='+encodeURIComponent(String(m.saved_interest_id))
  if(m.service_id)return '/browse/'+encodeURIComponent(String(m.service_id))
  return '/activity'
}
