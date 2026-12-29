import {sessionCoverage,unverifiedCoverage,staleConnection,connectedAssistants,type ConnectedAssistant,type GrantLike} from './connectedAssistants'
import {formatDate,formatMoney} from './formatting.js'
import type {Diary} from './business'

type Permissions={read:boolean;suggest:boolean}
type Proposal={original?:Record<string,string>;id:string;client_id:string;target:string|null;details:Record<string,string>;status:string;created:string;reviewed?:string}
type Page={owner:string;grants:Record<string,Permissions>;pending:number;items:Proposal[]}
type Client={
 rpc:(fn:string,args:object)=>PromiseLike<{data:Page|null;error?:{code?:string}|null}>
 auth:{oauth:{listGrants:()=>PromiseLike<{data:GrantLike[]|null;error?:unknown}>}}
}
type Access={client:string;previous:Permissions;read:boolean;suggest:boolean}
type State={target?:string;coverage?:Record<string,string>;draft?:Record<string,string>;editing?:boolean;page?:Page;clients:ConnectedAssistant[];busy:boolean;notice:string;error:string;unavailable:boolean;tab:'Pending'|'History'|'Permissions';offset:number;selected?:string;access?:Access}
export function businessInbox(client:unknown,owner:string,reload:()=>Promise<unknown>,target?:string){
 const db=client as Client
 let s:State={target,clients:[],busy:false,notice:'',error:'',unavailable:false,tab:'Pending',offset:0}
 const listeners=new Set<()=>void>()
 function set(changes:Partial<State>){s={...s,...changes};listeners.forEach(fn=>fn())}
 async function request(op:string,args:object={}){
  if(s.busy)return
  set({busy:true,error:'',notice:''})
  try{
   const edited=op==='approve'&&s.draft
   const rpc=edited||(op==='list'&&s.tab==='History')?'review_business_suggestion':'business_request'
   const {data,error}=await db.rpc(rpc,{op,args:{...args,owner,history:s.tab==='History',offset:s.offset}})
   if(error||!data||data.owner!==owner){
    const explanation=error?.code==='22023'?'Check the edited fields, date and amount before approving.':error?.code==='P1101'?'Reconnect this assistant before granting access.':
     error?.code==='P1102'?'The target changed or the date has passed. Reject this suggestion and request a new one.':
     error?.code==='P1103'||error?.code==='P0002'?'Already changed. Refresh to see the latest details.':'Could not confirm this action. Reconnect and refresh before retrying.'
    set({error:explanation,access:undefined})
    return
   }
   set({page:data,editing:false,draft:undefined,selected:undefined,access:undefined,notice:op==='approve'?'Approved. Nothing was sent.':op==='reject'?'Suggestion rejected.':op==='access'?'Permissions saved.':''})
   if(op==='approve')await reload()
   if(op==='list'||op==='access'){
    try{
     const grants=await db.auth.oauth.listGrants()
     const clients=connectedAssistants(grants.data)
     const coverage=s.tab==='Permissions'?await sessionCoverage(db,owner,'business',clients):{}
     set({clients,coverage,unavailable:!!grants.error})
    }catch{set({clients:[],unavailable:true})}
   }
  }catch{set({error:'Check the connection and refresh before retrying.'})}
  finally{set({busy:false})}
 }
 function load(tab=s.tab,offset=0){
  if(s.busy)return
  set({tab,offset,editing:false,draft:undefined,selected:undefined,page:undefined,access:undefined})
  return request('list')
 }
 function decide(approve:boolean){
  if(s.tab!=='Pending'||!s.selected||!s.page?.items.some(i=>i.id===s.selected))return
  if(s.editing)return
  return request(approve?'approve':'reject',{id:s.selected,...(approve&&s.draft?{details:s.draft}:{})})
 }
 function edit(){
  const proposal=s.page?.items.find(i=>i.id===s.selected)
  if(!s.busy&&proposal&&s.tab==='Pending')set({draft:{...(s.draft||proposal.details)},editing:true,error:''})
 }
 function change(key:string,value:string){
  if(!s.busy&&s.editing&&s.draft&&Object.hasOwn(s.draft,key)&&Object.hasOwn(editable,key))
   set({draft:{...s.draft,[key]:value},error:''})
 }
 function review(){
  if(s.busy||!s.draft||!s.editing)return
  const draft=Object.fromEntries(Object.entries(s.draft).map(([k,v])=>[k,v.trim()]))
  if(Object.values(draft).some(v=>!v))return set({error:'Complete each suggested field or discard your edits.'})
  set({editing:false,draft,error:''})
 }
 return {load,decide,edit,change,review,discard:()=>{if(!s.busy)set({editing:false,draft:undefined,error:''})},select:(id?:string)=>{if(!s.busy)set({selected:id,editing:false,draft:undefined,error:'',notice:''})},
  preview:(access?:Access)=>{if(!s.busy)set({access,notice:'',error:''})},
  confirm:()=>s.access&&request('access',s.access),
  snapshot:()=>s,subscribe:(fn:()=>void)=>{listeners.add(fn);return ()=>{listeners.delete(fn)}}}
}
const effects:Record<string,string>={
 'Customer':'Create a private customer. No invitation will be sent.',
 'Customer update':'Replace only the contact fields shown below.',
 Appointment:'Add a private diary visit. Agree the time directly with the customer.',
 'Work record':'Add completed private work. No invoice or payment will be recorded.',
 'Invoice draft':'Save a fixed-price draft in Billing with No GST and a 14-day due date. Check tax, terms and amount before issuing.',
 'Message draft':'Keep the text in History for you to copy. No message will be sent.',
 'Follow-up':'Add a private follow-up in Customers. No contact or booking is made.'
}
type Action={label:string;run:()=>unknown;primary?:boolean;selected?:boolean}
const editable:Record<string,string>={title:'Work',name:'Name',phone:'Phone',email:'Email',day:'Date (YYYY-MM-DD)',time:'NZ time (HH:MM)',area:'Area',description:'Text',amount:'NZD'}
type Card={focused?:boolean;fields?:{key:string;label:string;value:string}[];title:string;lines:string[];actions:Action[]}
export function inboxCards(m:ReturnType<typeof businessInbox>,diary:Diary){
 const {page,target,coverage,clients,tab,selected,access,offset,unavailable,draft,editing}=m.snapshot()
 const cards:Card[]=[]
 function card(title:string,lines:string[],actions:Action[]=[]){cards.push({title,lines,actions})}
 const app=(id:string)=>{
  const source=clients.find(c=>c.clientId===id)
  return [source?.name||'Assistant',source?.website||'Domain unavailable',id.slice(-8)].filter(Boolean).join(' · ')
 }
 card('Business Inbox',['Review suggestions before changing your private diary. Nothing is sent automatically.'],
  (['Pending','History','Permissions'] as const).map(t=>({label:t==='Pending'&&page?'Pending ('+page.pending+')':t,selected:t===tab,run:()=>m.load(t)})))
 if(!page)return cards
 if(tab==='Permissions'){
  card('Connected assistants',[
   'Both permissions start off. Read shares customer names and last visit dates, private visit titles, dates, areas, agreed prices, invoice status and business equipment names and dates.',
   'Private notes, phone numbers, emails, site access, pins, photos and invoice documents are excluded. Keep sensitive details out of names, titles and areas.',
   'Suggestions can be submitted separately. Linking existing records also needs read access. Recheck permissions after reconnecting. Assistant names are self-reported.',
   ...(unavailable?['Unable to list connections. You can still turn off existing access.']:!clients.length?['Connect an assistant in Account first.']:[])
  ])
  if(target&&(unavailable||!clients.some(c=>c.clientId===target))){
   cards.push({focused:true,title:'Check connection',lines:[staleConnection],actions:[]})
   return cards
  }
  for(const client of new Set([...clients.map(c=>c.clientId),...Object.keys(page.grants)])){
   if(target&&target!==client)continue
   const sessions=coverage?.[client]||unverifiedCoverage
   const previous=page.grants[client]||{read:false,suggest:false}
   const choose=(key:keyof Permissions)=>m.preview({client,previous,...previous,[key]:!previous[key]})
   const enabled=clients.some(c=>c.clientId===client)
   if(access?.client===client){
    card(app(client),['Confirm access · Read '+(access.read?'on':'off')+' · Suggestions '+(access.suggest?'on':'off'),
     'Applies to currently connected sessions for this assistant.',sessions],[
     ...(['read','suggest'] as const).filter(key=>enabled||access[key]).map(key=>({
      label:(key==='read'?'Read summaries':'Suggest updates')+' · '+(access[key]?'On':'Off'),
      selected:access[key],run:()=>m.preview({...access,[key]:!access[key]})})),
     {label:'Save permissions',primary:true,run:m.confirm},{label:'Cancel',run:()=>m.preview()}])
   }else card(app(client),[sessions],[...(['read','suggest'] as const).filter(key=>enabled||previous[key]).map(key=>({
    label:(key==='read'?'Read summaries':'Suggest updates')+' · '+(previous[key]?'On':'Off'),selected:previous[key],run:()=>choose(key)})),
    ...(enabled&&(previous.read||previous.suggest)?[{label:'Review after reconnecting',run:()=>m.preview({client,previous,...previous})}]:[])])
   if(target)cards[cards.length-1].focused=true
  }
  card('Try asking your assistant',[
   'Which customers have no completed visit in the past six months?',
   'What other visits are in Kamo this week?',
   'Suggest an invoice draft for my completed mowing visit at the agreed price.',
   'Draft a rain delay message for me to review.'
  ])
  return cards
 }
 if(!page.items.length)card(tab==='Pending'?'No pending suggestions':'No more reviewed suggestions',
  tab==='Pending'?['Check Permissions, then ask your assistant to suggest a follow-up for next week. Refresh to see new suggestions.']:[])
 for(const item of page.items){
  const d=selected===item.id&&draft?draft:item.details
  const header=d.kind+' · '+(d.title||d.name||item.target||'Review text')
  const lines=[app(item.client_id)+' · '+item.status+' · '+formatDate(item.reviewed||item.created)]
  if(selected!==item.id){
   card(header,lines,[{label:tab==='Pending'?'Review':'View details',run:()=>m.select(item.id)}])
   continue
  }
  if(item.target)lines.push('For '+item.target)
  if(editing&&draft){
   const fields=Object.entries(editable).filter(([key])=>Object.hasOwn(draft,key)).map(([key,label])=>({key,label,value:draft[key]}))
   cards.push({title:'Edit suggestion',lines,fields,actions:[
    {label:'Review edits',primary:true,run:m.review},{label:'Discard edits',run:m.discard}]})
   continue
  }
  const before=item.original||(draft?item.details:null)
  if(before)for(const [key,label] of Object.entries(editable)){
   if(before[key]!==d[key])lines.push(label+' · '+before[key]+' → '+d[key])
  }
  const contact=diary.customers.find(c=>c.id===d.customer)
  if(d.kind==='Customer update'&&contact)lines.push('Current · '+[contact.name,contact.phone,contact.email].filter(Boolean).join(' · '))
  if(d.kind==='Customer'&&diary.customers.some(c=>c.name.trim().toLowerCase()===d.name.trim().toLowerCase()))lines.push('Check for a duplicate. A customer already has this name.')
  if(d.kind==='Invoice draft'){
   const visit=diary.work.find(w=>w.id===d.work)
   if(visit?.agreed_amount)lines.push('Agreed · '+formatMoney(visit.agreed_amount))
  }
  for(const [key,label] of Object.entries({title:'Work',name:'Name',phone:'Phone',email:'Email',day:'Date',time:'NZ time',area:'Area',description:'Text',amount:'NZD',evidence:'Source supplied by assistant'})){
   if(d[key])lines.push(label+' · '+(key==='day'?formatDate(d[key]):key==='amount'?formatMoney(Number(d[key])):d[key]))
  }
  const actions:Action[]=[]
  if(tab==='Pending'){
   lines.push(effects[d.kind])
   actions.push({label:'Edit suggestion',run:m.edit})
   if(draft)actions.push({label:'Discard edits',run:m.discard})
   actions.push({label:d.kind==='Invoice draft'?'Approve draft':d.kind==='Message draft'?'Keep draft':'Approve',primary:true,run:()=>m.decide(true)},
    {label:'Reject',run:()=>m.decide(false)})
  }
  actions.push({label:'Close details',run:()=>m.select()})
  card(header,lines,actions)
 }
 const controls:Action[]=[]
 if(offset)controls.push({label:'Previous',run:()=>m.load(tab,offset-25)})
 if(page.items.length===25)controls.push({label:'Next',run:()=>m.load(tab,offset+25)})
 if(controls.length)card('Page '+(offset/25+1),[],controls)
 return cards
}
