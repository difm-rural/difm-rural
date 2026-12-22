import {allRows} from './relationshipHistory'
import {CATEGORIES} from './categories'
import type {ListingKind} from './listingPricing'
import {PROPERTY_NEEDS} from './propertyMatching'

type ServiceDef={key:string;name:string;category:string;kind?:ListingKind}
const services=(category:string,...names:(string|[string,string,ListingKind?])[])=>names.map((entry,slot):ServiceDef=>
 typeof entry==='string'?{key:'suggested-'+(slot+1),name:entry,category}
  :{key:'suggested-'+(slot+1),name:entry[0],category:entry[1],...(entry[2]?{kind:entry[2]}:{})})

// Each service keeps its stored key (`suggested-N`) for good, even when the
// list around it changes: saved rows are keyed by (area, service_key).
// `category` is the listing category its Find help opens; `kind` defaults to
// 'service'. `area.category` is the default, used for custom services.
// `icon` names the app icon (Ionicons, or `mci:` for MaterialCommunityIcons
// where Ionicons has none); the web maps area ids to Lucide icons.
export const SUPPORT_AREAS = [
 {id:'water',label:'Water',icon:'water-outline',category:'Water & Drainage',
  services:services('Water & Drainage','Water delivery','Pump repairs','Trough and pipe repairs','Tank cleaning')},
 {id:'septic',label:'Septic',icon:'mci:toilet',category:'Water & Drainage',
  services:services('Water & Drainage','Septic tank pump-out','Septic inspection','Septic repairs')},
 {id:'land',label:'Paddocks',icon:'leaf-outline',category:'Land & Vegetation',
  // suggested-1 (Weed spraying) moved to Spraying & Pests, keeping its key.
  services:[{key:'suggested-2',name:'Lime spreading',category:'Cropping, Hay & Feed'},
   {key:'suggested-3',name:'Pasture advice',category:'Land & Vegetation'},
   {key:'suggested-4',name:'Paddock mowing',category:'Land & Vegetation'}]},
 {id:'fencing',label:'Fences & gates',icon:'reorder-four-outline',category:'Fencing & Gates',
  services:services('Fencing & Gates','Fence repairs','New fencing','Gates','Electric fencing')},
 {id:'livestock',label:'Animals',icon:'paw-outline',category:'Animals & Farm Sitting',
  services:services('Animals & Farm Sitting','Stock handling','Shearing','Animal care','Grazing advice')},
 {id:'access',label:'Driveway & tracks',icon:'trail-sign-outline',category:'Earthworks & Driveways',
  services:services('Earthworks & Driveways',['Gravel delivery','Transport & Delivery'],'Grading',['Drainage and culverts','Water & Drainage'])},
 {id:'upkeep',label:'Sheds & buildings',icon:'hammer-outline',category:'Buildings & Maintenance',
  services:services('Buildings & Maintenance','Gutter cleaning','Roof repairs','General maintenance')},
 {id:'trees',label:'Trees & firewood',icon:'mci:tree-outline',category:'Land & Vegetation',
  services:services('Land & Vegetation','Tree trimming','Tree removal','Firewood')},
 {id:'machinery',label:'Machinery',icon:'cog-outline',category:'Machinery & Repairs',
  services:services('Machinery & Repairs','Tractor work','Equipment repairs',['Equipment hire','Machinery','hire'])},
 {id:'spraying',label:'Weeds & pests',icon:'bug-outline',category:'Spraying & Pest Control',
  services:[{key:'suggested-1',name:'Weed spraying',category:'Spraying & Pest Control'},
   {key:'suggested-2',name:'Pest control',category:'Spraying & Pest Control'},
   {key:'suggested-3',name:'Possum/rabbit control',category:'Spraying & Pest Control'}]},
 {id:'feed',label:'Hay & feed',icon:'mci:barley',category:'Cropping, Hay & Feed',
  services:services('Cropping, Hay & Feed','Hay & baleage supply','Silage/baleage making','Feed delivery')},
 {id:'sitting',label:'Time away',icon:'key-outline',category:'Property & House Sitting',
  services:services('Property & House Sitting','House sitting','Property checks','Animal feeding while away')},
] as const satisfies readonly {id:string;label:string;icon:string;category:string;services:readonly ServiceDef[]}[]

// Stored statuses. People pick one of three choices (see propertyServiceChoice);
// `self` and `has_provider` also record who does it.
export const PROPERTY_SERVICE_STATES={
 sorted:'Sorted',
 self:'Sorted · I do this myself',
 has_provider:'Sorted · a local provider does it',
 needs_help:'Need help',
 irrelevant:'Not applicable',
} as const

// The short hint under each area's name.
export const PROPERTY_AREA_DESCRIPTIONS={
 water:'Tanks, bore, troughs',
 septic:'Pump-outs, inspections',
 land:'Pasture, mowing, lime',
 fencing:'Boundaries, electric',
 livestock:'Stock, horses, pets',
 access:'Gravel, culverts',
 upkeep:'Roofs, gutters, repairs',
 trees:'Shelter belts, wood',
 machinery:'Tractor, repairs, hire',
 spraying:'Spraying, possums',
 feed:'Baleage, supplements',
 sitting:'House & animal sitting',
} satisfies Record<AreaId,string>

export type AreaId=typeof SUPPORT_AREAS[number]['id']
export type ServiceStatus=keyof typeof PROPERTY_SERVICE_STATES
export type PropertyService={area:AreaId;service_key:string;name:string;status:ServiceStatus|null}
export type PropertyProvider={id:string;full_name:string|null;display_name:string|null;region:string|null}
type AreaPreference={area:AreaId;active:boolean}
type ProviderLink={area:AreaId;service_key:string;provider_id:string}
// A private contact: someone the owner uses who is not on Rural Connections.
export type PropertyContact={id:string;name:string;phone:string|null;email:string|null;note:string|null}
type ContactLink={area:AreaId;service_key:string;contact_id:string}
export type NetworkData={preferences:AreaPreference[];services:PropertyService[];links:ProviderLink[];people:PropertyProvider[];
 contacts:PropertyContact[];contactLinks:ContactLink[]}
type Query<T>={
 eq(column:string,value:string|boolean):Query<T>
 in(column:string,values:string[]):Query<T>
 is(column:string,value:null):Query<T>
 order(column:string):Query<T>
 range(start:number,end:number):PromiseLike<{data:T[]|null;error:unknown}>
}
type DeleteQuery=PromiseLike<{error:unknown}>&{eq(column:string,value:string):DeleteQuery}
type Client={
 from(table:string):{
  select<T>(fields:string):Query<T>
  delete():DeleteQuery
  update(row:Record<string,unknown>):DeleteQuery
  upsert(row:Record<string,unknown>|Record<string,unknown>[],options?:{ignoreDuplicates:boolean}):PromiseLike<{error:unknown}>
 }
 rpc(name:string,args:Record<string,unknown>):PromiseLike<{error:unknown}>
}

export function propertyAreas(data:Pick<NetworkData,'preferences'|'services'|'links'>&{contactLinks?:ContactLink[]}){
 return SUPPORT_AREAS.map(area=>{
  const stored=new Map((data.services??[]).filter(service=>service.area===area.id).map(service=>[service.service_key,service]))
  const services:PropertyService[]=area.services.map(({key,name})=>stored.get(key) ?? {area:area.id,service_key:key,name,status:null})
  services.push(...[...stored.values()].filter(service=>service.service_key.startsWith('custom-')))
  // Members and private contacts both count as local providers.
  const linkedCount=new Set((data.links??[]).filter(row=>row.area===area.id).map(row=>row.provider_id)).size
   +new Set((data.contactLinks??[]).filter(row=>row.area===area.id).map(row=>row.contact_id)).size
  return {...area,services,active:(data.preferences??[]).find(row=>row.area===area.id)?.active??false,
   hasProvider:linkedCount>0,linkedCount,
   needsHelp:services.some(service=>service.status==='needs_help'),
   helpCount:services.filter(service=>service.status==='needs_help').length,
   configured:services.some(service=>service.status!==null)}
 })
}

// Height:width of the diagram, sized to the number of areas so a few areas
// don't leave a tall empty oval: up to four fit a near-circle, five or six a
// slightly taller one, seven or eight the offset ring, nine or more a taller
// oval. Each ratio keeps nodes apart from PROPERTY_DIAGRAM_MIN_WIDTH up (tested).
export const PROPERTY_DIAGRAM_RATIO=1.65
export const propertyDiagramRatio=(count:number)=>count>10?2.05:count>8?1.75:count>6?PROPERTY_DIAGRAM_RATIO:count>4?1.1:.95
export const PROPERTY_NODE_WIDTH=25.5
export const PROPERTY_NODE_HEIGHT=94
// A 320px phone screen less a 16px gutter each side (app and web).
export const PROPERTY_DIAGRAM_MIN_WIDTH=288
// The hub is a circle 24% of the diagram's width.
export const PROPERTY_HUB_SIZE=24

export function propertyAreaStatus(area:{linkedCount:number;needsHelp:boolean;helpCount?:number;configured:boolean}){
 const badges=[]
 if(area.linkedCount)badges.push({label:area.linkedCount+(area.linkedCount===1?' local provider':' local providers'),tone:'linked'})
 if(area.needsHelp)badges.push({label:(area.helpCount||1)+' '+PROPERTY_STATUS_LABELS.help.toLowerCase(),tone:'gap'})
 if(!badges.length)badges.push({label:area.configured?'Configured':'Not set up',tone:'neutral'})
 return badges
}

// Nine to twelve areas, clockwise from the top: two nodes across the top, a
// column down each side, then one or two across the bottom.
function largeRing(count:number,ratio:number){
 // Keep the top and bottom nodes inside the oval at the narrowest width.
 const bottom=count%2?1:2,side=(count-2-bottom)/2,edge=50*PROPERTY_NODE_HEIGHT/(PROPERTY_DIAGRAM_MIN_WIDTH*ratio)+.5
 const column=(sign:1|-1)=>Array.from({length:side},(_,index)=>{
  const y=edge+(100-2*edge)*(index+1)/(side+1),q=(y-50)/38
  return {x:50+sign*30*Math.sqrt(Math.max(0,1-q*q)),y}
 })
 return [{x:64,y:edge},...column(1),...(bottom===1?[{x:50,y:100-edge}]:[{x:64,y:100-edge},{x:36,y:100-edge}]),
  ...column(-1).reverse(),{x:36,y:edge}]
}

// The ring's vertical radius, as a % of the height: as tall as fits a node at
// the top and bottom edge, up to the original 39%.
const ringHeight=(ratio:number)=>Math.min(39,49.5-50*PROPERTY_NODE_HEIGHT/(PROPERTY_DIAGRAM_MIN_WIDTH*ratio))
// Up to eight areas share one ring; from seven it is offset to leave room for
// paired nodes above and below the hub.
export function propertySpokes(count:number,ratio=propertyDiagramRatio(count)){
 const points=count>8?largeRing(count,ratio):Array.from({length:count},(_,index)=>{
  const dense=count>=7
  const radians=(360*index/(dense?8:count)-(dense?67.5:90))*Math.PI/180
  return {x:50+36*Math.cos(radians),y:50+ringHeight(ratio)*Math.sin(radians)}
 })
 return points.map(({x,y})=>{
  const dx=x-50,dy=y-50
  return {angle:Math.atan2(dy*ratio,dx)*180/Math.PI,length:Math.hypot(dx,dy*ratio),x,y}
 })
}

export const propertyProviderName=(person:PropertyProvider)=>person.full_name||person.display_name||'Provider'
type AreaLike={id:string;category:string}
type ServiceRef=Pick<PropertyService,'service_key'>
// Where a service's Find help looks: its own listing category and kind, or the
// area's category for a custom service.
export function propertyServiceTarget(area:AreaLike,service:ServiceRef):{category:string;kind:ListingKind}{
 const definitions:readonly ServiceDef[]=SUPPORT_AREAS.find(row=>row.id===area.id)?.services??[]
 const known=definitions.find(row=>row.key===service.service_key)
 return {category:known?.category??area.category,kind:known?.kind??'service'}
}
export const propertyServiceCategory=(area:AreaLike,service:ServiceRef)=>propertyServiceTarget(area,service).category
// Jobs use only the main categories, so a hire service posts under its area's.
export function propertyJobCategory(area:AreaLike,service:ServiceRef){
 const {category}=propertyServiceTarget(area,service)
 return CATEGORIES.includes(category)?category:area.category
}

export function filterPropertyProviders(people:PropertyProvider[],linked:PropertyProvider[],search:string){
 const linkedIds=new Set(linked.map(person=>person.id))
 const query=search.trim().toLocaleLowerCase('en-NZ')
 return people.filter(person=>!linkedIds.has(person.id)&&(!query||
  [propertyProviderName(person),person.region].some(value=>value?.toLocaleLowerCase('en-NZ').includes(query))))
}

export const propertyDiscoveryPath=(category:string,kind:ListingKind='service')=>
 '/browse?'+new URLSearchParams({kind,category})

export function linkedPropertyProviders(data:NetworkData,service:PropertyService){
 const ids=new Set((data.links??[]).filter(link=>link.area===service.area&&link.service_key===service.service_key).map(link=>link.provider_id))
 return (data.people??[]).filter(person=>ids.has(person.id))
}

export function linkedPropertyContacts(data:Pick<NetworkData,'contacts'|'contactLinks'>,service:Pick<PropertyService,'area'|'service_key'>){
 const ids=new Set((data.contactLinks??[]).filter(link=>link.area===service.area&&link.service_key===service.service_key).map(link=>link.contact_id))
 return (data.contacts??[]).filter(contact=>ids.has(contact.id))
}
// Every service a contact covers, as {area, service_key} pairs.
export const propertyContactServices=(data:Pick<NetworkData,'contactLinks'>,contactId:string)=>
 (data.contactLinks??[]).filter(link=>link.contact_id===contactId)

// Contact validation shared by the app, the web and the database checks.
export const PROPERTY_CONTACT_LIMITS={name:80,phone:30,email:254,note:200} as const
export type PropertyContactInput={name?:string|null;phone?:string|null;email?:string|null;note?:string|null}
type ContactField=keyof typeof PROPERTY_CONTACT_LIMITS
const blank=(value:string|null|undefined)=>{const text=(value??'').trim();return text||null}
export function propertyContactFields(input:PropertyContactInput){
 const name=blank(input.name),phone=blank(input.phone)?.replace(/\s+/g,' ')??null,email=blank(input.email)?.toLowerCase()??null,note=blank(input.note)
 const errors:Partial<Record<ContactField,string>>={}
 if(!name)errors.name='Enter a name.'
 else if(name.length>PROPERTY_CONTACT_LIMITS.name)errors.name='Use 80 characters or fewer.'
 if(phone&&(phone.length>PROPERTY_CONTACT_LIMITS.phone||!/^[0-9 +()-]+$/.test(phone)||!/[0-9]/.test(phone)))
  errors.phone='Use digits, spaces, + ( ) and - only (30 characters or fewer).'
 if(email&&(email.length>PROPERTY_CONTACT_LIMITS.email||!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)))errors.email='Enter an email address like name@example.co.nz.'
 if(note&&note.length>PROPERTY_CONTACT_LIMITS.note)errors.note='Use 200 characters or fewer.'
 return {value:{name:name??'',phone,email,note},errors,valid:!Object.keys(errors).length}
}
const contactRow=(input:PropertyContactInput)=>{
 const result=propertyContactFields(input)
 if(!result.valid)throw new Error(Object.values(result.errors)[0])
 return result.value
}
export const propertyContactPhoneHref=(phone:string)=>'tel:'+phone.replace(/[^0-9+]/g,'')
export const propertyContactEmailHref=(email:string)=>'mailto:'+email
export const PROPERTY_SITE_URL='https://ruralconnections.nz'
export const propertyContactInviteText=(contact:Pick<PropertyContact,'name'>)=>
 'Hi '+contact.name.split(' ')[0]+', I use Rural Connections to keep track of the locals who help on my property. Join so people nearby can find you: '+PROPERTY_SITE_URL

async function loadPeople(db:Client,ids:string[]){
 const people:PropertyProvider[]=[]
 const unique=[...new Set(ids)]
 for(let index=0;index<unique.length;index+=200){
  people.push(...await allRows(()=>db.from('profiles_public').select<PropertyProvider>('id,full_name,display_name,region')
   .in('id',unique.slice(index,index+200)).order('id')))
 }
 return people
}

// Missing collections (an older cache, a partial row set) read as empty, never undefined.
export function normalizePropertyNetwork(data:Partial<NetworkData>|null|undefined):NetworkData{
 const list=<T,>(value:T[]|null|undefined)=>Array.isArray(value)?value:[]
 return {preferences:list(data?.preferences),services:list(data?.services),links:list(data?.links),people:list(data?.people),
  contacts:list(data?.contacts),contactLinks:list(data?.contactLinks)}
}

export async function loadPropertyNetwork(client:unknown,owner:string):Promise<NetworkData>{
 const db=client as Client
 const [preferences,services,links,contacts,contactLinks]=await Promise.all([
  allRows(()=>db.from('property_network_areas').select<AreaPreference>('area,active').eq('owner_id',owner).order('area')),
  allRows(()=>db.from('property_network_services').select<PropertyService>('area,service_key,name,status').eq('owner_id',owner).order('area').order('service_key')),
  allRows(()=>db.from('property_network_providers').select<ProviderLink>('area,service_key,provider_id').eq('owner_id',owner).order('area').order('service_key').order('provider_id')),
  allRows(()=>db.from('property_network_contacts').select<PropertyContact>('id,name,phone,email,note').eq('owner_id',owner).order('name').order('id')),
  allRows(()=>db.from('property_network_contact_links').select<ContactLink>('area,service_key,contact_id').eq('owner_id',owner).order('area').order('service_key').order('contact_id')),
 ])
 const people=await loadPeople(db,links.map(link=>link.provider_id))
 return normalizePropertyNetwork({preferences,services,links,people,contacts,contactLinks})
}

export async function discoverPropertyProviders(client:unknown,owner:string,category:string,kind:ListingKind='service'){
 const db=client as Client
 const listings=await allRows(()=>db.from('services_public').select<{provider_id:string}>('provider_id')
  .eq('is_active',true).eq('kind',kind).eq('category',category).is('closed_at',null).order('id'))
 return loadPeople(db,listings.map(row=>row.provider_id).filter(id=>id!==owner))
}

export async function setPropertyArea(client:unknown,owner:string,area:AreaId,active:boolean){
 forgetPropertyNetworkCache()
 const {error}=await (client as Client).from('property_network_areas').upsert({owner_id:owner,area,active})
 if(error)throw error
}

export async function savePropertyService(client:unknown,owner:string,service:PropertyService,createOnly=false){
 forgetPropertyNetworkCache()
 const {error}=await (client as Client).from('property_network_services').upsert({...service,owner_id:owner},{ignoreDuplicates:createOnly})
 if(error)throw error
}

export async function setPropertyProvider(client:unknown,owner:string,service:PropertyService,providerId:string,link:boolean){
 forgetPropertyNetworkCache()
 const db=client as Client
 const {error}=link
  ?await db.rpc('link_property_network_provider',{p_area:service.area,p_service:service.service_key,p_name:service.name,p_provider:providerId})
  :await db.from('property_network_providers').delete().eq('owner_id',owner).eq('area',service.area)
   .eq('service_key',service.service_key).eq('provider_id',providerId)
 if(error)throw error
}

// `id` comes from the caller so a retried save cannot create a duplicate.
export async function createPropertyContact(client:unknown,owner:string,id:string,input:PropertyContactInput){
 forgetPropertyNetworkCache()
 const {error}=await (client as Client).from('property_network_contacts').upsert({id,owner_id:owner,...contactRow(input)},{ignoreDuplicates:true})
 if(error)throw error
}

export async function updatePropertyContact(client:unknown,owner:string,id:string,input:PropertyContactInput){
 forgetPropertyNetworkCache()
 const {error}=await (client as Client).from('property_network_contacts').update(contactRow(input)).eq('owner_id',owner).eq('id',id)
 if(error)throw error
}

export async function deletePropertyContact(client:unknown,owner:string,id:string){
 forgetPropertyNetworkCache()
 const {error}=await (client as Client).from('property_network_contacts').delete().eq('owner_id',owner).eq('id',id)
 if(error)throw error
}

export async function setPropertyContact(client:unknown,owner:string,service:PropertyService,contactId:string,link:boolean){
 forgetPropertyNetworkCache()
 const db=client as Client
 const {error}=link
  ?await db.rpc('link_property_network_contact',{p_area:service.area,p_service:service.service_key,p_name:service.name,p_contact:contactId})
  :await db.from('property_network_contact_links').delete().eq('owner_id',owner).eq('area',service.area)
   .eq('service_key',service.service_key).eq('contact_id',contactId)
 if(error)throw error
}

// "They've joined": the member takes over every service the contact covers and
// the contact is deleted, in one transaction.
export async function replacePropertyContact(client:unknown,contactId:string,providerId:string){
 forgetPropertyNetworkCache()
 const {error}=await (client as Client).rpc('replace_property_network_contact',{p_contact:contactId,p_provider:providerId})
 if(error)throw error
}

// ---------------------------------------------------------------------------
// Simpler setup: three choices per service, onboarding, progress and gaps.

export type PropertyChoice='sorted'|'help'|'na'
// What a stored status shows as. Unset services show no choice.
// Which "Who does it?" panel is open for a service. Always real booleans: these
// feed accessibilityState, and Android's renderer rejects null there (the whole
// React host is torn down and the screen goes white).
export function propertyPickerState(state:{picker:string;pickerMode:string;replacing:unknown},serviceKey:string){
 const here=state.picker===serviceKey
 const replacingHere=here&&!!state.replacing
 return {replacingHere,providerOpen:here&&(state.pickerMode==='provider'||replacingHere),contactOpen:here&&state.pickerMode==='contact'&&!replacingHere}
}
export function propertyServiceChoice(status:ServiceStatus|null|undefined):PropertyChoice|null{
 if(status==='sorted'||status==='self'||status==='has_provider')return 'sorted'
 if(status==='needs_help')return 'help'
 if(status==='irrelevant')return 'na'
 return null
}
// The status to save when a choice is tapped: tapping the current choice clears it,
// except Sorted when someone does it (Me, a provider or a private contact): that
// keeps the status and links. Those are removed with Me or Remove link instead.
// `assigned` is how many providers and contacts are linked to the service.
export function propertyChoiceStatus(current:ServiceStatus|null|undefined,choice:PropertyChoice,assigned=0):ServiceStatus|null{
 if(propertyServiceChoice(current)===choice)
  return choice==='sorted'&&(current!=='sorted'||assigned>0)?current??null:null
 return choice==='sorted'?'sorted':choice==='help'?'needs_help':'irrelevant'
}
// "Who does it?" Me → self; a member or a private contact → has_provider (set by the
// link RPCs). Tapping Me again, or removing the last link, goes back to plain sorted.
export const propertyWhoMeStatus=(current:ServiceStatus|null|undefined):ServiceStatus=>current==='self'?'sorted':'self'
export const propertyStatusAfterUnlink=(current:ServiceStatus|null|undefined,remainingLinks:number):ServiceStatus|null|undefined=>
 current==='has_provider'&&remainingLinks===0?'sorted':current

// First visit: no saved area rows means the member hasn't set up yet.
export const propertySetupStarted=(data:Pick<NetworkData,'preferences'>)=>(data.preferences??[]).length>0
// Saves every area in one call: the chosen ones active, the rest hidden (their
// services and links are kept for when they come back).
export async function savePropertyAreas(client:unknown,owner:string,active:readonly string[]){
 forgetPropertyNetworkCache()
 const rows=SUPPORT_AREAS.map(area=>({owner_id:owner,area:area.id,active:active.includes(area.id)}))
 const {error}=await (client as Client).from('property_network_areas').upsert(rows)
 if(error)throw error
}

type AreaView=ReturnType<typeof propertyAreas>[number]
// Bulk "All sorted" / "None of this applies": only services with no status change.
export function propertyBulkServices(services:readonly PropertyService[],status:ServiceStatus){
 const unset=services.filter(service=>!service.status)
 return {updates:unset.map(service=>({...service,status})),kept:services.length-unset.length}
}
// Bulk button words: "All sorted" while nothing is answered, then "Rest are
// sorted" so it is clear answered services (and their helpers) don't change.
export const propertyBulkLabel=(status:ServiceStatus,answered:number)=>
 status==='sorted'?(answered?'Rest are sorted':'All sorted'):(answered?"Rest don't apply":'None of this applies')
export function propertyBulkMessage(updated:number,kept:number,status:ServiceStatus){
 const label=status==='sorted'?PROPERTY_STATUS_LABELS.sorted:PROPERTY_STATUS_LABELS.na
 const kept_=kept===1?' Your other answer stays as it was.':kept>1?' Your other '+kept+' answers stay as they were.':''
 return updated+' '+(updated===1?'service':'services')+' marked '+label+'.'+kept_
}
export async function savePropertyServices(client:unknown,owner:string,services:readonly PropertyService[]){
 forgetPropertyNetworkCache()
 if(!services.length)return
 const {error}=await (client as Client).from('property_network_services').upsert(services.map(service=>({...service,owner_id:owner})))
 if(error)throw error
}

// One area card: counts, the tag and the summary line.
// One set of words for a service's state, used by the list, the checklist and
// the summaries: Sorted, Needs help, N/A, and To check for unanswered ones.
export const PROPERTY_STATUS_LABELS={sorted:'Sorted',help:'Needs help',na:'N/A',unset:'To check'} as const
export function propertyAreaProgress(area:Pick<AreaView,'services'>,who:readonly string[]=[]){
 const choices=area.services.map(service=>propertyServiceChoice(service.status))
 const sorted=choices.filter(choice=>choice==='sorted').length,help=choices.filter(choice=>choice==='help').length
 const na=choices.filter(choice=>choice==='na').length,total=area.services.length-na,left=total-sorted-help
 const started=choices.some(Boolean)
 const tag=help?help+' needs help':!started?'Not started':left===0?'All sorted':left+' to check'
 const tone:'help'|'done'|'neutral'=help?'help':started&&left===0?'done':'neutral'
 const names=who.length>2?who.slice(0,2).join(', ')+' +'+(who.length-2):who.join(', ')
 const counts=[sorted?sorted+' sorted':'',help?help+' needs help':'',left?left+' to check':''].filter(Boolean).join(' · ')
 const summary=started?(counts||'Nothing to check')+(names?' · '+names:''):left+' to check · tap to set up, about 30 seconds'
 return {sorted,help,na,left,total,started,tag,tone,summary}
}
// One icon per state, used beside the words everywhere a status shows, so the
// state never depends on colour alone (Ionicons names).
export const PROPERTY_STATUS_ICONS={sorted:'checkmark-circle',help:'alert-circle',na:'remove-circle-outline',unset:'ellipse-outline'} as const
export const propertyToneIcon=(tone:'help'|'done'|'neutral')=>
 tone==='help'?PROPERTY_STATUS_ICONS.help:tone==='done'?PROPERTY_STATUS_ICONS.sorted:PROPERTY_STATUS_ICONS.unset
// A diagram node's status lines (two at most, to fit the node): needs help and
// to check counts, or All sorted; then the linked providers when there is room.
export function propertyNodeStatus(area:Pick<AreaView,'services'|'linkedCount'>){
 const progress=propertyAreaProgress(area)
 const lines:{tone:'help'|'unset'|'sorted'|'linked';icon:string;label:string}[]=[]
 if(progress.help)lines.push({tone:'help',icon:PROPERTY_STATUS_ICONS.help,label:progress.help+' '+PROPERTY_STATUS_LABELS.help.toLowerCase()})
 if(progress.left)lines.push({tone:'unset',icon:PROPERTY_STATUS_ICONS.unset,label:progress.left+' '+PROPERTY_STATUS_LABELS.unset.toLowerCase()})
 if(!lines.length)lines.push({tone:'sorted',icon:PROPERTY_STATUS_ICONS.sorted,label:progress.total?'All sorted':'Nothing to check'})
 if(lines.length<2&&area.linkedCount)lines.push({tone:'linked',icon:'people-outline',label:area.linkedCount+(area.linkedCount===1?' provider':' providers')})
 return lines
}
// Who covers an area: "You" when the owner does something, then members and contacts.
export function propertyAreaWho(data:NetworkData,area:Pick<AreaView,'id'|'services'>){
 const names:string[]=[]
 if(area.services.some(service=>service.status==='self'))names.push('You')
 for(const service of area.services){
  for(const person of linkedPropertyProviders(data,service))names.push(propertyProviderName(person))
  for(const contact of linkedPropertyContacts(data,service))names.push(contact.name)
 }
 return [...new Set(names)]
}
// Everything marked Need help across the areas on the property, in area order.
export function propertyGaps(areas:readonly AreaView[]){
 return areas.filter(area=>area.active).flatMap(area=>area.services.filter(service=>service.status==='needs_help').map(service=>({area,service})))
}

// ---------------------------------------------------------------------------
// Grow the network from completed work.

// The part of the property a completed job or booking belongs to, by category.
// Where a category spans several areas the title picks one (via the services'
// search terms), otherwise the first. General Rural Help has no area.
export const PROPERTY_CATEGORY_AREAS:Readonly<Record<string,readonly AreaId[]>>={
 'Fencing & Gates':['fencing'],
 'Animals & Farm Sitting':['livestock','sitting'],
 'Water & Drainage':['septic','water','access'],
 'Spraying & Pest Control':['spraying','land'],
 'Land & Vegetation':['land','trees'],
 'Cropping, Hay & Feed':['feed','land','livestock'],
 'Earthworks & Driveways':['access'],
 'Machinery & Repairs':['machinery'],
 'Buildings & Maintenance':['upkeep'],
 'Transport & Delivery':['access','water','feed','trees'],
 'Property & House Sitting':['sitting'],
 // Hire and for-sale listings use their own categories.
 'Machinery':['machinery'],
 'Implements':['machinery'],
 'Hay & baleage':['feed'],
 'Feed & supplement':['feed'],
}
// The catch-all service where an area has one (e.g. "Fix the shed door").
const PROPERTY_AREA_FALLBACK:Partial<Record<AreaId,string>>={upkeep:'suggested-3'}
// Areas offered only when the title uses one of their words, and then instead of
// the category's other areas ("Septic pump repair" is not a water pump).
const PROPERTY_AREA_WORDS:Partial<Record<AreaId,readonly string[]>>={septic:['septic','wastewater','effluent']}
// Too broad to guess from the category alone: only offered when the title matches.
const TITLE_REQUIRED=new Set(['Transport & Delivery'])

const words=(value:string)=>' '+value.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('en-NZ').replace(/[^a-z0-9]+/g,' ').trim()+' '
export type PropertyWork={category:string|null|undefined;kind?:string|null;title?:string|null}
export type PropertyWorkTarget={area:AreaId;service_key:string;name:string}

export function propertyWorkTarget(work:PropertyWork):PropertyWorkTarget|null{
 const mapped=PROPERTY_CATEGORY_AREAS[work.category??'']
 if(!mapped?.length)return null
 const title=words(work.title??'')
 const named=mapped.filter(id=>PROPERTY_AREA_WORDS[id]?.some(word=>title.includes(words(word))))
 const areas=named.length?named:mapped.filter(id=>!PROPERTY_AREA_WORDS[id])
 const definitions=(id:AreaId)=>SUPPORT_AREAS.find(area=>area.id===id)!.services as readonly ServiceDef[]
 const target=(area:AreaId,service:ServiceDef)=>({area,service_key:service.key,name:service.name})
 // 1. A service whose search terms (or name) appear in the title.
 for(const area of areas){
  for(const service of definitions(area)){
   const terms=[...(PROPERTY_NEEDS[area]?.[service.key]?.terms??[]),service.name]
   if(terms.some(term=>{const needle=words(term);return needle.trim()&&title.includes(needle)}))return target(area,service)
  }
 }
 if(TITLE_REQUIRED.has(work.category??''))return null
 // 2. Otherwise the first service in the first area of the same kind and category.
 const kind=work.kind||'service'
 const first=definitions(areas[0])
 const fallback=PROPERTY_AREA_FALLBACK[areas[0]]
 const match=first.find(service=>service.key===fallback&&(service.kind??'service')===kind&&service.category===work.category)
  ??first.find(service=>(service.kind??'service')===kind&&service.category===work.category)
  ??first.find(service=>(service.kind??'service')===kind)??first[0]
 return target(areas[0],match)
}

type Dismissal={provider_id:string;area:string}
export type PropertySuggestion=PropertyWorkTarget&{areaLabel:string;providerId:string}
// What to offer after completed work, or null: nothing maps, the provider is
// already in the network for that area, or the member said "Not now" before.
export function propertySuggestion(data:Pick<NetworkData,'links'>,dismissals:readonly Dismissal[],work:PropertyWork&{providerId:string|null|undefined}):PropertySuggestion|null{
 const target=propertyWorkTarget(work)
 const providerId=work.providerId
 if(!target||!providerId)return null
 if(dismissals.some(row=>row.provider_id===providerId&&row.area===target.area))return null
 if((data.links??[]).some(row=>row.provider_id===providerId&&row.area===target.area))return null
 return {...target,providerId,areaLabel:SUPPORT_AREAS.find(area=>area.id===target.area)!.label}
}
export const propertySuggestionText=(providerName:string,suggestion:Pick<PropertySuggestion,'areaLabel'>)=>
 'Add '+providerName+' to your property network for '+suggestion.areaLabel+'?'

// The "add to your property network?" prompt on booking and job pages needs 7
// property_network_* reads. In the browser and the app they are read once per
// member and kept for 5 minutes (so moving between pages doesn't repeat them);
// any change to the network clears it. Never cached on the server, where one
// process serves many requests.
export const PROPERTY_SUGGESTION_CACHE_MS=5*60_000
type SuggestionState=Awaited<ReturnType<typeof fetchPropertySuggestionState>>
const suggestionCache=new Map<string,{at:number;state:Promise<SuggestionState>}>()
const canCache=()=>typeof window!=='undefined'
export function forgetPropertyNetworkCache(){suggestionCache.clear()}
export function loadPropertySuggestionState(client:unknown,owner:string,now=Date.now()):Promise<SuggestionState>{
 if(!canCache())return fetchPropertySuggestionState(client,owner)
 const hit=suggestionCache.get(owner)
 if(hit&&now-hit.at<PROPERTY_SUGGESTION_CACHE_MS)return hit.state
 const state=fetchPropertySuggestionState(client,owner)
 suggestionCache.set(owner,{at:now,state})
 // A failed read isn't kept: the next page tries again.
 state.catch(()=>{if(suggestionCache.get(owner)?.state===state)suggestionCache.delete(owner)})
 return state
}
async function fetchPropertySuggestionState(client:unknown,owner:string){
 const db=client as Client
 const [network,dismissals,prompts]=await Promise.all([
  loadPropertyNetwork(client,owner),
  allRows(()=>db.from('property_network_suggestion_dismissals').select<Dismissal>('provider_id,area').eq('owner_id',owner).order('area')),
  allRows(()=>db.from('property_network_prompt_state').select<PromptState>('prompted_at,work_key').eq('owner_id',owner).order('owner_id')),
 ])
 return {network,dismissals,prompt:prompts[0]??null}
}

// The prompt goes quiet for 30 days (per member, any provider) once it has been
// shown and then dismissed or ignored. property_network_prompt_state keeps when
// it was last shown and on which work: reloading that same booking or job keeps
// showing it until they answer; "Not now" (work_key null) hides it everywhere.
export const PROPERTY_PROMPT_QUIET_DAYS=30
export type PromptState={prompted_at:string;work_key:string|null}
const quiet=(state:PromptState|null,now:number)=>{
 const at=state?new Date(state.prompted_at).getTime():NaN
 return Number.isFinite(at)&&now-at<PROPERTY_PROMPT_QUIET_DAYS*86_400_000
}
export function propertyPromptSuppressed(state:PromptState|null,workKey:string,now=Date.now()){
 return quiet(state,now)&&state!.work_key!==workKey
}
async function savePromptState(client:unknown,owner:string,row:{prompted_at:string;work_key:string|null}){
 const {error}=await (client as Client).from('property_network_prompt_state').upsert({owner_id:owner,...row})
 if(error)throw error
 // Keep the cached state in step instead of reading it all again.
 const hit=suggestionCache.get(owner)
 if(hit)hit.state=hit.state.then(state=>({...state,prompt:{prompted_at:row.prompted_at,work_key:row.work_key}}))
}
// Shown on this work: starts the quiet period (unless it's already running for this work).
export async function notePropertyPromptShown(client:unknown,owner:string,workKey:string,state:PromptState|null,now=Date.now()){
 if(quiet(state,now)&&state!.work_key===workKey)return
 await savePromptState(client,owner,{prompted_at:new Date(now).toISOString(),work_key:workKey})
}
// "Not now": quiet for 30 days from now, on every page.
export const notePropertyPromptDismissed=(client:unknown,owner:string,now=Date.now())=>
 savePromptState(client,owner,{prompted_at:new Date(now).toISOString(),work_key:null})
// Added: they answered, so the next completed work may ask again.
export const notePropertyPromptAccepted=(client:unknown,owner:string)=>
 savePromptState(client,owner,{prompted_at:new Date(0).toISOString(),work_key:null})
// Accepting switches the area on if needed and links the provider (has_provider), in one transaction.
export async function acceptPropertySuggestion(client:unknown,suggestion:PropertySuggestion){
 forgetPropertyNetworkCache()
 const {error}=await (client as Client).rpc('accept_property_network_suggestion',
  {p_area:suggestion.area,p_service:suggestion.service_key,p_name:suggestion.name,p_provider:suggestion.providerId})
 if(error)throw error
}
// "Not now": never ask again for this provider and area.
export async function dismissPropertySuggestion(client:unknown,owner:string,suggestion:Pick<PropertySuggestion,'providerId'|'area'>){
 forgetPropertyNetworkCache()
 const {error}=await (client as Client).from('property_network_suggestion_dismissals')
  .upsert({owner_id:owner,provider_id:suggestion.providerId,area:suggestion.area},{ignoreDuplicates:true})
 if(error)throw error
}

// Home shows a line only once the network has something in it.
// Property Network items marked "Need help" (not jobs). One source for Home's
// "N things you need help with" line and its empty state, so they agree.
export function propertyNetworkHelpCount(data:NetworkData|null|undefined){
 return data?propertyGaps(propertyAreas(data)).length:0
}

// People (providers and private contacts) looking after an active area.
export function propertyNetworkPeopleCount(data:NetworkData|null|undefined){
 if(!data)return 0
 const active=new Set(propertyAreas(data).filter(area=>area.active).map(area=>area.id))
 return new Set([
  ...(data.links??[]).filter(row=>active.has(row.area)).map(row=>'member:'+row.provider_id),
  ...(data.contactLinks??[]).filter(row=>active.has(row.area)).map(row=>'contact:'+row.contact_id),
 ]).size
}

export function propertyNetworkHomeLines(data:NetworkData){
 const people=propertyNetworkPeopleCount(data)
 const help=propertyNetworkHelpCount(data)
 const lines:string[]=[]
 if(people)lines.push(people+(people===1?' person':' people')+' in your property network')
 if(help)lines.push(help+(help===1?' thing':' things')+' you need help with')
 return lines
}
