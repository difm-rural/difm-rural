import {ListChecks,ChevronRight,CalendarDays} from 'lucide-react'
import Link from '@/components/navigation-link'
import {AppShell} from '@/components/app-shell'
import {requireProvider} from '@/lib/auth'
import {listingAvailability} from '@shared/listingAvailability'
import {ListingCard} from '../listings/listing-card'
import {HELP_FILTERS,readableRate} from '@shared/findLocalHelp'
import {LISTING_KINDS} from '@shared/listingPricing'
import {formatDistance} from '@shared/formatting'
import {DiscoverySearch} from '@/components/discovery-search'
import {discoveryFilters,discover,discoveryHref,coordinates} from '@/lib/discovery'
import {loadDiscoveryListings} from '@/lib/discovery-data'
import {browsingOrigin} from '@/lib/browsing-origin'
import {SideKicker} from '@/components/side-kicker'
import {viewerMode} from '@/lib/mode'
export const dynamic='force-dynamic'
// My Work: manage your listings and the booking requests on them (counts only);
// the directory isn't read. The row opens Activity's Booking requests view.
async function WorkListings({supabase,userId}:{supabase:Awaited<ReturnType<typeof requireProvider>>['supabase'];userId:string}){
 const [listings,requests]=await Promise.all([
  supabase.from('services').select('id',{count:'exact',head:true}).eq('provider_id',userId).is('closed_at',null),
  // Only new requests that need your response.
  supabase.from('bookings').select('id',{count:'exact',head:true}).eq('provider_id',userId).eq('status','pending'),
 ])
 const requestCount=requests.error?0:requests.count ?? 0
 return <>
  <Link href="/listings" className="listing-management-link"><ListChecks size={18} aria-hidden="true"/><span>Manage my listings</span><ChevronRight size={16} aria-hidden="true"/></Link>
  <Link href="/activity?focus=requests" className="listing-management-link" aria-label={requestCount>0?`Booking requests, ${requestCount} need your response`:'Booking requests'}><CalendarDays size={18} aria-hidden="true"/><span>Booking requests{requestCount>0?` (${requestCount})`:''}</span><ChevronRight size={16} aria-hidden="true"/></Link>
  {listings.error?<p className="home-load-error" role="alert">Could not load your listings. Refresh to try again.</p>:
   !listings.count&&<div className="home-empty"><h2>No listings yet</h2><p>Offer a service, grazing, equipment or rural goods to locals.</p><Link href="/listings/new" className="lform-save">Create a listing</Link></div>}
 </>
}
export default async function BrowsePage({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}){
 const {supabase,user,profile}=await requireProvider('/browse'),params=await searchParams,f=discoveryFilters(params,true)
 const {mode}=await viewerMode()
 if(mode==='work')return <AppShell providerName={profile?.full_name || 'Member'}><section className="page work-page mode-tab"><header className="home-heading work-head listing-head"><div><SideKicker side="listing" label="Listings · offered"/><h1>Your listings</h1><p className="muted">What you offer locals, and the requests on it</p></div></header>
 <WorkListings supabase={supabase} userId={user.id}/>
 </section></AppShell>
 let rows:Awaited<ReturnType<typeof loadDiscoveryListings>>=[],origin=null as ReturnType<typeof coordinates>,label='your private profile location',error=false
 const [listings,location]=await Promise.allSettled([loadDiscoveryListings(supabase),browsingOrigin(supabase,user.id)])
 if(listings.status==='fulfilled')rows=listings.value;else error=true
 if(location.status==='fulfilled'){origin=location.value.point;label=location.value.label}
 if(!params.sort&&origin)f.sort='nearest'   // default to nearest-first when a browsing location is set
 const result=discover(rows,f,origin),needsLocation=(f.sort==='nearest'||!!f.radius)&&!origin,href=(page:number)=>discoveryHref('/browse',{...f,page})
 return <AppShell providerName={profile?.full_name || 'Member'}><section className="page work-page mode-tab"><header className="home-heading work-head listing-head"><div><SideKicker side="listing" label="Listings · offered"/><h1>Find local help</h1><p className="muted">Services, grazing, equipment and rural goods</p></div></header><nav aria-label="Listing filters" className="lform-actions">{HELP_FILTERS.map(([kind,label])=><Link key={kind} href={discoveryHref('/browse',{...f,kind,category:'',page:1})} aria-current={f.kind===kind?'page':undefined} className={f.kind===kind?'lform-save':'lform-cancel'}>{label}</Link>)}</nav><DiscoverySearch filters={f} listings hasLocation={!!origin} locationLabel={label}/>
 <Link href="/listings" className="listing-management-link"><ListChecks size={18} aria-hidden="true"/><span>Manage my listings</span><ChevronRight size={16} aria-hidden="true"/></Link>
 {error?<div className="card" role="alert"><h2>Couldn&apos;t load listings</h2><p>Check your connection and try again.</p><Link href={href(f.page)} className="card-link">Retry</Link></div>:needsLocation?<div className="card"><h2>Choose a browsing location</h2><p>Use current location in Search options or add a private GPS location in Profile. Any distance with Newest first includes listings without pins.</p><Link href="/account/profile" className="card-link">Open Profile</Link></div>:<>
 <p className="muted">{result.count} matching listing{result.count===1?'':'s'}</p>{!result.count?<div className="home-empty"><h2>{f.q?'No listings match “'+f.q+'”':f.category||f.kind||f.radius||f.availability?'No listings match these options':'Nothing listed yet'}</h2><p>Try another word or clear the search options.</p><Link href="/browse" className="card-link">Clear search & options</Link><Link href="/jobs/new" className="lform-save">Post a job</Link></div>:<div className="work-grid">{result.rows.map(s=><Link key={s.id} href={'/browse/'+s.id}><ListingCard data={{title:s.title,description:s.description,photoUrl:s.photos?.[0],category:s.category,cardHeadline:s.card_headline,cardSupporting:s.card_supporting_text,cardStyle:s.card_style,priceLabel:readableRate(s.pricing_type,s.rate,s.unit_label,s.min_charge,s.website_url),kindLabel:LISTING_KINDS.find(k=>k.id===s.kind)?.label,side:'listing'}} footer={<><p className="work-card-location">{s.location_name || 'Location to be arranged'}{s.distance!==null?' · About '+formatDistance(s.distance):''}</p>{listingAvailability(s).card.map(line => <strong className="listing-lead-time" key={line}>{line}</strong>)}</>}/></Link>)}</div>}
 {result.pages>1&&<nav className="lform-actions" aria-label="Listing result pages">{result.page>1&&<Link href={href(result.page-1)} className="lform-cancel">Previous</Link>}<span>Page {result.page} of {result.pages}</span>{result.page<result.pages&&<Link href={href(result.page+1)} className="lform-cancel">Next</Link>}</nav>}
 </>}
 </section></AppShell>
}
