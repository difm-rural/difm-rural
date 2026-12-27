import test from 'node:test'
import assert from 'node:assert/strict'
import {visits} from '../shared/business.ts'
import {businessReport,current,periods,reportFile,equipmentUsage,reportView} from '../shared/businessReports.ts'

const day='2028-01-02'
function fixture(){
 const d={
  settings:{name:'Kāmo Fencing'},customers:[{id:'a',name:'Jo',phone:'Private phone',notes:'Private info'}],connections:[],
  equipment:[{id:'t',name:'Tractor',due_date:'2028-02-01',reference:'Private serial'}],
  compliance:[{id:'c',name:'Inspection',due_date:'2027-12-31',equipment_id:'t'},{id:'exp',name:'Later',due_date:'2028-02-02'}],
  market:[{kind:'job',day,id:'linked',title:'Fencing',status:'accepted'},
   {kind:'booking',day,id:'b',title:'Water',status:'confirmed'},{kind:'booking',day,id:'x',title:'Review',status:'cancellation_requested'}],
  work:[
   {id:'1',completed:true,work_date:'2027-12-30',invoice_ref:'INV-1',invoice_date:'2027-12-31',invoice_amount:100.20,
    invoice_due:'2028-01-01',received_amount:60.10,documents:{payments:[{date:'2027-12-31',amount:10},{date:day,amount:50.1}]}},
   {id:'2',completed:true,work_date:day,invoice_date:day,invoice_amount:90,received_amount:90,actual_hours:1.25,work_area:'Kamo',
    equipment_id:'t',machine_use:{hours:1},documents:{payments:[{date:'2028-02-01',amount:60}]}},
   {id:'3',completed:true,day,work_area:' kamo ',customer_id:null,actual_hours:2.5,agreed_amount:30,invoice_amount:30,invoice_date:day,documents:{invoice:{status:'Draft'}}},
   {id:'4',completed:true,day,entry_type:'followup'},
   {id:'5',day,source_job_id:'linked'},
   {id:'6',day:null,week_of:'2028-01-03'},
   {id:'7',day:'2028-02-02'},
   {id:'8',day:'2028-02-01',completed:true,invoice_amount:45,invoice_ref:'INV-2',customer_id:'a'}
  ].map(w=>({entry_type:'work',customer_id:'a',notes:'Private notes',location:'Private address',map_pin:'Private pin',title:'=1+1,"Mow"',...w}))
 }
 const all=visits(d)
 return {d,all,report:(name,annual=false,usage)=>businessReport(d,all,day,day,annual,name,usage)}
}
test('payment periods cross invoice years, omit legacy undated receipts and distinguish current balances',()=>{
 const {report}=fixture()
 const r=report('Overview')
 assert.deepEqual(r.rows.map(x=>[x.cells.Jobs,x.cells['Cash NZD'],x.cells['Invoiced NZD']]),[[2,50.1,90],[1,10,100.2],[0,0,0]])
 assert.match(r.warning,/\$30 in undated receipts/)
 assert.equal(report('Payments').rows[0].cells.Invoice,'INV-1')
 assert.equal(report('Overview',true).rows[0].cells['Cash NZD'],110.1)
 assert.equal(report('Invoices').rows[0].cells['Balance NZD'],0)
 assert.deepEqual(report('Outstanding').rows.map(r=>r.cells['Balance NZD']),[40.1,45])
 assert.equal(report('Outstanding').rows[0].cells.Status,'Overdue')
 assert.deepEqual(report('To invoice').rows.map(r=>r.visit.id),['3'])
})
test('repeat clients, area hours, scheduled work and renewals use distinct time windows',()=>{
 const {report}=fixture()
 assert.equal(report('Customers').rows[0].cells.Repeat,'Yes')
 assert.equal(report('Areas').rows[0].cells['Labour hours'],3.75)
 assert.equal(report('Areas').rows.length,1)
 assert.deepEqual(report('Forward work').rows.map(r=>r.visit.id).sort(),['5','b'])
 assert.deepEqual(report('Renewals').rows.map(r=>r.id),['c','t'])
 assert.equal(report('Machine use').rows[0].cells['Machine hours'],1)
 const full=report('Machine use',false,[{machine_id:'t',hours:1},{machine_id:'t',hours:0.25,cost:33}])
 assert.equal(full.rows[0].cells['Machine hours'],1.25)
 assert.equal(full.rows[0].cells['Costs NZD'],33)
})
test('machine report requests only business usage for the owner, across pages and calendar boundaries',async()=>{
 const calls=[]
 const q={select(...a){calls.push(a);return this},order(){return this},eq(...a){calls.push(a);return this},gte(...a){calls.push(a);return this},lt(...a){calls.push(a);return this},
  range(start){return {data:Array(start?1:500).fill({machine_id:'t',hours:1})}}}
 const logs=await equipmentUsage({from:name=>{assert.equal(name,'equipment_log');return q}},'owner',day,true)
 assert.equal(logs.length,501)
 assert.deepEqual(calls.slice(0,5),[['machine_id,hours,cost'],['owner_id','owner'],['side','Business'],['day','2028-01-01'],['day','2029-01-01']])
 const {d,all}=fixture()
 const snapshot={diary:d,anchor:day,annual:true,logs}
 assert.ok(reportView(d,all,day,day,false,'Machine use',false,snapshot).loading)
 const local=reportView(d,all,day,day,true,'Machine use',true,snapshot)
 assert.match(local.warning,/Device snapshot/)
 assert.equal(local.rows[0].cells['Machine hours'],1)
})
test('reports export only displayed data and escape formulas and quotes in CSV',()=>{
 const {report}=fixture()
 for(const name of [...periods,...current]){
  const r=report(name)
  const csv=reportFile(r,'CSV'),pdf=reportFile(r,'PDF')
  assert.doesNotMatch(csv.content,/Private /)
  assert.match(pdf.content,/^%PDF-1\.4/)
  assert.ok(pdf.content.endsWith('%%EOF\n'))
  assert.doesNotMatch(pdf.content,new RegExp(Buffer.from('Private address').toString('hex')))
 }
 const text=reportFile(report('Payments'),'CSV').content
 assert.match(text,/"'=1\+1,""Mow"""/)
 assert.match(text,/,50\.1\r\n/)
 assert.doesNotMatch(text,/INV-2/)
})

test('no-charge work is distinct from missing prices in the to-invoice report',()=>{
 const {all,report}=fixture()
 const work=all.find(w=>w.id==='3')
 work.invoice_amount=null
 work.agreed_amount=0
 assert.equal(report('To invoice').rows.length,0)
 work.agreed_amount=null
 assert.equal(report('To invoice').rows.length,1)
})
