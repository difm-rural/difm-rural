import type {Diary,Draft,DB} from './business'

// One encrypted journal per account. Photo bytes live separately so editing a
// note never rewrites a queue of multi-megabyte images.
export type LocalStore={
 read:(name:string)=>Promise<Uint8Array|null>
 write:(name:string,bytes:Uint8Array)=>Promise<void>
 remove:(name:string)=>Promise<void>
 active:()=>boolean
 online:()=>boolean
}
async function bounded<T>(result:PromiseLike<T>,ms=8000){
 let timer:ReturnType<typeof setTimeout>|undefined
 try{return await Promise.race([result,new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(Error('Connection timed out')),ms)})])}
 finally{clearTimeout(timer)}
}
type Row=Record<string,unknown>
export type Change={table:string;id:string;revision:number;body:Row}
type Photo={id:string;name:string;type:string}
type Resume={form:Draft;parent?:Draft}
type Journal={owner:string;data:Diary|null;changes:Change[];photos:Photo[];draft?:Resume;lastSync?:number}
type Storage={storage:{from:(bucket:string)=>{upload:(path:string,bytes:ArrayBuffer,options:object)=>PromiseLike<{error:null|{statusCode?:string|number;error?:string}}>}}}
const collections:Record<string,'work'|'customers'|'equipment'|'compliance'|'settings'|'sites'>={
 business_sites:'sites',business_work:'work',business_customers:'customers',business_equipment:'equipment',business_compliance:'compliance',business_settings:'settings'
}
const isSame=(a:Change,b:Change)=>a.table===b.table&&(a.table==='business_settings'||a.id===b.id)
function find(data:Diary,c:Change):Row|undefined{
 const list=data[collections[c.table]]
 return (Array.isArray(list)?list.find(row=>row.id===c.id):list||undefined) as Row|undefined
}
function apply(data:Diary,c:Change):Diary{
 const key=collections[c.table]
 const row={...find(data,c),...c.body,id:c.id}
 if(key==='settings')return {...data,settings:row as unknown as Diary['settings']}
 const list=(data[key]||[]) as Row[]
 return {...data,[key]:list.some(v=>v.id===c.id)?list.map(v=>v.id===c.id?row:v):[...list,row]}
}
function equal(k:string,a:unknown,b:unknown){
 if(k==='documents'||k==='machine_use'){
  // PostgreSQL JSONB may return object keys in a different order.
  const ordered=(v:unknown)=>JSON.stringify(v,(_,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(key=>[key,x[key]])):x)
  return ordered(a)===ordered(b)
 }
 if(k==='start_time'&&a&&b)return String(a).slice(0,5)===String(b).slice(0,5)
 if(k==='started_at'&&a&&b)return Date.parse(String(a))===Date.parse(String(b))
 return a===b||(a==null&&b==null)
}
export type Conflict={skipUsage?:boolean;title:string;details:string;replace:boolean}
export type SyncInfo={pending:number;offline:boolean;conflict?:Conflict;storageError?:boolean;lastSync?:number;uploadError?:boolean}
export function syncExplanation(info:SyncInfo){
 if(info.storageError)return 'Check your connection before leaving. Changes may not be saved on this device.'
 if(info.conflict)return 'Resolve the conflict below before relying on the diary on another device.'
 if(info.pending||info.offline)return 'Only saved diary details are available offline. Sync updates your diary. It does not message customers, send invoices or complete linked jobs.'
 return ''
}
export function syncLabel(info:SyncInfo,busy:boolean){
 const n=info.pending
 const count=n?' · '+n+(n===1?' change':' changes')+' waiting to sync':''
 if(info.storageError)return 'Device storage unavailable · Keep this screen open'+count
 if(info.conflict)return 'Review needed'+count
 if(info.uploadError)return 'Photo upload needs attention'+count
 if(info.offline)return 'Offline'+(count||(info.lastSync?' · Last synced '+new Date(info.lastSync).toLocaleString('en-NZ'):''))
 if(busy)return 'Syncing…'+count
 return n?'Saved on device'+count:info.lastSync?'Up to date':'Connecting…'
}

export function offlineDiary(db:DB,owner:string,local:LocalStore){
 let journal:Journal={owner,data:null,changes:[],photos:[]}
 let tail=Promise.resolve(),offline=false,storageError=false,uploadError=false
 let conflict:Conflict|undefined,remote:Diary|undefined
 let restored=false
 const info=():SyncInfo=>({pending:journal.changes.length+journal.photos.length,offline,storageError,conflict,lastSync:journal.lastSync,uploadError})
 function ordered<T>(fn:()=>Promise<T>){
  const next=tail.then(fn)
  tail=next.then(()=>{},()=>{})
  return next
 }
 async function commit(next:Journal){
  try{
   await local.write('diary',new TextEncoder().encode(JSON.stringify(next)))
   storageError=false
   journal=next
  }catch(e){storageError=true;throw e}
 }
 function restore(){
  return ordered(async()=>{
   if(restored)return
   try{
    const raw=await local.read('diary')
    if(raw){
     const saved=JSON.parse(new TextDecoder().decode(raw))
     if(saved.owner!==owner||!local.active())throw Error('Wrong account')
     journal=saved
    }
    offline=!local.online()
    restored=true
   }catch(e){storageError=true;throw e}
  })
 }
 function deleted(table:string,id:string){
  return ordered(async()=>{
   const data=journal.data
   if(!data)return
   const field=collections[table],list=data[field]
   const remaining=Array.isArray(list)?list.filter(row=>row.id!==id):null
   await commit({...journal,draft:undefined,data:{...data,[field]:remaining}})
  })
 }
 function draft(value?:Resume){
  return ordered(()=>commit({...journal,draft:value}))
 }
 function queue(change:Change,parent?:Resume){
  return ordered(async()=>{
   if(!journal.data)throw Error('Diary not loaded')
   await commit({...journal,data:apply(journal.data,change),changes:[...journal.changes,change],draft:parent})
  })
 }
 function addPhoto(photo:Photo,bytes:ArrayBuffer){
  return ordered(async()=>{
   await local.write(photo.name,new Uint8Array(bytes))
   await commit({...journal,photos:[...journal.photos,photo]})
  })
 }
 function removePhoto(name:string){
  return ordered(async()=>{
   if(!journal.photos.some(p=>p.name===name))return false
   await commit({...journal,photos:journal.photos.filter(p=>p.name!==name)})
   await local.remove(name).catch(()=>{})
   uploadError=false
   return true
  })
 }
 // A request can outlive its screen. Check the current SDK session as
 // well as the screen owner before accepting data for the offline snapshot.
 async function checkAccount(){
  if(!local.active())throw Error('Account changed')
  if(db.auth?.getSession){
   const {data}=await bounded(db.auth.getSession())
   if(data.session?.user.id!==owner)throw Error('Account changed')
  }
 }
 async function fetchDiary(){
  if(!local.active()||!local.online())throw Error('Unavailable')
  await checkAccount()
  const {data,error}=await bounded(db.rpc('business_diary',{p_compact:false}))
  if(error||!data||!local.active())throw Error('Unavailable')
  await checkAccount()
  return data
 }
 async function send(c:Change){
  await checkAccount()
  const target=db.from(c.table)
  const settings=c.table==='business_settings'
  let q
  if(!c.revision)q=target.insert({...c.body,owner_id:owner,...(settings?{}:{id:c.id})})
  else{
   q=target.update(c.body).eq('owner_id',owner).eq('revision',c.revision)
   if(!settings)q=q.eq('id',c.id)
  }
  return await bounded(q.select('owner_id').maybeSingle())
 }
 function review(data:Diary,c:Change,reason:string,replace:boolean,skipUsage=false){
  remote=data
  const row=find(data,c)
  const mine=find(journal.data!,c)
  const changes=journal.changes.filter(v=>isSame(v,c))
  const keys=new Set(changes.flatMap(v=>Object.keys(v.body)))
  const diffs=[...keys].filter(k=>k!=='revision'&&!equal(k,mine?.[k],row?.[k]))
  if(diffs.includes('documents')||diffs.includes('machine_use'))replace=false
  const details=diffs.map(k=>k==='machine_use'?'Machine hours and meter · '+JSON.stringify(mine?.[k]):k==='documents'?'Billing history changed. Check the online version before re-entering this change.':k.replaceAll('_',' ')+ ' · Device '+String(mine?.[k]??'—')+' / Online '+String(row?.[k]??'—'))
  if(!row&&c.table==='business_work'&&journal.photos.some(p=>p.id===c.id))details.push('Discarding this entry also removes its pending photos.')
  conflict={skipUsage,title:String(mine?.title||mine?.name||'Diary entry'),details:[reason,...details].join('\n'),replace}
 }
 function resolve(useDevice:boolean|'skipUsage'){
  return ordered(async()=>{
   if(!conflict||!remote||!journal.changes.length)return
   const first=journal.changes[0],server=find(remote,first)
   if(useDevice==='skipUsage'){
    if(!conflict.skipUsage)return
    const body={...first.body}
    delete body.machine_use
    const changes=[{...first,body},...journal.changes.slice(1)]
    await commit({...journal,changes,data:changes.reduce(apply,remote)})
    conflict=undefined
    remote=undefined
    return
   }
   const changes=journal.changes.filter(c=>!isSame(c,first))
   if(useDevice){
    if(!conflict.replace||!server)return
    const revision=Number(server.revision)
    const body=Object.assign({},...journal.changes.filter(c=>isSame(c,first)).map(c=>c.body),{revision:revision+1})
    changes.unshift({...first,revision,body})
   }
   const photos=!server&&first.table==='business_work'&&!useDevice?journal.photos.filter(p=>p.id!==first.id):journal.photos
   const orphaned=journal.photos.filter(p=>!photos.includes(p))
   await commit({...journal,changes,photos,data:changes.reduce(apply,remote)})
   for(const photo of orphaned)await local.remove(photo.name).catch(()=>{})
   conflict=undefined
   remote=undefined
  })
 }
 async function flushPhotos(){
  uploadError=false
  for(const photo of journal.photos){
   if(!local.active())throw Error('Account changed')
   const bytes=await local.read(photo.name)
   if(!bytes){uploadError=true;continue}
   await checkAccount()
   const bucket=(db as unknown as Storage).storage.from('business-work')
   const {error}=await bounded(bucket.upload(owner+'/'+photo.id+'/'+photo.name,bytes.slice().buffer as ArrayBuffer,
    {contentType:photo.type,upsert:false,cacheControl:'0'}),45000)
   // The name is generated once, before the first attempt. A retry after
   // losing the response must never create a second file or replace one.
   if(error&&error.error!=='Duplicate'&&String(error.statusCode)!=='409'){
    if(!error.statusCode)throw Error('Offline')
    uploadError=true
    continue
   }
   await commit({...journal,photos:journal.photos.filter(p=>p.name!==photo.name)})
   await local.remove(photo.name).catch(()=>{})
  }
 }
 // Probe outside the journal lock so unavailable reception does not
 // block keystrokes or local saves during the periodic retry.
 async function reachable(){
  try{await fetchDiary();return true}catch{return false}
 }
 function sync(){
  return ordered(async()=>{
   if(!restored)throw Error('Storage unavailable')
   try{
    let data=await fetchDiary()
    offline=false
    const hadWrites=journal.changes.length>0
    conflict=undefined
    while(journal.changes.length){
     const c=journal.changes[0]
     const row=find(data,c)
     const already=row&&row.revision===c.revision+1&&Object.keys(c.body).every(k=>equal(k,row[k],c.body[k]))
     if(!already){
      if((row?.revision??0)!==c.revision){
       review(data,c,row?'This entry changed elsewhere. Review before replacing the online values.':'The online entry was removed.',!!row&&!!c.revision)
       break
      }
      const result=await send(c)
      if(!result.data){
       if(result.error&&!result.error.code)throw Error('Offline')
       data=await fetchDiary()
       const reason=result.error?.code==='P0802'?'The invoice differs from the final job total. Review the completed job and update your invoice before issuing.':result.error?.code==='P0801'?'Equipment link changed. Save the visit without this reading and log it against the correct machine.':result.error?.code==='23505'&&c.body.source_job_id?'This job already has a record. Discard the duplicate and reopen the job.':result.error?.code==='23505'?'A matching entry or invoice already exists.':result.error?'The server rejected this change. Check linked records and required details.':'This entry changed during sync.'
       review(data,c,reason,!result.error&&!!find(data,c)&&!!c.revision,result.error?.code==='P0801'&&!!c.body.machine_use)
       break
      }
      data=apply(data,c)
     }
     await commit({...journal,changes:journal.changes.slice(1)})
    }
    // Reload any server-generated recurring visits and database defaults.
    if(hadWrites&&!conflict)data=await fetchDiary()
    await commit({...journal,data:journal.changes.reduce(apply,data),lastSync:Date.now()})
    if(!conflict)await flushPhotos()
   }catch(e){
    if(storageError)throw e
    offline=true
   }
  })
 }
 return {restore,info,reachable,deleted,queue,draft,addPhoto,removePhoto,resolve,sync,
  current:()=>journal,photos:(id:string)=>journal.photos.filter(p=>p.id===id)}
}
