import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {runInNewContext} from 'node:vm'
import {MODE_THEMES} from '../shared/modeThemes.js'
import {sidebarText,contrastRatio} from '../shared/colorContrast.ts'

// RULE: a screen used only in one mode wears that mode's palette; screens used in
// both modes stay brand green. Property is green already, so this is about the
// Work-only screens. Cards keep their type colours.
const require=createRequire(import.meta.url)
const ts=require('typescript')
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')
const css=read('provider-web/src/app/globals.css')
const rule=selector=>{
 const line=css.split(/\r?\n/).find(row=>row.startsWith(selector+' {'))
 assert.ok(line,selector)
 return line
}

const MOBILE_WORK=['src/screens/MyServicesScreen.js','src/screens/CreateServiceScreen.js','src/screens/InvitedJobsScreen.js']
const MOBILE_GREEN=['src/screens/ManageTaskScreen.js','src/screens/MyJobsScreen.js','src/screens/JobDetailScreen.js','src/screens/ServiceDetailScreen.js','src/screens/ServiceBookingDetailScreen.js','src/screens/postjob/PostJobStep5Review.js','src/screens/MessagesScreen.js','src/screens/NotificationsScreen.js']

test('mobile Work-only screens use the My Work palette, whatever the current mode',()=>{
 for(const file of [...MOBILE_WORK,'src/components/ManageListingAvailability.js']){
  const source=read(file)
  assert.match(source,/import \{ ?modeTheme ?\} from '\.\.\/theme\/modeTheme'/,file)
  assert.match(source,/const WORK = modeTheme\('work'\)/,file)
  // Every Button (destructive ones ignore it) and EmptyState gets the Work palette.
  const buttons=source.match(/<Button(?=[\s>])[^>]*/g)||[]
  for(const tag of buttons)assert.match(tag,/^<Button theme=\{WORK\}/,`${file}: ${tag.slice(0,50)}`)
  for(const tag of source.match(/<EmptyState(?=[\s>])[^>]*/g)||[])assert.match(tag,/^<EmptyState theme=\{WORK\}/,file)
 }
 const create=read('src/screens/CreateServiceScreen.js')
 assert.match(create,/chipActive: \{ backgroundColor: WORK\.primary, borderColor: WORK\.primary \}/)
 assert.match(create,/chipTextActive: \{ color: WORK\.onPrimary \}/)
 assert.match(create,/segmentBtnActive: \{ backgroundColor: WORK\.primary, borderColor: WORK\.primary \}/)
 assert.match(create,/segmentTextActive: \{ color: WORK\.onPrimary \}/)
 assert.match(create,/<WizardHeader\s+mode="work"/)
 assert.match(read('src/screens/MyServicesScreen.js'),/toggleSwitchOn: +\{ backgroundColor: WORK\.primary \}/)
 assert.match(read('src/components/ManageListingAvailability.js'),/optionSelected: \{backgroundColor: WORK\.tint, borderColor: WORK\.primary\}/)
 // The availability sheet is only used by Work screens.
 for(const file of ['src/screens','src/components'].flatMap(dir=>require('node:fs').readdirSync(new URL('../'+dir,import.meta.url)).filter(name=>name.endsWith('.js')).map(name=>dir+'/'+name)))
  if(/ManageListingAvailability'/.test(read(file)))assert.ok(['src/screens/MyServicesScreen.js','src/screens/CreateServiceScreen.js'].includes(file),file)
})

test('mobile screens used in both modes, and Property-only flows, keep brand green',()=>{
 for(const file of MOBILE_GREEN){
  const source=read(file)
  assert.doesNotMatch(source,/modeTheme\('work'\)|theme=\{WORK\}/,file)
 }
})

const WEB_WORK=['listings/page.tsx','listings/new/page.tsx','listings/[id]/edit/page.tsx','connections/invitations/page.tsx','jobs/saved/page.tsx','account/availability/page.tsx']
test('web Work-only pages set the My Work palette on their section',()=>{
 for(const page of WEB_WORK){
  const source=read('provider-web/src/app/'+page)
  assert.match(source,/import \{modeCssVars\} from '@\/lib\/mode-css'/,page)
  assert.match(source,/<section className="[^"]*\bmode-owned\b[^"]*" style=\{modeCssVars\('work'\)\}>/,page)
 }
 // Both-mode and Property pages don't.
 for(const page of ['jobs/new/page.tsx','jobs/[id]/page.tsx','browse/[id]/page.tsx','bookings/[id]/page.tsx','account/page.tsx','messages/page.tsx','notifications/page.tsx','login/page.tsx'])
  assert.doesNotMatch(read('provider-web/src/app/'+page),/mode-owned|modeCssVars/,page)
 // mode-css is a plain module (server pages call it), and it is the Work palette.
 assert.doesNotMatch(read('provider-web/src/lib/mode-css.ts'),/use client/)
 const exports={}
 runInNewContext(ts.transpileModule(read('provider-web/src/lib/mode-css.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports,require:name=>({'@shared/modeThemes':{MODE_THEMES},'@shared/colorContrast':{sidebarText}})[name]})
 const vars=exports.modeCssVars('work')
 assert.equal(vars['--mode-primary'],MODE_THEMES.work.primary)
 assert.equal(vars['--mode-on-primary'],MODE_THEMES.work.onPrimary)
 assert.equal(vars['--mode-tint'],MODE_THEMES.work.tint)
})

test('web Work-only buttons, selected pills, steps and manage buttons follow the scope; posting controls elsewhere stay green',()=>{
 assert.match(rule('.mode-owned .lform-save'),/background: var\(--mode-primary\); color: var\(--mode-on-primary\)/)
 assert.match(css,/\.mode-owned \.lform-kind\.active, \.mode-owned \.lseg-btn\.active \{ background: var\(--mode-primary\); color: var\(--mode-on-primary\); border-color: var\(--mode-primary\); \}/)
 assert.match(css,/\.mode-owned \.lform-progress \.active > span, \.mode-owned \.lform-progress \.complete > span \{ background: var\(--mode-primary\)/)
 assert.match(css,/\.mode-owned \.manage-view, \.mode-owned \.manage-actions-row button:not\(\.icon-btn\):not\(\.manage-delete\) \{ color: var\(--mode-ink\); border-color: var\(--mode-tint-border\); \}/)
 assert.match(rule('.mode-owned .account-radio-options input'),/accent-color: var\(--mode-primary\)/)
 // Unscoped (Post a job, everything else): brand green.
 assert.match(rule('.lform-kind.active'),/background: var\(--forest\)/)
 assert.match(rule('.lseg-btn.active'),/background: var\(--forest\)/)
 assert.match(rule('.lform-save'),/background: var\(--forest\)/)
})

test('web Home follows the mode like the phone: tiles, rows and eyebrow',()=>{
 assert.match(rule('.home-action.primary'),/background: var\(--mode-primary, var\(--forest\)\); color: var\(--mode-on-primary, white\); border-color: var\(--mode-primary, var\(--forest\)\)/)
 assert.match(rule('.home-action'),/border: 1px solid var\(--mode-tint-border, var\(--line\)\); background: white/)
 assert.match(rule('.home-v2 .home-attention .row'),/border: 1px solid var\(--mode-tint-border, var\(--line\)\); border-radius: 10px; background: var\(--mode-tint, white\); color: var\(--mode-ink, var\(--ink\)\)/)
 assert.match(rule('.home-eyebrow'),/color: var\(--mode-primary, var\(--forest\)\)/)
 assert.doesNotMatch(css,/\.home-action\.primary \{[^}]*#2d6a4f/)
 const home=read('provider-web/src/app/page.tsx')
 assert.match(home,/<p className="eyebrow home-eyebrow">\{HOME_MODES\[0\]\.eyebrow\}<\/p>/)
 assert.match(home,/<p className="eyebrow home-eyebrow">\{HOME_MODES\[1\]\.eyebrow\}<\/p>/)
 // The first tile is the primary one in both modes (Post a job / Find work).
 assert.match(home,/className=\{'home-action'\+\(index===0\?' primary':''\)\}/)
 // Attention icons and side tags keep their type colours.
 assert.doesNotMatch(rule('.home-v2 .home-attention .row'),/attention-icon|side-tag/)
})

test('web Home: no summary tiles repeating the main tiles; counts on the tiles, Customers row and primary My Property action',async()=>{
 const home=read('provider-web/src/app/page.tsx')
 // Work: the live count is on the My listings tile ("· 0 live" too); no home-quick/home-work-links summaries.
 assert.match(home,/const liveListings=listings\.error\?null:\(listings\.data\|\|\[\]\)\.filter\(listing=>listing\.is_active&&!listing\.closed_at\)\.length/)
 assert.match(home,/\{title:'My offerings',text:'Manage or add offerings'\+\(liveListings===null\?'':' · '\+liveListings\+' live'\),href:'\/listings',icon:ListChecks\}/)
 assert.doesNotMatch(home,/home-quick|home-work-links|live listings/)
 assert.doesNotMatch(css,/home-work-links/)
 // Work: My Customers is one full-width row straight after the two tiles.
 assert.match(home,/\{actions\(true\)\}\s*\{\/\*[^*]*\*\/\}\s*<Link href="\/connections\?view=customers" className="home-network-row"><UsersRound size=\{20\} aria-hidden="true"\/><span>\{customersRow\(customerCount\)\}<\/span><ArrowRight size=\{18\} aria-hidden="true"\/><\/Link>/)
 const {customersRow,propertyNetworkRow}=await import('../shared/homeCompact.ts')
 assert.equal(customersRow(3),'My Customers · 3 people')
 assert.equal(propertyNetworkRow(2),'My Property Network · 2 people')
 // Property actions precede the activity feed and include one calendar link.
 assert.match(home,/title:'Post a job'[\s\S]*title:'Find local help'[\s\S]*title:'My Property',text:maintenance.*href:'\/my-property'/)
 assert.match(home,/\{actions\(false\)\}\s*\{propertyActivity\(\)\}/)
 assert.equal(home.split('/my-property').length,2)
 // Rows take the mode palette (tint, tint border, ink), not brand green.
 assert.match(rule('.home-network-row'),/border: 1px solid var\(--mode-tint-border, var\(--line\)\); background: var\(--mode-tint, var\(--sage\)\); color: var\(--mode-ink, var\(--forest-deep\)\)/)
})

test('web Home accents follow the mode: section links, On the go badge, seasonal art; type colours stay',()=>{
 assert.match(rule('.home-v2 .card-link'),/color: var\(--mode-primary, var\(--forest\)\)/)
 assert.match(rule('.home-v2 .work-badge:not(.attention)'),/background: white; color: var\(--mode-ink, var\(--forest-deep\)\); box-shadow: inset 0 0 0 1px var\(--mode-tint-border, var\(--line\)\)/)
 assert.match(rule('.home-v2 .seasonal-image'),/background: var\(--mode-tint, var\(--sage\)\)/)
 assert.match(rule('.home-v2 .seasonal-art, .home-v2 .seasonal-label'),/color: var\(--mode-primary, var\(--forest\)\)/)
 // Waiting-on-you badges and the seasonal actions keep their type colours.
 assert.match(rule('.work-badge.attention'),/background: #fff6e8; color: #8a5a00/)
 assert.match(rule('.seasonal-action.job'),/var\(--job-fill\)/)
 assert.doesNotMatch(css,/\.home-v2 \.(work-badge\.attention|seasonal-action|side-tag|attention-icon)/)
 // Readable in both modes: links on white and on row tint, badge text on white.
 for(const [mode,t] of Object.entries(MODE_THEMES)){
  for(const bg of ['#FFFFFF',t.tint])assert.ok(contrastRatio(t.primary,bg)>=4.5,mode+' link on '+bg)
  assert.ok(contrastRatio(t.ink,'#FFFFFF')>=4.5,mode+' badge')
 }
})

test('web nav: no separate My listings (as on the phone); My Network belongs under My Property',()=>{
 const shell=read('provider-web/src/components/app-shell.tsx')
 assert.doesNotMatch(shell,/label: 'My listings'/)
 assert.match(shell,/\{ href: '\/', label: 'Home', icon: House \}/)
 assert.match(shell,/label: 'My Property', icon: CalendarDays/)
 assert.doesNotMatch(shell,/href: '\/property-network'/)
 assert.match(shell,/startsWith\('\/property-network'\)\?'\/my-property'/)
 // /listings pages still work and highlight Listings.
 assert.match(shell,/const navPath=displayPath\.startsWith\('\/listings'\)\?'\/browse':displayPath/)
 assert.match(read('provider-web/src/app/listings/page.tsx'),/export default/)
})
