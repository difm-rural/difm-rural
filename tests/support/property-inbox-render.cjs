const fs=require('fs'),path=require('path')
const root=path.resolve('.expo/inbox-tools')
const deps=require('module').createRequire(path.join(root,'runner.cjs'))
const {chromium}=deps('playwright-core'),build=deps('esbuild').build
const suppliers=process.argv.includes('--suppliers')
;(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disable-background-networking']})
 try{
 for(const mobile of [false,true]){
 const page=await browser.newPage({viewport:mobile?{width:410,height:930}:{width:1060,height:920}})
 page.on('pageerror',e=>console.log(e.message))
 const name=mobile?'mobile':'web'
 const source=`
 import {createRoot} from 'react-dom/client'
 import {inboxModel} from '../../shared/propertyInbox'
 import {${mobile?'InboxContent':'InboxDialog'} as Screen} from '${mobile?'../../src/screens/PropertyInbox.js':'../../provider-web/src/app/my-property/inbox.tsx'}'
 const rows=[
 {id:'a',source:'email',details:{title:'Replacement LPG bottle ordered',kind:'Order placed',day:'2026-12-15',provider:'Rockgas',asset:'LPG Gas Supply',quantity:'1 × 45 kg',reference:'RG-128',confidence:'Suggested from email. Check dates and amounts.'}},
 {id:'b',source:'assistant',details:{title:'Annual water pump inspection',day:'2026-12-12',provider:'Valley Pumps',kind:'Inspection completed',amount:'185.00',currency:'NZD'}},
 {id:'c',source:'email',possible_duplicate:'a',details:{title:'LPG bottle order',day:'2026-12-15',provider:'Rockgas',kind:'Order placed'}}].map(r=>({...r,revision:1,status:'pending'}))
 const directory=['Coastal Gas','Hillside Rural Supplies','River Road Electrical','Valley Pumps','Willow Creek Water'].map((name,i)=>({
  contact_id:String(i),preferred_for:i===0?'Bottle delivery':null,info:{category:['LPG','Feed & seed','Electrical','Pump servicing','Water delivery'][i],account:'DEMO-00'+i},
  person:{name,email:'office@'+name.split(' ')[0].toLowerCase()+'.example.org',phone:'0800 555 00'+i}
 }))
 if(${suppliers})rows.push({id:'d',contact_id:'0',status:'accepted',expense:115,details:{title:'45 kg LPG refill',day:'2026-12-12',kind:'Invoice received',currency:'NZD',amount:'115.00'}})
 const db={from(table){return {select(){return this},eq(){return this},order(){return this},range(){return {data:table==='property_suppliers'?directory:rows}}}},rpc(name,{items}){for(const i of items)Object.assign(rows.find(r=>r.id===i.id),{status:i.action});return {data:null}}}
 const model=inboxModel(db,{openSuppliers:${suppliers},title:'Willow Creek Farm',owner:'test',newId:()=> 'key',close(){}})
 createRoot(document.querySelector('#app')).render(<Screen model={model}/>)
 `
 const out=await build({stdin:{contents:source,resolveDir:root,loader:'jsx'},bundle:true,write:false,jsx:'automatic',loader:{'.js':'jsx'},define:{'process.env.NODE_ENV':'"production"','__DEV__':'false'},alias:{'react-native':deps.resolve('react-native-web'),'react':path.join(root,'node_modules/react'),'react-dom':path.join(root,'node_modules/react-dom')},plugins:[{name:'offline',setup(b){b.onResolve({filter:/^@shared\//},a=>({path:path.resolve('shared',a.path.slice(8)+'.ts')}));b.onResolve({filter:/^@\/lib\/supabase/},()=>({path:'client',namespace:'fixture'}));b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:'export const createClient=()=>null'}))}}]})
 await page.setContent('<style>*{box-sizing:border-box}body{margin:0;background:#f5f8f5;font:16px Arial;--forest:#246347;--sage:#e3f2e9;--ink:#15362d} #app{display:flex;height:100vh;flex-direction:column} button{font:inherit}'+(mobile?'':fs.readFileSync('provider-web/src/app/my-property/maintenance.css','utf8'))+'</style><div id="app" class="mt"></div>')
 await page.addScriptTag({content:out.outputFiles[0].text})
 page.setDefaultTimeout(5000)
 if(suppliers){
  await page.getByText('Coastal Gas',{exact:true}).waitFor()
  await page.screenshot({path:'docs/my-suppliers-'+name+'.png'})
  await page.getByRole('textbox').fill('LPG')
  if(await page.getByText('Valley Pumps',{exact:true}).count())throw Error('Search did not filter')
  await page.getByText('Coastal Gas',{exact:true}).click()
  await page.getByText(/Recorded expenses/).waitFor()
  await page.getByText('Draft reorder',{exact:true}).waitFor()
  await page.getByText('Update or link',{exact:true}).click()
  await page.getByText('Cancel',{exact:true}).click()
  await page.getByText('‹ My Suppliers',{exact:true}).click()
  if(await page.getByRole('textbox').inputValue()!=='LPG')throw Error('Search lost')
  console.log(name+' supplier directory, search, activity, edit and back passed')
  continue
 }
 await page.getByText('Replacement LPG bottle ordered',{exact:true}).waitFor()
 await page.screenshot({path:'docs/property-inbox-'+name+'.png'})
 await page.getByText('Edit',{exact:true}).first().click()
 await page.getByText('Activity title',{exact:false}).first().waitFor()
 await page.getByText('Cancel',{exact:true}).click()
 await page.getByText('Select',{exact:true}).first().click()
 await page.getByText(/Accept selected/).first().click()
 await page.getByText('Activities',{exact:true}).click()
 await page.getByText('Show transaction',{exact:true}).click()
 await page.getByText('Replacement LPG bottle ordered',{exact:true}).waitFor()
 console.log(name+' review, edit, selection, history and transaction passed')
 }
 }finally{await browser.close()}
})()
