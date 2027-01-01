import {propertyJobOrigin} from '@shared/propertyNetworkJobs'
import Link from '@/components/navigation-link'
import { notFound } from 'next/navigation'
import { requireProvider } from '@/lib/auth'
import { AppShell } from '@/components/app-shell'
import { JOB_EDITOR_COLUMNS, repeatSeed, jobOwnerActions, validId, type JobSeed } from '@/lib/job-input'
import { JobForm, type LastJobLocation } from './job-form'
import { SideKicker } from '@/components/side-kicker'
import { CATEGORIES } from '@shared/categories'
export default async function NewJobPage({searchParams}:{searchParams:Promise<{draft?:string;repeat?:string;invite?:string;category?:string;title?:string;property_owner?:string;property_area?:string}>}){
 const {draft,repeat,invite,category,title,property_owner,property_area}=await searchParams
 const query=new URLSearchParams();if(repeat)query.set('repeat',repeat);if(invite)query.set('invite',invite);if(draft)query.set('draft',draft)
 const initialCategory=category&&CATEGORIES.includes(category)?category:undefined
 if(initialCategory)query.set('category',initialCategory)
 const initialTitle=title?.slice(0,120)
 if(initialTitle)query.set('title',initialTitle)
 if(property_owner)query.set('property_owner',property_owner)
 if(property_area)query.set('property_area',property_area)
 const {supabase,user,profile}=await requireProvider('/jobs/new'+(query.size?'?'+query:''))
 let recovery
 if(draft){
  if(!validId(draft)||invite||repeat||property_owner||property_area)notFound()
  const {data,error}=await supabase.from('private_job_drafts').select('id,revision,step,body,photos').eq('owner_id',user.id).eq('id',draft).maybeSingle()
  if(error)throw Error('Could not load this draft. Try again.')
  if(!data)return <section className="card">Draft already posted or discarded. <Link href="/jobs">Back to Jobs</Link></section>
  recovery=data
 }
 let propertyOrigin=null
 try{propertyOrigin=propertyJobOrigin(property_owner||property_area?{ownerId:property_owner,area:property_area}:null,user.id)}catch{notFound()}
 let inviteProvider:{id:string;name:string}|undefined
 if(invite){if(!validId(invite)||invite===user.id)notFound();const {data:person,error:personError}=await supabase.from('profiles_public').select('id,full_name').eq('id',invite).maybeSingle();if(personError)throw new Error('Could not load this provider.');if(!person)notFound();inviteProvider={id:person.id,name:person.full_name || 'Provider'}}
 let seed:JobSeed|undefined
 if(repeat){if(!validId(repeat))notFound();const {data,error}=await supabase.from('jobs').select(JOB_EDITOR_COLUMNS).eq('id',repeat).eq('requester_id',user.id).single();if(error)throw new Error('Could not load the original job.');if(!data||!jobOwnerActions(data.status,0).repeat)notFound();const {data:exact}=await supabase.from('job_private_locations').select('location_name,latitude,longitude,location_note,area_polygon').eq('job_id',repeat).maybeSingle();if(exact)Object.assign(data,exact);seed=repeatSeed(data as JobSeed)}
 if(seed?.status==='paused'){
  if(inviteProvider)notFound()
  const {data,error}=await supabase.rpc('paused_job',{p_job:seed.id})
  if(error||!data?.owner)throw new Error('This job has changed. Refresh to review it.')
  seed.relistRevision=data.revision
 }
 // Tester feedback: the usual address had to be typed every time. Start a new
 // job at the last job's location (the requester can change or clear it).
 let lastLocation:LastJobLocation|undefined
 if(!seed&&!propertyOrigin){const {data:last}=await supabase.from('jobs').select('id,location_area,hide_exact_location').eq('requester_id',user.id).order('created_at',{ascending:false}).limit(1).maybeSingle();if(last){const {data:exact}=await supabase.from('job_private_locations').select('location_name,location_note,latitude,longitude').eq('job_id',last.id).maybeSingle();if(exact?.location_name)lastLocation={...last,...exact} as LastJobLocation}}
 return <AppShell refreshOnAlerts={false} providerName={profile?.full_name || 'Member'}><section className="page work-page"><Link className="card-link" href="/jobs">Back to Jobs</Link><header className="work-head job-head"><SideKicker side="job" label="Jobs · wanted"/><h1>{inviteProvider?'Create an invited job':seed?'Repeat a job':'Post a job'}</h1></header><JobForm key={draft||"new"} recovery={recovery} inviteProvider={inviteProvider} userId={user.id} seed={seed} initialCategory={initialCategory} initialTitle={initialTitle} propertyOrigin={propertyOrigin} lastLocation={lastLocation} mode={seed?'repeat':'new'}/></section></AppShell>
}
