import {ActivityMode} from './activity-mode'
import {historyFilter, outcomeLabel, pastOffers, workFilters} from '@shared/workHistory'
import {formatDate,formatMoney as nzMoney,formatDateTime as nzDateTime} from '@shared/formatting'
import {formatOfferAmount,isSeparateQuote,offerQuoteLine} from '@shared/offers'
import Link from '@/components/navigation-link'
import { requireProvider } from '@/lib/auth'
import { AppShell } from '@/components/app-shell'
import { LiveRefresh } from '@/components/live-refresh'
import { statusLabel } from '@/lib/work'
import { bookingNextMove, jobNextMove, nextMoveHeading, type NextMove } from '@shared/nextMove'
import { activityIsActive } from '@/lib/activity-policy'
import { loadInbox, unreadNotices } from '@/lib/messaging-data'
import {homeUpcoming,homeWorkFocus,homeWorkLabel} from '@shared/homeSummary'
import { BOOKING_COLUMNS, LIST_LIMIT } from '@shared/selectColumns'
import { ownJobs } from '@/lib/own-jobs'
import { viewerMode } from '@/lib/mode'
export const dynamic='force-dynamic'
// Top label on an activity card: whose turn + what's next ("Waiting on you to
// confirm") when there is a next move; otherwise the status word, which is what
// completed / cancelled / declined work keeps. The line under it drops a
// "Waiting on …" heading the badge already says and keeps the detail.
function TurnLabel({next,fallback}:{next:NextMove|null;fallback:string}){
  if(!next)return <p className="work-badge">{fallback}</p>
  const heading=nextMoveHeading(next)
  return <><p className={'work-badge'+(next.badgeTone==='attention'?' attention':'')}>{next.badge}</p><p className="muted work-badge-detail">{heading?heading+' · ':''}{next.detail}</p></>
}
export default async function ActivityPage({searchParams}:{searchParams:Promise<{view?:string;focus?:string;filter?:string}>}){
  const {view,focus:requestedFocus,filter}=await searchParams
  const history=view==='history'
  const {supabase,user,profile}=await requireProvider()
  // The Home mode decides what Activity reads and shows. My Property: questions
  // on your jobs, your jobs, bookings you made, your listing enquiries. My Work:
  // your offers, bookings on your listings, enquiries on your listings, and the
  // focused views (Home's My Work summary; Listings' "Booking requests").
  const {mode}=await viewerMode(),work=mode==='work'
  const selected=historyFilter(work&&history?filter:undefined)
  const matches=(status:string)=>selected.key==='all'||selected.key===status
  const focus=history||!work?null:requestedFocus==='requests'?'requests' as const:homeWorkFocus(requestedFocus)
  const none={data:[],error:null}
  const [jobs,offers,bookings,receipts,receiptIds]=await Promise.all([
    work?none:ownJobs(supabase,user.id),
    !work?none:supabase.from('bids').select('id,job_id,amount,pricing_type,quote_sent_via,status,payment_method,payment_sorted_at').eq('provider_id',user.id),
    supabase.from('bookings').select(`${BOOKING_COLUMNS},service:services_public(title,kind,pricing_type)` as unknown as '*,service:services_public(title,kind,pricing_type)').eq(work?'provider_id':'requester_id',user.id).order('created_at',{ascending:false}).limit(LIST_LIMIT),
    work&&history?supabase.from('job_withdrawals').select('job_id,reason,withdrawn_at').eq('provider_id',user.id)
      .order('withdrawn_at',{ascending:false}).limit(LIST_LIMIT):none,
    work&&!history?supabase.from('job_withdrawals').select('job_id').eq('provider_id',user.id)
      .order('withdrawn_at',{ascending:false}).limit(LIST_LIMIT):none,
  ])
  const jobIds=[...new Set([...(offers.data || []),...(receipts.data || [])].map(o=>o.job_id))]
  // Keep the list of UUIDs in each request within the gateway URL limit.
  const batches=await Promise.all(Array.from({length:Math.ceil(jobIds.length/150)},(_,i)=>
    supabase.from('jobs_public').select('id,title,status,requester_id,scheduled_date,date_from').in('id',jobIds.slice(i*150,i*150+150))))
  const offerJobs={data:batches.flatMap(batch=>batch.data||[]),error:batches.some(batch=>batch.error)}
  const shownJobs=focus?[]:(jobs.data || []).filter(j=>activityIsActive('job',j.status)!==history)
  const jobsById=new Map(shownJobs.map(job=>[job.id,job]))
  const questions=shownJobs.length ? await supabase.from('job_questions')
    .select('id,job_id,asker_id,question,answer').in('job_id',shownJobs.map(job=>job.id))
    .order('created_at',{ascending:false}) : {data:[],error:null}
  // Offers on your own active jobs: how many are waiting, and the accepted one's
  // provider + payment state — what the whose-turn label needs.
  const ownBids=shownJobs.length&&!history?await supabase.from('bids').select('job_id,provider_id,status,payment_method,payment_sorted_at').in('job_id',shownJobs.map(job=>job.id)).in('status',['pending','accepted']):{data:[],error:null}
  const pendingBidCount=new Map<string,number>()
  const acceptedBid=new Map<string,{provider_id:string;payment_method:string|null;payment_sorted_at:string|null}>()
  ;(ownBids.data || []).forEach(bid=>{if(bid.status==='accepted')acceptedBid.set(bid.job_id,bid);else pendingBidCount.set(bid.job_id,(pendingBidCount.get(bid.job_id) || 0)+1)})
  const nameIds=[...new Set([
    ...(bookings.data || []).flatMap(b=>[b.provider_id,b.requester_id]),
    ...(ownBids.data || []).filter(bid=>bid.status==='accepted').map(bid=>bid.provider_id),
    ...(history?[]:offerJobs.data.map(job=>job.requester_id)),
    ...(questions.data || []).map(question=>question.asker_id),
  ])]
  const people=nameIds.length?await supabase.from('profiles_public').select('id,full_name').in('id',nameIds):{data:[]}
  const names=new Map((people.data || []).map(p=>[p.id,p.full_name]))
  const activeJobs=(jobs.data || []).filter(j=>activityIsActive('job',j.status))
  const offerJobById=new Map((offerJobs.data||[]).map(job=>[job.id,job]))
  const past=history&&work&&!offers.error?pastOffers(offers.data||[],receipts.data||[],offerJobById).filter(row=>matches(row.outcome)):[]
  const activeOffers=(offers.data || []).filter(o=>activityIsActive('offer',o.status,offerJobById.get(o.job_id)?.status))
  const activeBookings=(bookings.data || []).filter(b=>activityIsActive('booking',b.status))
  const scheduledIds=focus==='upcoming'?activeOffers.filter(offer=>offer.status==='accepted').map(offer=>offer.job_id):[]
  const schedules=scheduledIds.length?await supabase.from('work_schedules').select('job_id,arrival_start_at').in('job_id',scheduledIds):{data:[],error:null}
  const arrivals=new Map((schedules.data||[]).map(row=>[row.job_id,row.arrival_start_at]))
  const hasError=[jobs,offers,bookings,offerJobs,schedules,receipts,receiptIds].some(r=>r.error)
  const shownOffers=focus?activeOffers.filter(offer=>{
   if(focus==='requests')return false
   if(focus==='offers')return offer.status==='pending'
   if(offer.status!=='accepted')return false
   if(focus==='work')return true
   const arrivalAt=arrivals.get(offer.job_id)
   return !!arrivalAt&&homeUpcoming(jobNextMove(offerJobById.get(offer.job_id),'provider',{hasArrival:true,arrivalAt})?.tone||'','job',arrivalAt)
   }):history?[]:activeOffers
  const shownBookings=focus?activeBookings.filter(booking=>booking.provider_id===user.id&&focus!=='offers'&&
   (focus!=='upcoming'||bookingNextMove(booking,'provider')?.tone==='scheduled')):
   (bookings.data || []).filter(b=>activityIsActive('booking',b.status)!==history&&matches(b.status))
  const activeWork=activeJobs.length+activeOffers.length+activeBookings.length
  const offeredIds=new Set((offers.data||[]).map(o=>o.job_id))
  const withdrawalCount=((history?receipts:receiptIds).data||[]).filter(r=>!offeredIds.has(r.job_id)).length
  const historyCount=withdrawalCount+(jobs.data?.length || 0)+(offers.data?.length || 0)+(bookings.data?.length || 0)-activeWork
  // Unread messages per job/booking, and listing enquiry threads split by owner.
  let threads:Awaited<ReturnType<typeof loadInbox>>=[]
  try{threads=await loadInbox(supabase,user.id,await unreadNotices(supabase,user.id))}catch{}
  const unread=new Map<string,number>()
  threads.forEach(t=>unread.set(t.kind+':'+t.id,(unread.get(t.kind+':'+t.id) || 0)+t.unread))
  const ownedListings=await supabase.from('services').select('id').eq('provider_id',user.id)
  const ownedIds=new Set((ownedListings.data || []).map(r=>r.id))
  const ownerThreads=work?threads.filter(t=>t.kind==='listing' && ownedIds.has(t.id)):[]
  const yourEnquiries=work?[]:threads.filter(t=>t.kind==='listing' && !ownedIds.has(t.id))
  // "Active" includes the listing-enquiry threads shown on the Active tab.
  const activeCount=activeWork+ownerThreads.length+yourEnquiries.length
  // Render only populated sections; prompt or empty-state the rest.
  const someWorkEmpty=(work?!shownOffers.length:!shownJobs.length) || !shownBookings.length
  const anyItems=past.length>0||shownJobs.length>0 || shownOffers.length>0 || shownBookings.length>0 || (!focus&&!history&&(!!questions.data?.length || ownerThreads.length>0 || yourEnquiries.length>0))
  const ctaLinks=work
    ?<><Link className="card-link" href="/jobs">Find jobs</Link> · <Link className="card-link" href="/listings/new">Add an offering</Link></>
    :<><Link className="card-link" href="/jobs/new">Post a job</Link> · <Link className="card-link" href="/browse">Find local help</Link></>
  return <AppShell providerName={profile?.full_name || 'Member'}><section className="page work-page mode-tab"><header className="home-heading"><div><h1>Activity</h1></div><LiveRefresh/></header>
    <ActivityMode history={history}/>
    <nav className="activity-segments" aria-label="Activity view"><Link href="/activity" aria-current={!history?'page':undefined}>Active {!hasError && <span>{activeCount}</span>}</Link><Link href="/activity?view=history" aria-current={history?'page':undefined}>History {!hasError && <span>{historyCount}</span>}</Link></nav>
    {focus?<div className="lform-actions"><h2>{focus==='requests'?'Booking requests':homeWorkLabel(focus)}</h2><Link href="/activity" className="card-link">Show all activity</Link></div>:
     <p className="muted">{history
       ?(work?'Past offers, jobs and booking requests.':'Jobs and bookings you got help with, with your reviews.')
       :(work?'Track your offers, booking requests and agreed work.':'Track the jobs you posted, bookings you made and your enquiries.')}</p>}
    {history&&work&&<nav className="work-history-filters" aria-label="Filter work history">
      {workFilters.map(f=><Link key={f.key} href={'/activity?view=history'+(f.key==='all'?'':'&filter='+f.key)}
        aria-current={selected.key===f.key?'page':undefined}>{f.label}</Link>)}
    </nav>}
    {hasError && <p className="home-load-error" role="alert">Some activity could not be loaded. Refresh to try again.</p>}
    {(questions.error || !!questions.data?.length) && <section>
      <h2>Questions from providers</h2>
      {questions.error && <p role="alert">Could not load provider questions. Refresh to try again.</p>}
      <div className="work-grid">{questions.data?.map(question => {
        const job=jobsById.get(question.job_id)
        if(!job)return null
        return <article key={question.id} className="card work-detail">
          <h3>{job.title}</h3>
          <p className="muted">{names.get(question.asker_id) || 'Provider'} · {question.answer ? 'Answered' : 'Awaiting reply'}</p>
          <p className="work-description">{question.question}</p>
          {question.answer && <p className="work-description"><strong>Your reply</strong><br/>{question.answer}</p>}
          <Link className="card-link" href={'/jobs/'+job.id+'#question-'+question.id}>
            {job.status==='open'&&!question.answer ? 'Reply to question' : 'View question'} →
          </Link>
        </article>
      })}</div>
    </section>}
    {shownJobs.length>0 && <section><h2>Your jobs</h2><div className="work-grid">{shownJobs.map(j=><Link className="card" key={j.id} href={'/jobs/'+j.id+'#manage'}><h3>{j.title}{(unread.get('job:'+j.id) || 0)>0&&<span className="web-badge" aria-label={unread.get('job:'+j.id)+' unread messages'}> {unread.get('job:'+j.id)}</span>}</h3><TurnLabel fallback={statusLabel(j.status)} next={jobNextMove({...j,scheduled_date:j.scheduled_date,date_from:j.date_from},'requester',{otherName:names.get(acceptedBid.get(j.id)?.provider_id || ''),bidCount:pendingBidCount.get(j.id) || 0,unansweredQuestionCount:(questions.data || []).filter(q=>q.job_id===j.id&&!q.answer).length,paymentMethod:acceptedBid.get(j.id)?.payment_method,paymentSortedAt:acceptedBid.get(j.id)?.payment_sorted_at})}/><span className="card-link">View details & actions →</span></Link>)}</div></section>}
    {past.length>0&&<section><h2>Your jobs and offers</h2><div className="work-grid">
      {past.map(row=><Link className="card work-detail" key={row.id} href={'/jobs/'+row.id}>
        <h3>{row.title}</h3>
        <p className="work-badge">{outcomeLabel(row.outcome)}{row.withdrawnAt&&' · '+formatDate(row.withdrawnAt)}</p>
        {row.reason&&<p className="work-description">Your reason · {row.reason}</p>}
        {row.message&&<p className="muted">{row.message}</p>}
        {row.offer&&<p>{formatOfferAmount(row.offer.amount,row.offer.pricing_type)}</p>}
        {row.offer&&isSeparateQuote(row.offer.pricing_type)&&<p className="muted">{offerQuoteLine(row.offer)}</p>}
        <span className="card-link">{row.outcome==='completed'?'View details & reviews':'View details'} →</span>
      </Link>)}
    </div></section>}
    {shownOffers.length>0 && <section><h2>Your offers</h2><div className="work-grid">{shownOffers.map(o=>{const job=offerJobs.data?.find(j=>j.id===o.job_id);return <article className="card" key={o.id}><h3><Link href={o.status==='accepted'?'/jobs/'+o.job_id+'#manage':'/jobs/'+o.job_id}>{job?.title || 'Job'}</Link>{(unread.get('job:'+o.job_id) || 0)>0&&<span className="web-badge" aria-label={unread.get('job:'+o.job_id)+' unread messages'}> {unread.get('job:'+o.job_id)}</span>}</h3><p>{formatOfferAmount(o.amount,o.pricing_type)}</p>{isSeparateQuote(o.pricing_type)&&<p className="muted">{offerQuoteLine(o)}</p>}<TurnLabel fallback={o.status==='pending'?'Awaiting response':statusLabel(o.status)} next={job&&['pending','accepted'].includes(o.status)?jobNextMove(job,'provider',{otherName:names.get(job.requester_id),hasPendingBid:o.status==='pending',paymentMethod:o.payment_method,paymentSortedAt:o.payment_sorted_at}):null}/>{o.status==='accepted' && <Link className="card-link" href={'/jobs/'+o.job_id+'#conversation'}>Open conversation →</Link>}</article>})}</div></section>}
    {shownBookings.length>0 && <section><h2>{work?'Booking requests & bookings':'Your bookings'}</h2>
      <div className="work-grid">{shownBookings.map(b=>{const provider=b.provider_id===user.id, other=provider?b.requester_id:b.provider_id;return <article key={b.id} id={'booking-'+b.id} className="card work-detail"><p className="eyebrow">{provider?'Providing':'Requested by you'}</p><h3><Link href={'/bookings/'+b.id}>{b.service?.title || 'Booking'}</Link>{(unread.get('booking:'+b.id) || 0)>0&&<span className="web-badge" aria-label={unread.get('booking:'+b.id)+' unread messages'}> {unread.get('booking:'+b.id)}</span>}</h3><TurnLabel fallback={statusLabel(b.status)} next={bookingNextMove(b,provider?'provider':'requester',{otherName:names.get(other)})}/><p>{names.get(other) || 'Community member'}</p>{b.total_amount!=null&&<p>Estimate: {nzMoney(b.total_amount)}</p>}<p>{b.location_name}</p><p>{b.scheduled_date}</p>{b.notes && <p className="work-description">{b.notes}</p>}
        {b.quote_amount!=null && <p>Quote: {nzMoney(b.quote_amount)}</p>}{b.quote_notes && <p>{b.quote_notes}</p>}
        {b.status==='confirmed' && <p>{b.service?.kind==='grazing'?'Grazing arrangement accepted. Use Chat to agree ongoing dates, details and payment.':'Your booking is confirmed. Use Chat to arrange details and payment.'}</p>}
        <Link href={'/bookings/'+b.id+'#manage'} className="lform-save">{b.status==='completed'?'View details & reviews':'View details & actions'}</Link>
        <Link href={'/bookings/'+b.id+'#conversation'} className="card-link">Open conversation →</Link>
      </article>})}</div>
    </section>}
    {!focus && !history && ownerThreads.length>0 && <section><h2>Enquiries on your offerings</h2><div className="work-grid">{ownerThreads.map(t=><Link className="card" key={t.key} href={'/listings/'+t.id+'?thread='+t.person+'#enquiries'}><h3>{t.name}{t.unread>0&&<span className="web-badge" aria-label={t.unread+' unread messages'}> {t.unread}</span>}</h3><p className="muted">{t.title} · {nzDateTime(new Date(t.updatedAt))}</p><p className="work-description">{t.preview}</p><span className="card-link">Open enquiry →</span></Link>)}</div></section>}
    {!focus && !history && yourEnquiries.length>0 && <section><h2>Your enquiries</h2><div className="work-grid">{yourEnquiries.map(t=><Link className="card" key={t.key} href={'/browse/'+t.id+'#enquiry'}><h3>{t.name}{t.unread>0&&<span className="web-badge" aria-label={t.unread+' unread messages'}> {t.unread}</span>}</h3><p className="muted">{t.title} · {nzDateTime(new Date(t.updatedAt))}</p><p className="work-description">{t.preview}</p><span className="card-link">View listing →</span></Link>)}</div></section>}
    {!hasError&&focus&&!anyItems&&<p className="muted">No matching work is currently active.</p>}
    {history&&work&&!hasError&&!anyItems&&<div className="home-empty">
      <h2>{selected.key==='all'?'No work history yet':'No matches for “'+selected.label+'”'}</h2>
      {selected.key!=='all'&&<Link className="card-link" href="/activity?view=history">Show all history</Link>}
    </div>}
    {!focus&&!hasError&&!(history&&work) && (anyItems
      ? someWorkEmpty && <p className="muted">Nothing else on the go — {ctaLinks}</p>
      : <div className="home-empty"><h2>{history?'Nothing in your history yet':'Nothing on the go yet'}</h2><p>{history
        ?(work?'Jobs and bookings you did for others will show here once they’re done.':'Jobs and bookings you got help with will show here once they’re done.')
        :(work?'Your offers, jobs you’re doing and booking requests will appear here.':'Jobs you post and bookings you make will appear here.')}</p><p className="muted">{ctaLinks}</p></div>)}
  </section></AppShell>
}
