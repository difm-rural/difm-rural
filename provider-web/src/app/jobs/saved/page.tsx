import {modeCssVars} from '@/lib/mode-css'
import {EnsureMode} from '@/components/ensure-mode'
import {formatMoney as nzMoney} from '@shared/formatting'
import {ListingCard} from '../../listings/listing-card'
import {SaveJobButton} from '@/components/save-job-button'
import Link from '@/components/navigation-link'
import {AppShell} from '@/components/app-shell'
import {requireProvider} from '@/lib/auth'
import {ActionForm} from '@/components/action-form'
import {saveWatchedJob} from '../../discovery-actions'
import {watchedJobs,allRows,primaryPhotoJobs,type DiscoveryJob} from '@/lib/discovery-data'
import {jobBoardStatusLabel} from '@/lib/work'
export default async function SavedJobsPage(){
 const {supabase,user,profile}=await requireProvider('/jobs/saved')
 let saved:{job_id:string}[]=[],error=false
 const jobs:DiscoveryJob[]=[]
 try{saved=await watchedJobs(supabase,user.id);for(let i=0;i<saved.length;i+=200){const ids=saved.slice(i,i+200).map(r=>r.job_id);jobs.push(...await allRows<DiscoveryJob>(()=>supabase.from('jobs_public').select('id,title,status,category,location_name,location_area,description,created_at,price_type,price,requester_id,latitude,longitude,photos').in('id',ids).order('id')))}}catch{error=true}
 const byId=new Map(jobs.map(j=>[j.id,j]))
 const photoJobs=await primaryPhotoJobs(supabase,jobs.map(j=>j.id))
 return <AppShell providerName={profile?.full_name || 'Member'}><EnsureMode mode="work"/><section className="page work-page mode-owned" style={modeCssVars('work')}><nav className="activity-segments" aria-label="Jobs views"><Link href="/jobs">Find work</Link><Link href="/jobs/saved" aria-current="page">Saved</Link><Link href="/account/interests">Alerts</Link></nav><h1>Saved jobs</h1><p className="muted">The same saved jobs are available in the app. Closed jobs stay here until you remove them.</p>{error?<div className="card" role="alert"><h2>Couldn&apos;t load saved jobs</h2><p>Check your connection and try again.</p><Link href="/jobs/saved" className="card-link">Retry</Link></div>:!saved.length?<div className="home-empty"><h2>No saved jobs yet</h2><p>Save jobs from the Jobs board or a job detail screen to return to them later.</p><Link href="/jobs" className="lform-save">Find jobs</Link></div>:<div className="work-grid">{saved.map(item=>{const j=byId.get(item.job_id);return j?<div className="job-card" key={item.job_id}><ListingCard href={'/jobs/'+j.id} ariaLabel={'View job: '+j.title} data={{title:j.title,description:j.description,jobId:photoJobs.has(j.id)?j.id:undefined,photoUrl:j.photos?.[0],category:j.category,priceLabel:j.price_type==='fixed'?nzMoney(j.price):j.status==='open'?'Open to offers':null,kindLabel:j.category}} footer={<p className="work-card-location">{jobBoardStatusLabel(j.status)} · {j.location_area || j.location_name || 'No area given'}</p>}/><SaveJobButton jobId={item.job_id} saved/></div>:<article key={item.job_id} className="card work-detail"><h2>Job unavailable</h2><p>This saved job was removed or is no longer visible to your account.</p><ActionForm action={saveWatchedJob} label="Remove saved job"><input name="job_id" type="hidden" value={item.job_id}/><input name="intent" type="hidden" value="remove"/></ActionForm></article>})}</div>}</section></AppShell>
}
