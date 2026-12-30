import type {PriceState} from '@shared/workPayment'
import { UnreadMessages } from '@/components/unread-messages'
import {SaveWork} from '../../my-property/schedule'
import {historySeed,workSeed} from '@shared/maintenance'
import {EnsureMode} from '@/components/ensure-mode'
import {grazingCompletionFeedback} from '@shared/bookingLifecycleUx'
import {BookingSentNotice} from '@/components/work/booking-sent-notice'
import {bookingNextMove,nextMoveHeading} from '@shared/nextMove'
import Link from '@/components/navigation-link'
import { notFound } from 'next/navigation'
import { AppShell } from '@/components/app-shell'
import { SideKicker } from '@/components/side-kicker'
import { requireProvider } from '@/lib/auth'
import { markNotificationsReadFor } from '@/lib/notification-read'
import { LiveRefresh } from '@/components/live-refresh'
import { loadActivityWork } from '@/lib/activity-data'
import { workActions, workRole } from '@/lib/activity-policy'
import { BookingDetails,BookingResponses } from '../../activity/booking-details'
import { BookingSchedule } from '../../activity/booking-schedule'
import { loadConversation } from '@/lib/messaging-data'
import { Conversation } from '@/components/conversation/conversation'
import { ManageActions } from '@/components/work/manage-actions'
import { ReviewsSection } from '@/components/work/reviews-section'
import { PropertyNetworkSuggestion } from '@/components/work/property-network-suggestion'
import { PaidInAdvanceSummary, UpfrontBookingPanel } from '../../activity/upfront-booking'
import { agreedStartAt, scheduledLabel, upfrontStage, type PaymentForm } from '@shared/bookingPayment'
import { displayName } from '@shared/profileName'
import { workDatePrefill } from '@shared/bookingCompletion'
import { formatWorkDate } from '@shared/formatting'
import { agreedPaymentMethodLabels, bookingPaymentAcknowledgementAvailable, paymentAcknowledgementActor } from '@shared/paymentAcknowledgement'
import { PaymentSorted } from '../../jobs/[id]/payment-requester'
import { AgreedPriceSection } from '@/components/work/agreed-price'

// The booking workspace — the single home for a service booking: details,
// schedule, management, reviews and the conversation (sticky side panel). Mirrors
// the job workspace; bookings always have both participants so it's two-column.
export default async function BookingWorkspace({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{reviewed?:string;sent?:string;accepted?:string;step?:string}>}){
  const {id}=await params
  const {reviewed,sent,accepted,step}=await searchParams
  const {supabase,user,profile}=await requireProvider('/bookings/'+id)
  const [work]=await Promise.all([loadActivityWork(supabase,'booking',id),markNotificationsReadFor(supabase,user.id,{bookingId:id})])
  if(!work)notFound()
  const role=workRole(work,user.id)
  if(!role)notFound()
  const other=role==='provider'?work.requesterId:work.providerId
  const {data:person}=other?await supabase.from('profiles_public').select('full_name,created_at').eq('id',other).maybeSingle():{data:null}
  // Inside a booking people are named in full (shared/profileName displayName).
  const otherFirst=displayName(person?.full_name,'the other person')
  const actions=workActions(work,user.id)

  let reviews:{id:string;reviewer_id:string;reviewer_role:string;rating:number;comment:string|null;created_at:string}[]|null=null,reviewError=false
  if(work.status==='completed'){const r=await supabase.from('reviews').select('id,reviewer_id,reviewer_role,rating,comment,created_at').eq('booking_id',id);reviewError=!!r.error;reviews=r.data}
  const ownReview=reviews?.find(x=>x.reviewer_id===user.id&&x.reviewer_role===role)
  const received=reviews?.find(x=>x.reviewer_id===other&&x.reviewer_role!==role)
  const {data:reviewDismissal}=work.status==='completed'&&!ownReview
    ?await supabase.from('review_prompt_dismissals').select('booking_id').eq('user_id',user.id).eq('booking_id',id).eq('reviewer_role',role).maybeSingle()
    :{data:null}

  let conversation=null
  if(other){try{conversation=await loadConversation(supabase,user.id,{kind:'booking',id,person:other})}catch{}}
  const twoCol=!!conversation
  const chatFirst=conversation?displayName(conversation.name,''):''
  const chatHeading=chatFirst?'Messages with '+chatFirst:'Messages'

  const {data:listingLocation}=role==='requester'&&['confirmed','in_progress','completed','cancellation_requested'].includes(work.status)?await supabase.from('service_private_locations').select('location_name,latitude,longitude').eq('service_id',work.booking!.service_id).maybeSingle():{data:null}
  const b=work.booking!
  // The agreed arrival, for the "before arrival" check on Mark complete.
  const {data:arrival}=['confirmed','in_progress'].includes(work.status)?await supabase.from('work_schedules').select('arrival_start_at').eq('booking_id',id).maybeSingle():{data:null}
  const next=bookingNextMove(work.booking,role,{otherName:person?.full_name,arrivalAt:arrival?.arrival_start_at})
  // Paid in advance: payment details / "I've paid" / confirm with a delivery day.
  const upfront=upfrontStage(b)
  let previousPayment:Partial<PaymentForm>={}
  if(upfront==='send_details'&&role==='provider'){
    try{
      const {data}=await supabase.rpc('previous_job_bank_details').maybeSingle<{account_name:string;account_number:string}>()
      if(data)previousPayment={accountName:data.account_name,accountNumber:data.account_number}
    }catch{/* prefill is optional */}
  }
  const terms:PriceState|null=role&&['confirmed','in_progress','completed'].includes(work.status)
    ? (await supabase.rpc('work_price_action',{p_booking:id})).data : null
  const history=['completed','cancelled','withdrawn','declined'].includes(work.status)

  const headerCard=<div><p>{role==='provider'?'Requester':'Provider'}: {person?.full_name || (other?'Name unavailable':'—')}</p>
    {person?.created_at && <p className="muted">Member since {new Date(person.created_at).toLocaleDateString('en-NZ',{month:'long',year:'numeric'})}</p>}
    {other && <p><Link href={'/people/'+other+'/reviews?role='+(role==='provider'?'requester':'provider')} className="card-link">View profile & reviews →</Link></p>}
    {work.status==='cancellation_requested' && <p className="home-load-error">Cancellation requested — waiting for the provider to confirm.</p>}
    {work.cancellationReason && <p>Cancellation reason: {work.cancellationReason}</p>}
    {work.cancellationNote && <p className="work-description">{work.cancellationNote}</p>}
  </div>

  // One banner at a time: right after a step, its success banner replaces the
  // "what happens next" box (both said the same thing). Reloading shows the box again.
  const otherLabel=otherFirst==='the other person'?(role==='provider'?'the requester':'the provider'):otherFirst
  const stepBanner=step==='details'&&role==='provider'?<>Payment details sent to {otherLabel}. Confirm the booking and a date once you&apos;ve been paid.</>
    :step==='paid'&&role==='requester'?<>Thanks. {otherFirst==='the other person'?'The provider':otherFirst} has been told you&apos;ve paid and will confirm a date.</>
    :step==='confirmed'&&role==='provider'?<>Booking confirmed. {otherFirst==='the other person'?'The requester':otherFirst} has the date in the chat.</>
    :step==='unpaid'&&role==='requester'?<>Done. {otherFirst==='the other person'?'The provider':otherFirst} can see in the chat that you undid &apos;I&apos;ve paid&apos;.</>
    :step==='completed'&&role==='provider'&&work.status==='completed'?<>Booking completed. {otherFirst==='the other person'?'The requester':otherFirst} has been told and can leave a review.</>
    :accepted==='1'&&role==='provider'&&['confirmed','in_progress'].includes(work.status)?<>Booking accepted. {otherFirst==='the other person'?'The requester':otherFirst} has been notified. Set your arrival time below.</>
    :null
  const mainColumn=<>
    <UnreadMessages kind="booking" id={id}/>
    {role==='requester'&&work.status==='pending'&&<BookingSentNotice id={id} justSent={sent==='1'} provider={displayName(person?.full_name,'the provider')}/>}
    {stepBanner&&<p className="status-banner job-success" role="status">{stepBanner}</p>}
    {work.listingKind==='grazing'&&work.status==='completed'&&<section className="card" role="status"><h2>Grazing booking completed</h2><p>{role==='requester'?'The provider has marked this arrangement complete.':grazingCompletionFeedback(!!b.service?.is_active&&!b.service?.closed_at).message}</p>{reviewError?<p>Refresh to load your review.</p>:ownReview?<p>Your review has been submitted. <a href="#reviews" className="card-link">View your review →</a></p>:actions.includes('review')&&<a className="lform-save" href="#reviews">{role==='requester'?'Leave a review':'Review requester'}</a>}</section>}
    {!stepBanner&&next&&work.listingKind!=='grazing'&&<div className={'work-nextstep'+(next.needsAction?' needs-action':'')}>{nextMoveHeading(next)&&<strong>{nextMoveHeading(next)}</strong>}<span>{next.detail}</span></div>}
    {upfront&&<UpfrontBookingPanel bookingId={id} stage={upfront} role={role} otherFirst={otherFirst==='the other person'?(role==='provider'?'The requester':'The provider'):otherFirst} title={work.title} previous={previousPayment} requestedDate={b.scheduled_date}/>}
    {!upfront&&!!b.payment_details_sent_at&&['confirmed','in_progress','completed','cancellation_requested'].includes(work.status)&&<PaidInAdvanceSummary role={role} otherFirst={otherFirst==='the other person'?(role==='provider'?'The requester':'The provider'):otherFirst} detailsSentAt={b.payment_details_sent_at} paidAt={b.requester_paid_at||null}/>}
    {role&&<AgreedPriceSection terms={terms} booking={{...b,agreed_price:terms?.total??b.agreed_price}} bookingId={id} role={role} otherFirst={otherFirst} setByName={b.agreed_price_set_by===user.id?'you':b.agreed_price_set_by?person?.full_name:null}/>}
    <BookingDetails booking={work.booking!} userId={user.id} participant={headerCard} privateLocation={listingLocation} includeResponses={false} providerFirst={role==='requester'&&otherFirst!=='the other person'?otherFirst:null}/>
    {work.listingKind!=='grazing' && ['confirmed','in_progress','completed'].includes(work.status) && <BookingSchedule bookingId={id} userId={user.id} providerId={work.providerId!} status={work.status} requested={b.delivery_date||b.scheduled_date} delivery={b.delivery_date?scheduledLabel(b.delivery_date,b.delivery_window):''}/>}
    {work.status==='completed'&&b.completion?.note&&<section className="card"><h2>Completion note</h2><p className="work-description">{b.completion.note}</p></section>}
    {work.status==='completed'&&b.work_done_on&&<p className="muted">Work done on {formatWorkDate(b.work_done_on)}</p>}
    {work.status==='completed'&&other&&<PaymentSorted terms={terms} hasMessages={twoCol} bookingId={id} sortedAt={b.payment_received_at||null}
      total={b.agreed_price??(b.quote_accepted_at?b.quote_amount:null)}
      customerPaidAt={b.requester_paid_at} detailsSentAt={b.payment_details_sent_at}
      methodLabel={b.payment_method?agreedPaymentMethodLabels[b.payment_method]:undefined}
      actor={paymentAcknowledgementActor(b.payment_received_by,b.requester_id,b.provider_id)}
      canUpdate={bookingPaymentAcknowledgementAvailable(work.status,role)}
      requesterName={role==='provider'?person?.full_name:null}
      sortedByName={b.payment_received_by===user.id?'you':person?.full_name}/>}
    <section className="card"><h2>Reviews and booking management</h2>
    <BookingResponses booking={b} userId={user.id} embedded/>
    <ManageActions kind="booking" id={id} actions={actions} otherFirst={otherFirst} embedded arrivalStart={agreedStartAt(arrival?.arrival_start_at,b)} customerReportedPayment={!!b.requester_paid_at} workDate={actions.includes('complete')?workDatePrefill(arrival?.arrival_start_at,b):null}/>
    {work.status==='completed'&&<ReviewsSection kind="booking" id={id} actions={actions} personName={person?.full_name || null} personId={other} received={received} ownReview={ownReview} reviewError={reviewError} justReviewed={reviewed==='1'} viewerRole={role} dismissed={!!reviewDismissal} forTitle={work.title} embedded/>}
    </section>
    {work.status==='completed'&&role==='requester'&&<>
    {work.serviceId&&<Link className="lform-save" href={'/browse/'+work.serviceId+'/request?again='+id}>Book again</Link>}
    <SaveWork owner={user.id} provider={other}
      reminder={workSeed('booking',id,work.title,other,person?.full_name,(b.service as {category?:string|null}|null)?.category)}
      history={historySeed(workSeed('booking',id,work.title,other,person?.full_name,(b.service as {category?:string|null}|null)?.category),b.agreed_price??(b.quote_accepted_at?b.quote_amount:null),b.work_done_on||b.completed_at,b.completion?.note)}>
      {work.status==='completed'&&role==='requester'&&ownReview&&other&&<PropertyNetworkSuggestion owner={user.id} workKey={'booking:'+id} providerId={other} providerName={person?.full_name||null} category={(b.service as {category?:string|null}|null)?.category} kind={work.listingKind} title={work.title}/>}
    </SaveWork>
  </>}
  </>

  return <AppShell providerName={profile?.full_name || 'Member'}><EnsureMode mode={role==='provider'?'work':'property'}/><section className="page work-page">
    <Link href={'/activity'+(history?'?view=history':'')} className="card-link">Back to {history?'History':'Activity'}</Link>
    <header className="home-heading work-head listing-head"><div><SideKicker side="listing" label={role==='provider'?'Your offering':'Offering · requested'}/><h1>{work.title}</h1></div><LiveRefresh/></header>
    {twoCol?<div className="work-workspace"><div className="work-main">{mainColumn}</div><aside className="work-conversation" id="conversation"><Conversation compact context={conversation!} heading={chatHeading}/></aside></div>:mainColumn}
  </section></AppShell>
}
