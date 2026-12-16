import test from 'node:test'
import assert from 'node:assert/strict'
import {equipmentProgress,seasonalIdea,searchHistory,propertyPreferences} from '../shared/propertyWeek.ts'
import {fresh,view,nzToday} from '../shared/maintenance.ts'
import {supplies,supplierLinks} from '../shared/propertySuppliers.ts'
import {inboxModel} from '../shared/propertyInbox.ts'

test('summer spans December to February and a hidden suggestion stays hidden across New Year',()=>{
 const areas=[{id:'water'}]
 const idea=seasonalIdea('2026-12-31',areas,[])
 assert.equal(idea.area,'water')
 assert.equal(seasonalIdea('2027-01-01',areas,[],idea.key),undefined)
 assert.equal(seasonalIdea('2027-02-28',areas,[{name:idea.name}]),undefined)
 assert.equal(seasonalIdea('2027-03-01',areas,[]),undefined)
 assert.equal(seasonalIdea('2027-12-01',areas,[],idea.key).season,'Summer')
})

test('weekly review includes overdue tasks and meter checks through the seventh day',()=>{
 const task=day=>fresh({day,name:'Gutters'})
 const tractor=fresh({name:'Tractor',day:'2028-01-01',hours:'320',targetHours:'500',readOn:'2027-02-07',checkMonths:'1'})
 const s={today:'2027-03-01',rows:[task('2027-03-08'),tractor,task('2027-02-28')],tab:'Home'}
 assert.deepEqual(view(s).week.map(t=>t.name),['Gutters','Tractor'])
 const history=[{hours:'250',day:'2027-01-02'}]
 assert.equal(equipmentProgress(tractor,history).percent,28)
 assert.equal(equipmentProgress({...tractor,hours:'501'},history).percent,100)
})

test('weekly opt in leaves reminder and seasonal settings alone',async()=>{
 const writes=[]
 const db={from:()=>({upsert(v){writes.push(v);return {select:()=>({single:()=>({data:v})})}}})}
 await propertyPreferences(db,'owner',{weekly_enabled:true})
 assert.deepEqual(writes,[{weekly_enabled:true,owner_id:'owner'}])
})

test('history searches across records, keeps only one copy of linked work and supports filters',()=>{
 const work={name:'Mower',notes:'New battery',day:'2026-11-30'}
 const gas={details:{title:'LPG refill',kind:'Purchase',day:'2026-12-01',provider:'Hill Gas'}}
 const items=[gas,{...gas,work_id:'existing'}]
 assert.deepEqual(searchHistory([work],items,'','All'),[gas,work])
 assert.deepEqual(searchHistory([work],items,'HILL lpg','Supplies'),[gas])
 assert.deepEqual(searchHistory([work],items,'battery','Work'),[work])
 assert.deepEqual(searchHistory([work],items,'battery','Other'),[])
})

test('reorder drafts and estimates only use confirmed past supplies from this supplier',()=>{
 const supplier={id:'a',details:{email:'orders@example.org'}}
 const delivery=day=>({contact_id:'a',status:'accepted',details:{day,title:'LPG & gas',quantity:'2 × 45 kg',kind:'Delivery completed'}})
 const event=delivery('2026-12-01')
 const rows=[event,event,delivery('2026-12-11'),delivery('2027-01-01'),{...event,contact_id:'b'},{...event,status:'pending'}]
 assert.equal(supplies(supplier,rows,'2026-12-21')[0].estimate,'')
 const [item]=supplies(supplier,[...rows,delivery('2026-12-21')],'2026-12-21')
 assert.equal(item.estimate,'2026-12-31')
 const draft=supplierLinks(supplier.details,item.latest).at(-1)
 assert.match(decodeURIComponent(draft.href),/LPG & gas · 2 × 45 kg/)
})

function quickModel(duplicate=false){
 let n=0
 const calls=[]
 const db={from(){return {select(){return this},eq(){return this},order(){return this},range(){return {data:[]}}}},
 rpc(name,args){calls.push({name,args});return name==='property_request'?{data:'manual-id'}:{error:duplicate?{code:'P0001'}:null}}}
 const m=inboxModel(db,{owner:'owner',quick:true,newId:()=>String(++n)})
 const field=label=>m.view().cards[0].fields.find(f=>f.label.startsWith(label))
 return {m,field,calls,save:()=>m.view().cards[0].actions[0].press()}
}
test('quick purchase validates cost and only confirms its own manual submission',async()=>{
 const {m,field,calls,save}=quickModel()
 await m.load()
 field('Record').set('Purchase')
 field('Item').set('LPG')
 field('Quantity').set('2 bottles')
 field('Cost').set('-1')
 await save()
 assert.equal(calls.length,0)
 field('Cost').set('180.50')
 await save()
 assert.deepEqual(calls[0].args.args.details,{kind:'Purchase',day:nzToday(),title:'LPG',quantity:'2 bottles',amount:'180.50',currency:'NZD'})
 assert.deepEqual(calls[1].args.items,[{id:'manual-id',revision:1,action:'accepted'}])
 assert.equal(m.snapshot().page,'Activities')
})
test('possible duplicate quick entries remain pending for review',async()=>{
 const {m,field,save}=quickModel(true)
 field('What happened').set('Changed the filter')
 await save()
 assert.equal(m.snapshot().page,'Review')
 assert.match(m.snapshot().notice,/match/)
})

test('supplier repeat entry reuses quantity without carrying cost and returns to the same supplier',async()=>{
 const supplier={contact_id:'s',person:{name:'Hill Gas',email:'gas@example.org'},info:{}}
 const record={id:'entry',contact_id:'s',status:'accepted',details:{kind:'Purchase',title:'LPG',day:nzToday(),amount:'120',quantity:'2 bottles'}}
 const db={from(table){return {select(){return this},eq(){return this},order(){return this},range(){return {data:[table==='property_suppliers'?supplier:record]}}}},
  rpc(name){return {data:name==='property_request'?'new-entry':null}}}
 let seed
 const m=inboxModel(db,{openSuppliers:true,owner:'owner',newId:()=> 'key',plan:v=>{seed=v}})
 await m.load()
 m.view().cards[1].openSupplier()
 await new Promise(resolve=>setImmediate(resolve))
 const action=label=>m.view().cards.flatMap(c=>c.actions||[]).find(a=>a.label===label).press()
 action('Plan reorder reminder')
 assert.equal(seed.contact,'s')
 assert.equal(seed.name,'Reorder LPG')
 action('Record another purchase')
 assert.equal(m.snapshot().draft.quantity,'2 bottles')
 assert.equal(m.snapshot().draft.amount,undefined)
 await action('Save entry')
 assert.equal(m.snapshot().page,'Supplier')
 assert.equal(m.view().cards[0].title,'Hill Gas')
})
