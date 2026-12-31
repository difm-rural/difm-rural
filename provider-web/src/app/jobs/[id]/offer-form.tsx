'use client'
import {useSubmitGuard,type ActionState} from '@/components/action-form'
import {useOfferDraft} from '@shared/useOfferDraft'
import {createClient} from '@/lib/supabase/client'
import {LoaderCircle} from 'lucide-react'
import {useState,useEffect,useRef,useActionState} from 'react'
import {useRouter} from 'next/navigation'
import Link from '@/components/navigation-link'
import {OFFER_PRICING_TYPES,OFFER_MATERIALS_OPTIONS,pricingGuidance,fixedJobAmount,setOfferAmount,addOfferLine,OFFER_PERIODS,OFFER_CHAT_HINT,formatOfferAvailability,initialOfferLines,updateOfferPricingDescription,editOfferPriceDescription,formatOfferAmount,isSeparateQuote,QUOTE_SENT_VIA_OPTIONS,SEPARATE_QUOTE_HELP,SEPARATE_QUOTE_MESSAGE_PLACEHOLDER} from '@shared/offers'
import {nzToday,type JobSchedule} from '@shared/postingDates'
import {offerDefaultDay,requestedLabel} from '@shared/requestedDate'
import {sendOffer,changeOffer} from '../../work-actions'
import {DateInput} from '@/components/date-input'
import {PendingNote} from '@/components/pending-note'
type Offer={id:string;amount:number|null;message:string|null;line_items:{label:string;amount:number}[]|null;pricing_type:string|null;quote_sent_via?:string|null;materials:string|null;available_from:string|null;available_time?:string|null;available_period?:string|null;estimated_duration:string|null}
export function OfferForm({ownerId,jobId,offer,priceType,price,providerMaterials,schedule}:{ownerId?:string;jobId:string;priceType?:string|null;price?:number|string|null;offer?:Offer;providerMaterials:boolean;schedule:JobSchedule}){
 const router=useRouter()
 // A new offer starts "Available from" on the requested (first) date when it is today or later.
 // NZ's date, not the machine's: this first renders on the server (UTC), and
 // before 1pm NZ the UTC date is still yesterday, which let the picker allow it.
 const [today]=useState(()=>nzToday())
 const availableDefault=offer?(offer.available_from || ''):(offerDefaultDay(schedule,today) || '')

 const amountInput=useRef<HTMLInputElement>(null)
 const suggested=offer?'':fixedJobAmount(priceType,price)
 const [items,setItems]=useState(()=>initialOfferLines(offer,suggested)),[pricing,setPricing]=useState(offer?.pricing_type || 'fixed')
 const [message,setMessage]=useState(offer?.message || '')
 const [materials,setMaterials]=useState(offer?.materials || 'included')
 // "Quote provided separately": optional total + how it was sent.
 const [quoteTotal,setQuoteTotal]=useState(()=>isSeparateQuote(offer?.pricing_type)&&offer?.amount!=null?String(offer.amount):'')
 const [quoteVia,setQuoteVia]=useState(offer?.quote_sent_via || '')
 const separate=isSeparateQuote(pricing)
 const [available,setAvailable]=useState(availableDefault)
 const [availableTime,setAvailableTime]=useState(()=>offer?.available_time?.slice(0,5) || '')
 const [period,setPeriod]=useState(offer?.available_period || '')
 const [duration,setDuration]=useState(offer?.estimated_duration || '')
 const draft=useOfferDraft({useState,useRef,useEffect},offer?undefined:ownerId,jobId,createClient,()=>crypto.randomUUID(),
  {items,pricing,materials,message,quoteTotal,quoteVia,available,period,duration},value=>{
   setItems(value.items);setPricing(value.pricing);setMaterials(value.materials);setMessage(value.message)
   setQuoteTotal(value.quoteTotal);setQuoteVia(value.quoteVia);setAvailable(value.available)
   setPeriod(value.period);setDuration(value.duration)
  })
 useEffect(()=>{
  if(!draft.ready)return
  const flush=()=>draft.flush()
  const warn=(e:BeforeUnloadEvent)=>{
   if(!draft.active||draft.busy||draft.status.startsWith('Private draft'))return
   e.preventDefault();e.returnValue=true
  }
  window.addEventListener('online',flush)
  window.addEventListener('beforeunload',warn)
  document.addEventListener('visibilitychange',flush)
  return ()=>{
   window.removeEventListener('online',flush)
   window.removeEventListener('beforeunload',warn)
   document.removeEventListener('visibilitychange',flush)
  }
 },[draft])
 const [leaving,setLeaving]=useState(false)
 async function exit(){
  setLeaving(true)
  if(await draft.write('save'))router.push('/jobs')
  else setLeaving(false)
 }
 const [state,submit,pending]=useActionState(async(previous:ActionState,data:FormData)=>{
  if(offer)return changeOffer(previous,data)
  const id=await draft.write('post')
  if(typeof id!=='string'||!ownerId)return {error:'Offer not sent. Check the draft status and try again.'}
  data.set('draft_send_id',id);data.set('draft_owner',ownerId)
  try{return await sendOffer(previous,data)}finally{draft.reopen()}
 },{error:''})
 const blocked=pending||leaving||draft.busy||(!offer&&!draft.ready)
 function changePricing(value:string){
  setPricing(value)
  setItems(current=>updateOfferPricingDescription(current,value,suggested))
 }
 // A typed date can get past the picker's minimum; say so before sending (an
 // unchanged saved date is allowed, as on the server).
 const pastDate=!!available&&available<today&&available!==(offer?.available_from||'')
 const guardSubmit=useSubmitGuard(state,blocked||pastDate)
 const total=items.reduce((sum,i)=>sum+(Number(i.amount)||0),0)
 // On success the server has revalidated the job page; a refresh re-renders it
 // with the saved "Your offer" card in place of this form. Focus the status
 // line first so screen readers announce the confirmation.
 const statusRef=useRef<HTMLParagraphElement>(null)
 useEffect(()=>{if(state.success){statusRef.current?.focus();router.refresh()}},[state.success,router])
 if(state.success)return <div className="lform"><p className="status-banner job-success" role="status" tabIndex={-1} ref={statusRef}>{state.success}</p><Link href="/activity" className="card-link">Track in Activity →</Link></div>
 return <form action={submit} className="lform" aria-busy={pending} onSubmit={guardSubmit}>
  {!offer&&<div role="status" className="muted">
   {draft.failure||(!draft.ready?'Checking for a private draft…':draft.status||'Autosaved privately. The requester only sees your offer when you send it.')}
   {draft.status?.startsWith('Draft not saved')&&<button type="button" className="card-link" disabled={blocked} onClick={()=>void draft.write('save')}>Retry saving</button>}
   {draft.failure&&<button type="button" className="card-link" onClick={draft.retry}>Retry</button>}
  </div>}
  <fieldset disabled={blocked} className="work-fieldset">
  <input name="job_id" type="hidden" value={jobId}/>{offer&&<><input name="offer_id" type="hidden" value={offer.id}/><input name="intent" type="hidden" value="edit"/></>}
  {offer&&<p className="muted">Your offer is private to you and the requester.</p>}<label className="lform-field">Pricing basis<select name="pricing_type" value={pricing} onChange={e=>changePricing(e.target.value)}>{OFFER_PRICING_TYPES.map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
  {separate?<>
   <p className="muted">{SEPARATE_QUOTE_HELP}</p>
   <label className="lform-field">Quote total (optional)<input name="quote_total" type="number" min="0.01" max="10000000" step="0.01" value={quoteTotal} onChange={e=>setQuoteTotal(e.target.value)} placeholder="$0"/></label>
   <fieldset className="upfront-methods"><legend>How was it sent?</legend>{QUOTE_SENT_VIA_OPTIONS.map(o=><label key={o.id} className={quoteVia===o.id?'selected':undefined}><input type="radio" name="quote_sent_via" value={o.id} required checked={quoteVia===o.id} onChange={()=>setQuoteVia(o.id)}/>{o.label}</label>)}</fieldset>
  </>:<>
  <p className="muted">{pricingGuidance(pricing)}</p>
  {suggested && pricing==='fixed' && <div className="lform-repeat">
    <strong>Requester’s fixed price · {formatOfferAmount(suggested,'fixed')}</strong>
    {items.length===1 && (Number(items[0].amount)===Number(suggested)
      ? <><p className="muted">Your offer matches.</p>
        <button type="button" className="lform-add" onClick={()=>{setItems([setOfferAmount(items[0],'')]);amountInput.current?.focus()}}>Other amount</button></>
      : <button type="button" className="lform-add" onClick={()=>setItems([{...items[0],amount:suggested,automaticAmount:true}])}>Use {formatOfferAmount(suggested,'fixed')}</button>)}
  </div>}
  {items.map((item,i)=><div className="lform-repeat" key={i}><div className="lform-repeat-grid"><label className="lform-field">Price line {i+1}<input name="item_label" maxLength={120} placeholder="e.g. Labour" value={item.label} required onChange={e=>setItems(items.map((v,n)=>n===i?editOfferPriceDescription(v,e.target.value):v))}/></label><label className="lform-field">Amount ($)<input ref={i===0?amountInput:undefined} name="item_amount" type="number" min="0" max="10000000" step="0.01" required value={item.amount} onChange={e=>setItems(items.map((v,n)=>n===i?setOfferAmount(v,e.target.value):v))}/></label></div>{items.length>1&&<button type="button" className="lform-repeat-remove" onClick={()=>setItems(items.filter((_,n)=>n!==i))}>Remove line {i+1}</button>}</div>)}
  {items.length<12&&<button type="button" className="lform-add" onClick={()=>setItems(addOfferLine(items))}>Add price line</button>}
  <strong>Offer: {formatOfferAmount(total,pricing)}</strong>
  </>}
  {providerMaterials&&!separate&&<label className="lform-field">Materials pricing<select name="materials" value={materials} onChange={e=>setMaterials(e.target.value)}>{OFFER_MATERIALS_OPTIONS.map(m=><option value={m.id} key={m.id}>{m.label}</option>)}</select></label>}
  <label className="lform-field">Message (optional)<textarea name="message" maxLength={5000} rows={4} value={message} onChange={e=>setMessage(e.target.value)} placeholder={separate?SEPARATE_QUOTE_MESSAGE_PLACEHOLDER:"Explain how you can help and what your price includes."}/></label>
  <p className="muted requested-date">Requested: <strong>{requestedLabel(schedule,today)}</strong></p>
  <div className="lform-repeat-grid">
   <label className="lform-field">{availableDefault&&!offer?'Available from (start of job window)':'Available from (optional)'}
    <DateInput name="available_from" min={today} value={available} onChange={e=>{setAvailable(e.target.value);if(!e.target.value)setAvailableTime('')}}/>
    {pastDate&&<span className="form-error" role="alert">Available from can&apos;t be in the past. Choose today or later.</span>}
   </label>
   <fieldset className="upfront-methods">
    <legend>Time of day (optional)</legend>
    {OFFER_PERIODS.map(option=><label key={option} className={period===option?'selected':undefined}>
     <input type="radio" name="available_period" value={option} checked={period===option}
       onChange={()=>{setPeriod(option);setAvailableTime('')}}/>{option}
    </label>)}
    {availableTime&&<><input type="hidden" name="available_time" value={availableTime}/>
     <span>Previously proposed: {formatOfferAvailability(available,availableTime)}</span></>}
    {(period||availableTime)&&<button type="button" className="card-link" onClick={()=>{setPeriod('');setAvailableTime('')}}>Clear time</button>}
   </fieldset>
  </div>
  <p className="muted">{OFFER_CHAT_HINT}</p>
  <label className="lform-field">Estimated duration (optional)<input name="estimated_duration" maxLength={150} value={duration} onChange={e=>setDuration(e.target.value)} placeholder="e.g. Half a day"/></label>
 </fieldset>
 {state.error&&<p className="form-error" role="alert">{state.error}</p>}
 {!offer&&draft.active&&<button className="lform-cancel" type="button" disabled={blocked} onClick={exit}>Save &amp; exit</button>}
 <button className="lform-save" disabled={blocked||pastDate}>{pending?<><LoaderCircle className="spin" size={15} aria-hidden="true"/>{offer?'Saving changes…':'Sending offer…'}</>:(offer?'Save offer changes':'Send offer')}</button>{pending&&<PendingNote pending/>}
 <PendingNote pending={pending}/>
 </form>
}
