'use server'
import {revalidatePath} from 'next/cache'
import {requireProvider} from '@/lib/auth'
import {validId} from '@/lib/job-input'
import type {ActionState} from '@/components/action-form'
import {pauseLabels} from '@shared/pausedJob'

export async function decidePause(_:ActionState,form:FormData):Promise<ActionState>{
 const {supabase}=await requireProvider()
 const [job,revision,action,bid]=['job','revision','decision','bid'].map(key=>String(form.get(key)||''))
 if(!validId(job)||!validId(revision)||!Object.hasOwn(pauseLabels,action)||(bid&&!validId(bid)))return {error:'Refresh and try again.'}
 const {error}=await supabase.rpc('paused_job',{p_job:job,p_revision:revision,p_action:action,p_bid:bid||null})
 if(error)return {error:'Could not save. Refresh to check the current job and offers.'}
 for(const path of ['/jobs/'+job,'/activity','/jobs','/'])revalidatePath(path)
 return {error:'',success:'Saved.'}
}
