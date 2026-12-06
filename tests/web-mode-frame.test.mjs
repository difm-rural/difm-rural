import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {runInNewContext} from 'node:vm'
import {HOME_MODES,homeMode,homeModeKey} from '../shared/homeMode.ts'
import {MODE_THEMES} from '../shared/modeThemes.js'
import {contrastRatio,modeContrastReport,sidebarText} from '../shared/colorContrast.ts'
import {MODE_COOKIE_MAX_AGE,modeCookieName} from '../provider-web/src/lib/mode-cookie.ts'

const require=createRequire(import.meta.url)
const ts=require('typescript')
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
const load=(path,imports,globals={})=>{
 const exports={}
 const script=ts.transpileModule(read(path),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText
 runInNewContext(script,{exports,require:name=>{if(!(name in imports))throw new Error('unmocked '+name);return imports[name]},...globals})
 return exports
}
const css=read('provider-web/src/app/globals.css')
const rule=selector=>{
 const line=css.split(/\r?\n/).find(row=>row.startsWith(selector+' {'))
 assert.ok(line,selector)
 return line
}

function providerHarness({stored=new Map(),protocol='https:'}={}){
 const jar=new Map(),written=[],effects=[]
 // useState slots in call order, reset per render.
 let refreshes=0,hydrated=false,cursor=0
 const slots=[]
 const document={
  get cookie(){return [...jar].map(([name,value])=>name+'='+value).join('; ')},
  set cookie(raw){written.push(raw);const [pair]=raw.split('; ');const at=pair.indexOf('=');jar.set(pair.slice(0,at),pair.slice(at+1))},
 }
 const node=(type,props)=>({type,props})
 const imports={
  'react/jsx-runtime':{jsx:node,jsxs:node,Fragment:'fragment'},
  react:{
   createContext:value=>({Provider:'ModeContext.Provider',value}),
   useContext:context=>context.value,
   useEffect:effect=>{effects.push(effect)},
   useState:initial=>{const at=cursor++;if(!(at in slots))slots[at]=initial;return [slots[at],value=>{slots[at]=value}]},
   useCallback:fn=>fn,
   // Server render and hydration read the server snapshot; afterwards the client snapshot.
   useSyncExternalStore:(subscribe,client,server)=>hydrated?client():server(),
  },
  'next/navigation':{useRouter:()=>({refresh:()=>{refreshes++}})},
  '@shared/homeMode':{homeMode,homeModeKey},
  '@shared/modeThemes':{MODE_THEMES},
  '@shared/colorContrast':{sidebarText},
  '@/lib/mode-cookie':{MODE_COOKIE_MAX_AGE,modeCookieName},
 }
 const window={location:{protocol},addEventListener(){},removeEventListener(){}}
 const localStorage={getItem:key=>stored.get(key)??null,setItem:(key,value)=>stored.set(key,value)}
 const module=load('provider-web/src/components/mode-provider.tsx',imports,{window,document,localStorage})
 return {
  module,jar,written,stored,
  get refreshes(){return refreshes},
  hydrate(){hydrated=true},
  render(owner,initial){effects.length=0;cursor=0;return module.ModeProvider({owner,initial,children:'page'})},
  runEffects(){effects.forEach(effect=>effect())},
 }
}

test('ModeProvider renders the cookie mode first, then saves a switch to localStorage and the cookie and refreshes',()=>{
 const h=providerHarness()
 const view=h.render('user-1','work')
 assert.equal(view.props.value.mode,'work')
 const root=view.props.children
 assert.equal(root.props.className,'mode-root')
 assert.equal(root.props.style.display,'contents')
 assert.equal(root.props.style['--mode-dark'],MODE_THEMES.work.dark)
 assert.equal(root.props.style['--mode-primary'],MODE_THEMES.work.primary)
 assert.equal(root.props.style['--mode-sidebar-text'],sidebarText(MODE_THEMES.work).text)
 assert.equal(root.props.children,'page')
 h.runEffects()
 assert.equal(h.refreshes,0,'nothing saved locally: no sync refresh')

 h.hydrate()
 assert.equal(h.render('user-1','work').props.value.setMode('work'),false)
 assert.equal(h.refreshes,0)
 assert.equal(h.render('user-1','work').props.value.setMode('property'),true)
 assert.equal(h.stored.get(homeModeKey('user-1')),'property')
 assert.deepEqual(h.written,[`rc_mode_user-1=property; Path=/; Max-Age=${60*60*24*365}; SameSite=Lax; Secure`])
 assert.equal(h.refreshes,1)
 const after=h.render('user-1','property')
 assert.equal(after.props.value.mode,'property')
 assert.equal(after.props.children.props.style['--mode-dark'],MODE_THEMES.property.dark)
})

test('an entry switch (EnsureMode) saves, refreshes the router cache and shows the notice',()=>{
 // router.refresh() re-renders with the new cookie and clears the client router
 // cache, so Jobs/Listings/Activity reached by the nav or Back show the new mode.
 const h=providerHarness()
 h.hydrate()
 assert.equal(h.render('user-3','property').props.value.notice,null)
 assert.equal(h.render('user-3','property').props.value.setMode('work','entry'),true)
 assert.equal(h.refreshes,1)
 assert.equal(h.stored.get(homeModeKey('user-3')),'work')
 assert.match(h.written[0],/^rc_mode_user-3=work;/)
 const after=h.render('user-3','work').props.value
 assert.equal(after.mode,'work')
 assert.equal(after.notice.mode,'work')
 after.clearNotice()
 assert.equal(h.render('user-3','work').props.value.notice,null)
 assert.equal(h.render('user-3','work').props.value.setMode('work','entry'),false)
 assert.equal(h.refreshes,1)
})

test('ModeProvider brings the cookie in line with a mode saved before cookies existed',()=>{
 const h=providerHarness({stored:new Map([[homeModeKey('user-2'),'work']]),protocol:'http:'})
 h.render('user-2','property')
 h.runEffects()
 assert.deepEqual(h.written,[`rc_mode_user-2=work; Path=/; Max-Age=${MODE_COOKIE_MAX_AGE}; SameSite=Lax`])
 assert.equal(h.refreshes,1)
 // Once the server reads the cookie, nothing more happens.
 h.render('user-2','work')
 h.runEffects()
 assert.equal(h.written.length,1)
 assert.equal(h.refreshes,1)
})

test('ModeProvider signed out keeps brand colours and cannot switch',()=>{
 const h=providerHarness()
 const view=h.render(null,'property')
 assert.equal(view.props.children,'page')
 assert.equal(view.props.value.setMode('work'),false)
 h.runEffects()
 assert.deepEqual(h.written,[])
 assert.equal(h.refreshes,0)
})

test('mode cookie names are per member and safe',()=>{
 assert.equal(modeCookieName('a1b2-c3'),'rc_mode_a1b2-c3')
 assert.equal(modeCookieName('x;y=z'),'rc_mode_xyz')
 assert.equal(MODE_COOKIE_MAX_AGE,31536000)
})

test('viewerMode reads the member from the claims and the mode from their cookie',async()=>{
 const run=async(sub,cookies)=>{
  const mod=load('provider-web/src/lib/mode.ts',{
   react:{cache:fn=>fn},
   'next/headers':{cookies:async()=>({get:name=>cookies[name]===undefined?undefined:{value:cookies[name]}})},
   '@shared/homeMode':{homeMode},
   '@/lib/supabase/server':{createClient:async()=>({auth:{getClaims:async()=>({data:sub?{claims:{sub}}:null})}})},
   '@/lib/mode-cookie':{modeCookieName},
  })
  return {...await mod.viewerMode()}
 }
 assert.deepEqual(await run('user-1',{'rc_mode_user-1':'work'}),{owner:'user-1',mode:'work'})
 assert.deepEqual(await run('user-1',{'rc_mode_user-2':'work'}),{owner:'user-1',mode:'property'})
 assert.deepEqual(await run('user-1',{'rc_mode_user-1':'bogus'}),{owner:'user-1',mode:'property'})
 assert.deepEqual(await run(null,{'rc_mode_user-1':'work'}),{owner:null,mode:'property'})
})

test('the layout wraps the console in ModeProvider and the theme colour follows the mode',()=>{
 const layout=read('provider-web/src/app/layout.tsx')
 assert.match(layout,/export async function generateViewport\(\)/)
 assert.match(layout,/themeColor: owner \? MODE_THEMES\[mode\]\.dark/)
 assert.match(layout,/<ModeProvider owner=\{owner\} initial=\{mode\}>/)
 const home=read('provider-web/src/app/page.tsx')
 assert.doesNotMatch(home,/<HomeModes owner=/)
})

test('the console frame follows the mode; cards and posting controls keep their colours',()=>{
 assert.match(rule('.sidebar'),/background: var\(--mode-dark, var\(--forest-deep\)\); color: var\(--mode-sidebar-text,/)
 assert.match(rule('.nav-item'),/color: var\(--mode-sidebar-text,/)
 assert.match(rule('.nav-label'),/color: var\(--mode-sidebar-muted,/)
 assert.match(rule('.nav-item.active'),/background: var\(--mode-primary, var\(--forest\)\); color: var\(--mode-on-primary, white\)/)
 assert.match(rule('.user-avatar'),/background: var\(--mode-primary, var\(--forest\)\); color: var\(--mode-on-primary, white\)/)
 assert.match(rule('.main-content'),/background: var\(--mode-page, var\(--canvas\)\)/)
 assert.match(rule('.activity-segments a[aria-current="page"]'),/background: var\(--mode-tint, var\(--forest\)\); color: var\(--mode-ink, white\)/)
 assert.match(css,/\.mobile-tabbar>a\[aria-current="page"\] \{ color: var\(--mode-primary, var\(--forest\)\); background: var\(--mode-tint, var\(--sage\)\); \}/)
 assert.match(rule('.navigation-progress::after'),/background: var\(--mode-primary, var\(--forest\)\)/)
 // Save buttons follow the mode only on Jobs, Listings and Activity.
 assert.match(rule('.mode-tab .lform-save'),/background: var\(--mode-primary, var\(--forest\)\); color: var\(--mode-on-primary, white\)/)
 assert.doesNotMatch(rule('.lform-save'),/--mode-/)
 for(const page of ['jobs','browse','activity'])assert.match(read(`provider-web/src/app/${page}/page.tsx`),/className="page work-page mode-tab"/,page)
 // Desktop: a label under the logo; narrow widths: a strip on top of the page.
 assert.match(rule('.sidebar-mode'),/display: flex;.*color: var\(--mode-on-primary, white\)/)
 assert.match(rule('.mode-strip'),/display: none;.*background: var\(--mode-dark\); color: var\(--mode-on-primary\); font-size: 13px/)
 assert.match(css,/@media \(max-width: 1024px\)[\s\S]*?\.sidebar-mode \{ display: none; \}\s*\.mode-strip \{ display: flex; \}/)
})

test('the app shell labels the mode in the sidebar and shows the strip only on the mode tabs',()=>{
 const shell=read('provider-web/src/components/app-shell.tsx')
 assert.match(shell,/MODE_TABS = \['\/jobs', '\/browse', '\/activity'\]/)
 assert.match(shell,/<p className="sidebar-mode">/)
 assert.match(shell,/MODE_TABS\.includes\(pathname\)&&<p className="mode-strip">/)
 assert.doesNotMatch(shell,/Change on Home/)
 for(const mode of HOME_MODES)assert.ok(mode.strip,mode.id)
})

test('sidebar text on the mode dark passes AA',()=>{
 const rows=modeContrastReport(MODE_THEMES).filter(row=>row.pair.startsWith('sidebar'))
 assert.equal(rows.length,4)
 for(const row of rows)assert.ok(row.ratio>=4.5,`${row.mode} ${row.pair} ${row.ratio}`)
 for(const theme of Object.values(MODE_THEMES)){
  const sidebar=sidebarText(theme)
  assert.ok(contrastRatio(sidebar.text,theme.dark)>contrastRatio(sidebar.muted,theme.dark))
 }
})
