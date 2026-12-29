import {extractDocument} from './propertyDocument'
import {nearbyNames,reviewEffect,reviewGroups} from './propertyReview'
import {sessionCoverage,unverifiedCoverage,staleConnection,connectedAssistants,type GrantLike,type ConnectedAssistant} from './connectedAssistants'
import {propertyKinds} from './propertyKinds'
import {allRows} from './relationshipHistory'
import {nzToday,displayDate,type Seed} from './maintenance'
import {supplies,loadSuppliers,supplierActivity,supplierLinks,supplierMatches,type Supplier,type SupplierLink,type SupplierWork} from './propertySuppliers'
type Fields=Record<string,string>
type Item={id:string;revision:number;source:string;status:string;details:Fields;original?:Fields;possible_duplicate?:string;related?:string;transaction_id:string;work_id?:string;contact_id?:string;expense?:number}
type Grant={read:boolean;submit:boolean}
type Settings={mailbox:string;senders:string[];enabled:boolean;retention:number;grants:Record<string,Grant>}
type PageQuery={eq(field:string,value:string):PageQuery;order(field:string,options:unknown):PageQuery;range(a:number,b:number):PromiseLike<{data:Item[]|null;error:unknown}>}
type Db={
 auth:{oauth:{listGrants():Promise<{data:GrantLike[]|null;error:unknown}>}}
 rpc(name:string,args:unknown):PromiseLike<{error:{message?:string;code?:string}|null;data:unknown}>
 from(name:string):{select(fields:string):{eq(field:string,value:string):PageQuery}}
}
export type Button={label:string;press:()=>void;primary?:boolean;selected?:boolean}
export type Field={label:string;value:string;set:(v:string)=>void;choices?:readonly string[];date?:boolean;multiline?:boolean}
export type Card={focused?:boolean;photo?:boolean;title?:string;tag?:string;text?:string;note?:string;actions?:Button[];fields?:Field[];address?:string;links?:SupplierLink[];openSupplier?:()=>void}
type Options={permissions?:boolean|string;choosePhoto?:()=>Promise<undefined|(()=>Promise<Fields>)>;assets?:{id:string;name:string;model?:string}[];owner:string;title:string;domain:string;newId:()=>string;close:()=>void;work:(id:string)=>void;history?:SupplierWork[];plan?:(seed:Seed)=>void;quick?:boolean;openSuppliers?:boolean;addSupplier?:boolean;activityId?:string;contacts?:{id:string;name:string;phone?:string|null;email?:string|null;note?:string|null}[]}
type State={change?:Grant&{client:string};reviewed?:string[];page:string;busy:boolean;error:string;notice:string;rows:Item[];supplierRows?:Item[];selected:string[];settings?:Settings;clients:ConnectedAssistant[];
 draft:Fields;item?:Item;key:string;profiles:Fields[];suppliers:Supplier[];supplier?:Supplier;fromSuppliers?:boolean;registered?:string;related?:string;search:string;assistantError:boolean;coverage?:Record<string,string>}
const labels:Fields={title:'Activity title',day:'Activity date',provider:'Provider or business name',description:'Description',reference:'Order or transaction reference',amount:'Amount',currency:'Currency',asset:'Asset name',model:'New model',category:'Service category',contact:'Contact name',method:'Preferred contact method',email:'Email',phone:'Phone',account:'Account reference',website:'Website',preferred:'Preferred supplier for',quantity:'Quantity',followUp:'Follow-up date',kind:'Activity type'}
const sources:Fields={manual:'Manual',job:'Completed job',assistant:'AI assistant',email:'Email'}
const tabs=['Review','Activities','Processed','Permissions']
function fields(d:Fields){
 const provider=['Provider','Provider update'].includes(d.kind)
 return ['kind','title',...(provider?['provider','contact','email','phone','website','method','category','preferred','account','asset']:
  d.kind==='Asset update'?['asset','model']:['day','provider','asset','reference','quantity',...(d.kind==='Reminder'?[]:['amount','currency']),...((d.kind.endsWith('completed')||['Invoice received','Purchase','General activity'].includes(d.kind))?['followUp']:[])]),'description']
}
function describe(d:Fields){
 return [d.day&&displayDate(d.day),d.provider,d.asset,d.quantity,d.amount&&[d.currency,d.amount].join(' '),d.reference&&'Ref '+d.reference].filter(Boolean).join(' · ')
}
function eligible(r:Item){
 return !r.possible_duplicate&&!r.related&&!!r.details.day&&!['Provider','Provider update','Asset update'].includes(r.details.kind)&&!r.details.confidence?.startsWith('Unclear')
}
export function inboxModel(client:unknown,opt:Options){
 const db=client as Db
 let s:State={page:opt.openSuppliers?'Suppliers':'Review',busy:false,error:'',notice:'',rows:[],selected:[],clients:[],draft:{},key:'',profiles:[],suppliers:[],search:'',assistantError:false}
 const listeners=new Set<()=>void>()
 function set(change:Partial<State>){s={...s,...change};listeners.forEach(f=>f())}
 async function run(action:()=>Promise<void>){
  if(s.busy)return
  set({busy:true,error:'',notice:''})
  try{await action()}catch(e){
   const error=e as {message?:string;code?:string}
   set({error:error.code==='23505'?'Already recorded. Check for an existing expense, provider or work record.':
    error.code==='P0002'?'This suggestion has changed. Refresh to check it.':error.code==='P0001'?error.message||'Check the fields.':'Could not save or refresh. Check your connection and the details, then retry.'})
  }finally{set({busy:false})}
 }
 async function rpc(name:string,params:unknown){
  const {error,data}=await db.rpc(name,params)
  if(error)throw error
  return data
 }
 const request=(op:string,args:unknown={})=>rpc('property_request',{op,args})
 async function load(supplier?:Supplier){
  const rows=await allRows<Item>(()=>{
   let query=db.from('property_inbox')
    .select('id,revision,source,status,details,possible_duplicate,related,transaction_id,work_id,contact_id,expense')
    .eq('owner_id',opt.owner)
   if(supplier)query=query.eq('status','accepted').eq('contact_id',supplier.id)
   return query.order('submitted',{ascending:false}).order('id',{ascending:true})
  })
  if(!supplier){set({rows,selected:[]});return}
  // The shared contact note can store just 200 characters. Preserve a longer
  // approved description only if the contact hasn't since been edited.
  const note=supplier.details.description
  const description=rows.find(r=>['Provider','Provider update'].includes(r.details.kind)&&r.details.description)?.details.description
  const details=description&&Array.from(note).length===200&&description.startsWith(note)?{...supplier.details,description}:supplier.details
  set({supplier:{...supplier,details},supplierRows:rows})
 }
 function page(name:string){
  set({page:name,change:undefined,reviewed:undefined,item:undefined,settings:undefined,registered:undefined,related:undefined,profiles:[],draft:{},error:'',notice:'',selected:[],search:'',supplier:undefined,fromSuppliers:false})
  if(name==='Permissions')void run(loadPermissions)
 }
 async function loadPermissions(){
   const settings=await request('settings') as Settings
   set({settings,draft:{senders:settings.senders.join(', '),retention:String(settings.retention),enabled:String(settings.enabled)}})
   try{
    const {data,error}=await db.auth.oauth.listGrants()
    const clients=connectedAssistants(data)
    set({clients,coverage:await sessionCoverage(db,opt.owner,'property',clients),assistantError:!!error})
   }catch{set({assistantError:true})}
 }
 function reviewDocument(details:Fields){
  page('Edit')
  set({draft:details,key:opt.newId(),notice:'Check the extracted details before sending to Property Inbox.'})
 }
 function scanPhoto(prepare:()=>Promise<Fields>){
  return run(async()=>{
   try{reviewDocument(await prepare())}
   catch{set({error:'Could not read this photo. Try a clearer image or paste the document text.'})}
  })
 }
 function edit(item?:Item){
  page('Edit')
  set({item,key:opt.newId(),draft:{currency:'NZD',...item?.details,...(!item?{day:nzToday(),kind:'General activity',title:''}:{})}})
 }
 async function directory(){
  const suppliers=await loadSuppliers(db,opt.owner)
  set({suppliers})
 }
 function openDirectory(){
  page('Suppliers')
  void run(directory)
 }
 function supplierForm(){
  const v=s.supplier?.details
  set({page:'Edit',fromSuppliers:true,key:opt.newId(),error:'',notice:'',
   draft:v?{...v,kind:'Provider update',title:v.provider}:{kind:'Provider'}})
 }
 function quick(kind='General activity',item?:Fields){
  const supplier=s.supplier
  set({page:'Quick',key:opt.newId(),notice:'',error:'',fromSuppliers:!!supplier,
   draft:{day:nzToday(),kind,title:item?.title||'',provider:supplier?.details.provider||'',quantity:item?.quantity||'',currency:'NZD'}})
 }
 if(opt.quick)quick()
 if(opt.addSupplier)supplierForm()
 function supplierBack(){
  set({page:(s.page==='Edit'||s.page==='Quick')&&s.supplier?'Supplier':'Suppliers',fromSuppliers:false,
   supplier:s.page==='Edit'||s.page==='Quick'?s.supplier:undefined,draft:{},error:'',notice:''})
 }
 function accept(rows:Item[],action:string,extra:object={}){
  void run(async()=>{
   await rpc('review_property',{items:rows.map(r=>({id:r.id,revision:r.revision,action,...extra}))})
   page('Review')
   await load()
   set({reviewed:action==='accepted'?rows.map(i=>i.id):[],notice:rows.length===1?'Suggestion '+action+'.':rows.length+' suggestions accepted.'})
  })
 }
 function settings(op:string,args:object){
  void run(async()=>{
   const settings=await request(op,args) as Settings
   set({settings,change:undefined,notice:'Preferences saved.',draft:{...s.draft,rotate:''}})
   if(op==='grant')set({coverage:await sessionCoverage(db,opt.owner,'property',s.clients)})
   if(op==='purge')await load()
  })
 }
 function button(label:string,press:()=>void,primary=false,selected?:boolean):Button{return {label,press,primary,selected}}
 function field(key:string,label=labels[key]):Field{
  return {label,value:s.draft[key]||'',choices:key==='kind'?propertyKinds:undefined,date:['day','followUp'].includes(key),
   set:value=>set({draft:{...s.draft,[key]:value},error:'',...(['provider','kind'].includes(key)?{profiles:[],registered:undefined}:{})})}
 }
 function followUp(i:Item):Button[]{
  const d=i.details,source='follow:'+i.id
  if(!d.followUp||!opt.plan||i.work_id||opt.history?.some(w=>w.source===source))return []
  const matches=opt.assets?.filter(a=>a.name.toLowerCase()===d.asset?.toLowerCase())||[]
  return [button('Plan follow-up · '+displayDate(d.followUp),()=>opt.plan?.({
   source,day:d.followUp,name:('Follow up · '+d.title).slice(0,100),who:d.provider||'To arrange',
   contact:i.contact_id||undefined,asset:d.asset||'',savedAssetId:matches.length===1?matches[0].id:undefined
  }))]
 }
 function view(){
  const cards:Card[]=[],d=s.draft,r=s.item
  const pending=s.rows.filter(i=>i.status==='pending'),accepted=s.rows.filter(i=>i.status==='accepted')
  const byId=(id?:string)=>s.rows.find(v=>v.id===id)
  const nav=tabs.map(name=>button(name==='Review'?name+' ('+pending.length+')':name,()=>page(name),false,s.page===name))
  const find:Field={label:'Search by title, supplier or reference',value:s.search,set:search=>set({search})}
  const matches=(i:Item)=>[i.details.title,describe(i.details),i.details.kind].join(' ').toLowerCase().includes(s.search.toLowerCase())
  const supplierPage=s.page==='Suppliers'||s.page==='Supplier'||!!s.fromSuppliers
  if(s.page==='Document'){
   cards.push({title:'Invoice or receipt',text:'Paste the text below. Extraction runs on this device. Only the fields you review and submit go to the Inbox.',
    fields:[{...field('document','Document text'),multiline:true}],
    actions:[button('Extract details',()=>{
     try{reviewDocument(extractDocument(d.document||''))}
     catch{set({error:'No usable details found. Try including the supplier, date and total.'})}
    },true)]})
   cards.push({title:'Read a photo',photo:true,text:'Choose a single invoice or receipt. If you select Analyse photo, the image is sent to OpenAI for extraction. Cover private details first. Rural Connections does not save the image.'})
  }else if(s.page==='Quick'){
   const supply=d.kind!=='General activity'
   const purchase=d.kind==='Purchase'
   const supplier=s.supplier
   const saveQuick=()=>run(async()=>{
    if(!d.title.trim()||d.title.trim().length>100){set({error:'Enter a description of up to 100 characters.'});return}
    if(!/^\d{4}-\d{2}-\d{2}$/.test(d.day)||d.day>nzToday()){set({error:'Choose today or an earlier date.'});return}
    if(purchase&&d.amount&&!/^\d{1,10}(\.\d{1,2})?$/.test(d.amount)){set({error:'Enter a cost like 42.50.'});return}
    const details=Object.fromEntries(Object.entries(d).filter(([k,v])=>v.trim()&&
      (k!=='quantity'||supply)&&(!['amount','currency'].includes(k)||purchase&&!!d.amount)))
    const id=await request('manual',{key:s.key,details})
    if(typeof id!=='string')throw Error()
    try{
     await rpc('review_property',{items:[{id,revision:1,action:'accepted'}]})
    }catch{
     page('Review')
     await load()
     set({notice:'Check this entry in Property Inbox before retrying. It may match another record.'})
     return
    }
    if(supplier){
     supplierBack()
     await load(supplier)
    }else{
     page('Activities')
     await load()
    }
    set({notice:'Saved to property history.'})
   })
   const suppliers=s.suppliers.map(v=>v.details.provider)
   const input=(k:string,label:string)=>{
    const f=field(k,label)
    return {...f,set:(value:string)=>{f.set(value);set({key:opt.newId()})}}
   }
   cards.push({title:supplier?.details.provider||'What would you like to record?',text:'Private to you. Nothing is sent to a supplier.',
    fields:[
     {...input('kind','Record'),choices:['General activity','Delivery completed','Purchase']},
     input('title',supply?'Item, e.g. LPG bottles':'What happened?'),input('day','Date'),
     ...(supply?[input('quantity','Quantity (optional)')]:[]),
     ...(purchase?[input('amount','Cost in NZD (optional)')]:[]),
     ...(!supplier&&suppliers.length?[{...input('provider','Supplier (optional)'),choices:['',...suppliers]}]:[]),
     input('description','Notes (optional)')],
    actions:[button('Save entry',saveQuick,true),button('Cancel',supplier?supplierBack:opt.close)]})
  }else if(s.page==='Suppliers'){
   const results=s.suppliers.filter(v=>supplierMatches(v,s.search))
   const existing=(opt.contacts||[]).filter(c=>!s.suppliers.some(v=>v.id===c.id))
   cards.push({fields:[{...find,label:'Search by name, service or account'}],actions:[
    button('＋ Add supplier',supplierForm,true),
    ...(existing.length?[button('From My People',()=>set({page:'Contacts',fromSuppliers:true}))]:[]),
    button('Refresh',()=>run(directory))]})
   if(!results.length&&!s.busy&&!s.error)cards.push(s.search?{title:'No matching suppliers',actions:[button('Clear search',()=>set({search:''}))]}:
    {title:'No suppliers yet',text:'Add a supplier here or accept a supplier suggestion in Property Inbox.'})
   for(const supplier of results){
    const v=supplier.details
    cards.push({tag:[v.category,v.preferred&&'★ Preferred for '+v.preferred].filter(Boolean).join(' · '),
     title:v.provider,text:[v.contact,v.phone||v.email].filter(Boolean).join(' · '),
     openSupplier:()=>{
      set({page:'Supplier',supplier,supplierRows:[],error:''})
      void run(()=>load(supplier))
     }})
   }
  }else if(s.page==='Contacts'){
   cards.push({title:'Choose a saved contact',text:'Use their existing details and add a service or account reference.'})
   for(const c of opt.contacts||[])if(!s.suppliers.some(v=>v.id===c.id)){
    cards.push({title:c.name,openSupplier:()=>set({page:'Edit',key:opt.newId(),draft:{kind:'Provider update',provider:c.name,title:c.name}})})
   }
  }else if(s.page==='Supplier'&&s.supplier){
   const v=s.supplier.details
   const {entries,spending}=supplierActivity(s.supplier,s.supplierRows||[],opt.history||[])
   cards.push({title:v.provider,tag:[v.category,s.supplier.registered&&'Registered provider linked'].filter(Boolean).join(' · '),
    note:v.preferred&&'★ Preferred for '+v.preferred,
    text:['contact','account','phone','email','method','website','asset','description'].filter(k=>v[k]).map(k=>labels[k]+' · '+v[k]).join('\n'),
    links:supplierLinks(v),actions:[button('Update or link',supplierForm),button('Record delivery',()=>quick('Delivery completed')),button('Record purchase',()=>quick('Purchase'))]})
   if(!s.busy&&!s.error){
    const contact=s.supplier.id
    for(const {latest,interval,estimate} of supplies(s.supplier,s.supplierRows||[],nzToday())){
     const plan=()=>opt.plan?.({name:('Reorder '+latest.title).slice(0,100),who:v.provider,contact,
      day:estimate&&estimate>nzToday()?estimate:nzToday(),notes:latest.quantity?'Last quantity · '+latest.quantity:''})
     cards.push({title:latest.title,tag:latest.kind==='Purchase'?'Last purchase':'Last delivery',
      text:[displayDate(latest.day),latest.quantity,latest.amount&&[latest.currency,latest.amount].join(' ')].filter(Boolean).join(' · '),
      note:estimate?'Estimated next date · '+displayDate(estimate)+' · average interval '+interval+' days':undefined,
      links:supplierLinks(v,latest).filter(link=>link.label==='Draft repeat order'),
      actions:[button(latest.kind==='Purchase'?'Record another purchase':'Record another delivery',()=>quick(latest.kind,latest)),...(opt.plan?[button('Plan reorder reminder',plan)]:[])]})
    }
    cards.push({title:'Supplier activity',note:spending&&'Recorded expenses · '+spending,text:entries.length?'':'No linked activities yet.'})
    for(const entry of entries)cards.push({...entry,actions:entry.work?[button('Open work record',()=>opt.work(entry.work!))]:[]})
   }
  }else if(s.page==='Edit'){
   const supplier=['Provider','Provider update'].includes(d.kind)
   const direct=s.fromSuppliers&&!r&&d.kind==='Provider'
   cards.push({title:s.fromSuppliers?d.kind==='Provider update'?d.provider:'Add supplier':r?'Check the details':'Add a suggestion',
    text:direct?'Save privately or send to Inbox to link a registered provider. Possible duplicates require review. No invitation is sent.':s.fromSuppliers?'Review and accept your changes in Property Inbox. You can also link a registered provider there.':r?'Check the source before you accept.':'You can review this before adding it to your records.',
    note:direct&&d.preferred?'This replaces the preferred supplier for '+d.preferred+'.':undefined,
    fields:fields(d).filter(k=>!s.fromSuppliers||!['kind','title'].includes(k)&&!(k==='provider'&&d.kind==='Provider update')).map(k=>field(k))})
   if(!s.fromSuppliers){
    if(r||d.evidence)cards.push({tag:r?sources[r.source]:'Document draft',text:d.evidence,note:reviewEffect(d)})
    for(const key of ['provider','asset']){
     if(!d[key]||!fields(d).includes(key))continue
     const names=(key==='provider'?opt.contacts:opt.assets)?.map(v=>v.name)||[]
     const matches=nearbyNames(d[key],names)
     const existing=names.some(n=>n.toLowerCase()===d[key].toLowerCase())
     if(key==='provider'&&d.kind==='Provider'&&existing){
      cards.push({title:'Already in My People',text:'Check the name and details before changing this contact.',actions:[
       button('Review as provider update',()=>field('kind').set('Provider update'))]})
     }else if(matches.length){
      const exact=matches.find(n=>n.toLowerCase()===d[key].toLowerCase())
      cards.push({title:key==='provider'?'Saved people and suppliers':'Saved equipment',
       text:exact?'Matches '+exact:'Choose a saved name to use it in this suggestion.',
       actions:matches.filter(n=>n!==exact).map(n=>button('Use '+n,()=>field(key).set(n)))})
     }
    }
    if(d.kind==='Provider update'||d.kind==='Asset update'){
     const saved=d.kind==='Provider update'?opt.contacts?.filter(v=>v.name.toLowerCase()===d.provider?.toLowerCase()):
      opt.assets?.filter(v=>v.name.toLowerCase()===d.asset?.toLowerCase())
     if(saved?.length===1){
      const current=saved[0]
      const before:Fields='model' in current?{model:current.model||''}:
       {phone:'phone' in current?current.phone||'':'',email:'email' in current?current.email||'':'',description:'note' in current?current.note||'':''}
      const changes=Object.keys(before).filter(k=>d[k]&&d[k]!==before[k])
      if(changes.length)cards.push({title:'Changes to '+current.name,text:changes.map(k=>labels[k]+' · '+(before[k]||'—')+' → '+d[k]).join('\n')})
     }else cards.push({note:'Choose a unique saved name before accepting this update.'})
    }
    const original=r?.details
    if(original){
     const changes=fields(d).filter(k=>(original[k]||'')!==(d[k]||''))
     if(changes.length)cards.push({title:'Your edits',text:changes.map(k=>labels[k]+' · '+(original[k]||'—')+' → '+(d[k]||'—')).join('\n')})
    }
   }
   if(supplier&&d.provider&&r)cards.push({title:'Private provider',text:'No invitations are sent. Choose a matching registered profile only if you recognise it. A preferred supplier replaces the previous choice for that service.',
    actions:[button('Find registered match',()=>run(async()=>{
     const profiles=await request('profiles',{name:d.provider}) as Fields[]
     set({profiles,notice:profiles.length?'':'No exact name match.'})
    })),...s.profiles.map(p=>button([p.business_name,p.full_name,p.region].filter(Boolean).join(' · '),()=>set({registered:s.registered===p.id?undefined:p.id}),false,s.registered===p.id))]})
   const save=(reviewOnly=false)=>run(async()=>{
    const details=Object.fromEntries(Object.entries(d).filter(([k,v])=>v.trim()&&(fields(d).includes(k)||['confidence','evidence'].includes(k))))
    if(details.followUp&&details.day&&details.followUp<=details.day){set({error:'Choose a follow-up after the activity date.'});return}
    if(!details.amount)delete details.currency
    if(!details.title&&supplier)details.title=details.provider
    if(!r){
     if(direct&&!details.provider){set({error:'Enter a business name.'});return}
     let id
     try{id=await request('manual',{key:s.key,details})}
     catch(error){
      // If the server queued the old draft before disconnecting, do not
      // accidentally confirm that version after the owner edits and retries.
      if(direct)set({key:opt.newId()})
      throw error
     }
     if(direct&&!reviewOnly&&typeof id==='string'){
      // Only the owner's freshly submitted manual entry. Never bypass match checks.
      try{
       await rpc('review_property',{items:[{id,revision:1,action:'accepted'}]})
      }catch{
       page('Review')
       await load()
       set({notice:'Check Property Inbox and My Suppliers before retrying. A matching record may already exist.'})
       return
      }
      page('Suppliers')
      await directory()
      set({notice:'Supplier saved.'})
      return
     }
     page('Review');await load();set({notice:'Added for review.'})
    }else{
     await rpc('review_property',{items:[{id:r.id,revision:r.revision,action:'accepted',details,registered:s.registered,related:s.related,separate:!s.related}]})
     page('Review');await load();set({reviewed:[r.id],notice:'Update accepted.'})
    }
   })
   if(r&&!supplier&&accepted.length)cards.push({title:'Related transaction',text:'Select an existing event to keep these together.',fields:[find],
    actions:accepted.filter(matches).slice(0,10).map(v=>button(v.details.title+' · '+describe(v.details),()=>set({related:s.related===v.id?undefined:v.id}),false,s.related===v.id))})
   cards.push({actions:[button(direct?'Save supplier':r?s.related?'Accept in transaction':r.possible_duplicate||r.related?'Accept as separate':'Edit and accept':'Send to inbox',()=>save(),true),...(direct?[button('Send to inbox',()=>save(true))]:[]),button('Cancel',s.fromSuppliers?supplierBack:()=>page('Review'))]})
  }else if(s.page==='Delete'&&r){
   cards.push({title:'Clear these details?',text:'This permanently clears the suggestion text. The source, review status and date stay for the audit trail. Linked records stay unchanged.',
    actions:[button('Clear details',()=>run(async()=>{await request('purge',{id:r.id});page('Processed');await load()}),true),button('Cancel',()=>page('Processed'))]})
  }else if(s.page==='Link'&&r){
   cards.push({title:r.details.title,text:'Choose a saved activity. Linking adds a reference only. A duplicate adds no new activity or expense.',fields:[find]})
   for(const i of accepted.filter(matches))cards.push({title:i.details.title,text:describe(i.details),actions:[
    button('Same transaction',()=>accept([r],'accepted',{related:i.id}),true),
    button('Link only',()=>accept([r],'linked',{related:i.id})),button('Duplicate',()=>accept([r],'duplicate',{related:i.id}))]})
   for(const work of opt.history||[])if(work.completed&&work.name.toLowerCase().includes(s.search.toLowerCase()))cards.push({
    tag:'Work history',title:work.name,text:displayDate(work.day),actions:[
     button('Link to work',()=>accept([r],'linked',{work:work.id})),button('Duplicate',()=>accept([r],'duplicate',{work:work.id}))]})
   if(cards.length===1)cards.push({text:'No matching records. Accept the original suggestion first.'})
  }else if(s.page==='Permissions'&&s.settings){
   const prefs=s.settings
   const address=opt.domain?'property-'+prefs.mailbox+'@'+opt.domain:''
   const mail:Card={title:'Add to My Property by email',text:address?'Forward an email or BCC this address. Only authorised senders can suggest changes.':'Email receiving is not configured on this site.',
    address,fields:[field('senders','Authorised sending addresses, separated by commas'),field('retention','Days to keep dismissed and linked details (1–365)')],
    actions:[...(address||prefs.enabled?[button(d.enabled==='true'?'Email on':'Email off',()=>field('enabled').set(String(d.enabled!=='true')),false,d.enabled==='true'),
     button('Replace address on save',()=>field('rotate').set(d.rotate?'':'yes'),false,!!d.rotate)]:[]),
     button('Save settings',()=>settings('mail',{enabled:d.enabled==='true',rotate:!!d.rotate,senders:d.senders.split(',').map(t=>t.trim()).filter(Boolean),retention:Number(d.retention)}),true),
     button('Clear expired details',()=>settings('purge',{}))]}
   cards.push({title:'Connected assistants',text:s.assistantError?'Unable to check connected assistants.':s.clients.length?'Read shares names, activities, costs and reminders. Suggestions go to this inbox. Only you can approve. Review your changes before saving. Recheck after reconnecting.':'Connect an assistant in Account first. Your setup answers never grant access.'})
   const target=typeof opt.permissions==='string'?opt.permissions:null
   if(target&&(s.assistantError||!s.clients.some(a=>a.clientId===target)))cards.push({focused:true,title:'Check connection',text:staleConnection})
   for(const a of s.clients){
    if(target&&(s.assistantError||target!==a.clientId))continue
    const sessions=s.coverage?.[a.clientId]||unverifiedCoverage
    const grant=prefs.grants[a.clientId]||{read:false,submit:false}
    if(s.change?.client===a.clientId){
     const change=s.change
     cards.push({focused:!!target,title:a.name+' · '+a.clientId.slice(-8),text:(a.website||'Domain unavailable')+' · '+sessions+' · Confirm access for current sessions · Read '+(change.read?'on':'off')+' · Suggestions '+(change.submit?'on':'off'),
      actions:[...(['read','submit'] as const).map(k=>button(k==='read'?'Read property records':'Suggest updates',
       ()=>set({change:{...change,[k]:!change[k]}}),false,change[k])),
       button('Save permissions',()=>settings('grant',change),true),button('Cancel',()=>set({change:undefined}))]})
     continue
    }
    cards.push({focused:!!target,title:a.name+' · '+a.clientId.slice(-8),text:(a.website||'Domain unavailable')+' · '+sessions+' · Read '+(grant.read?'on':'off')+' · Suggestions '+(grant.submit?'on':'off'),
     actions:[...(['read','submit'] as const).map(k=>button(k==='read'?'Read property records':'Suggest updates',()=>set({change:{read:grant.read,submit:grant.submit,client:a.clientId,[k]:!grant[k]}}),false,grant[k])),
      ...(grant.read||grant.submit?[button('Review after reconnecting',()=>set({change:{client:a.clientId,read:grant.read,submit:grant.submit}}))]:[])]})
   }
   cards.push(mail)
  }else if(tabs.includes(s.page)&&s.page!=='Permissions'){
   const review=s.page==='Review',history=s.page==='Activities'
   const list=review?pending:history?[...accepted].sort((a,b)=>(b.details.day||'').localeCompare(a.details.day||'')):s.rows.filter(i=>i.status!=='pending')
   if(review)cards.push({text:'Check suggestions before they change your property records.',actions:[
    button('Invoice or receipt',()=>page('Document'),true),
    button('＋ Add suggestion',()=>edit(),true),button('My Suppliers',openDirectory),button('Refresh',()=>run(load)),
    ...(s.selected.length?[button('Accept selected ('+s.selected.length+')',()=>accept(pending.filter(i=>s.selected.includes(i.id)),'accepted'),true)]:[])]})
   else cards.push({fields:[find]})
   if(!list.length)cards.push({title:review?'You’re all caught up':'No records yet',text:review?'Updates from completed jobs, email and assistants will appear here.':''})
   if(review&&s.reviewed)for(const i of accepted.filter(i=>s.reviewed?.includes(i.id))){
    const actions=i.work_id?[button('Open work record',()=>opt.work(i.work_id!))]:followUp(i)
    if(actions.length)cards.push({title:i.details.title,tag:'Accepted',actions})
   }
   const groups=review?reviewGroups(list):[list.filter(matches)]
   for(const group of groups){
    if(review&&group.length>1){
     const v=group[0].details
     const selectable=group.filter(eligible).map(i=>i.id)
     const checked=selectable.every(id=>s.selected.includes(id))
     cards.push({title:[v.provider,v.reference].filter(Boolean).join(' · '),tag:group.length+' suggestions',
      text:'Grouped for review. Link matching transactions separately to avoid counting an expense twice.',
      actions:selectable.length>1?[button(checked?'Clear group':'Select group',()=>{
       const selected=checked?s.selected.filter(id=>!selectable.includes(id)):[...new Set([...s.selected,...selectable])]
       if(selected.length>25){set({error:'Select up to 25 suggestions at once.'});return}
       set({selected,error:''})
      })]:[]})
    }
    for(const i of group){
    const v=i.details,match=byId(i.possible_duplicate||i.related)
    const actions:Button[]=[]
    if(review){
     if(eligible(i)){
      actions.push(button('Accept',()=>accept([i],'accepted'),true))
      actions.push(button(s.selected.includes(i.id)?'Selected':'Select',()=>{
       if(!s.selected.includes(i.id)&&s.selected.length>=25){set({error:'Select up to 25 suggestions at once.'});return}
       set({selected:s.selected.includes(i.id)?s.selected.filter(id=>id!==i.id):[...s.selected,i.id],error:''})
      },false,s.selected.includes(i.id)))
     }
     actions.push(button(eligible(i)?'Edit':'Review details',()=>edit(i)),button('Link or duplicate',()=>{page('Link');set({item:i})}),button('Dismiss',()=>accept([i],'dismissed')))
    }else{
     if(history)actions.push(...followUp(i))
     if(i.work_id)actions.push(button('Open work record',()=>opt.work(i.work_id!)))
     if(!history&&v.title&&i.status!=='accepted')actions.push(button('Clear details',()=>{page('Delete');set({item:i})}))
     if(history)actions.push(button('Show transaction',()=>{page('Transaction');set({item:i})}))
    }
    cards.push({tag:[sources[i.source],v.kind,!review&&i.status].filter(Boolean).join(' · '),title:v.title||'Details cleared',
     text:[describe(v),v.description,v.evidence,v.confidence,...['model','account','contact','preferred','category','method','website','phone','email','followUp'].filter(k=>v[k]).map(k=>labels[k]+' · '+v[k])].filter(Boolean).join('\n'),
     note:review?[reviewEffect(v),v.followUp?'Suggested follow-up · '+displayDate(v.followUp)+' · plan separately after accepting':'',
      match?(i.possible_duplicate?'Possible duplicate':'Related')+' · '+match.details.title:
       !v.day&&!['Provider','Provider update','Asset update'].includes(v.kind)?'Check the date before accepting':''].filter(Boolean).join(' '):undefined,actions})
    }
   }
  }else if(s.page==='Transaction'&&r){
   for(const i of accepted.filter(i=>i.transaction_id===r.transaction_id))cards.push({title:i.details.title,tag:i.details.kind,actions:followUp(i),text:[describe(i.details),i.details.description].filter(Boolean).join('\n'),note:i.expense!=null?'Recorded expense · '+i.details.currency+' '+i.expense:undefined})
  }
  const supplierNav=s.page==='Suppliers'?(opt.openSuppliers?[]:[button('‹ Property Inbox',()=>page('Review'))]):
   [button(s.fromSuppliers&&s.supplier?'‹ Supplier details':'‹ My Suppliers',supplierBack)]
  return {cards,nav:s.page==='Quick'?[]:supplierPage?supplierNav:tabs.includes(s.page)?nav:[button('‹ Back',()=>page(s.page==='Transaction'?'Activities':'Review'))],
   heading:s.page==='Quick'?'Quick entry':supplierPage?'My Suppliers':'Property Inbox',title:opt.title,
   count:s.page==='Suppliers'&&!s.busy&&!s.error?s.suppliers.length:undefined}
 }
 async function initialLoad(){
  if(s.page==='Suppliers'||s.page==='Quick'||s.fromSuppliers)return directory()
  await load()
  if(opt.permissions){set({page:'Permissions'});await loadPermissions();return}
  if(opt.activityId){
   const item=s.rows.find(r=>r.id===opt.activityId&&r.status==='accepted')
   page(item?'Transaction':'Activities')
   set({item})
  }
 }
 return {view,scanPhoto,choosePhoto:opt.choosePhoto,subscribe:(fn:()=>void)=>{listeners.add(fn);return ()=>{listeners.delete(fn)}},snapshot:()=>s,load:()=>run(initialLoad),close:opt.close}
}
export type InboxModel=ReturnType<typeof inboxModel>
