import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {unreadThreads} from '../shared/unreadThreads.ts'
import {conversationHref} from '../provider-web/src/lib/messaging.ts'

const ts=createRequire(import.meta.url)('typescript')
const threads=unreadThreads([
  {body:'New message from Pat about "Driveway"',metadata:{job_id:'job',sender_id:'pat'}},
  {body:'New message from Sam about "Driveway"',metadata:{job_id:'job',sender_id:'sam'}},
  {body:'New message from Pat about "Grazing"',metadata:{booking_id:'book',service_id:'offer',sender_id:'pat'}},
])
function renderModule(path){
  const source=readFileSync(new URL(path,import.meta.url),'utf8')
  const code=ts.transpileModule(source,{fileName:'panel.tsx',compilerOptions:{
    jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022
  }}).outputText
  const jsx=(type,props)=>({type,props})
  const mocks={
    react:{createContext:()=>({}),useContext:()=>threads},
    'react/jsx-runtime':{jsx,jsxs:jsx},
    'next/link':{default:'link'},'lucide-react':{},'@/lib/messaging':{conversationHref},
    'react-native':{StyleSheet:{create:s=>s},TouchableOpacity:'button',View:'view',Text:'text'},
    '@react-navigation/native':{},'../lib/supabase':{},'../lib/badgeEvents':{},'../../shared/unreadThreads':{unreadThreads}
  }
  const out={}
  new Function('require','exports',code)(name=>mocks[name],out)
  return out
}

test('web links open the selected private conversation and scope badges to its sender',()=>{
  const {UnreadMessages,UnreadBadge}=renderModule('../provider-web/src/components/unread-messages.tsx')
  const links=UnreadMessages({kind:'job',id:'job'}).props.children[0]
  assert.deepEqual(links.map(l=>l.props.href),['/jobs/job?thread=pat#conversation','/jobs/job?thread=sam#conversation'])
  assert.equal(UnreadBadge({id:'job',person:'someone-else'}),null)
  assert.equal(UnreadMessages({kind:'job',id:'other'}),null)
  assert.equal(UnreadMessages({}).props.children[1].props.href,'/activity?view=messages&filter=unread')
})

test('app panels open the specific sender, keeping booking and listing separate',()=>{
  const {UnreadMessages}=renderModule('../src/components/UnreadMessages.js')
  const calls=[]
  const navigation={navigate:(...args)=>calls.push(args)}
  const job=UnreadMessages({threads,navigation,jobId:'job'})
  const booking=UnreadMessages({threads,navigation,bookingId:'book'})
  job.props.children[0][1].props.onPress()
  booking.props.children[0][0].props.onPress()
  assert.deepEqual(calls,[
    ['Chat',{jobId:'job',otherUserId:'sam',otherUserName:'Sam',jobTitle:'Driveway'}],
    ['Chat',{bookingId:'book',otherUserId:'pat',otherUserName:'Pat',jobTitle:'Grazing'}],
  ])
  assert.equal(UnreadMessages({threads:[],navigation,home:true}),null)
})
