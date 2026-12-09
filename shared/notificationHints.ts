// Suggestions describe where to respond, never whether a historical action is
// still outstanding. Read state is deliberately not part of this mapping.
export function notificationHint(type?:string):string|null {
 return ({new_message:'Reply in chat',new_question:'View question',question_asked:'View question',bid_updated:'Review offer',question_answered:'View answer',
  new_bid:'Review offer',bid_accepted:'View arrangements',new_booking:'Review booking request',
  service_quote_sent:'Review quote',job_completed:'View review options',booking_completed:'View review options',
  booking_cancellation_requested:'Review cancellation request',bid_rejected:'View job',bid_withdrawn:'View job',job_cancelled:'View job',payment_received:'View job',payment_received_undone:'View job'} as Record<string,string>)[type||'']||null
}
