import {primaryPhotoJobs} from '@/lib/discovery-data'
import {JobCardThumbnail} from '@/components/job-card-thumbnail'
import {ActivityMode} from './activity-mode'
import {historyFilter, outcomeLabel, pastOffers, historyOptions, reviewsDue} from '@shared/workHistory'
import {formatDate,formatMoney as nzMoney,formatDateTime as nzDateTime} from '@shared/formatting'
import {formatOfferAmount,isSeparateQuote,offerQuoteLine} from '@shared/offers'
import Link from '@/components/navigation-link'
import { requireProvider } from '@/lib/auth'
import { AppShell } from '@/components/app-shell'
import { LiveRefresh } from '@/components/live-refresh'
import { statusLabel } from '@/lib/work'
import { bookingNextMove, jobNextMove, nextMoveHeading, type NextMove } from '@shared/nextMove'
import { activityIsActive } from '@/lib/activity-policy'
import {conversationHref} from '@/lib/messaging'
import { loadInbox, unreadNotices } from '@/lib/messaging-data'
import {activeBucket,activeFilters,homeUpcoming,homeWorkFocus,homeWorkLabel} from '@shared/homeSummary'
import {activityPages,activityRelated} from '@shared/activityPages'
import { BOOKING_COLUMNS } from '@shared/selectColumns'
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
function historyLimit(more?:string){
  const pages=Number(more)
  return Number.isSafeInteger(pages)&&pages>0?pages*50:50
}
export default async function ActivityPage({searchParams}:{searchParams:Promise<{view?:string;focus?:string;filter?:string;more?:string}>}){
  const {view,focus:requestedFocus,filter,more}=await searchParams
  const limit=historyLimit(more)
  const history=view==='history'
  const {supabase,user,profile}=await requireProvider()
  // Unread messages per job/booking, and listing enquiry threads split by owner.
  let threads:Awaited<ReturnType<typeof loadInbox>>=[]
  let inboxError=false
  try{threads=await loadInbox(supabase,user.id,await unreadNotices(supabase,user.id))}catch{inboxError=true}
  const messageCount=threads.reduce((total,t)=>total+t.unread,0)
  if(view==='messages'){
    const unreadOnly=filter==='unread'
    const visible=threads.filter(t=>!unreadOnly||t.unread>0)
    return <AppShell providerName={profile?.full_name || 'Member'}><section className="page work-page">
      <Link className="card-link" href="/activity">← Activity</Link>
      <header className="home-heading"><h1>Messages</h1><LiveRefresh/></header>
      <p className="muted">Jobs, bookings and enquiries across My Property and My Work</p>
      <nav className="work-history-filters" aria-label="Filter conversations">
        <Link href="/activity?view=messages" aria-current={!unreadOnly?'page':undefined}>All</Link>
        <Link href="/activity?view=messages&filter=unread" aria-current={unreadOnly?'page':undefined}>Unread{messageCount?' ('+messageCount+')':''}</Link>
      </nav>
      {inboxError?<p role="alert">Could not load messages. Refresh to try again.</p>:!visible.length?
        <p>{unreadOnly?'No unread messages.':'No conversations yet.'}</p>:
        <div className="work-grid">{visible.map(t=><Link className="card work-detail" key={t.key} href={conversationHref(t)}>
          <p className="eyebrow">{t.kind==='job'?'Job':t.kind==='booking'?'Booking':'Enquiry'} · {nzDateTime(new Date(t.updatedAt))}</p>
          <h3>{t.name} {t.unread>0&&<span className="web-badge">{t.unread} unread</span>}</h3>
          <strong>{t.title}</strong><p className="work-description">{t.preview}</p>
        </Link>)}</div>}
    </section></AppShell>
  }
  const unread=new Map<string,number>()
  threads.forEach(t=>unread.set(t.kind+':'+t.id,(unread.get(t.kind+':'+t.id) || 0)+t.unread))
  // The Home mode decides what Activity reads and shows. My Property: questions
  // on your jobs, your jobs, bookings you made, your listing enquiries. My Work:
  // your offers, bookings on your listings, enquiries on your listings, and the
  // focused views (Home's My Work summary; Listings' "Booking requests").
  const {mode}=await viewerMode(),work=mode==='work'
  const selected=historyFilter(history&&(work||filter==='reviews'||filter==='completed')?filter:undefined)
  const focus=history||!work?null:requestedFocus==='requests'?'requests' as const:homeWorkFocus(requestedFocus)
  const none={data:[],error:null}
  const party=work?'provider_id':'requester_id'
  const active=['pending','quote_sent','confirmed','in_progress','awaiting_completion','cancellation_requested']
  const ended=['completed','withdrawn','cancelled','declined']
  const [jobs,offers,bookings,receipts,receiptIds,otherBookings]=await Promise.all([
    work?none:activityPages(ownJobs(supabase,user.id).order('id')),
    !work?none:activityPages(supabase.from('bids').select('id,job_id,amount,pricing_type,quote_sent_via,status,payment_method,payment_sorted_at').eq('provider_id',user.id).order('created_at',{ascending:false}).order('id')),
    activityPages(supabase.from('bookings').select(`${BOOKING_COLUMNS},service:services_public(title,kind,pricing_type)` as unknown as '*,service:services_public(title,kind,pricing_type)').eq(party,user.id).in('status',history?ended:active).order('created_at',{ascending:false}).order('id')),
    work&&history?activityPages(supabase.from('job_withdrawals').select('job_id,reason,withdrawn_at').eq('provider_id',user.id)
      .order('withdrawn_at',{ascending:false}).order('job_id'),'job_id'):none,
    work&&!history?activityPages(supabase.from('job_withdrawals').select('job_id').eq('provider_id',user.id)
      .order('withdrawn_at',{ascending:false}).order('job_id'),'job_id'):none,
    supabase.from('bookings').select('id',{count:'exact',head:true}).eq(party,user.id).in('status',history?active:ended),
  ])
  const jobIds=[...new Set([...(offers.data || []),...(receipts.data || [])].map(o=>o.job_id))]
  // Keep the list of UUIDs in each request within the gateway URL limit.
  const offerJobs=await activityRelated(jobIds, ids=>supabase.from('jobs_public').select('id,title,category,photos,status,requester_id,scheduled_date,date_from').in('id',ids).order('id'))
  const baseJobs=focus?[]:(jobs.data || []).filter(j=>activityIsActive('job',j.status)!==history)
  const jobsById=new Map(baseJobs.map(job=>[job.id,job]))
  const openIds=baseJobs.filter(j=>j.status==='open').map(j=>j.id)
  const questions=!history&&openIds.length ? await activityRelated(openIds, ids=>supabase.from('job_questions')
    .select('id,job_id,asker_id,question,answer,removed_at').in('job_id',ids).is('removed_at',null)
    .order('created_at',{ascending:false}).order('id')) : {data:[],error:null}
  // Offers on your own active jobs: how many are waiting, and the accepted one's
  // provider + payment state — what the whose-turn label needs.
  const ownBids=baseJobs.length&&!history?await activityRelated(baseJobs.map(job=>job.id),ids=>supabase.from('bids').select('id,job_id,provider_id,status,payment_method,payment_sorted_at').in('job_id',ids).in('status',['pending','accepted']).order('id')):{data:[],error:null}
  const pendingBidCount=new Map<string,number>()
  const acceptedBid=new Map<string,{provider_id:string;payment_method:string|null;payment_sorted_at:string|null}>()
  ;(ownBids.data || []).forEach(bid=>{if(bid.status==='accepted')acceptedBid.set(bid.job_id,bid);else pendingBidCount.set(bid.job_id,(pendingBidCount.get(bid.job_id) || 0)+1)})
  const nameIds=[...new Set([
    ...(bookings.data || []).flatMap(b=>[b.provider_id,b.requester_id]),
    ...(ownBids.data || []).filter(bid=>bid.status==='accepted').map(bid=>bid.provider_id),
    ...(history?[]:offerJobs.data.map(job=>job.requester_id)),
    ...(questions.data || []).map(question=>question.asker_id),
  ])]
  const people=await activityRelated(nameIds,ids=>supabase.from('profiles_public').select('id,full_name').in('id',ids).order('id'))
  const names=new Map((people.data || []).map(p=>[p.id,p.full_name]))
  const activeJobs=(jobs.data || []).filter(j=>activityIsActive('job',j.status))
  const offerJobById=new Map((offerJobs.data||[]).map(job=>[job.id,job]))
  const pastRows=history&&work&&!offers.error?pastOffers(offers.data||[],receipts.data||[],offerJobById):[]
  const due=history?await reviewsDue(supabase,user.id,work?'provider':'requester',work?pastRows:baseJobs,bookings.data):new Set<string>()
  const matches=(status:string,key:string)=>selected.key==='reviews'?due?.has(key):selected.key==='all'||selected.key===status
  const past=pastRows.filter(row=>matches(row.outcome,'job:'+row.id))
  const activeOffers=(offers.data || []).filter(o=>activityIsActive('offer',o.status,offerJobById.get(o.job_id)?.status))
  const activeBookings=(bookings.data || []).filter(b=>activityIsActive('booking',b.status))
  const scheduledIds=history?[]:[...acceptedBid.keys(),...activeOffers.filter(o=>o.status==='accepted').map(o=>o.job_id)]
  const schedules=await activityRelated(scheduledIds,ids=>supabase.from('work_schedules').select('job_id,arrival_start_at').in('job_id',ids).order('job_id'),'job_id')
  const arrivals=new Map((schedules.data||[]).map(row=>[row.job_id,row.arrival_start_at]))
  const unavailable=[
    !due&&'reviews', jobs.error&&'your jobs', (offers.error||offerJobs.error)&&'your offers',
    (bookings.error||otherBookings.error)&&'bookings', schedules.error&&'arrival times',
    (receipts.error||receiptIds.error)&&'withdrawals', ownBids.error&&'offers on your jobs',
    questions.error&&'questions', people.error&&'names', inboxError&&'messages',
  ].filter(Boolean)
  const hasError=unavailable.length>0
  const baseOffers=focus?activeOffers.filter(offer=>{
   if(focus==='requests')return false
   if(focus==='offers')return offer.status==='pending'
   if(offer.status!=='accepted')return false
   if(focus==='work')return true
   const arrivalAt=arrivals.get(offer.job_id)
   return !!arrivalAt&&homeUpcoming(jobNextMove(offerJobById.get(offer.job_id),'provider',{hasArrival:true,arrivalAt})?.tone||'','job',arrivalAt)
   }):history?[]:activeOffers
  const baseBookings=focus?activeBookings.filter(booking=>booking.provider_id===user.id&&focus!=='offers'&&
   (focus!=='upcoming'||bookingNextMove(booking,'provider')?.tone==='scheduled')):
   (bookings.data || []).filter(b=>activityIsActive('booking',b.status)!==history&&matches(b.status,'booking:'+b.id))
  const activeWork=activeJobs.length+activeOffers.length+(history?otherBookings.count||0:activeBookings.length)
  const offeredIds=new Set((offers.data||[]).map(o=>o.job_id))
  const withdrawalCount=((history?receipts:receiptIds).data||[]).filter(r=>!offeredIds.has(r.job_id)).length
  const historyCount=withdrawalCount+(jobs.data?.length || 0)+(offers.data?.length || 0)-activeJobs.length-activeOffers.length+(history?bookings.data.length:otherBookings.count||0)
  const ownedListings=await supabase.from('services').select('id').eq('provider_id',user.id)
  const ownedIds=new Set((ownedListings.data || []).map(r=>r.id))
  const ownerThreads=work?threads.filter(t=>t.kind==='listing' && ownedIds.has(t.id)):[]
  const yourEnquiries=work?[]:threads.filter(t=>t.kind==='listing' && !ownedIds.has(t.id))
  // "Active" includes the listing-enquiry threads shown on the Active tab.
  const activeCount=activeWork+ownerThreads.length+yourEnquiries.length
  const pendingQuestions=(questions.data||[]).filter(q=>!q.removed_at&&!q.answer&&jobsById.get(q.job_id)?.status==='open')
  const jobMove=(j:typeof baseJobs[number])=>history||schedules.error&&acceptedBid.has(j.id)?null:jobNextMove(j,'requester',{
    otherName:names.get(acceptedBid.get(j.id)?.provider_id||''),bidCount:pendingBidCount.get(j.id)||0,
    unansweredQuestionCount:pendingQuestions.filter(q=>q.job_id===j.id).length,
    hasArrival:!!arrivals.get(j.id),arrivalAt:arrivals.get(j.id)})
  const offerMove=(o:typeof baseOffers[number])=>{
    const job=offerJobById.get(o.job_id)
    return !job||schedules.error&&o.status==='accepted'?null:jobNextMove(job,'provider',{
      otherName:names.get(job.requester_id),hasPendingBid:o.status==='pending',
      hasArrival:!!arrivals.get(o.job_id),arrivalAt:arrivals.get(o.job_id)})
  }
  const bookingMove=(b:typeof baseBookings[number])=>history?null:bookingNextMove(b,work?'provider':'requester',{otherName:names.get(work?b.requester_id:b.provider_id)})
  const jobGroup=(j:typeof baseJobs[number])=>activeBucket(jobMove(j),j.status)
  const offerGroup=(o:typeof baseOffers[number])=>activeBucket(offerMove(o),offerJobById.get(o.job_id)?.status||'open')
  const bookingGroup=(b:typeof baseBookings[number])=>activeBucket(bookingMove(b),b.status)
  const filters=activeFilters([...baseJobs.map(jobGroup),...baseOffers.map(offerGroup),...baseBookings.map(bookingGroup)])
  const chosen=(!history&&!focus&&!hasError&&filters.find(f=>f.key===filter)?.key)||'all'
  const shownJobs=baseJobs.filter(j=>history?matches(j.status,'job:'+j.id):chosen==='all'||jobGroup(j)===chosen)
  const shownOffers=baseOffers.filter(o=>chosen==='all'||offerGroup(o)===chosen)
  const shownBookings=baseBookings.filter(b=>chosen==='all'||bookingGroup(b)===chosen)
  const photoJobs=await primaryPhotoJobs(supabase,[
    ...shownJobs.slice(0,history?limit:undefined).map(j=>j.id),
    ...past.slice(0,limit).map(row=>row.id),...shownOffers.map(o=>o.job_id)
  ])
  const visibleQuestions=pendingQuestions.filter(q=>shownJobs.some(j=>j.id===q.job_id))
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
    <Link className="card-link" href="/activity?view=messages">Messages{messageCount>0?' · '+messageCount+' unread':''} →</Link>
    {inboxError&&<p role="alert">Messages unavailable. Refresh to try again.</p>}
    {!history&&!focus&&!hasError&&filters.length>1&&<nav className="work-history-filters" aria-label="Filter active work">
      {filters.map(f=><Link key={f.key} href={f.key==='all'?'/activity':'/activity?filter='+f.key}
        aria-current={chosen===f.key?'page':undefined}>{f.label} ({f.key==='all'?activeCount:f.count})</Link>)}
    </nav>}
    {history&&<nav className="work-history-filters" aria-label="Filter work history">
      {historyOptions(work,hasError?null:due?.size??null).map(f=><Link key={f.key} href={'/activity?view=history'+(f.key==='all'?'':'&filter='+f.key)}
        aria-current={selected.key===f.key?'page':undefined}>{f.label}</Link>)}
    </nav>}
    {hasError && <p className="home-load-error" role="alert">Could not load {unavailable.join(', ')}. Refresh to try again.</p>}
    {(questions.error || !!visibleQuestions.length) && <section>
      <h2>Questions from providers</h2>
      {questions.error && <p role="alert">Could not load provider questions. Refresh to try again.</p>}
      <div className="work-grid">{visibleQuestions.map(question => {
        const job=jobsById.get(question.job_id)
        if(!job)return null
        return <article key={question.id} className="card work-detail">
          <h3>{job.title}</h3>
          <p className="muted">{names.get(question.asker_id) || 'Provider'} · Awaiting reply</p>
          <p className="work-description">{question.question}</p>
          <Link className="card-link" href={'/jobs/'+job.id+'#question-'+question.id}>
            Reply to question →
          </Link>
        </article>
      })}</div>
    </section>}
    {shownJobs.length>0 && <section><h2>Your jobs</h2><div className="work-grid">{shownJobs.slice(0,history?limit:undefined).map(j=><Link className="card" key={j.id} href={'/jobs/'+j.id+(selected.key==='reviews'?'#reviews':visibleQuestions.some(q=>q.job_id===j.id)?'#questions':pendingBidCount.get(j.id)?'#offer':'')}><JobCardThumbnail job={j} managed={photoJobs.has(j.id)}/><h3>{j.title}{(unread.get('job:'+j.id) || 0)>0&&<span className="web-badge" aria-label={unread.get('job:'+j.id)+' unread messages'}> {unread.get('job:'+j.id)}</span>}</h3><TurnLabel fallback={statusLabel(j.status)} next={jobMove(j)}/><span className="card-link">{selected.key==='reviews'?'Leave a review':'View details & actions'} →</span></Link>)}</div></section>}
    {past.length>0&&<section><h2>Your jobs and offers</h2><div className="work-grid">
      {past.slice(0,history?limit:undefined).map(row=><Link className="card work-detail" key={row.id} href={'/jobs/'+row.id+(selected.key==='reviews'?'#reviews':'')}>
        <JobCardThumbnail job={offerJobById.get(row.id)} managed={photoJobs.has(row.id)}/><h3>{row.title}</h3>
        <p className="work-badge">{outcomeLabel(row.outcome)}{row.withdrawnAt&&' · '+formatDate(row.withdrawnAt)}</p>
        {row.reason&&<p className="work-description">Your reason · {row.reason}</p>}
        {row.message&&<p className="muted">{row.message}</p>}
        {row.offer&&<p>{formatOfferAmount(row.offer.amount,row.offer.pricing_type)}</p>}
        {row.offer&&isSeparateQuote(row.offer.pricing_type)&&<p className="muted">{offerQuoteLine(row.offer)}</p>}
        <span className="card-link">{selected.key==='reviews'?'Leave a review':row.outcome==='completed'?'View details & reviews':'View details'} →</span>
      </Link>)}
    </div></section>}
    {shownOffers.length>0 && <section><h2>Your offers</h2><div className="work-grid">{shownOffers.map(o=>{const job=offerJobs.data?.find(j=>j.id===o.job_id);return <article className="card" key={o.id}><JobCardThumbnail job={job} managed={photoJobs.has(o.job_id)}/><h3><Link href={o.status==='accepted'?'/jobs/'+o.job_id+'#manage':'/jobs/'+o.job_id}>{job?.title || 'Job'}</Link>{(unread.get('job:'+o.job_id) || 0)>0&&<span className="web-badge" aria-label={unread.get('job:'+o.job_id)+' unread messages'}> {unread.get('job:'+o.job_id)}</span>}</h3><p>{formatOfferAmount(o.amount,o.pricing_type)}</p>{isSeparateQuote(o.pricing_type)&&<p className="muted">{offerQuoteLine(o)}</p>}<TurnLabel fallback={o.status==='pending'?'Awaiting response':statusLabel(o.status)} next={offerMove(o)}/>{o.status==='accepted' && <Link className="card-link" href={'/jobs/'+o.job_id+'#conversation'}>Open conversation →</Link>}</article>})}</div></section>}
    {shownBookings.length>0 && <section><h2>{work?'Booking requests & bookings':'Your bookings'}</h2>
      <div className="work-grid">{shownBookings.slice(0,history?limit:undefined).map(b=>{const provider=b.provider_id===user.id, other=provider?b.requester_id:b.provider_id;return <article key={b.id} id={'booking-'+b.id} className="card work-detail"><p className="eyebrow">{provider?'Providing':'Requested by you'}</p><h3><Link href={'/bookings/'+b.id}>{b.service?.title || 'Booking'}</Link>{(unread.get('booking:'+b.id) || 0)>0&&<span className="web-badge" aria-label={unread.get('booking:'+b.id)+' unread messages'}> {unread.get('booking:'+b.id)}</span>}</h3><TurnLabel fallback={statusLabel(b.status)} next={bookingMove(b)}/><p>{names.get(other) || 'Community member'}</p>{b.total_amount!=null&&<p>Estimate: {nzMoney(b.total_amount)}</p>}<p>{b.location_name}</p><p>{b.scheduled_date&&formatDate(b.scheduled_date)}</p>{b.notes && <p className="work-description">{b.notes}</p>}
        {b.quote_amount!=null && <p>Quote: {nzMoney(b.quote_amount)}</p>}{b.quote_notes && <p>{b.quote_notes}</p>}
        {b.status==='confirmed' && <p>{b.service?.kind==='grazing'?'Grazing arrangement accepted. Use Chat to agree ongoing dates, details and payment.':'Your booking is confirmed. Use Chat to arrange details and payment.'}</p>}
        <Link href={'/bookings/'+b.id+(selected.key==='reviews'?'#reviews':'#manage')} aria-label={(selected.key==='reviews'?'Leave a review':b.status==='completed'?'View details & reviews':'View details & actions')+' · '+(b.service?.title||'Booking')} className="lform-save">{selected.key==='reviews'?'Leave a review':b.status==='completed'?'View details & reviews':'View details & actions'}</Link>
        <Link href={'/bookings/'+b.id+'#conversation'} className="card-link">Open conversation →</Link>
      </article>})}</div>
    </section>}
    {!focus && !history && chosen==='all' && ownerThreads.length>0 && <section><h2>Enquiries on your offerings</h2><div className="work-grid">{ownerThreads.map(t=><Link className="card" key={t.key} href={'/listings/'+t.id+'?thread='+t.person+'#enquiries'}><h3>{t.name}{t.unread>0&&<span className="web-badge" aria-label={t.unread+' unread messages'}> {t.unread}</span>}</h3><p className="muted">{t.title} · {nzDateTime(new Date(t.updatedAt))}</p><p className="work-description">{t.preview}</p><span className="card-link">Open enquiry →</span></Link>)}</div></section>}
    {!focus && !history && chosen==='all' && yourEnquiries.length>0 && <section><h2>Your enquiries</h2><div className="work-grid">{yourEnquiries.map(t=><Link className="card" key={t.key} href={'/browse/'+t.id+'#enquiry'}><h3>{t.name}{t.unread>0&&<span className="web-badge" aria-label={t.unread+' unread messages'}> {t.unread}</span>}</h3><p className="muted">{t.title} · {nzDateTime(new Date(t.updatedAt))}</p><p className="work-description">{t.preview}</p><span className="card-link">View listing →</span></Link>)}</div></section>}
    {history&&Math.max(shownJobs.length,shownBookings.length,past.length)>limit&&
      <Link className="card-link" href={'/activity?view=history&filter='+selected.key+'&more='+(limit/50+1)}>Show more history</Link>}
    {!hasError&&focus&&!anyItems&&<p className="muted">No matching work is currently active.</p>}
    {history&&(work||selected.key!=='all')&&!hasError&&!anyItems&&<div className="home-empty">
      <h2>{selected.key==='all'?'No work history yet':'No matches for “'+selected.label+'”'}</h2>
      {selected.key!=='all'&&<Link className="card-link" href="/activity?view=history">Show all history</Link>}
    </div>}
    {!focus&&chosen==='all'&&!hasError&&!(history&&(work||selected.key!=='all')) && (anyItems
      ? someWorkEmpty && <p className="muted">Nothing else on the go — {ctaLinks}</p>
      : <div className="home-empty"><h2>{history?'Nothing in your history yet':'Nothing on the go yet'}</h2><p>{history
        ?(work?'Jobs and bookings you did for others will show here once they’re done.':'Jobs and bookings you got help with will show here once they’re done.')
        :(work?'Your offers, jobs you’re doing and booking requests will appear here.':'Jobs you post and bookings you make will appear here.')}</p><p className="muted">{ctaLinks}</p></div>)}
  </section></AppShell>
}
