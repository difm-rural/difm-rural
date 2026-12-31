import test from 'node:test'
import assert from 'node:assert/strict'
import {baseTownError,serviceTowns,listingAvailability} from '../shared/listingAvailability.ts'
import {serviceAreaLocation} from '../shared/displayLocation.ts'
import {matchesListingSearch} from '../shared/findLocalHelp.ts'
import {previewCost,bookingCost} from '../shared/bookingDuration.ts'
import {bookingJobLocation} from '../shared/bookingLocation.ts'
import {savedBookingSummary} from '../shared/bookingLifecycleUx.ts'

test('service towns are searchable and do not move or widen the base map',()=>{
 const towns=serviceTowns('Waitoki, Wainui, WAINUI,  Te Kūiti','Waitoki')
 assert.equal(towns.value,'Wainui, Te Kūiti')
 const listing={location_name:'Waitoki',service_towns:towns.value,travel_range_km:25,discovery_latitude:-36.63,discovery_longitude:174.55}
 assert.ok(matchesListingSearch(listing,'kūiti'))
 const map=serviceAreaLocation(listing)
 assert.equal(map.areaQuery,'Waitoki')
 assert.equal(map.radiusM,25000)
 assert.match(map.caption,/Wainui, Te Kūiti/)
 assert.ok(baseTownError('Waitoki, Wainui',false))
 for(const invalid of ['12 Main Road','Main Road','a@b.com','A, B, C, D, E, F, G, H, I, J, K'])assert.ok(serviceTowns(invalid,'Waitoki').error)
})
test('working hours are only shown once when the same text was entered as availability',()=>{
 const copy=listingAvailability({availability_enabled:true,working_hours:'Mon to Fri',availability_message:' Mon to Fri '})
 assert.ok(copy.hours)
 assert.equal(copy.message,null)
})
test('three hours includes call-out once in preview, request and saved booking',()=>{
 const rate={kind:'service',pricing_type:'hourly',rate:50,unit_label:null,pricing_add_ons:[{label:'Call-out',amount:40,basis:'flat'},{label:'Optional',amount:20,optional:true},{amount:2,basis:'per_km'}]}
 assert.equal(previewCost(rate,3,150).total,190)
 assert.equal(bookingCost(rate,3,3,'hour',150).total,190)
 const summary=savedBookingSummary({quantity:3,pricing_snapshot:{version:1,...rate,base_amount:150}})
 assert.equal(summary.quantityLabel,'3 hours')
 assert.equal(summary.total,190)
 assert.equal(savedBookingSummary({quantity:2,service:{pricing_type:'per_unit',unit_label:'metre'}}).quantityLabel,'2 metres')
})
test('masked block descriptions never leave an empty hectare label or disclose directions',()=>{
 const result=bookingJobLocation({status:'pending',location_name:'Rodney ( ha lifestyle block)',location_note:'gate code'},'provider')
 assert.equal(result.address,'Near Rodney')
 assert.equal(result.note,null)
 assert.equal(result.location.areaQuery,'Rodney')
})

test('job gallery retries a failed photo lookup and only renders the returned media',async()=>{
 const {readFile}=await import('node:fs/promises')
 const {createRequire}=await import('node:module')
 const ts=createRequire(import.meta.url)('typescript')
 const vm=await import('node:vm')
 const source=await readFile(new URL('../src/components/JobPrimaryImage.js',import.meta.url),'utf8')
 const js=ts.transpile(source,{jsx:ts.JsxEmit.React,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022})
 const state=[]
 let cursor=0,requests=0,dependencies,cleanup
 const react={
  createElement:(type,props,...children)=>({type,props,children}),
  useState(initial){const i=cursor++;state[i]??=initial;return [state[i],v=>{state[i]=typeof v==='function'?v(state[i]):v}]},
  useEffect(fn,deps){if(JSON.stringify(deps)!==dependencies){cleanup?.();cleanup=fn();dependencies=JSON.stringify(deps)}},
 }
 const supabase={rpc:async(name,args)=>{
  assert.equal(name,'list_job_private_photos')
  assert.equal(args.p_job,'job')
  if(!requests++)throw Error('offline')
  return {data:[{id:'published'}]}
 }}
 const exports={}
 vm.runInNewContext(js,{exports,process:{env:{}},require:name=>name==='react'?{default:react,...react}:name==='react-native'?{Pressable:'Pressable',View:'View',Text:'Text'}:{supabase}})
 const render=()=>{cursor=0;return exports.JobPrivateGallery({jobId:'job',revision:1})}
 render()
 await new Promise(r=>setImmediate(r))
 const retry=render()
 assert.equal(retry.type,'Pressable')
 retry.props.onPress()
 render()
 await new Promise(r=>setImmediate(r))
 assert.equal(render().children[0][0].props.photoId,'published')
 assert.equal(requests,2)
 cleanup()
})
