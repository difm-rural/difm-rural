import {AgreedPriceSection} from '@/components/work/agreed-price'
import type {PriceState} from '@shared/workPayment'
import { UnreadMessages, UnreadBadge } from '@/components/unread-messages'
import {SaveWork} from '../../my-property/schedule'
import {historySeed,workSeed} from '@shared/maintenance'
import {PausedJob} from './paused-job'
import {EnsureMode} from '@/components/ensure-mode'
import {agreedJobDetails} from '@shared/agreedJobDetails'
import {ACTIVE_JOB_INVITATIONS, invitationLabel} from '@shared/jobInvitations'
import {inviteConnection, respondInvitation} from '../../connections/actions'
import {JobPrimaryImage} from '@/components/job-primary-image'
import {JobPhotos} from '@/components/job-photos'
import type {JobPrivatePhoto} from '@/components/job-edit-photos'
import {jobGpsLine,jobLocationNote,jobMapTarget} from '@shared/jobMapTarget'
import {jobDisplayLocation} from '@shared/displayLocation'
import {LocationMap} from '@/components/location-map-lazy'
import {formatMoney as nzMoney,formatDate as nzDate,formatWorkDate} from '@shared/formatting'
import {jobNextMove,nextMoveHeading} from '@shared/nextMove'
import Link from '@/components/navigation-link'
import { CheckCircle2, XCircle } from 'lucide-react'
import { notFound } from 'next/navigation'
import { AppShell } from '@/components/app-shell'
import { SideKicker } from '@/components/side-kicker'
import { requireProvider } from '@/lib/auth'
import { recordJobView } from '@shared/jobViews'
import { markNotificationsReadFor } from '@/lib/notification-read'
import { ActionForm } from '@/components/action-form'
import { LiveRefresh } from '@/components/live-refresh'
import { acceptOffer, changeOffer, jobQuestion, passOnJob, removeJob, undoPassOnJob } from '../../work-actions'
import { NOT_INTERESTED, canPassOnJob, hasPassed } from '@shared/notInterested'
import { withdrawalSummary, NOT_SELECTED, isNotSelectedView, removedQuestionsLine, showLiveRefresh } from '@shared/notSelected'
import { statusLabel, jobBoardStatusLabel } from '@/lib/work'
import { SCHEDULES, MATERIALS, ACCESS, jobOwnerActions } from '@/lib/job-input'
import { acceptanceDetails, offerTerms, formatOfferAmount, formatOfferAvailability, OFFER_MATERIALS_LABELS, isSeparateQuote, offerQuoteLine } from '@shared/offers'
import { OfferForm } from './offer-form'
import { SaveJobButton } from '@/components/save-job-button'
import { ShareJob } from './share-job'
import { loadConversation } from '@/lib/messaging-data'
import { Conversation, OpenQuoteChat } from '@/components/conversation/conversation'
import { ManageActions } from '@/components/work/manage-actions'
import { ReviewsSection } from '@/components/work/reviews-section'
import { PropertyNetworkSuggestion } from '@/components/work/property-network-suggestion'
import { PostFeedback } from '@/components/post-feedback'
import { SHOW_POST_FEEDBACK } from '@/lib/feature-flags'
import { ConfirmJob } from './confirm-job'
import { OwnQuestion } from './own-question'
import { ANSWER_PLACEHOLDER, FOLLOW_UP_FIELD_LABEL, FOLLOW_UP_LABEL, NEW_ANSWER_LABEL, REMOVED_QUESTION_TEXT, canAddFollowUp, canAskNewQuestion, questionThreads, isEditedQuestion, newAnswerQuestionIds, isRemovedQuestion, liveQuestions, questionAuthorActions, questionAuthorName, questionByline, questionCount as countQuestions } from '@shared/jobQuestions'
import { PaymentSorted } from './payment-requester'
import { agreedPaymentMethodLabels, paymentAcknowledgementActor, paymentAcknowledgementAvailable, paymentReceivedStamp } from '@shared/paymentAcknowledgement'
import { workActions, workRole, type ActivityWork } from '@/lib/activity-policy'
import { JOB_PUBLIC_COLUMNS } from '@shared/selectColumns'

// Save latency (#54): with LOG_TIMINGS=1 the render time is logged as
// "[timing] jobPage.render <ms>ms". Outside the component, so rendering stays
// pure (react-hooks/purity flags Date.now() in a component body).
function startRenderTiming(label:string){
 const started=Date.now()
 return ()=>{if(globalThis.process?.env?.LOG_TIMINGS==='1')console.info('[timing] '+label+' '+(Date.now()-started)+'ms')}
}

export default async function JobPage({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{thread?:string|string[];reviewed?:string;posted?:string;edited?:string;accepted?:string;offered?:string;propertyLinkFailed?:string;propertyArea?:string}>}){
 const {id}=await params
 const {thread,reviewed,posted,edited,accepted,offered,propertyLinkFailed,propertyArea}=await searchParams
 const threadParam=Array.isArray(thread)?thread[0]:thread
 const endRenderTiming=startRenderTiming('jobPage.render')
 const {supabase,user,profile}=await requireProvider('/jobs/'+id)
 // Save latency (fence test, 3–7 s): the page re-renders after every save, so
 // reads that don't depend on each other run in the same round: about 5–6
 // sequential round trips instead of ~11 for an accepted job with a chat.
 // Answers to your questions you haven't seen yet: read before this visit marks their notices read.
 const newAnswersRead=Promise.resolve(supabase.from('notifications').select('metadata').eq('user_id',user.id).eq('read',false).eq('type','question_answered').eq('metadata->>job_id',id)).then(({data})=>newAnswerQuestionIds(data))
 // The mark-read write follows that read but no longer holds up the job read.
 const markedRead=newAnswersRead.then(()=>markNotificationsReadFor(supabase,user.id,{jobId:id})).catch(()=>{})
 const [{data:job,error},newAnswers,{data:receipt,error:receiptError}]=await Promise.all([supabase.from('jobs_public').select(JOB_PUBLIC_COLUMNS).eq('id',id).maybeSingle(),newAnswersRead,
  supabase.from('job_withdrawals').select('reason').eq('provider_id',user.id).eq('job_id',id).maybeSingle()])
 const withdrawalView=(summary:NonNullable<ReturnType<typeof withdrawalSummary>>) => {
  endRenderTiming()
  return <AppShell providerName={profile?.full_name || 'Member'}><EnsureMode mode="work"/>
   <section className="page work-page"><Link href="/jobs" className="card-link">Back to Jobs</Link>
    <header className="home-heading work-head job-head"><div><p className="eyebrow">Offer withdrawn</p><h1>{job?.title || 'Job'}</h1></div>
     <LiveRefresh watchOpen={job?.status==='open'}/></header>
    <section className="work-not-selected-banner" role="status"><div><h2>{summary.title}</h2>
     <p style={{overflowWrap:'anywhere'}}><strong>Your reason</strong> · {summary.reason}</p><p>{summary.message}</p>
    </div></section>
   </section></AppShell>
 }
 if(error||receiptError)throw new Error('Could not load this job. Refresh to try again.')
 if(!job){
  const summary=withdrawalSummary(receipt?.reason)
  if(summary){await markedRead;return withdrawalView(summary)}
  notFound()
 }
 const own=job.requester_id===user.id
 if(job.status==='paused'){
  const {data,error:pauseError}=await supabase.rpc('paused_job',{p_job:id})
  await markedRead
  endRenderTiming()
  return <AppShell providerName={profile?.full_name||'Member'}><EnsureMode mode={own?'property':'work'}/>
   <section className="page work-page"><Link href="/activity" className="card-link">Back to Activity</Link>
    <header className="work-head"><div><p className="eyebrow">Job paused</p><h1>{job.title}</h1></div><LiveRefresh/></header>
    {pauseError||!data?<p role="alert">Could not load this paused job. Refresh to try again.</p>
      :<PausedJob id={id} pause={data}/>}
    <section className="card work-detail"><h2>Original job</h2><p>{job.location_area}</p><p className="work-description">{job.description}</p></section>
   </section></AppShell>
 }
 const {data:completedWork}=own&&job.status==='completed'?await supabase.from('jobs').select('completed_at').eq('id',id).eq('requester_id',user.id).maybeSingle():{data:null}
 const canAskQuestion=!own&&job.status==='open'
 let offerQuery=supabase.from('bids').select('id,provider_id,amount,message,status,available_from,available_time,available_period,estimated_duration,line_items,pricing_type,quote_sent_via,materials,payment_method,payment_sorted_at,payment_sorted_by,edited_at').eq('job_id',id).order('created_at',{ascending:false})
 if(!own)offerQuery=offerQuery.eq('provider_id',user.id)
 // Everything that only needs the job: one round of parallel reads, not a chain.
 // Count a provider view, as the app's job screen does (best effort, in the same round).
 const viewRecorded=recordJobView(supabase,job,user.id)
 // Your private "Not interested" choice (shared/notInterested); started now, read below.
 const passCheck=own?Promise.resolve({data:null}):Promise.resolve(supabase.from('job_answer_checks').select('choice').eq('provider_id',user.id).eq('job_id',id).maybeSingle())
 // Also only need the job, so they start now and are read further down.
 const referralRead=own?Promise.resolve(supabase.from('referrals').select('id,referrer_id,referred_user_id,note,status,created_at').eq('job_id',id).not('referred_user_id','is',null).neq('status','dismissed').order('created_at',{ascending:false})):Promise.resolve({data:null})
 const dismissalRead=job.status==='completed'?Promise.resolve(supabase.from('review_prompt_dismissals').select('reviewer_role').eq('user_id',user.id).eq('job_id',id)):Promise.resolve({data:null})
 // Payment history: RLS returns rows to the two participants only.
 const historyRead=['accepted','in_progress','awaiting_completion','completed'].includes(job.status)?Promise.resolve(supabase.from('job_history').select('event,actor_id,created_at').eq('job_id',id).order('created_at',{ascending:true})):Promise.resolve({data:null})
 const [{data:gallery,error:galleryError},{data:watched,error:watchError},{data:offers,error:offerError},{data:questions,error:questionError},{data:sentInvites,error:sentInviteError},{data:receivedInvitation},reviewResult,{data:workSchedule}]=await Promise.all([
  process.env.NEXT_PUBLIC_JOB_PRIMARY_MEDIA!=='false'?supabase.rpc('list_job_private_photos',{p_job:id}):Promise.resolve({data:null,error:null}),
  supabase.from('watchlist').select('id').eq('user_id',user.id).eq('job_id',id).maybeSingle(),
  offerQuery,
  supabase.from('job_questions_public').select('id,asker_id,question,answer,created_at,edited_at,removed_at,parent_id').eq('job_id',id).order('created_at',{ascending:true}),
  own?supabase.from('job_invites').select('id,provider_id,status,revision').eq('job_id',id).eq('requester_id',user.id):Promise.resolve({data:[],error:null}),
  !own&&job.status==='open'?supabase.from('job_invites').select('id,status,revision').eq('job_id',id).eq('provider_id',user.id).in('status',ACTIVE_JOB_INVITATIONS).maybeSingle():Promise.resolve({data:null}),
  job.status==='completed'?supabase.from('reviews').select('id,reviewer_id,reviewer_role,rating,comment,created_at').eq('job_id',id):Promise.resolve(null),
  ['accepted','in_progress','awaiting_completion','completed'].includes(job.status)?supabase.from('work_schedules').select('arrival_start_at').eq('job_id',id).maybeSingle():Promise.resolve({data:null}),
 ])
 await Promise.all([viewRecorded,markedRead])
 if(!own&&receipt){
  if(offerError)throw new Error('Could not check your offer. Refresh to try again.')
  const summary=withdrawalSummary(receipt.reason,job.status,!!offers?.length)
  if(summary)return withdrawalView(summary)
 }
 // The conversation only needs the offers: start it now, alongside the name reads.
 const earlyAccepted=offers?.find(b=>b.status==='accepted')?.provider_id || null
 let convPerson:string|null=null,convPlacement:'side'|'inline'|null=null
 if(job.status!=='open'&&earlyAccepted){convPerson=own?earlyAccepted:(earlyAccepted===user.id?job.requester_id:null);if(convPerson)convPlacement='side'}
 else if(job.status==='open'){
   if(own&&threadParam&&(offers?.some(b=>b.provider_id===threadParam&&b.status!=='rejected')||questions?.some(q=>q.asker_id===threadParam&&!q.removed_at))){convPerson=threadParam;convPlacement='inline'}
   else if(!own&&(receivedInvitation||questions?.some(q=>q.asker_id===user.id&&!q.removed_at)||offers?.some(b=>b.provider_id===user.id))){convPerson=job.requester_id;convPlacement='inline'}
 }
 // A requester may follow an earlier private thread after choosing a different offer.
 // loadConversation checks both participants and makes old threads read-only.
 if(own && threadParam && threadParam!==convPerson){convPerson=threadParam;convPlacement='inline'}
 const conversationRead=convPerson?loadConversation(supabase,user.id,{kind:'job',id,person:convPerson}).catch(()=>null):Promise.resolve(null)
 const additionalPhotos=(gallery as JobPrivatePhoto[]|null)?.filter(photo=>photo.slot!==0)??[]
 const ids=[...new Set([job.requester_id,...(sentInvites || []).map(i=>i.provider_id),...(offers || []).map(b=>b.provider_id),...(questions || []).map(q=>q.asker_id).filter(Boolean)])]
 // Recommendations for the owner's job (as the app's Recommended section): who,
 // by whom (full name), and their reason.
 const {data:referralRows}=await referralRead
 const seenReferred=new Set<string>()
 const referrals=(referralRows||[]).filter(r=>!seenReferred.has(r.referred_user_id!)&&!!seenReferred.add(r.referred_user_id!))
 const referralPeopleIds=[...new Set(referrals.flatMap(r=>[r.referrer_id,r.referred_user_id!]))]
 // Names and referral names in one round (the conversation is already loading).
 const [{data:people},{data:referralPeople}]=await Promise.all([
  supabase.from('profiles_public').select('id,full_name').in('id',ids),
  referralPeopleIds.length?supabase.from('profiles_public').select('id,full_name,display_name').in('id',referralPeopleIds):Promise.resolve({data:null}),
 ])
 const names=new Map((people || []).map(p=>[p.id,p.full_name]))
 const referralName=(personId:string)=>{const person=(referralPeople||[]).find(p=>p.id===personId);return (person?.display_name||person?.full_name||'').trim()||'A member'}
 const ownerActions=jobOwnerActions(job.status,offerError?1:offers?.length || 0),myOffer=offers?.find(b=>b.provider_id===user.id)
 const passed=hasPassed((await passCheck).data?.choice,!!myOffer)
 // Filled by someone else and your offer was declined (shared/notSelected): never name the winner.
 const notSelected=isNotSelectedView({own,offerStatus:myOffer?.status,jobStatus:job.status})
 // Closed job: removed questions fold into one muted line.
 const closedQa=job.status!=='open'
 const removedLine=closedQa?removedQuestionsLine((questions||[]).filter(isRemovedQuestion).length):null
 const mapTarget=jobMapTarget(job)
 // What the requester asked for — shown on the offer, confirm and change-time forms.
 const jobSchedule={schedule_type:job.schedule_type,scheduled_date:job.scheduled_date,date_from:job.date_from,date_to:job.date_to}
 const schedule=job.schedule_type==='range'?formatWorkDate(job.date_from)+' – '+formatWorkDate(job.date_to):job.schedule_type==='specific'?formatWorkDate(job.scheduled_date):SCHEDULES[job.schedule_type as keyof typeof SCHEDULES] || 'Flexible timing'

 // ─── Workspace state ────────────────────────────────────────────────────────
 const acceptedOffer=offers?.find(b=>b.status==='accepted')
 const acceptedProviderId=acceptedOffer?.provider_id || null
 const isAcceptedProvider=!!acceptedProviderId && acceptedProviderId===user.id
 const awarded=job.status!=='open'   // accepted / completed / cancelled
 // ActivityWork for the shared manage + review policy (reuses workActions/workRole).
 const work:ActivityWork={id:job.id,kind:'job',status:job.status,requesterId:job.requester_id,providerId:acceptedProviderId,title:job.title,location:job.location_name,notes:job.description,cancellationReason:job.cancellation_reason,cancellationNote:job.cancellation_note,confirmed:!!workSchedule?.arrival_start_at}
 const manageRole=workRole(work,user.id)   // requester | provider | null
 const actions=workActions(work,user.id)
 const otherId=manageRole==='provider'?job.requester_id:acceptedProviderId
 const otherFirst=(otherId?names.get(otherId):'')?.trim().split(/\s+/)[0] || 'the other person'

 // Next-step bar: requester (owner) / provider (active bidder or accepted provider); never for a plain viewer.
 const nextRole:'requester'|'provider'|null=own?'requester':(job.status==='open'&&myOffer?'provider':(isAcceptedProvider?'provider':null))
 const nextOtherName=own?(acceptedProviderId?names.get(acceptedProviderId):undefined):names.get(job.requester_id)


 // Reviews (completed only).
 let reviews:{id:string;reviewer_id:string;reviewer_role:string;rating:number;comment:string|null;created_at:string}[]|null=null,reviewError=false
 if(reviewResult){reviewError=!!reviewResult.error;reviews=reviewResult.data}
 const ownReview=reviews?.find(x=>x.reviewer_id===user.id&&x.reviewer_role===manageRole)
 const received=reviews?.find(x=>x.reviewer_id===otherId&&x.reviewer_role!==manageRole)
 // "Not reviewing" chosen for this job (Home or below the form)?
 const {data:dismissals}=await dismissalRead
 const reviewDismissal=job.status==='completed'&&!!manageRole&&!ownReview&&!!(dismissals as {reviewer_role:string}[]|null)?.some(d=>d.reviewer_role===manageRole)

 const hasArrangement=!!manageRole&&!!acceptedOffer&&['accepted','in_progress','awaiting_completion','completed'].includes(job.status)
 const payMethod=acceptedOffer?.payment_method || null
 let workArrival:string|null=null
 if(hasArrangement)workArrival=workSchedule?.arrival_start_at || null
 const next=nextRole?jobNextMove(job,nextRole,{otherName:nextOtherName,bidCount:own&&!offerError?offers?.filter(offer=>offer.status==='pending').length||0:0,unansweredQuestionCount:own?liveQuestions(questions).filter(q=>!q.answer).length:0,hasPendingBid:myOffer?.status==='pending',hasArrival:!!workArrival,arrivalAt:workArrival}):null
 const {data:bank}=isAcceptedProvider&&!workArrival&&job.status==='accepted'
   ? await supabase.rpc('previous_job_bank_details').maybeSingle<{account_name:string|null;account_number:string}>()
   : {data:null}
 const {data:completion,error:completionError}=hasArrangement&&job.status==='completed'
   ? await supabase.from('job_completions').select('note,final_total').eq('job_id',id).maybeSingle()
   : {data:null,error:null}
 const terms:PriceState|null=hasArrangement&&acceptedOffer
   ? (await supabase.rpc('work_price_action',{p_bid:acceptedOffer.id})).data : null
 const confirmationCard=hasArrangement&&acceptedOffer&&isAcceptedProvider&&['accepted','in_progress'].includes(job.status)
   ? <ConfirmJob key={acceptedOffer.id} bank={bank} bidId={acceptedOffer.id} jobId={id} jobTitle={job.title} requesterFirst={otherFirst} schedule={jobSchedule} availableFrom={acceptedOffer.available_from} availableTime={acceptedOffer.available_time} availablePeriod={acceptedOffer.available_period} arrivalStart={workArrival} amount={terms?.total??acceptedOffer.amount} pricingType={terms?.total!=null?'fixed':acceptedOffer.pricing_type}/>
   : null
 const agreed=hasArrangement?agreedJobDetails(workArrival,acceptedOffer?.estimated_duration,acceptedOffer?.available_from,acceptedOffer?.available_time,acceptedOffer?.available_period):null
 const providerFirst=(acceptedProviderId?names.get(acceptedProviderId):'')?.trim().split(/\s+/)[0] || 'the provider'
 // One wording for the not-yet-confirmed start, wherever it shows.
 const startPending=agreed?.proposedStart?'from '+agreed.proposedStart+(isAcceptedProvider?' (confirm your arrival time below)':' (waiting for '+providerFirst+' to confirm)'):''
 const arrangements=agreed&&acceptedOffer&&<section className="card"><h2>Agreed arrangements</h2>
  <p><strong>{job.title}</strong> · {own?'Provider':'Requester'} · {nextOtherName||(own?'Provider':'Requester')}</p>
  <p>{'Original offer · '}{offerTerms(acceptedOffer)}</p>
  {!agreed.arrival&&!agreed.proposedStart&&job.status==='accepted'&&<p>Arrival to be confirmed by the provider.</p>}
  {agreed.arrival&&<p><strong>Arrival:</strong> {agreed.arrival}</p>}
  {agreed.proposedStart&&<p><strong>Start:</strong> {startPending}</p>}
  {agreed.duration&&<p><strong>Estimated duration:</strong> {agreed.duration}</p>}
 </section>
 // Conversation: load ONLY the selected thread. Side panel once there is an accepted
 // counterpart; inline under the selected offer before acceptance.
 // (convPerson / convPlacement are worked out above, where the read starts.)
 const conversation=await conversationRead
 const twoCol=convPlacement==='side'&&!!conversation
 const paymentCard=job.status==='completed'&&hasArrangement&&acceptedOffer
   ? <PaymentSorted terms={terms} hasMessages={twoCol} key={acceptedOffer.id} bidId={acceptedOffer.id} jobId={id} sortedAt={acceptedOffer.payment_sorted_at}
       actor={paymentAcknowledgementActor(acceptedOffer.payment_sorted_by,job.requester_id,acceptedProviderId)}
       total={completion?.final_total??(acceptedOffer.pricing_type==='fixed'?acceptedOffer.amount:null)}
       methodLabel={payMethod ? agreedPaymentMethodLabels[payMethod] : undefined}
       requesterName={names.get(job.requester_id)}
       sortedByName={acceptedOffer.payment_sorted_by ? names.get(acceptedOffer.payment_sorted_by) : undefined}
       canUpdate={paymentAcknowledgementAvailable(job.status,acceptedOffer.status,manageRole)}/>
   : null



 const chatFirst=conversation&&conversation.name&&conversation.name!=='Community member'?conversation.name.trim().split(/\s+/)[0]:''
 const chatHeading=chatFirst?'Messages with '+chatFirst:'Messages'

 // Compact timeline — only steps with real data; no invented timestamps.
 const timeline:string[]=['Posted '+nzDate(job.created_at)]
 const questionCount=countQuestions(questions)
 if(questionCount)timeline.push(questionCount+(questionCount===1?' question':' questions'))
 if(own&&offers?.length)timeline.push(offers.length+(offers.length===1?' offer':' offers'))
 if(awarded&&acceptedProviderId)timeline.push('Offer accepted')
 if(job.status==='completed')timeline.push('Completed')
 // Payment received / undone, with who and when (job_history; participants only).
 if(hasArrangement){
  const {data:history}=await historyRead
  for(const h of (history||[]) as {event:string;actor_id:string;created_at:string}[])timeline.push((h.event==='payment_received'?'Payment received':'Payment received undone')+' · '+paymentReceivedStamp(h.created_at)+(names.get(h.actor_id)?' by '+names.get(h.actor_id):''))
 }

 // Shown under the location map (or the Location line when no map renders).
 // The accepted provider is told the exact location is theirs; everyone else
 // keeps the "shared with the accepted provider" note (shared/jobMapTarget).
 const locationPrivateNote=jobLocationNote(job,isAcceptedProvider,own&&acceptedProviderId&&job.status!=='open'?providerFirst:null)
 const gpsLine=jobGpsLine(job)
 const detailsCard=<article className="card work-detail">{job.category&&<p>Category: {job.category}</p>}<LocationMap location={jobDisplayLocation(job)} kind="job" note={locationPrivateNote} fallback={<><p>Location: {job.location_area || job.location_name || 'To be arranged'}</p>{locationPrivateNote&&<p className="muted">{locationPrivateNote}</p>}</>}/><p className="work-description">{job.description}</p>{acceptedOffer&&job.status!=='cancelled'
   ? <><strong>{('Original offer: ')+(isSeparateQuote(acceptedOffer.pricing_type)?formatOfferAmount(acceptedOffer.amount,acceptedOffer.pricing_type)+' · '+offerQuoteLine(acceptedOffer):acceptedOffer.amount?formatOfferAmount(acceptedOffer.amount,acceptedOffer.pricing_type):'price to be confirmed')}</strong><p className="muted">{'Posted as: '+(job.price_type==='fixed'?'fixed price '+nzMoney(job.price):'open to offers')}</p></>
   : <strong>{job.price_type==='fixed'?'Fixed price: '+nzMoney(job.price):'Open to offers'}</strong>}{agreed?.arrival?<><p>Start: {agreed.arrival}</p><p className="muted">Requested: {schedule}</p></>
   :agreed?.proposedStart?<><p>Start: {startPending}</p><p className="muted">Requested: {schedule}</p></>
   :<p>{schedule}</p>}<p className="muted">Posted by <Link href={'/people/'+job.requester_id} className="card-link">{names.get(job.requester_id) || 'a community member'}</Link></p>
   {job.location_name&&<p>Property location: {job.location_name}</p>}{gpsLine&&<p>{gpsLine}</p>}{job.location_note&&<p className="work-description">Location note: {job.location_note}</p>}
   {mapTarget&&<a className="card-link" href={mapTarget.href} target="_blank" rel="noopener noreferrer">{mapTarget.label}</a>}
   {job.materials_type&&<p>Materials: {MATERIALS[job.materials_type as keyof typeof MATERIALS] || job.materials_type}</p>}
   {job.access_conditions?.length>0&&<p>Site access: {job.access_conditions.map((a:string)=>ACCESS[a as keyof typeof ACCESS] || a).join(', ')}</p>}
   {galleryError&&<p role="status">Couldn’t load job photos. Use Refresh to try again.</p>}
   {/* Only when a primary photo exists: requesting it for a job with no photos is a guaranteed 404. */}
   {process.env.NEXT_PUBLIC_JOB_PRIMARY_MEDIA!=='false'&&gallery?.some((photo:JobPrivatePhoto)=>photo.slot===0)&&<div className="job-photo-grid"><JobPrimaryImage key={id} jobId={id} detail/></div>}
   <JobPhotos title={job.title} photos={[...additionalPhotos.map(photo=>({full:'/job-media/'+id+'?photo='+photo.id})),...(job.photos||[]).map((url:string)=>({full:url,thumbnail:true}))]}/>
   {!paymentCard&&<p className="muted">Arrange payment directly with the other person. Rural Connections doesn&apos;t handle or verify payments.</p>}
  </article>

 // Threads: your question with its follow-ups under it (shared/jobQuestions). Once you
 // have a question here, further questions go under it as follow-ups.
 const askNew=canAskQuestion&&canAskNewQuestion(questions,user.id)
 const renderQuestion=(q:NonNullable<typeof questions>[number],followUp=false)=>{const Heading=followUp?'h4':'h3';return isRemovedQuestion(q)?(closedQa?null:<p className={followUp?'muted question-follow-up':'muted'} key={q.id} id={'question-'+q.id}><em>{REMOVED_QUESTION_TEXT}</em></p>):<div key={q.id} id={'question-'+q.id} tabIndex={-1} style={{scrollMarginTop:96}} className={followUp?'question-follow-up':undefined}><Heading>{followUp?'Follow-up · ':''}{questionByline(questionAuthorName(q.asker_id,user.id,names.get(q.asker_id)),nzDate(q.created_at),isEditedQuestion(q))}{q.asker_id===user.id&&q.answer&&newAnswers.has(q.id)?<> <span className="work-badge attention">{NEW_ANSWER_LABEL}</span></>:null}</Heading>{own&&job.status==='open'&&q.asker_id&&<Link className="card-link" href={'/jobs/'+id+'?thread='+q.asker_id+'#quote-chat'}>Message privately <UnreadBadge id={id} person={q.asker_id}/></Link>}{q.asker_id===user.id?<OwnQuestion jobId={id} questionId={q.id} question={q.question || ''} canEdit={questionAuthorActions(q,user.id).edit} canRemove={questionAuthorActions(q,user.id).remove}/>:<p className="work-description">{q.question}</p>}{q.answer&&<div className="account-current question-answer"><strong>Requester&apos;s answer</strong><p className="work-description">{q.answer}</p></div>}{own&&job.status==='open'&&<details className="activity-action"><summary>{q.answer?'Edit answer':followUp?'Answer follow-up':'Answer question'}</summary><ActionForm action={jobQuestion} label="Save answer" pendingLabel="Saving answer…" closeOnSuccess contactWarning={{context:'answer',jobId:id}}><input type="hidden" name="job_id" value={id}/><input type="hidden" name="question_id" value={q.id}/><label className="lform-field">Public answer<textarea name="answer" rows={3} maxLength={2000} required placeholder={ANSWER_PLACEHOLDER} defaultValue={q.answer || ''}/></label></ActionForm></details>}</div>}
 const qaSection=<section className="card"><h2 id="questions" tabIndex={-1} style={{scrollMarginTop:96}}>Questions & answers</h2><p className="muted">{job.visibility==='invite_only'?'Anyone who can view this job can see the questions and answers.':'Questions and answers are public.'}{canAskQuestion&&!convPerson?' You can message privately once invited or after posting a question or making an offer.':''} Keep phone numbers, exact addresses and other private details out of them.</p>{questionError?<p role="alert">Could not load questions. Refresh to try again.</p>:<>{!questions?.length&&<p>No questions yet.</p>}{questionThreads(questions).filter(thread=>!closedQa||!isRemovedQuestion(thread.question)||thread.followUps.some(followUp=>!isRemovedQuestion(followUp))).map(thread=><article className="work-offer" key={thread.question.id}>{renderQuestion(thread.question)}{thread.followUps.map(followUp=>renderQuestion(followUp,true))}{canAddFollowUp(thread,user.id,job.status==='open')&&<details className="activity-action question-follow-up-form"><summary>{FOLLOW_UP_LABEL}</summary><ActionForm action={jobQuestion} label="Post follow-up" pendingLabel="Posting follow-up…" closeOnSuccess contactWarning={{context:'question',jobId:id}}><input type="hidden" name="job_id" value={id}/><input type="hidden" name="parent_id" value={thread.question.id}/><label className="lform-field">{FOLLOW_UP_FIELD_LABEL}<textarea name="question" rows={3} maxLength={2000} required/></label></ActionForm></details>}</article>)}{removedLine&&<p className="muted"><em>{removedLine}</em></p>}{askNew&&<ActionForm action={jobQuestion} label="Post question" pendingLabel="Posting question…" contactWarning={{context:'question',jobId:id}}><input type="hidden" name="job_id" value={id}/><label className="lform-field">Your question{job.visibility==='public'&&<small id="question-visibility" className="muted">Your question and the reply are visible to anyone who can view this job</small>}<textarea aria-describedby={job.visibility==='public'?'question-visibility':undefined} name="question" rows={3} maxLength={2000} required/></label></ActionForm>}</>}</section>

 const offersSection=offerError?<p role="alert" className="card">Could not load offers. Refresh to try again.</p>:<section className="card" id="offer"><h2>{own?'Offers':myOffer?'Your offer':'Send an offer'}</h2>
   {own&&!offers?.length&&<p className="muted">Offers will appear here when people respond.</p>}
   {offers?.map(b=><article className="work-offer" key={b.id} id={'offer-'+b.id} style={{scrollMarginTop:96}}><h3>{own?<><Link href={'/people/'+b.provider_id} className="card-link">{names.get(b.provider_id) || 'Provider'}</Link> · </>:null}{formatOfferAmount(b.amount,b.pricing_type)}{b.pricing_type==='fixed'?' · Fixed price':''}{b.edited_at&&b.status==='pending'?<span className="muted"> · Edited {nzDate(new Date(b.edited_at))}</span>:null}</h3>{isSeparateQuote(b.pricing_type)&&<p className="muted">{offerQuoteLine(b)}</p>}<p className="work-description">{b.message}</p><p>{b.status==='pending'?'Awaiting response':b.status==='rejected'?'Not selected':statusLabel(b.status)}</p>{!!b.line_items?.length&&<ul>{b.line_items.map((item:{label:string;amount:number},i:number)=><li key={i}>{item.label||'Work'} · {nzMoney(item.amount)}</li>)}</ul>}{b.materials&&<p>{OFFER_MATERIALS_LABELS[b.materials as keyof typeof OFFER_MATERIALS_LABELS] || b.materials}</p>}{(b.available_from||b.available_period)&&<p>{b.available_from?'Available from':'Time of day'}: {formatOfferAvailability(b.available_from,b.available_time,b.available_period)}</p>}{b.estimated_duration&&<p>Estimated duration: {b.estimated_duration}</p>}
    {own&&job.status==='open'&&b.status!=='rejected'&&<Link className="card-link" href={'/jobs/'+id+'?thread='+b.provider_id+'#quote-chat'}>Message {names.get(b.provider_id)?.trim().split(/\s+/)[0] || 'this provider'} <UnreadBadge id={id} person={b.provider_id}/></Link>}
    {job.status==='open'&&b.status==='pending'&&(own?<details className="activity-action"><summary className="lform-save">Accept this offer</summary><ActionForm action={acceptOffer} label="Confirm acceptance"><input type="hidden" name="offer_id" value={b.id}/><p className="work-description">{acceptanceDetails(b)}</p><p>Accepting awards this job to {names.get(b.provider_id) || 'this provider'} and declines the other pending offers. The accepted provider can see the exact location.</p></ActionForm></details>:<>
     {/* Edit is the main action; Withdraw sits apart below as a red text link (with its confirm tick). */}
     <details className="activity-action"><summary className="lform-save">Edit your offer</summary><OfferForm jobId={id} offer={b} providerMaterials={job.materials_type==='provider'} schedule={jobSchedule}/></details>
     <details className="activity-action offer-withdraw"><summary className="text-danger">Withdraw offer</summary><ActionForm action={changeOffer} label="Withdraw offer"><input type="hidden" name="offer_id" value={b.id}/><input type="hidden" name="intent" value="withdraw"/><p>This removes your pending offer. You can send a new offer while the job is open.</p><label className="account-setting"><input type="checkbox" name="confirmed" required/>I want to withdraw this offer.</label></ActionForm></details></>)}

   </article>)}
   {canPassOnJob({own,hasOffer:!!myOffer,status:job.status})&&(passed
    ?<div className="account-current"><p>{NOT_INTERESTED.passed}</p><ActionForm action={undoPassOnJob} label={NOT_INTERESTED.undo} pendingLabel="Undoing…"><input type="hidden" name="job_id" value={id}/></ActionForm></div>
    :<><OfferForm key={user.id+id} ownerId={user.id} jobId={id} priceType={job.price_type} price={job.price} providerMaterials={job.materials_type==='provider'} schedule={jobSchedule}/>
     <details className="activity-action"><summary>{NOT_INTERESTED.action}</summary><ActionForm action={passOnJob} label={NOT_INTERESTED.confirm} pendingLabel="Saving…"><input type="hidden" name="job_id" value={id}/><p>{NOT_INTERESTED.confirmBody}</p></ActionForm></details></>)}
   {!own&&!myOffer&&job.status!=='open'&&<p>This job is no longer accepting offers.</p>}
  </section>

 const receivedSection=receivedInvitation&&<section className="card"><h2>{receivedInvitation.status==='accepted'?'Invitation accepted':'Invitation received'}</h2>
  {receivedInvitation.status!=='accepted'&&<ActionForm action={respondInvitation} label="Accept">
   <input name="invite_id" type="hidden" value={receivedInvitation.id}/>
   <input name="revision" type="hidden" value={receivedInvitation.revision}/>
   <input name="intent" type="hidden" value="accept"/>
  </ActionForm>}
  <details className="activity-action"><summary>Decline invitation</summary><ActionForm action={respondInvitation} label="Decline">
   <input name="invite_id" type="hidden" value={receivedInvitation.id}/>
   <input name="revision" type="hidden" value={receivedInvitation.revision}/>
   <input name="intent" type="hidden" value="decline"/>
   <label className="account-setting"><input name="confirmed" type="checkbox" required/>I want to decline this invitation.</label>
  </ActionForm></details>
 </section>
 const invitedIds=new Set((sentInvites||[]).map(i=>i.provider_id))
 const recommendedSection=own&&referrals.length>0?<section className="card" id="recommended"><h2>Recommended ({referrals.length})</h2>{referrals.map(r=><article className="work-offer" key={r.id}><h3><Link href={'/people/'+r.referred_user_id} className="card-link">{referralName(r.referred_user_id!)}</Link></h3><p className="muted">Recommended by <Link href={'/people/'+r.referrer_id}>{referralName(r.referrer_id)}</Link></p>{r.note&&<p className="work-description">“{r.note}”</p>}{r.status==='hired'&&<p className="work-badge">Hired</p>}{job.status==='open'&&(invitedIds.has(r.referred_user_id!)?<p className="muted">Invited to quote</p>:<ActionForm action={inviteConnection} label="Invite to quote" pendingLabel="Inviting…"><input name="job_id" type="hidden" value={id}/><input name="person_id" type="hidden" value={r.referred_user_id!}/><label className="account-setting"><input type="checkbox" name="confirmed" required/>Invite {referralName(r.referred_user_id!)} to see this job and make an offer.</label></ActionForm>)}</article>)}</section>:null
 const invitedSection=own?<section className="card"><h2>Invited providers</h2>{sentInviteError?<p role="alert">Could not load invitations. Refresh to try again.</p>:sentInvites?.length?sentInvites.map(i=><div key={i.id}>
  <p><Link href={'/people/'+i.provider_id} className="card-link">{names.get(i.provider_id) || 'Provider'}</Link> · {invitationLabel(i.status)}{offers?.some(b=>b.provider_id===i.provider_id&&b.status!=='rejected')?' · Offer received':''}</p>
  {job.status==='open'&&(ACTIVE_JOB_INVITATIONS.includes(i.status)
   ?<ActionForm action={respondInvitation} label="Withdraw invitation"><input name="invite_id" type="hidden" value={i.id}/><input name="revision" type="hidden" value={i.revision}/><input name="intent" type="hidden" value="withdraw"/></ActionForm>
   :<ActionForm action={inviteConnection} label="Invite again"><input name="job_id" type="hidden" value={id}/><input name="person_id" type="hidden" value={i.provider_id}/><input name="revision" type="hidden" value={i.revision}/></ActionForm>)}
 </div>):<p className="muted">No providers invited yet.</p>}{job.status==='open'&&<Link href="/connections" className="card-link">Invite a previous provider</Link>}</section>:null

 const mainColumn=<>
  <UnreadMessages kind="job" id={id}/>
  {propertyLinkFailed==='1'&&own&&<p role="alert">Your job was posted, but could not be linked to the maintenance area. <Link href={'/property-network?area='+encodeURIComponent(propertyArea||'')}>Open Property areas to link this existing job</Link>; do not post it again.</p>}
  {posted==='1'&&own&&<><p className="status-banner" role="status">Job posted.</p>{SHOW_POST_FEEDBACK&&<PostFeedback jobId={id}/>}</>}
  {accepted==='1'&&own&&job.status==='accepted'&&acceptedOffer&&<p className="status-banner job-success" role="status">Offer accepted.</p>}
  {edited==='1'&&own&&<p className="status-banner" role="status">Job changes saved.</p>}
  {next && !own && job.status==='open' && myOffer?.status==='pending'
    ? <div className="pending-offer">
        <div><strong>{next.detail}</strong>
          {conversation && !conversation.closed && <div>Private messaging is now available. Ask the requester any follow-up questions.</div>}
        </div>
        {conversation && !conversation.closed && <OpenQuoteChat/>}
      </div>
    : next&&<div className={'work-nextstep'+(next.needsAction?' needs-action':'')}>{nextMoveHeading(next)&&<strong>{nextMoveHeading(next)}</strong>}<span>{next.detail}</span></div>}
  {arrangements}
  {confirmationCard}
  {/* Mark complete is the next step once work is underway — keep it near the top, not under earlier offers. */}
  {actions.includes('complete')&&<ManageActions kind="job" id={id} actions={actions} otherFirst={otherFirst} arrivalStart={workSchedule?.arrival_start_at||null}/>}
  {hasArrangement&&acceptedOffer&&<AgreedPriceSection bookingId={id} bidId={acceptedOffer.id} terms={terms}
    booking={{status:job.status}}
    role={own?'requester':'provider'} otherFirst={otherFirst}/>}
  {completionError&&<p role="alert">Could not load the final job details. Refresh before settling payment.</p>}
  {completion&&(completion.note||completion.final_total!=null)&&<section className="card">
    <h2>Completion details</h2>
    {completion.note&&<p className="work-description">{completion.note}</p>}
    {completion.final_total!=null&&<p><strong>Agreed final total · {nzMoney(completion.final_total)}</strong></p>}
  </section>}
  {!completionError&&paymentCard}
  {job.visibility==='invite_only'&&<p className="account-current">Private invited job — visible to the requester and invited providers.</p>}
  {job.status==='open'&&!own&&(watchError?<p role="alert">Could not check saved-job status. Refresh before saving.</p>:<SaveJobButton jobId={id} saved={!!watched} inline/>)}
  {own&&job.status==='open'&&<Link href="/connections" className="card-link">Invite a previous provider from Connections →</Link>}
  {detailsCard}
  {!!timeline.length&&<p className="work-timeline muted">{timeline.join(' · ')}</p>}
  {((own&&(ownerActions.edit||ownerActions.repeat))||canAskQuestion||job.status==='open')&&<div className="lform-actions">{own&&ownerActions.edit&&<Link className="lform-cancel" href={'/jobs/'+id+'/edit'}>Edit job</Link>}{own&&ownerActions.repeat&&<Link className="lform-cancel" href={'/jobs/new?repeat='+id}>Repeat this job</Link>}{canAskQuestion&&(!askNew||job.visibility==='invite_only')&&<a className="lform-cancel" href="#questions">{askNew?'Ask a question':'Questions'}</a>}{job.status==='open'&&<ShareJob title={job.title} publicJob={job.visibility==='public'&&job.status==='open'}/>}</div>}
  {job.status==='open'?<> {receivedSection}
    {convPlacement==='inline'&&!conversation&&<p role="alert">Private messages could not be loaded. Refresh to try again. Keep private details out of questions.</p>}
    {convPlacement==='inline'&&conversation&&<details className="card" id="quote-chat" open={own||threadParam===convPerson||undefined}>
      <summary>{own?chatHeading:'Message privately · Ask the requester for quote details'} <UnreadBadge id={id} person={conversation.person}/></summary>
      <div id="conversation"><Conversation key={conversation.person} compact context={conversation} heading={chatHeading} quoteHelp={!own}/></div>
    </details>}
    {qaSection}{recommendedSection}{offersSection}{invitedSection}</>:notSelected?<>{offersSection}<details className="card work-earlier"><summary>Earlier questions</summary>{qaSection}{invitedSection}</details></>:<details className="card work-earlier"><summary>Earlier questions &amp; offers</summary>{qaSection}{offersSection}{invitedSection}</details>}
  {!actions.includes('complete')&&<ManageActions kind="job" id={id} actions={actions} otherFirst={otherFirst}/>}
  {job.status==='completed'&&manageRole&&<ReviewsSection kind="job" id={id} actions={actions} personName={(otherId?names.get(otherId):null) || null} personId={otherId} received={received} ownReview={ownReview} reviewError={reviewError} justReviewed={reviewed==='1'&&!!ownReview} otherReviewRole={manageRole==='requester'?'Provider':'Requester'} viewerRole={manageRole} dismissed={!!reviewDismissal} forTitle={job.title}/>}
  {job.status==='completed'&&manageRole==='requester'&&<>
    {otherId&&<Link className="lform-save" href={'/jobs/new?repeat='+id+'&invite='+otherId}>Ask again</Link>}
    {otherId&&<p className="muted">Review a copy and invite the same provider. Check who can see the job before posting.</p>}
    <SaveWork owner={user.id} provider={otherId}
      reminder={workSeed('job',id,job.title,otherId,otherId?names.get(otherId):null,job.category)}
      history={completionError?undefined:historySeed(workSeed('job',id,job.title,otherId,otherId?names.get(otherId):null,job.category),completion?.final_total??(acceptedOffer?.pricing_type==='fixed'?acceptedOffer.amount:null),completedWork?.completed_at,completion?.note||job.description)}>
      {job.status==='completed'&&manageRole==='requester'&&ownReview&&otherId&&<PropertyNetworkSuggestion owner={user.id} workKey={'job:'+id} providerId={otherId} providerName={names.get(otherId)||null} category={job.category} title={job.title}/>}
    </SaveWork>
  </>}
  {own&&ownerActions.delete&&<details className="card activity-action"><summary>Delete job</summary><ActionForm action={removeJob} label="Permanently delete job"><input type="hidden" name="job_id" value={id}/><p>This permanently deletes the job and its offers, messages, questions and associated records. It cannot be undone.</p><label className="account-setting"><input type="checkbox" name="confirmed" required/>I want to permanently delete this job.</label></ActionForm></details>}
 </>

 endRenderTiming()
 return <AppShell providerName={profile?.full_name || 'Member'}><EnsureMode mode={own?'property':'work'}/><section className="page work-page"><Link href="/jobs" className="card-link">Back to Jobs</Link><header className="home-heading work-head job-head"><div><SideKicker side="job" label="Jobs · wanted"/><p className="eyebrow">{notSelected?NOT_SELECTED.eyebrow:(next?.badge || (manageRole?statusLabel(job.status):jobBoardStatusLabel(job.status)))}</p><h1>{job.title}</h1></div>{showLiveRefresh({jobStatus:job.status,hasRole:own||!!manageRole})&&<LiveRefresh/>}</header>
  {/* Same prominent banner as the mobile app's completed view. */}
  {job.status==='completed'&&manageRole&&<section className="work-completed-banner" role="status">
   <CheckCircle2 size={34} aria-hidden="true"/>
   <div><h2>Work completed</h2>
    <p>{ownReview?'Thanks — your review is in.':actions.includes('review')?<>Leave a review for {otherFirst} <a href="#reviews">below</a>.</>:'This job is finished.'} <Link href="/activity?view=history">View History</Link></p>
   </div>
  </section>}
  {/* Cancelled: a banner with the reason, for the requester and the provider who had it. */}
  {job.status==='cancelled'&&manageRole&&<section className="work-cancelled-banner" role="status">
   <XCircle size={34} aria-hidden="true"/>
   <div><h2>Job cancelled</h2>
    <p>{own?'You cancelled this job.':(names.get(job.requester_id)||'The requester')+' cancelled this job.'}{job.cancellation_reason?' Reason: '+job.cancellation_reason+'.':''}</p>
    {job.cancellation_note&&<p>“{job.cancellation_note}”</p>}
   </div>
  </section>}
  {notSelected&&<section className="work-not-selected-banner" role="status"><div><h2>{NOT_SELECTED.title}</h2><p>{NOT_SELECTED.body}</p></div></section>}
  {offered==='1'&&!own&&myOffer?.status==='pending'&&<p className="status-banner job-success" role="status">Offer sent.</p>}
  {isAcceptedProvider&&!own&&['accepted','in_progress','awaiting_completion','completed'].includes(job.status)&&
   <Link className="card-link" href={'/my-business?job='+id}>Create business record →</Link>}
  {twoCol?<div className="work-workspace"><div className="work-main">{mainColumn}</div><aside className="work-conversation" id="conversation"><Conversation compact context={conversation!} heading={chatHeading}/></aside></div>:mainColumn}
 </section></AppShell>
}
