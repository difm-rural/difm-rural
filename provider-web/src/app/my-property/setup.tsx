import {useEffect,useRef} from 'react'
import {Check,Plus} from 'lucide-react'
import {addEquipment,aiQuestion,setupView,type Setup} from '@shared/propertySetup'
import type {Model} from '@shared/maintenance'

export function SetupDialog({m,d}:{m:Model;d:Setup}){
 const ref=useRef<HTMLDialogElement>(null)
 const {assets,rows,context,busy,error}=m.snapshot()
 const v=setupView(d,context!,assets,rows)
 useEffect(()=>{const el=ref.current;el?.showModal();return ()=>el?.close()},[])
 useEffect(()=>{ref.current?.scrollTo(0,0);ref.current?.querySelector('h2')?.focus()},[d.step])
 const options=(choices:{label:string;active:boolean;next:Setup;existing?:boolean}[])=>
  <div className="mt-line">{choices.map(o=><button key={o.label} aria-pressed={o.active}
   onClick={()=>m.changeSetup(o.next)}>{o.active&&<Check size={16}/>}{o.label}{o.existing&&<small>Saved</small>}</button>)}</div>
 const exit=()=>m.advanceSetup('exit')
 return <dialog ref={ref} aria-labelledby="setup-title" onCancel={e=>{e.preventDefault();void exit()}}>
  <div className="mt-line mt-pad"><strong className="mt-grow">{v.progress}</strong>
   <button disabled={busy} onClick={exit}>Save and exit</button></div>
  <fieldset className="mt-stack mt-pad" disabled={busy}>
   <h2 id="setup-title" tabIndex={-1}>{v.title}</h2>
   <p>{v.hint}</p>
   {d.step===0&&options(v.areas)}
   {d.step===1&&<>
    {!!assets.length&&<div><strong>Already saved</strong>
     {assets.map(a=><p key={a.key}>{a.label} <small>{a.subtitle}</small></p>)}</div>}
    {!!v.examples.length&&<div className="mt-line">{v.examples.map(name=>
     <button key={name} onClick={()=>m.changeSetup(addEquipment(d,assets,name))}><Plus size={16}/>{name}</button>)}</div>}
    <form className="mt-line" onSubmit={e=>{e.preventDefault();m.changeSetup(addEquipment(d,assets,d.input))}}>
     <label className="mt-grow">Equipment name<input maxLength={120} placeholder="e.g. Blue tractor" value={d.input}
      onChange={e=>m.changeSetup({...d,input:e.target.value})}/></label>
     <button type="submit" disabled={!d.input.trim()}>Add</button>
    </form>
    {d.equipment.map(name=><div className="mt-line" key={name}><span className="mt-grow">{name} · New</span>
     <button onClick={()=>m.changeSetup({...d,equipment:d.equipment.filter(n=>n!==name)})}>Remove</button></div>)}
    {(!!d.equipment.length||!!d.input.trim())&&<><strong>Show machinery on the diagram?</strong>{options(v.machinery)}</>}
   </>}
   {d.step===2&&<>{options(v.toolOptions)}
    {!!v.updates.length&&<><strong>{aiQuestion}</strong>{options(v.updates)}</>}
    <small>Leave blank to skip. You can change your answers by rechecking My Property.</small></>}
   {d.step===3&&v.summary.map(([label,value])=><div key={label}><strong>{label}</strong><p>{value}</p></div>)}
   {error&&<><p role="alert">{error}</p><button onClick={m.leaveSetup}>Close without saving this step</button></>}
   <div className="mt-line">
    {d.step>0&&<button onClick={()=>m.advanceSetup('back')}>Back</button>}
    <button className="mt-primary mt-grow" onClick={()=>m.advanceSetup('next')}>{busy?'Saving…':v.next}</button>
   </div>
  </fieldset>
 </dialog>
}
