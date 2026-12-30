import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import vm from 'node:vm'
import * as agreedPrice from '../shared/agreedPrice.ts'
import {chatEventText,isChatEvent} from '../shared/chatEvents.ts'
const {agreedPriceLine,canSetAgreedPrice,estimateLabel,hasAgreedPrice,materialsLabel,parseAgreedAmount}=agreedPrice
const require=createRequire(import.meta.url),ts=require('typescript')
const webRequire=createRequire(new URL('../provider-web/package.json',import.meta.url))
const React=webRequire('react'),jsx=webRequire('react/jsx-runtime'),{renderToStaticMarkup}=webRequire('react-dom/server')

const agreed={status:'confirmed',agreed_price:'450.00',agreed_price_note:'Posts and wire',agreed_price_materials_included:true,agreed_price_set_by:'pat',agreed_price_set_at:'2026-12-11T01:00:00Z'}

test('agreed price line, materials and the estimate label',()=>{
 assert.equal(agreedPriceLine(agreed,'Pat Provider'),'Agreed price $450 · set by Pat Provider · 11 Dec 2026')
 assert.equal(materialsLabel(true),'Materials included')
 assert.equal(materialsLabel(false),'Materials extra')
 assert.equal(materialsLabel(null),null)
 assert.equal(estimateLabel({}),'Estimate')
 assert.equal(estimateLabel(agreed),'Original estimate')
 assert.equal(hasAgreedPrice({agreed_price:null}),false)
})

test('either person can set it once the booking is confirmed',()=>{
 for(const status of ['confirmed','in_progress','completed']){
  assert.equal(canSetAgreedPrice({status},'provider'),true)
  assert.equal(canSetAgreedPrice({status},'requester'),true)
 }
 for(const status of ['pending','quote_sent','cancelled','withdrawn'])assert.equal(canSetAgreedPrice({status},'provider'),false)
 assert.equal(canSetAgreedPrice({status:'confirmed'},null),false)
})

test('amount parsing',()=>{
 assert.equal(parseAgreedAmount('450'),450)
 assert.equal(parseAgreedAmount('$1,200.50'),1200.5)
 assert.equal(parseAgreedAmount('450 NZD'),450)
 for(const bad of ['','0','-5','abc','4.555','1000000'])assert.equal(parseAgreedAmount(bad),null,bad)
})

test('agreed price chat lines read as status lines naming who set it',()=>{
 const set='Agreed price set: $450 NZD (materials included).\nPosts and wire'
 assert.ok(isChatEvent(set))
 assert.equal(chatEventText(set,false,'Pat Provider'),'Pat Provider set the agreed price: $450 NZD (materials included).\nPosts and wire')
 assert.equal(chatEventText('Agreed price changed: $450 → $420.50 NZD (materials extra).',true,'Rita'),'You changed the agreed price: $450 → $420.50 NZD (materials extra).')
 assert.equal(chatEventText('Agreed price set? Not yet',false,'Pat'),null)
})

// Web section.
const source=ts.transpileModule(await readFile(new URL('../provider-web/src/components/work/agreed-price.tsx',import.meta.url),'utf8'),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
const mod={exports:{}}
const ActionForm=({label,children})=>React.createElement('form',null,children,React.createElement('button',null,label))
vm.runInNewContext(source,{exports:mod.exports,String,Number,require(name){
 if(name==='react/jsx-runtime')return jsx
 if(name==='@/components/action-form')return {ActionForm}
 if(name==='@/app/bookings/agreed-price-actions')return {setBookingAgreedPrice:async()=>({error:''})}
 if(name==='@shared/formatting')return {formatMoney:n=>'$'+n}
 if(name==='@shared/agreedPrice')return agreedPrice
 throw Error(name)
}})
const render=props=>renderToStaticMarkup(React.createElement(mod.exports.AgreedPriceSection,{bookingId:'b1',role:'requester',otherFirst:'Pat Provider',...props}))

test('web: either person sees and can change the agreed price; nothing before confirmation',()=>{
 let html=render({booking:agreed,setByName:'Pat Provider'})
 assert.match(html,/<strong>Agreed price \$450 · set by Pat Provider · 11 Dec 2026<\/strong>/)
 assert.match(html,/Materials included/)
 assert.match(html,/Change agreed price/)
 assert.match(html,/name="amount"[^>]*value="450"/)
 html=render({booking:{status:'confirmed'},role:'provider'})
 assert.match(html,/Set agreed price/)
 assert.equal(render({booking:{status:'pending'}}),'')
})

test('every notification icon key has an app Ionicon and a web icon', async () => {
  const { readFileSync } = await import('node:fs')
  const { NOTIFICATION_ICON_KEYS } = await import('../shared/notificationIcons.ts')
  const app = readFileSync('src/lib/notifications.js', 'utf8')
  const appMap = app.slice(app.indexOf('const IONICON_FOR_KEY'), app.indexOf('}', app.indexOf('const IONICON_FOR_KEY')))
  const web = readFileSync('provider-web/src/components/notification-action.tsx', 'utf8')
  const webMap = web.slice(web.indexOf('const ICONS'), web.indexOf('}', web.indexOf('const ICONS')))
  for (const key of new Set(Object.values(NOTIFICATION_ICON_KEYS))) {
    const quoted = `(?:'${key}'|${key.replace('-', '\\-')})`
    assert.match(appMap, new RegExp(`(^|[\\s{,])${quoted}\\s*:`, 'm'), 'app icon for ' + key)
    assert.match(webMap, new RegExp(`(^|[\\s{,])${quoted}\\s*:`, 'm'), 'web icon for ' + key)
  }
})
