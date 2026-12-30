import {EnsureMode} from '@/components/ensure-mode'
import {bookingLocationPolicy} from '@shared/bookingLocation'
import {listingDisplayLocation,serviceAreaLocation,serviceCoverText} from '@shared/displayLocation'
import {LocationMap} from '@/components/location-map-lazy'
import {readableRate} from '@shared/findLocalHelp'
import {listingDetailName} from '@shared/profileName'
import {ListingAvailabilityPanel} from '@/components/listing-availability-panel'
import {listingAvailability, PAUSED_REQUEST_MESSAGE} from '@shared/listingAvailability'
import {formatDate as nzDate,formatMoney as nzMoney} from '@shared/formatting'
import Link from '@/components/navigation-link'
import {notFound} from 'next/navigation'
import {requireProvider} from '@/lib/auth'
import {AppShell} from '@/components/app-shell'
import {SideKicker} from '@/components/side-kicker'
import {PhotoGallery} from '@/components/photo-gallery'
import {addOnDisplay,variantDisplay,materialsLabel,STANDARD_RATE_LABEL,withMaterials} from '@shared/listingPricing'
import {allPublicReviews} from '@/lib/profile-data'
import {paymentCopy} from '@/lib/booking-detail'
import {statusLabel} from '@/lib/work'
import {ListingRequestPanel} from './request-panel'
import {loadConversation,loadInbox,unreadNotices} from '@/lib/messaging-data'
import {Conversation} from '@/components/conversation/conversation'
import {normaliseServicePerformance,servicePerformanceLine,SERVICE_VIEWS_NOTE} from '@shared/servicePerformance'
import {paymentMethodsLabel,websiteDomain} from '@shared/listingWebsite'
import {WebsiteHandoff} from './website-handoff'
export default async function ListingPage({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{thread?:string|string[]}>}){
 const {id}=await params,{supabase,user,profile}=await requireProvider('/browse/'+id)
 const {thread}=await searchParams;const threadParam=Array.isArray(thread)?thread[0]:thread
 const {data:s,error}=await supabase.from('services_public').select('*').eq('id',id).maybeSingle()
 if(error)throw new Error('Could not load this offering.');if(!s||((!s.is_active||s.closed_at)&&s.provider_id!==user.id))notFound()
 const own=s.provider_id===user.id
 // Exact location: RLS returns this row only to the owner, an admin or a
 // requester with a confirmed (or later) booking. Everyone else gets nothing
 // here and the map shows the public area from services_public.
 const {data:privateLocation}=await supabase.from('service_private_locations').select('location_name,latitude,longitude,service_latitude,service_longitude').eq('service_id',id).maybeSingle()
 const isService=(s.kind||'service')==='service'
 // Views: the owner sees aggregate counts; anyone else opening a live listing
 // counts once (record_service_view skips owners and non-live listings).
 // Best-effort: a failure here never stops the page.
 let performance:ReturnType<typeof normaliseServicePerformance>=null
 if(own){try{const {data}=await supabase.rpc('get_service_listing_performance',{p_service_id:id});performance=normaliseServicePerformance(Array.isArray(data)?data[0]:data)}catch{}}
 else{try{await supabase.rpc('record_service_view',{p_service_id:id})}catch{}}
 const availability=listingAvailability(s)
 const websiteUrl:string|null=s.website_url||null,takes=paymentMethodsLabel(s.payment_methods)
 const [{data:owner,error:ownerError},bookings]=await Promise.all([supabase.from('profiles_public').select('full_name,business_name,created_at').eq('id',s.provider_id).maybeSingle(),supabase.from('bookings').select('id,status,created_at').eq('service_id',id).eq(own?'provider_id':'requester_id',user.id).order('created_at',{ascending:false})])
 const ownerFirst=owner?.full_name?.trim().split(/\s+/)[0]
 // Services: the area covered (town centre + radius), only with a map point;
 // no point, no map box. Other kinds: exact pin for authorised people, else the area.
 const location=isService?serviceAreaLocation(s,ownerFirst):listingDisplayLocation(s,privateLocation)
 const covers=isService?serviceCoverText(s,ownerFirst):null
 let reviews:{rating:number;reviewee_role:string}[]=[],reviewError=false
 try{reviews=(await allPublicReviews(supabase,s.provider_id)).filter(r=>r.reviewee_role==='provider')}catch{reviewError=true}
 const average=reviews.length?reviews.reduce((sum,r)=>sum+r.rating,0)/reviews.length:0
 const active=bookings.data?.filter(b=>['pending','quote_sent','confirmed','in_progress','cancellation_requested'].includes(b.status)) || []
 // Listing enquiry conversations: owner sees a thread list (load only the selected
 // one); a visitor sees their own thread with the provider. Load only what is shown.
 let listingThreads:Awaited<ReturnType<typeof loadInbox>>=[]
 let enquiry:Awaited<ReturnType<typeof loadConversation>>=null
 if(own){
   try{listingThreads=(await loadInbox(supabase,user.id,await unreadNotices(supabase,user.id))).filter(t=>t.kind==='listing'&&t.id===id)}catch{}
   if(threadParam){try{enquiry=await loadConversation(supabase,user.id,{kind:'listing',id,person:threadParam})}catch{}}
 }else{
   try{enquiry=await loadConversation(supabase,user.id,{kind:'listing',id,person:s.provider_id})}catch{}
 }
 // Mode: the owner (also at /listings/:id) is working; someone with an enquiry
 // thread on it is getting help. Just browsing a listing leaves the mode alone.
 const entryMode=own?'work':enquiry?.messages.length?'property':null
 return <AppShell providerName={profile?.full_name || 'Member'}>{entryMode&&<EnsureMode mode={entryMode}/>}<section className="page work-page"><Link href={own?'/listings':'/browse'} className="card-link">{own?'Back to My offerings':'Back to offerings'}</Link><header className="work-head listing-head"><SideKicker side="listing" label="Offerings"/><p className="eyebrow">{({service:'Service',grazing:'Grazing',hire:'Gear for hire',lease:'Space to lease',for_sale:'For sale'} as Record<string,string>)[s.kind] || 'Offering'}{own?' · Your offering':''}</p><h1>{s.title}</h1><p><strong>{withMaterials(readableRate(s.pricing_type,s.rate,s.unit_label,s.min_charge,s.website_url),(s.kind||'service')==='service'&&!s.website_url?s.materials:null)}</strong></p></header>
 <ListingAvailabilityPanel listing={s} />
 {!own&&<div className="lform-actions">
   {enquiry&&<a className="lform-cancel" href="#enquiry">Enquire</a>}
   {active.map(b=><Link className="card-link" key={b.id} href={'/bookings/'+b.id}>View existing request</Link>)}
 </div>}
 {own?<div className="lform-actions"><Link className="lform-save" href={'/listings/'+id+'/edit'}>Edit offering</Link><Link className="lform-cancel" href="/listings">Manage my offerings</Link></div>:!['for_sale','lease'].includes(s.kind)&&!active.length&&!bookings.error?(websiteUrl?<WebsiteHandoff serviceId={id} url={websiteUrl} ownerFirst={ownerFirst}/>:availability.paused?<p role="status">{PAUSED_REQUEST_MESSAGE}</p>:<ListingRequestPanel listing={s}/>):null}
 {s.photos?.length?<PhotoGallery photos={s.photos} title={s.title}/>:<div className="card"><p className="muted">No photos provided.</p></div>}
 {own&&performance&&<section className="card listing-performance" aria-label="Offering performance"><p className="eyebrow">Offering performance</p><p className="listing-performance-line">{servicePerformanceLine(performance)}</p><p className="muted">{SERVICE_VIEWS_NOTE}</p></section>}
 {own&&<p className="account-current">{s.closed_at?'Closed — visible only to you here':s.is_active?'Live':'Paused — visible only to you here'} · Manage it from My offerings.</p>}
 <article className="card listing-provider-summary"><h2>{ownerError?'Provider profile unavailable':<Link href={'/people/'+s.provider_id}>{listingDetailName(owner,'Provider')}</Link>}</h2>{owner?.created_at&&<p className="muted">Member since {new Date(owner.created_at).toLocaleDateString('en-NZ',{month:'long',year:'numeric'})}</p>}<Link href={'/people/'+s.provider_id+'/reviews?role=provider'} className="card-link">{reviewError?'Read reviews and comments':reviews.length?'★ '+average.toFixed(1)+' · '+reviews.length+' completed-work reviews — read comments':'No reviews yet — view profile'}</Link></article>
 <article className="card work-detail listing-facts"><h2>Offering details</h2>{['for_sale','lease'].includes(s.kind)&&<p>{bookingLocationPolicy(s.kind).help}</p>}<p>{s.category}</p><LocationMap location={location} kind="listing" fallback={<p>{covers || s.location_name || 'Location to be arranged'}</p>}/><strong>{withMaterials(readableRate(s.pricing_type,s.rate,s.unit_label,s.min_charge,s.website_url),(s.kind||'service')==='service'&&!s.website_url?s.materials:null)}</strong><p className="work-description">{s.description}</p>
 {location?.mode==='exact'&&<a className="card-link" href={'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(location.lat+','+location.lng)} target="_blank" rel="noopener noreferrer">Open location in Maps</a>}
 {(s.kind||'service')==='service'&&s.materials&&<p>Materials: {materialsLabel(s.materials)}</p>}{!isService&&s.travel_range_km>0&&<p>Travel range: {s.travel_range_km} km</p>}{availability.legacy&&<p>Available from {availability.legacy}</p>}{availability.season&&<p>{availability.season}</p>}{availability.hours&&<p>{availability.hours}</p>}
 {s.min_charge!=null&&<p>Minimum charge: {nzMoney(s.min_charge)}</p>}{s.minimum_units>1&&<p>Minimum quantity: {s.minimum_units}</p>}{s.kind==='grazing'&&s.max_units&&<p>Grazing capacity: {s.max_units} head</p>}
 {!!s.pricing_variants?.length&&<section><h3>Rate options</h3><p>{STANDARD_RATE_LABEL}: {readableRate(s.pricing_type,s.rate,s.unit_label,s.min_charge)}</p>{s.pricing_variants.map((v:Parameters<typeof variantDisplay>[0],i:number)=><p key={i}>{variantDisplay(v)}{Number(v.min_charge)>0?" · Minimum charge: "+nzMoney(v.min_charge)+'':''}</p>)}</section>}
 {!!s.pricing_add_ons?.length&&<section><h3>Extra charges</h3>{s.pricing_add_ons.map((a:Parameters<typeof addOnDisplay>[0],i:number)=><p key={i}>{addOnDisplay(a)}</p>)}<p className="muted">Required flat fees are included once at the request step. Agree optional extras and unmeasured charges separately.</p></section>}
 {s.pricing_terms&&<section><h3>Pricing terms</h3><p className="work-description">{s.pricing_terms}</p></section>}{takes&&<p>Takes: {takes}</p>}{websiteUrl&&<p>Book and pay on {websiteDomain(websiteUrl)}</p>}<p>{paymentCopy(s)}</p></article>

 {bookings.error?<p role="alert" className="card">Could not check your existing requests. Refresh before sending another request.</p>:bookings.data?.length? <section className="card"><h2>{own?'Bookings for this offering':'Your requests for this offering'}</h2>{bookings.data.map(b=><p key={b.id}><Link href={'/bookings/'+b.id} className="card-link">{statusLabel(b.status)} · {nzDate(new Date(b.created_at))} — View details</Link></p>)}</section>:null}
 {own
   ? <section className="card" id="enquiries"><h2>Enquiries</h2>{!listingThreads.length?<p className="muted">No enquiries yet.</p>:listingThreads.map(t=><div key={t.person} id={'enquiry-'+t.person} style={{scrollMarginTop:96,marginBottom:12}}><Link className="card-link" href={'?thread='+t.person+'#enquiry-'+t.person}><strong>{t.name}</strong> · {t.preview} · {nzDate(new Date(t.updatedAt))}{t.unread>0&&<span className="web-badge" aria-label={t.unread+' unread'}> {t.unread}</span>}</Link>{threadParam===t.person&&enquiry&&<div className="work-inline-chat"><Conversation compact context={enquiry} heading={t.name&&t.name!=='Community member'?'Messages with '+t.name.trim().split(/\s+/)[0]:'Messages'}/></div>}</div>)}</section>
   : <section id="enquiry" style={{scrollMarginTop:96}}>{enquiry?<Conversation compact context={enquiry} heading={ownerFirst?'Ask '+ownerFirst+' about this offering':'Messages'}/>:<p className="card muted">Messaging isn’t available for this offering right now.</p>}</section>}
 </section></AppShell>
}
