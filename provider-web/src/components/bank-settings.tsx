'use client'
import {useState} from 'react'
import {createClient} from '@/lib/supabase/client'
import {bankDetails,bankHint} from '@shared/workPayment'

export function BankSettings(){
 const [name,setName]=useState(''),[number,setNumber]=useState('')
 const [busy,setBusy]=useState(false),[status,setStatus]=useState(''),[ready,setReady]=useState(false)
 async function run(action:'load'|'save'|'remove'){
  const details=bankDetails(name,number)
  if(action==='save'&&!details){setStatus('Enter an account name and a 15 or 16 digit NZ account number.');return}
  setBusy(true);setStatus('')
  try{
   const client=createClient()
   const {data:{user}}=await client.auth.getUser()
   if(!user)throw Error()
   const table=client.from('member_bank_details')
   const {data,error}=action==='load'?await table.select('account_name,account_number').eq('member_id',user.id).maybeSingle()
     :action==='remove'?await table.delete().eq('member_id',user.id)
     :await table.upsert({...details,member_id:user.id}).select('account_name,account_number').single()
   if(error)throw error
   setName(data?.account_name||'');setNumber(data?.account_number||'');setReady(true)
   setStatus(action==='load'?'':action==='save'?'Payment details saved.':'Payment details removed.')
  }catch{setStatus('Could not update payment details. Check your connection and try again.')}
  finally{setBusy(false)}
 }
 return <details className="card work-detail" onToggle={e=>{if(e.currentTarget.open)void run('load');else{setReady(false);setNumber('');setName('')}}}>
  <summary>Payment details · Bank transfer</summary>
  <p>{bankHint}</p>
  {ready&&<fieldset className="work-fieldset" disabled={busy}>
   <label className="lform-field">Account name<input autoComplete="off" maxLength={120} value={name} onChange={e=>setName(e.target.value)}/></label>
   <label className="lform-field">Account number<input autoComplete="off" placeholder="00-0000-0000000-00" maxLength={24} value={number} onChange={e=>setNumber(e.target.value)}/></label>
   <button className="lform-save" onClick={()=>run('save')}>Save payment details</button>
   <button className="lform-cancel" onClick={()=>{if(confirm('Remove your saved bank details?'))void run('remove')}}>Remove saved details</button>
  </fieldset>}
  <p role="status">{busy?'Please wait…':status}</p>
 </details>
}
