import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {runInNewContext} from 'node:vm'
import {homeMode,homeModeKey} from '../shared/homeMode.ts'
import * as sync from '../shared/homeModeSync.ts'

// Home mode sync between phone and web (PR C): only the Home toggle is synced
// to user_preferences; the latest choice wins; offline choices are pushed later.
const require=createRequire(import.meta.url)
const ts=require('typescript')
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
const plain=value=>JSON.parse(JSON.stringify(value))
const flush=()=>new Promise(resolve=>setImmediate(resolve))
const {newerModeStamp,reconcileHomeMode,remoteModeStamp,homeModeRow,homeModeAtKey,homeModePendingKey}=sync
const T1='2026-12-01T10:00:00.000Z',T2='2026-12-02T10:00:00.000Z'
const work1={mode:'work',at:T1},property2={mode:'property',at:T2}

test('the latest choice wins; an untimed (pre-sync) choice only beats nothing; ties keep this device',()=>{
 assert.equal(newerModeStamp(work1,property2),property2)
 assert.equal(newerModeStamp(property2,work1),property2)
 assert.equal(newerModeStamp(null,work1),work1)
 assert.equal(newerModeStamp(work1,null),work1)
 assert.equal(newerModeStamp(null,null),null)
 const legacy={mode:'work',at:null}
 assert.equal(newerModeStamp(legacy,work1),work1)
 assert.equal(newerModeStamp(work1,legacy),work1)
 assert.equal(newerModeStamp(legacy,{mode:'property',at:null}),legacy)
 const same={mode:'property',at:T1}
 assert.equal(newerModeStamp(work1,same),work1)
})

test('account rows become stamps only for a valid mode',()=>{
 assert.deepEqual(remoteModeStamp({home_mode:'work',home_mode_updated_at:T1}),work1)
 assert.deepEqual(remoteModeStamp({home_mode:'property',home_mode_updated_at:null}),{mode:'property',at:null})
 assert.equal(remoteModeStamp({home_mode:null}),null)
 assert.equal(remoteModeStamp({home_mode:'bogus',home_mode_updated_at:T1}),null)
 assert.equal(remoteModeStamp(null),null)
 assert.deepEqual(homeModeRow(property2),{home_mode:'property',home_mode_updated_at:T2})
 assert.notEqual(homeModeAtKey('a'),homeModeKey('a'))
 assert.notEqual(homeModePendingKey('a'),homeModeAtKey('a'))
})

test('reconcile: adopt a later choice from elsewhere, push an unsaved later one here',()=>{
 // Phone toggled later than this device's (unsaved) choice: adopt it, drop pending.
 assert.deepEqual(reconcileHomeMode({stamp:work1,pending:true},property2),{mode:'property',store:property2,push:null,clearPending:true})
 // This device's offline toggle is the latest: push it.
 assert.deepEqual(reconcileHomeMode({stamp:{mode:'work',at:T2},pending:true},{mode:'property',at:T1}),{mode:'work',store:null,push:{mode:'work',at:T2},clearPending:false})
 // Latest here but already saved (or an entry switch): nothing to push.
 assert.deepEqual(reconcileHomeMode({stamp:{mode:'work',at:T2},pending:false},{mode:'property',at:T1}),{mode:'work',store:null,push:null,clearPending:false})
 // New device: the account's mode.
 assert.deepEqual(reconcileHomeMode({stamp:null,pending:false},work1),{mode:'work',store:work1,push:null,clearPending:false})
 // Nothing anywhere: Property.
 assert.deepEqual(reconcileHomeMode({stamp:null,pending:false},null),{mode:'property',store:null,push:null,clearPending:false})
})

test('the migration adds the columns, the check, and keeps the latest mode in the database',()=>{
 const sql=read('supabase/migrations/20261212090000_home_mode_sync.sql')
 assert.match(sql,/add column if not exists home_mode text/)
 assert.match(sql,/add column if not exists home_mode_updated_at timestamptz/)
 assert.match(sql,/check \(home_mode in \('property', 'work'\)\)/)
 assert.match(sql,/new\.home_mode_updated_at < old\.home_mode_updated_at/)
 assert.match(sql,/before update on public\.user_preferences/)
 assert.match(sql,/set search_path = ''/)
 // RLS: the existing own-row policy covers every column and command.
 assert.match(read('supabase/migrations/00000000000000_baseline.sql'),/CREATE POLICY "Users can manage own preferences" ON public\.user_preferences USING \(\(auth\.uid\(\) = user_id\)\);/)
})

function mobileSync({stored=new Map(),remote=null,saveOk=true}={}){
 const saves=[]
 let ok=saveOk
 const AsyncStorage={
  multiGet:async keys=>keys.map(key=>[key,stored.get(key) ?? null]),
  multiSet:async pairs=>pairs.forEach(([key,value])=>stored.set(key,value)),
  getItem:async key=>stored.get(key) ?? null,
  removeItem:async key=>{stored.delete(key)},
 }
 const exports={}
 const code=ts.transpileModule(read('src/lib/modeSync.js'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
 runInNewContext(code,{exports,require:name=>({
  '@react-native-async-storage/async-storage':{default:AsyncStorage},
  '../../shared/homeMode':{homeMode,homeModeKey},
  '../../shared/homeModeSync':sync,
  './preferences':{loadUserPreferences:async()=>remote,updateUserPreferences:async row=>{saves.push(row);return ok}},
 })[name]})
 return {...exports,stored,saves,setOk:value=>{ok=value}}
}

test('phone: a Home toggle is saved here as pending and pushed; entry switches stay on the phone',async()=>{
 const m=mobileSync()
 await m.saveLocalMode('u',work1,'toggle')
 assert.equal(m.stored.get(homeModeKey('u')),'work')
 assert.equal(m.stored.get(homeModeAtKey('u')),T1)
 assert.equal(m.stored.get(homeModePendingKey('u')),'1')
 assert.equal(await m.pushMode('u',work1),true)
 assert.deepEqual(plain(m.saves),[{home_mode:'work',home_mode_updated_at:T1}])
 assert.equal(m.stored.has(homeModePendingKey('u')),false)

 const entry=mobileSync()
 await entry.saveLocalMode('u',property2,'entry')
 assert.equal(entry.stored.get(homeModeKey('u')),'property')
 assert.equal(entry.stored.has(homeModePendingKey('u')),false)
 assert.deepEqual(entry.saves,[])
})

test('phone: a failed push stays pending and is pushed on the next sync; a newer choice keeps pending',async()=>{
 const m=mobileSync({saveOk:false,remote:{home_mode:'property',home_mode_updated_at:T1}})
 await m.saveLocalMode('u',{mode:'work',at:T2},'toggle')
 assert.equal(await m.pushMode('u',{mode:'work',at:T2}),false)
 assert.equal(m.stored.get(homeModePendingKey('u')),'1')
 m.setOk(true)
 // Back online (sign-in or app foreground): this phone's later choice is pushed.
 assert.equal(await m.syncMode('u'),'work')
 assert.equal(m.saves.length,2)
 assert.equal(m.stored.has(homeModePendingKey('u')),false)
 // A save that lands after a newer local choice doesn't clear that one's pending flag.
 await m.saveLocalMode('u',{mode:'property',at:'2026-12-03T10:00:00.000Z'},'toggle')
 await m.pushMode('u',{mode:'work',at:T2})
 assert.equal(m.stored.get(homeModePendingKey('u')),'1')
})

test('phone: sync adopts the web’s later choice and drops an older unsaved one',async()=>{
 const m=mobileSync({stored:new Map([[homeModeKey('u'),'work'],[homeModeAtKey('u'),T1],[homeModePendingKey('u'),'1']]),remote:{home_mode:'property',home_mode_updated_at:T2}})
 assert.equal(await m.syncMode('u'),'property')
 assert.equal(m.stored.get(homeModeKey('u')),'property')
 assert.equal(m.stored.get(homeModeAtKey('u')),T2)
 assert.equal(m.stored.has(homeModePendingKey('u')),false)
 assert.deepEqual(m.saves,[])
 // Signed out or switched meanwhile: nothing is applied.
 const stale=mobileSync({remote:{home_mode:'work',home_mode_updated_at:T2}})
 assert.equal(await stale.syncMode('u',()=>false),null)
 assert.equal(stale.stored.size,0)
 // Before sync existed: the phone's untimed mode stays and isn't pushed.
 const legacy=mobileSync({stored:new Map([[homeModeKey('u'),'work']])})
 assert.equal(await legacy.syncMode('u'),'work')
 assert.deepEqual(legacy.saves,[])
 await flush()
})

test('phone: ModeContext syncs on sign-in and on return to the app; only the Home toggle pushes',()=>{
 const context=read('src/context/ModeContext.js')
 assert.match(context,/readLocalMode\(owner\)[\s\S]*?\.then\(\(\) => syncMode\(owner, isCurrent\)\)/)
 assert.match(context,/AppState\.addEventListener\('change', state => \{\s*if \(state !== 'active'\) return/)
 assert.match(context,/via === 'toggle' \? pushMode\(who, stamp\) : null/)
 assert.match(context,/set: next => setMode\(next, 'entry'\)/)
 assert.match(read('src/screens/tabs/HomeTabScreen.js'),/onPress=\{\(\)=>\{setSeasonalExpanded\(false\);setMode\(item\.id\)\}\}/)
 // updateUserPreferences reports success so a failed save stays pending.
 const prefs=read('src/lib/preferences.js')
 assert.match(prefs,/return !error/)
 assert.match(prefs,/if \(!session\?\.user\) return false/)
})

test('web: only the Home toggle writes to the account; layout passes the server’s choice time',()=>{
 const provider=read('provider-web/src/components/mode-provider.tsx')
 assert.match(provider,/if \(via === 'toggle'\) void pushMode\(owner, stamp\)/)
 assert.match(provider,/window\.addEventListener\('online', online\)/)
 assert.match(read('provider-web/src/components/ensure-mode.tsx'),/setMode\(mode, 'entry'\)/)
 assert.match(read('provider-web/src/components/home-modes.tsx'),/setMode\(item\.id\)/)
})
