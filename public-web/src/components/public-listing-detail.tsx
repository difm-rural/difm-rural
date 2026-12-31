import {durationPolicy,DURATION_AGREEMENT} from '@shared/bookingDuration'
import {bookingLocationPolicy} from '@shared/bookingLocation'
import {ListingAvailabilityPanel} from './listing-availability-panel'
import {listingAvailability, PAUSED_REQUEST_MESSAGE} from '@shared/listingAvailability'
import {formatDate as nzDate,formatMoney as nzMoney} from '@shared/formatting'
/* eslint-disable @next/next/no-img-element -- Public storage photos are supplied by members. */
import Link from 'next/link'
import {notFound} from 'next/navigation'
import {formatRate,variantDisplay,addOnDisplay,materialsLabel,STANDARD_RATE_LABEL} from '@shared/listingPricing'
import {listingDetailName} from '@shared/profileName'
import {publicClient} from '@/lib/public-client'
import {publicListingsQuery,UUID} from '@/lib/marketplace'
import {consoleLink} from '@/lib/console-link'
import {OwnerHandoff} from '@/components/owner-handoff'
import {MarketplaceShell} from './marketplace-shell'
import {paymentMethodsLabel,websiteDomain,websiteLinkWithUtm,WEBSITE_PAYMENT_NOTE} from '@shared/listingWebsite'

// Optional handoff to the provider's own website (20261201090000_listing_website_handoff.sql).
// A separate read so the listing still renders if these columns aren't there yet.
async function listingWebsite(client:ReturnType<typeof publicClient>,id:string){
 const {data,error}=await client.from('services_public').select('website_url,payment_methods').eq('id',id).maybeSingle()
 if(error||!data)return {url:null as string|null,takes:''}
 return {url:(data.website_url as string|null)||null,takes:paymentMethodsLabel(data.payment_methods)}
}
export async function PublicListingDetail({id,back,fromEmail=false,reviewsPage=0}:{id:string;back?:string;reviewsPage?:number;fromEmail?:boolean}){
 if(!UUID.test(id))notFound()
 const client=publicClient(),{data:s,error}=await publicListingsQuery(client).eq('id',id).maybeSingle()
 if(error)throw new Error('Could not load this offering.');if(!s)notFound()
 const availability=listingAvailability(s)
 const site=await listingWebsite(client,id),domain=site.url?websiteDomain(site.url):''
 const {data:provider,error:profileError}=await client.from('profiles_public').select('full_name,business_name,bio,region,created_at').eq('id',s.provider_id).maybeSingle()
 const page=Number.isSafeInteger(reviewsPage)&&reviewsPage>0&&reviewsPage<=100000?reviewsPage:0
 const ratings=()=>client.from('reviews').select('id,rating,comment,created_at',{count:'exact'})
   .eq('reviewee_id',s.provider_id).eq('reviewee_role','provider').order('created_at',{ascending:false}).order('id')
 const [summary,written]=await Promise.all([
   ratings().range(page?(page-1)*20:0,page?page*20-1:0),
   page?null:ratings().not('comment','is',null).neq('comment','').limit(2)
 ])
 const count=summary.count??0
 const reviews=page?summary.data:written?.data
 const reviewsError=summary.error||written?.error
 const reviewLink=(n:number)=>'/listings/'+id+'?reviews='+n+'#reviews'
 return <MarketplaceShell><Link href={'/listings'+(typeof back==='string'?(back?'?'+new URLSearchParams(back):'')+'#result-'+id:'')} scroll={back===undefined} className="public-link">← Back to offerings</Link>{fromEmail&&<OwnerHandoff kind="listing" id={id}/>}<p className="eyebrow">{s.category} · {s.kind?.replace('_',' ')}</p><h1>{s.title}</h1><p>{s.location_name || 'Arrange location with the provider'}{s.service_towns&&' · Also serves '+s.service_towns}</p>
 <strong>{formatRate(s.pricing_type,s.rate,s.unit_label,s.min_charge,site.url)}</strong>
 {!summary.error&&count>0&&<p><a className="public-link" href="#reviews">{count} provider {count===1?'review':'reviews'}</a></p>}
 <ListingAvailabilityPanel listing={s} />
 <section className="public-panel public-handoff" id="contact">{site.url?<>
  {/* Guests aren't counted here; the provider sees these visits through the UTM tags. */}
  <a className="button primary" href={websiteLinkWithUtm(site.url,id,'web')} target="_blank" rel="noopener noreferrer nofollow">Book on {domain}</a>
  <p className="muted">{WEBSITE_PAYMENT_NOTE}</p>
  <p>You can also message the person who listed this. Sign in with your email; no password is needed.</p>
  <a className="button secondary" href={consoleLink('/messages?kind=listing&id='+id+'&person='+s.provider_id)}>Sign in to enquire</a>
 </>:<>{durationPolicy(s).enabled&&<p>Choose an optional expected duration when requesting a booking to see an indicative total in the advertised time unit. {DURATION_AGREEMENT}</p>}<p>Sign in to message the person who listed this. You can create an account with your email; no password is needed.</p><a className="button primary" href={consoleLink('/messages?kind=listing&id='+id+'&person='+s.provider_id)}>Sign in to enquire</a>{!['for_sale','lease'].includes(s.kind)&&(availability.paused?<p>{PAUSED_REQUEST_MESSAGE}</p>:<><p>{s.pricing_type==='quote_required'?'The provider will send a quote for you to review.':'The provider will review your request. Your booking is confirmed when they accept.'}</p><a className="button secondary" href={consoleLink('/browse/'+id+'/request')}>{s.pricing_type==='quote_required'?'Sign in to request a quote':'Sign in to request a booking'}</a></>)}</>}</section>
<div className="public-photos">{s.photos?.map((url:string,i:number)=><a key={i} href={url} target="_blank" rel="noopener noreferrer"><img src={url} alt={s.title+' — photo '+(i+1)}/></a>)}</div>
 <article className="public-panel"><h2>Offering details</h2>{['grazing','hire','for_sale','lease'].includes(s.kind)&&<p>{bookingLocationPolicy(s.kind).help}</p>}<p className="public-description">{s.description}</p><h3>Pricing</h3><strong>{formatRate(s.pricing_type,s.rate,s.unit_label,s.min_charge,site.url)}</strong>{s.min_charge!=null&&<p>Minimum charge: {nzMoney(s.min_charge)}</p>}{s.minimum_units>1&&<p>Minimum quantity: {s.minimum_units}</p>}{s.kind==='grazing'&&s.max_units&&<p>Grazing capacity: {s.max_units} head</p>}
 {!!s.pricing_variants?.length&&<><h3>Rate options</h3><p>{STANDARD_RATE_LABEL}: {formatRate(s.pricing_type,s.rate,s.unit_label,s.min_charge)}</p>{s.pricing_variants.map((v:Parameters<typeof variantDisplay>[0],i:number)=><p key={i}>{variantDisplay(v)}{Number(v.min_charge)>0?" · Minimum charge: "+nzMoney(v.min_charge)+'':''}</p>)}</>}
 {!!s.pricing_add_ons?.length&&<><h3>Extra charges</h3>{s.pricing_add_ons.map((a:Parameters<typeof addOnDisplay>[0],i:number)=><p key={i}>{addOnDisplay(a)}</p>)}<p>Extra charges are separate from the base rate. Agree which apply with the provider.</p></>}
 {s.pricing_terms&&<><h3>Pricing terms</h3><p className="public-description">{s.pricing_terms}</p></>}{s.travel_range_km>0&&<p>Travel range: {s.travel_range_km} km</p>}{availability.legacy&&<p>Available from {availability.legacy}</p>}{availability.season&&<p>{availability.season}</p>}{availability.hours&&<p>{availability.hours}</p>}{(s.kind||'service')==='service'&&s.materials&&<p>Materials: {materialsLabel(s.materials)}</p>}{s.payment_timing==='upfront'&&<p>The provider asks for payment upfront. Agree the arrangements directly.</p>}{site.takes&&<p>Takes: {site.takes}</p>}{site.url&&<p>Book and pay on {domain}</p>}<p>Agree the final price, timing and payment directly with the provider. Rural Connections does not handle payments.</p></article>
 <section className="public-panel"><h2>{profileError?'Provider':listingDetailName(provider,'Provider')}</h2>{profileError?<p>Could not load the provider profile. Refresh to try again.</p>:<>{provider?.region&&<p>{provider.region}</p>}{provider?.created_at&&<p>Member since {new Date(provider.created_at).toLocaleDateString('en-NZ',{month:'long',year:'numeric'})}</p>}{provider?.bio&&<p className="public-description">{provider.bio}</p>}</>}
 <div id="reviews"><h3>{page?'All provider reviews':'Recent provider reviews'}</h3>
 {reviewsError?<p>Could not load reviews. Refresh to try again.</p>:!count?<p>No reviews yet.</p>:<>
 {reviews?.map(r=><article key={r.id} className="public-review"><strong>{r.rating} / 5</strong><span> · {nzDate(new Date(r.created_at))}</span>{r.comment&&<p className="public-description">{r.comment}</p>}</article>)}
 {!page&&!reviews?.length&&<p>No written reviews yet.</p>}
 <nav className="public-actions" aria-label="Provider reviews">
 {!page&&<Link href={reviewLink(1)}>All reviews ({count})</Link>}
 {page>1&&<Link href={reviewLink(page-1)}>Newer reviews</Link>}
 {page>0&&page*20<count&&<Link href={reviewLink(page+1)}>Older reviews</Link>}
 </nav></>}</div></section>
 <a className="public-link" href="#contact">Back to contact options ↑</a>
 </MarketplaceShell>
}
