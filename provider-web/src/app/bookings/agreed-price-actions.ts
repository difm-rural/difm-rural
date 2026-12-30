'use server'
import {revalidatePath} from 'next/cache'
import {requireProvider} from '@/lib/auth'
import {validId} from '@/lib/job-input'
import type {ActionState} from '@/components/action-form'

export async function setBookingAgreedPrice(_:ActionState,data:FormData):Promise<ActionState>{
 const {supabase}=await requireProvider()
 const id=String(data.get('subject')||''),bid=String(data.get('bid')||'')
 const action=String(data.get('decision')||''),change=String(data.get('change')||'')
 if(!validId(id)||(bid&&!validId(bid))||!validId(change)||!['accept','decline','withdraw'].includes(action))return {error:'Refresh and try again.'}
 const {error}=await supabase.rpc('work_price_action',{
  p_bid:bid||null,p_booking:bid?null:id,p_action:action,p_change:change})
 if(error)return {error:'Could not update the price. Check for a payment, an issued invoice or a newer proposal and refresh.'}
 revalidatePath((bid?'/jobs/':'/bookings/')+id);revalidatePath('/activity');revalidatePath('/')
 return {error:'',success:'Price confirmation updated.'}
}
