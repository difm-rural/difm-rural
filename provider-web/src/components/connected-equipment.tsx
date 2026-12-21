'use client'
import {useState,useSyncExternalStore} from 'react'
import {equipmentControls,equipmentModel,type EquipmentTarget} from '@shared/connectedEquipment'
import {createClient} from '@/lib/supabase/client'
import styles from './connected-equipment.module.css'

type Props=EquipmentTarget & {owner:string;label:string;reload:()=>Promise<unknown>;disabled?:boolean}
export function ConnectedEquipment(props:Props){
 const [open,toggle]=useState(false)
 const [m]=useState(()=>equipmentModel(createClient(),props.owner,{machine:props.machine,asset:props.asset},()=>crypto.randomUUID(),props.reload))
 const s=useSyncExternalStore(m.subscribe,m.snapshot,m.snapshot)
 return <>
  <button type="button" disabled={s.busy||(!open&&props.disabled)} aria-expanded={open} onClick={()=>{
   if(open&&s.draft&&!window.confirm('Discard this unsaved equipment entry?'))return
   toggle(!open)
   if(!open)void m.load()
  }}>{open?'Close equipment':props.label}</button>
  {open&&<section className={styles.panel} aria-label={props.label}>
   {s.busy&&<p role="status">Updating equipment…</p>}
   {s.error&&<p role="alert">{s.error}</p>}
   {s.notice&&<strong role="status">{s.notice}</strong>}
   {props.disabled&&<p>Sync the diary before changing connected equipment.</p>}
   {!s.busy&&s.data&&equipmentControls(m).map((c,i)=>{
    if(c.type==='field')return <label key={c.key}>{c.label}
     <input type={c.key==='day'?'date':'text'} inputMode={c.key==='day'?undefined:'decimal'} maxLength={12} value={c.value} onChange={e=>m.change(c.key,e.target.value)}/></label>
    if(c.type==='actions')return <div key={i}>{c.buttons.map((b,j)=><button key={j} type="button" aria-pressed={b.selected} disabled={props.disabled}
     className={b.primary?styles.primary:undefined} onClick={b.run}>{b.text}</button>)}</div>
    return c.type==='heading'?<strong key={i}>{c.text}</strong>:<p key={i}>{c.text}</p>
   })}
  </section>}
 </>
}
