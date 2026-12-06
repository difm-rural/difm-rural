import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync,readdirSync,statSync} from 'node:fs'
import {MODE_THEMES} from '../src/theme/tokens.js'
import {contrastRatio,modeContrastIssues,modeContrastReport} from '../shared/colorContrast.ts'
import {HOME_MODES} from '../shared/homeMode.ts'

const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8')

test('both mode palettes have every role and keep their text pairs at 4.5:1 or better',()=>{
 const roles=['dark','primary','onPrimary','tint','tintBorder','ink','page']
 assert.deepEqual(Object.keys(MODE_THEMES),['property','work'])
 for(const theme of Object.values(MODE_THEMES))assert.deepEqual(Object.keys(theme),roles)
 assert.deepEqual(modeContrastIssues(MODE_THEMES),[])
 // 4 app pairs + provider-web's sidebar text and secondary text on dark, per mode.
 assert.equal(modeContrastReport(MODE_THEMES).length,12)
})

test('the contrast check catches a bad colour swap',()=>{
 assert.equal(Math.round(contrastRatio('#000000','#FFFFFF')),21)
 const yellow={...MODE_THEMES.work,primary:'#F5C400'}
 assert.deepEqual(modeContrastIssues({work:yellow}).map(issue=>issue.pair),['onPrimary/primary','primary/page'])
 // Dark text on yellow fixes the button pair.
 assert.ok(!modeContrastIssues({work:{...yellow,onPrimary:'#1A1A1A'}}).some(issue=>issue.pair==='onPrimary/primary'))
})

test('mode hexes live only in MODE_THEMES; nothing is named after a colour',()=>{
 const hexes=Object.values(MODE_THEMES).flatMap(theme=>Object.entries(theme).filter(([role])=>role!=='onPrimary').map(([,hex])=>hex.toLowerCase()))
 const files=[]
 const walk=dir=>{for(const name of readdirSync(new URL('../'+dir,import.meta.url))){const path=dir+'/'+name
  if(statSync(new URL('../'+path,import.meta.url)).isDirectory())walk(path);else if(/\.(js|ts|tsx|css)$/.test(name))files.push(path)}}
 // The app, shared/ and provider-web's code and CSS: the palette lives only in
 // shared/modeThemes.js (tokens.js re-exports it; the web reads it as CSS variables).
 walk('src');walk('shared');walk('provider-web/src');files.push('App.js')
 assert.ok(files.includes('src/theme/tokens.js')&&files.includes('provider-web/src/app/globals.css'))
 for(const file of files.filter(file=>file!=='shared/modeThemes.js')){
  const source=read(file).toLowerCase()
  for(const hex of hexes)assert.ok(!source.includes(hex),`${hex} in ${file}`)
 }
 for(const file of ['src/theme/modeTheme.js','src/context/ModeContext.js','src/components/ModeStrip.js','src/screens/tabs/HomeTabScreen.js'])
  assert.doesNotMatch(read(file),/\b(plum|green|purple|copper|slate)\w*\s*[=:(]/i,file)
})

test('Home toggle and primary action put onPrimary on primary, never a fixed white',()=>{
 const home=read('src/screens/tabs/HomeTabScreen.js')
 assert.match(home,/ink=active\?own\.onPrimary:own\.ink/)
 assert.match(home,/isPrimary \? \{ color: theme\.onPrimary \}/)
 assert.match(read('src/theme/modeTheme.js'),/export const MODE_ICONS = \{ property: 'home', work: 'build' \}/)
 assert.match(home,/<Icon name=\{MODE_ICONS\[item\.id\]\} size=\{18\}/)
 assert.match(home,/modeButton:\{flex:1,minHeight:48,/)
 assert.doesNotMatch(home,/modeLabelSelected|primaryActionText/)
 assert.deepEqual(HOME_MODES.map(mode=>mode.eyebrow),['YOUR PROPERTY · GETTING HELP','YOUR BUSINESS · OFFERING HELP'])
})

test('the tab bar and every tab screen read the mode',()=>{
 const nav=read('src/navigation/AppNavigator.js')
 assert.match(nav,/const theme = useModeTheme\(\)/)
 for(const tab of ['Jobs','Browse','Activity'])
  assert.match(read(`src/screens/tabs/${tab}TabScreen.js`),/const theme = useModeTheme\(\)\s+const modePage = \{ backgroundColor: theme\.page \}/,tab)
 assert.match(read('src/screens/tabs/AccountTabScreen.js'),/const modePage = \{ backgroundColor: useModeTheme\(\)\.page \}/)
 assert.match(read('App.js'),/<ModeProvider>\s*<AppNavigator \/>\s*<\/ModeProvider>/)
})

test('Jobs, Listings and Activity show the mode strip above their labels; Home and Account do not',()=>{
 const strip=read('src/components/ModeStrip.js')
 assert.match(strip,/backgroundColor: theme\.dark/);assert.match(strip,/color: theme\.onPrimary/);assert.match(strip,/fontSize: 13/)
 assert.doesNotMatch(strip,/Touchable|onPress/)
 assert.deepEqual(HOME_MODES.map(mode=>mode.strip),['MY PROPERTY · Getting help','MY WORK · Offering help'])
 const jobs=read('src/screens/tabs/JobsTabScreen.js'),browse=read('src/screens/tabs/BrowseTabScreen.js'),activity=read('src/screens/tabs/ActivityTabScreen.js')
 assert.equal(jobs.match(/<ModeStrip topInset=\{insets\.top\} \/>\s*<SideHeader/g).length,2)
 assert.match(browse,/<ModeStrip topInset=\{insets\.top\} \/>\s*<SideHeader\s+kind="listing"\s+label="LISTINGS · OFFERED"/)
 assert.equal(activity.match(/<ModeStrip topInset=\{insets\.top\} \/>/g).length,2)
 // The type labels stay.
 assert.match(jobs,/label="JOBS · WANTED"/)
 for(const tab of ['Home','Account'])assert.doesNotMatch(read(`src/screens/tabs/${tab}TabScreen.js`),/ModeStrip/,tab)
})
