import {test} from 'node:test'
import assert from 'node:assert/strict'
import {inboxModel} from '../shared/propertyInbox.ts'
import {supplierActivity,supplierLinks} from '../shared/propertySuppliers.ts'

test('dashboard opens approved suppliers directly, preserves search and reuses the selected contact',async()=>{
 const calls=[]
 const db={
  from(table){
   calls.push(table)
   return {select(){return this},order(){return this},eq(key,value){assert.equal(value,{owner_id:'owner',contact_id:'one',status:'accepted'}[key]);return this},
    range(){return {data:table==='property_suppliers'?[
     {contact_id:'one',registered:null,preferred_for:'Gas',info:{reference:'005',category:'LPG'},person:{name:'Valley Gas',phone:'0800 123',email:'gas@example.org',note:'a'.repeat(200)}},
     {contact_id:'two',registered:null,info:{},person:{name:'Creek Water'}}]:[{details:{kind:'Provider',description:'a'.repeat(200)+' additional details'}}]}}}
  },
  rpc(name,args){calls.push(args);return {data:null}}
 }
 const m=inboxModel(db,{openSuppliers:true,owner:'owner',title:'Farm',newId:()=> 'key',contacts:[{id:'one',name:'Valley Gas'},{id:'other',name:'Saved contact'}]})
 await m.load()
 assert.deepEqual(calls,['property_suppliers'])
 assert.equal(m.view().heading,'My Suppliers')
 assert.equal(m.view().count,2)
 assert.equal(m.view().cards[1].title,'Creek Water')
 const search=m.view().cards[0].fields[0]
 search.set('absent')
 assert.equal(m.view().cards[1].title,'No matching suppliers')
 search.set('lpg 005')
 assert.equal(m.view().cards.length,2)
 m.view().cards[1].openSupplier()
 await new Promise(resolve=>setImmediate(resolve))
 assert.match(m.view().cards[0].text,/Account reference · 005/)
 assert.match(m.view().cards[0].text,/additional details/)
 assert.match(m.view().cards[0].note,/Preferred for Gas/)
 m.view().cards[0].actions[0].press()
 m.view().nav[0].press()
 m.view().nav[0].press()
 assert.equal(m.view().cards[0].fields[0].value,'lpg 005')
 m.view().cards[0].actions.find(a=>a.label==='From My People').press()
 assert.deepEqual(m.view().cards.slice(1).map(c=>c.title),['Saved contact'])
 m.view().cards[1].openSupplier()
 await m.view().cards.at(-1).actions[0].press()
 assert.equal(m.view().heading,'Property Inbox')
 assert.equal(calls[2].op,'manual')
 assert.equal(calls[2].args.details.kind,'Provider update')
 assert.equal(calls[2].args.details.provider,'Saved contact')
})
test('history uses supplier ids, excludes pending items and counts only recorded expenses by currency',()=>{
 const supplier={id:'one',registered:'profile'}
 const invoice={contact_id:'one',status:'accepted',details:{kind:'Invoice received',title:'Gas',day:'2026-10-02',currency:'NZD'},expense:10.55}
 const {entries,spending}=supplierActivity(supplier,[invoice,{...invoice,status:'pending'},{...invoice,contact_id:'other'},
  {...invoice,details:{...invoice.details,currency:'USD'},expense:1},
  {...invoice,expense:null,work_id:'work',details:{...invoice.details,kind:'Maintenance completed'}}],
  [{id:'work',contact:'one',completed:true},{id:'job',provider:'profile',completed:true,day:'2026-12-01',name:'Later job'}])
 assert.equal(spending,'NZD 10.55 · USD 1.00')
 assert.equal(entries.length,4)
 assert.equal(entries[0].title,'Later job')
})
test('reorder only opens a draft and cannot inject recipients from saved details',()=>{
 const links=supplierLinks({email:'gas@example.org',account:'abc&bcc=test',phone:'0800 123 456'})
 assert.equal(links[0].href,'tel:0800123456')
 assert.ok(links.at(-1).href.startsWith('mailto:gas@example.org?subject=Reorder'))
 assert.ok(!links.at(-1).href.includes('&bcc='))
 assert.deepEqual(supplierLinks({email:'gas@example.org?bcc=other@example.org'}),[])
})
