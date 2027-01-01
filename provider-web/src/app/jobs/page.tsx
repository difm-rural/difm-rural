import {JobCardThumbnail} from '@/components/job-card-thumbnail'
import {JobDrafts} from '@/components/job-drafts'
import {OfferDrafts} from '@/components/offer-drafts'
import {formatMoney as nzMoney,formatDistance} from '@shared/formatting'
import {ListingCard} from '../listings/listing-card'
import {SaveJobButton} from '@/components/save-job-button'
import Link from '@/components/navigation-link'
import {redirect} from 'next/navigation'
import {AppShell} from '@/components/app-shell'
import {requireProvider} from '@/lib/auth'
import {DiscoverySearch} from '@/components/discovery-search'
import {SaveSearch} from '@/components/save-search'
import {discoveryFilters,discover,discoveryHref,coordinates} from '@/lib/discovery'
import {loadDiscoveryJobs,loadPatchJobs,watchedJobs,ownedInterest,primaryPhotoJobs} from '@/lib/discovery-data'
import {MapPin} from 'lucide-react'
import {PATCH_FILTER_LABELS,patchKind} from '@shared/patchSummary'
import {browsingOrigin} from '@/lib/browsing-origin'
import {SideKicker} from '@/components/side-kicker'
import {viewerMode} from '@/lib/mode'
import {ownJobs} from '@/lib/own-jobs'
import {activityIsActive} from '@/lib/activity-policy'
import {statusLabel} from '@/lib/work'
export const dynamic='force-dynamic'
function filledAgo(iso:string){
 const days=Math.floor((Date.now()-new Date(iso).getTime())/86400000)
 return days<=0?'today':days===1?'yesterday':days+' days ago'
}
// My Property: the jobs you posted (and posting another); nothing from the board is read.
async function YourJobs({supabase,userId}:{supabase:Awaited<ReturnType<typeof requireProvider>>['supabase'];userId:string}){
 const {data,error}=await ownJobs(supabase,userId)
 const active=(data || []).filter(j=>activityIsActive('job',j.status)),past=(data?.length || 0)-active.length
 if(error)return <div className="card" role="alert"><h2>Couldn&apos;t load your jobs</h2><p>Check your connection and try again.</p><Link href="/jobs" className="card-link">Retry</Link></div>
 const photoJobs=await primaryPhotoJobs(supabase,active.map(j=>j.id))
 if(!active.length)return <div className="home-empty"><h2>No jobs posted</h2><p>{past?'Your earlier jobs are in Activity → History.':'Describe what needs doing and get offers from people nearby.'}</p><Link href="/jobs/new" className="lform-save">Post a job</Link>{past>0&&<Link href="/activity?view=history" className="card-link">View history</Link>}</div>
 return <><Link href="/jobs/new" className="card post-job-card"><h2>Post a job</h2><p className="muted">Describe what needs doing and get offers from people nearby.</p><span className="card-link">Start a job →</span></Link>
 <section aria-label="Your jobs"><h2>Your jobs</h2><div className="work-grid">{active.map(j=><Link className="card" key={j.id} href={'/jobs/'+j.id+'#manage'}><JobCardThumbnail job={j} managed={photoJobs.has(j.id)}/><h3>{j.title}</h3><p className="work-badge">{statusLabel(j.status)}</p><span className="card-link">View details & actions →</span></Link>)}</div>{past>0&&<p className="muted"><Link href="/activity?view=history" className="card-link">{past} earlier job{past===1?'':'s'} in History</Link></p>}</section></>
}
export default async function JobsPage({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}){
 const {supabase,user,profile}=await requireProvider('/jobs'),params=await searchParams
 const {mode}=await viewerMode()
 if(mode==='property')return <AppShell providerName={profile?.full_name || 'Member'}><section className="page work-page mode-tab"><header className="home-heading work-head job-head"><div><SideKicker side="job" label="Jobs · wanted"/><h1>Your jobs</h1><p className="muted">Jobs you&apos;ve posted and how they&apos;re going</p></div></header>
 <JobDrafts userId={user.id}/>
 <YourJobs supabase={supabase} userId={user.id}/>
 </section></AppShell>
 // Home's "Your patch this week" stats link here with ?patch=new|offered|need_offer.
 const patch=patchKind(params.patch)
 let f={...discoveryFilters(params),kind:'',...(patch?{radius:null,interest:''}:{})},locationLabel='your private profile location',origin=null as ReturnType<typeof coordinates>,error=false,watchError=false,locationError=false,providerDestination=''
 let rows:Awaited<ReturnType<typeof loadDiscoveryJobs>>=[],watch=new Set<string>()
 const [jobs,watched,location]=await Promise.allSettled([patch?loadPatchJobs(supabase,patch):loadDiscoveryJobs(supabase),watchedJobs(supabase,user.id),browsingOrigin(supabase,user.id)])
 if(jobs.status==='fulfilled')rows=jobs.value;else error=true
 if(watched.status==='fulfilled')watch=new Set(watched.value.map(r=>r.job_id));else watchError=true
 if(location.status==='fulfilled'){origin=location.value.point;locationLabel=location.value.label}else locationError=true
 if(f.interest){try{const saved=await ownedInterest(supabase,user.id,f.interest);if(!saved)throw new Error('Unavailable search');if(saved.kind==='provider'&&saved.provider_id)providerDestination='/people/'+saved.provider_id;f={...f,q:saved.query || saved.capability || saved.recurring_work || '',category:saved.category || '',radius:saved.radius_km || null};if(saved.radius_km){origin=coordinates(saved.latitude,saved.longitude);locationLabel=saved.location_name || 'the saved search location'}}catch{error=true}}
 if(providerDestination)redirect(providerDestination)
 if(!params.sort&&origin)f.sort='nearest'   // default to nearest-first when a browsing location is set
 if(patch&&!origin)f.sort='newest'   // the patch already has its radius; never ask for a location
 const needsLocation=(f.sort==='nearest'||!!f.radius)&&!origin,result=discover(rows,f,origin)
 const href=(page:number)=>{const base=discoveryHref('/jobs',{...f,page});return patch?base+(base.includes('?')?'&':'?')+'patch='+patch:base}
 const photoJobs=await primaryPhotoJobs(supabase,result.rows.map(j=>j.id))
 // Privacy-safe recent activity (coarse category + area only), near the browsing origin.
 let filled:{category:string;area:string;filled_at:string}[]=[],filledCount=0
 try{const geo=origin?{p_lat:origin.latitude,p_lng:origin.longitude,p_radius_km:50}:{};const [rf,fc]=await Promise.all([supabase.rpc('recently_filled_jobs',{...geo,p_limit:12}),supabase.rpc('filled_jobs_count',geo)]);if(!rf.error&&Array.isArray(rf.data))filled=rf.data as {category:string;area:string;filled_at:string}[];if(!fc.error&&typeof fc.data==='number')filledCount=fc.data}catch{}
 return <AppShell providerName={profile?.full_name || 'Member'}><section className="page work-page mode-tab"><header className="home-heading work-head job-head"><div><SideKicker side="job" label="Jobs · wanted"/><h1>Find local work</h1><p className="muted">Open jobs from people in your community</p></div><Link href="/jobs/new" className="lform-save">Post a job</Link></header><nav className="activity-segments" aria-label="Jobs views"><Link href="/jobs" aria-current="page">All jobs</Link><Link href="/jobs/saved">Saved</Link><Link href="/account/interests">Alerts</Link></nav>
 <OfferDrafts owner={user.id}/>
 {patch?<div className="card patch-banner"><MapPin size={20} aria-hidden="true"/><div><strong>{PATCH_FILTER_LABELS[patch]}</strong><span className="muted">Jobs in your travel area that match the work you do.</span></div><Link href="/jobs" className="card-link">Show all jobs</Link></div>:<DiscoverySearch filters={f} locationLabel={locationLabel} hasLocation={!!origin}/>}{f.interest&&<p className="account-current">Viewing a saved search. Changing the search options starts a new search; your saved search stays unchanged.</p>}
 {watchError&&<p role="alert">Could not load saved-job status. Refresh before saving or removing jobs.</p>}
 {error?<div className="card" role="alert"><h2>Couldn&apos;t load jobs or the saved search</h2><p>Check your connection and try again.</p><Link href={href(f.page)} className="card-link">Retry</Link></div>:needsLocation?<div className="card"><h2>{locationError?'Could not load your location':'Choose a browsing location'}</h2><p>Use current location in Search options, add a private GPS location to your profile, or search Any distance with Newest first.</p><Link href="/account/profile" className="card-link">Open Profile</Link></div>:<>
 <p className="muted">{result.count} matching job{result.count===1?'':'s'}</p>{!result.count?<div className="home-empty"><h2>{patch?'Nothing here right now':f.q?'No jobs match “'+f.q+'”':f.category||f.radius?'No jobs match these options':'No open jobs yet'}</h2><p>{patch?'These jobs may have been filled. See every open job instead.':'Try another word or clear the search options.'}</p><Link href="/jobs" className="card-link">{patch?'Show all jobs':'Clear search & options'}</Link></div>:<div className="work-grid">{result.rows.map(j=><div className="job-card" key={j.id}><ListingCard href={'/jobs/'+j.id} ariaLabel={'View job: '+j.title} data={{title:j.title,description:j.description,jobId:photoJobs.has(j.id)?j.id:undefined,photoUrl:j.photos?.[0],category:j.category,priceLabel:j.price_type==='fixed'?nzMoney(j.price):'Open to offers',kindLabel:j.category,side:'job'}} footer={<p className="work-card-location">{j.location_area || j.location_name || 'No area given'}{j.distance!==null?' · About '+formatDistance(j.distance)+(j.discovery_location_approximate?' · town area':''):''}</p>}/>{!watchError&&j.requester_id!==user.id&&<SaveJobButton jobId={j.id} saved={watch.has(j.id)}/>}</div>)}</div>}
 {result.pages>1&&<nav className="lform-actions" aria-label="Job result pages">{result.page>1&&<Link href={href(result.page-1)} className="lform-cancel">Previous</Link>}<span>Page {result.page} of {result.pages}</span>{result.page<result.pages&&<Link href={href(result.page+1)} className="lform-cancel">Next</Link>}</nav>}
 {!patch&&<SaveSearch key={JSON.stringify(f)} filters={f} locationName={locationLabel}/>}
 {filled.length>0&&<section className="filled-strip" aria-label="Recently filled jobs"><h3>{origin?'Recently filled near you':'Recently filled'}</h3><div className="filled-tiles">{filled.map((r,i)=><span className="filled-tile" key={i}>{r.category} · {r.area} · Filled {filledAgo(r.filled_at)}</span>)}</div>{filledCount>0&&<p className="muted">{filledCount} job{filledCount===1?'':'s'} filled {origin?'near you':'across New Zealand'} this month</p>}</section>}
 </>}
 </section></AppShell>
}
