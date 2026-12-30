// Suggestions describe where to respond, never whether a historical action is
// still outstanding. Read state is deliberately not part of this mapping.
// chatClosed: the chat is read-only now (shared/chatWindow), so a message notice
// points at the job or booking instead: 'booking' → "View booking", true / 'job' → "View job".
export function notificationHint(type?:string,chatClosed:boolean|'job'|'booking'|null=false):string|null {
 if(type==='new_message'&&chatClosed)return chatClosed==='booking'?'View booking':'View job'
 return ({new_message:'Reply in chat',new_question:'View question',question_asked:'View question',bid_updated:'Review offer',question_answered:'View answer',
  new_bid:'Review offer',bid_accepted:'View arrangements',new_booking:'Review booking request',
  service_quote_sent:'Review quote',job_completed:'View review options',booking_completed:'View review options',
  booking_cancellation_requested:'Review cancellation request',bid_rejected:'View job',job_paused:'Review paused job',job_availability_request:'Check availability',bid_withdrawn:'View job',job_cancelled:'View job',payment_received:'View job',payment_received_undone:'View job',agreed_price_set:'View booking'} as Record<string,string>)[type||'']||null
}
