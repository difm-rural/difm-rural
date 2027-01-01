import Link from '@/components/navigation-link'
import { notFound } from 'next/navigation'
import { requireProvider } from '@/lib/auth'
import { AppShell } from '@/components/app-shell'
import { JOB_EDITOR_COLUMNS, type JobSeed } from '@/lib/job-input'
import { JobForm } from '../../new/job-form'
import { SideKicker } from '@/components/side-kicker'
export default async function EditJobPage({params}:{params:Promise<{id:string}>}){
 const {supabase,user,profile}=await requireProvider(),{id}=await params
 const {data:job,error}=await supabase.from('jobs').select(JOB_EDITOR_COLUMNS).eq('id',id).eq('requester_id',user.id).maybeSingle()
 if(error)throw new Error('Could not load your job. Refresh to try again.');if(!job)notFound()
 const {data:exact}=await supabase.from('job_private_locations').select('location_name,latitude,longitude,location_note,area_polygon').eq('job_id',id).maybeSingle()
 if(exact)Object.assign(job,exact)
 const {count,error:offerError}=await supabase.from('bids').select('id',{count:'exact',head:true}).eq('job_id',id)
 const privatePhotos=await supabase.rpc('list_job_private_photos',{p_job:id})
 return <AppShell refreshOnAlerts={false} providerName={profile?.full_name || 'Member'}><section className="page work-page"><Link href={'/jobs/'+id} className="card-link">Back to job</Link><header className="work-head job-head"><SideKicker side="job" label="Jobs · wanted"/><h1>Edit job</h1></header>{job.status!=='open'?<p>This job is no longer open and cannot be edited.</p>:offerError||privatePhotos.error?<p role="alert">Could not check this job. Refresh before editing.</p>:<JobForm userId={user.id} seed={job as JobSeed} mode="edit" offerCount={count || 0} privatePhotos={privatePhotos.data ?? []}/>}</section></AppShell>
}
