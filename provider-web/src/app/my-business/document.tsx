import {useState,type ReactNode} from 'react'
import type {BusinessModel,Field} from '@shared/business'
import {documentEditor} from '@shared/businessDocumentEditor'
import {businessPdf,filename} from '@shared/businessPdf'
import type {Copy} from '@shared/businessDocuments'

async function logo(file:File){
 const image=await createImageBitmap(file)
 const canvas=document.createElement('canvas')
 const scale=Math.min(1,200/Math.max(image.width,image.height))
 canvas.width=Math.max(1,Math.round(image.width*scale))
 canvas.height=Math.max(1,Math.round(image.height*scale))
 const ctx=canvas.getContext('2d')!
 ctx.fillStyle='white'
 ctx.fillRect(0,0,canvas.width,canvas.height)
 ctx.drawImage(image,0,0,canvas.width,canvas.height)
 image.close()
 return canvas.toDataURL('image/jpeg',0.75)
}
export function DocumentForm({m,renderField}:{m:BusinessModel;renderField:(f:Field)=>ReactNode}){
 const [revise,setRevise]=useState(false)
 const [message,setMessage]=useState('')
 const [loading,setLoading]=useState(false)
 const {form:f,busy,dirty,error}=m.snapshot()
 const {controls,locked}=documentEditor(m,revise)
 async function exportCopy(copy:Copy,share:boolean){
  setMessage('')
  try{
   const file=new File([businessPdf(copy)],filename(copy),{type:'application/pdf'})
   if(share&&navigator.canShare?.({files:[file]})){
    await navigator.share({files:[file],title:copy.ref})
   }else{
    const link=document.createElement('a')
    link.href=URL.createObjectURL(file)
    link.download=file.name
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),60000)
    if(share)setMessage('Attach the downloaded PDF to your email or message.')
   }
  }catch(e){if((e as Error).name!=='AbortError')setMessage('Unable to export this PDF. Check your browser settings.')}
 }
 return <section className="biz-editor card">
  <h2>{f?.invoice?'Invoice':'Quote'}</h2>
  <fieldset disabled={busy||loading}>
   {!locked&&f&&m.documentFields(f).map(renderField)}
   {controls.map((c,i)=>{
    if(c.type==='field')return renderField(c.field)
    if(c.type==='title')return <h3 key={i}>{c.text}</h3>
    if(c.type==='note')return <p className="muted" key={i}>{c.text}</p>
    if(c.type==='preview')return <div className="biz-preview" key={i}><pre>{c.text}</pre></div>
    if(c.type==='options')return <div className="biz-line" key={i}>{c.items.map(a=><button key={a.label} type="button" className={a.primary?'biz-main':''} aria-pressed={a.selected} onClick={a.run}>{a.label}</button>)}</div>
    if(c.type==='input')return <div key={i}><label htmlFor={'doc-'+i}>{c.label}</label>
     {c.format==='notes'?<textarea id={'doc-'+i} value={c.value} maxLength={c.size} onChange={e=>c.change(e.target.value)}/>:
      <input id={'doc-'+i} type={c.format==='date'?'date':'text'} inputMode={c.format==='money'?'decimal':undefined} value={c.value} maxLength={c.size} onChange={e=>c.change(e.target.value)}/>}</div>
    if(c.type==='copy')return <div className="biz-line" key={i}><strong>{c.label}</strong>
     <button type="button" onClick={()=>exportCopy(c.copy,false)}>Download PDF</button>
     <button type="button" onClick={()=>exportCopy(c.copy,true)}>Share PDF</button>
     <button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(c.copy.text);setMessage('Copied saved version.')}catch{setMessage('Clipboard unavailable.')}}}>Copy text</button></div>
    if(c.type==='logo')return <div key={i}><label htmlFor="doc-logo">Logo (optional)</label>
     {c.value?<div className="biz-line"><span role="img" aria-label="Business logo" style={{width:110,height:60,background:'center / contain no-repeat url("'+c.value+'")'}}/><button onClick={()=>c.change('')}>Remove logo</button></div>:
     <input id="doc-logo" type="file" accept="image/png,image/jpeg" onChange={async e=>{
      const file=e.target.files?.[0]
      if(!file)return
      setLoading(true)
      try{c.change(await logo(file))}catch{setMessage('Choose a PNG or JPEG image.')}finally{setLoading(false)}
     }}/>}</div>
   })}
   {error&&<p role="alert">{error}</p>}
   {message&&<p role="status">{message}</p>}
   <div className="biz-line">
    {locked&&<button type="button" onClick={()=>setRevise(true)}>Revise {f?.doc?.kind}</button>}
    <button type="button" onClick={()=>{if(!dirty||window.confirm('Discard unsaved changes?'))m.cancel()}}>{locked?'Close':'Cancel'}</button>
   </div>
  </fieldset>
 </section>
}
