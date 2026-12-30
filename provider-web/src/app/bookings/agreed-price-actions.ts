'use server'
import {revalidatePath} from 'next/cache'
import {requireProvider} from '@/lib/auth'
import {validId} from '@/lib/job-input'
import type {ActionState} from '@/components/action-form'
import {AGREED_PRICE_NOTE_MAX, parseAgreedAmount} from '@shared/agreedPrice'

export async function setBookingAgreedPrice(_:ActionState,data:FormData):Promise<ActionState>{
 const {supabase}=await requireProvider()
 const id=String(data.get('subject')||''),bid=String(data.get('bid')||'')
 const action=String(data.get('decision')||'propose'),change=String(data.get('change')||'')
 const amount=parseAgreedAmount(data.get('amount'))
 const note=String(data.get('note')||'').trim().slice(0,AGREED_PRICE_NOTE_MAX),materials=data.get('materials')
 if(!validId(id)||(bid&&!validId(bid))||!['propose','accept','decline','withdraw'].includes(action))return {error:'Refresh and try again.'}
 if(action==='propose'&&amount===null)return {error:'Enter the proposed price in dollars, e.g. 450.'}
 const {error}=await supabase.rpc('work_price_action',{
  p_bid:bid||null,p_booking:bid?null:id,p_action:action,p_change:change||null,
  p_amount:amount,p_expected:data.get('expected')||null,p_note:note||null,
  p_materials:materials==='included'?true:materials==='extra'?false:null})
 if(error)return {error:'Could not update the price. Check for a payment, an issued invoice or a newer proposal and refresh.'}
 revalidatePath((bid?'/jobs/':'/bookings/')+id);revalidatePath('/activity');revalidatePath('/')
 return {error:'',success:action==='propose'?'Price sent for approval.':'Price proposal updated.'}
}
