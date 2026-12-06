// Mode tidy: neutral type headers and tab icons on the mode-aware tabs, and
// mode-coloured buttons, pills and chips on Jobs, Listings and Activity only.
// Cards keep their type colours.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {MODE_THEMES,colors} from '../src/theme/tokens.js'

const require=createRequire(import.meta.url)
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8')
const jsx=(type,props)=>({type,props})
const nodes=n=>!n||typeof n!=='object'?[]:Array.isArray(n)?n.flatMap(nodes):[n,...nodes(n.props?.children)]
const flat=style=>Object.assign({},...[style].flat(Infinity).filter(Boolean))

// Render a component (src/components/<file>) with real tokens and stub UI.
function component(file,props){
 const mods={react:{__esModule:true,default:{}},'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'Fragment'},
  'react-native':{StyleSheet:{create:v=>v},...Object.fromEntries(['View','Text','TouchableOpacity','ActivityIndicator','Image'].map(n=>[n,n]))},
  '../theme/tokens':{colors,radius:{md:8},spacing:{},typography:{}},'./Icon':{__esModule:true,default:'Icon'}}
 const code=require('@babel/core').transformSync(read('src/components/'+file),{configFile:false,babelrc:false,presets:[['@babel/preset-react',{runtime:'automatic'}]],plugins:['@babel/plugin-transform-modules-commonjs']}).code
 const exports={};new Function('exports','require',code)(exports,name=>{if(name in mods)return mods[name];throw Error('Missing '+name)})
 return nodes(exports.default(props))
}

test('SideHeader neutral: no type-colour strip, grey icon and label; other screens unchanged',()=>{
 const neutral=component('SideHeader.js',{kind:'job',label:'JOBS · WANTED',neutral:true,topInset:20})
 assert.ok(!neutral.some(n=>flat(n.props?.style).height===5),'no accent strip')
 assert.equal(flat(neutral.find(n=>n.type==='Text').props.style).color,colors.textSecondary)
 assert.equal(neutral.find(n=>n.type==='Icon').props.color,colors.textSecondary)
 const typed=component('SideHeader.js',{kind:'listing',label:'LISTING',topInset:20})
 assert.equal(flat(typed.find(n=>flat(n.props?.style).height===5).props.style).backgroundColor,colors.listingIcon)
 assert.equal(flat(typed.find(n=>n.type==='Text').props.style).color,colors.listingInk)
 // Only the two mode-aware tabs go neutral; Home's NEEDS ATTENTION uses the same grey.
 assert.equal(read('src/screens/tabs/JobsTabScreen.js').match(/label="JOBS · WANTED"\s+neutral/g).length,2)
 assert.match(read('src/screens/tabs/BrowseTabScreen.js'),/label="LISTINGS · OFFERED"\s+neutral/)
 assert.match(read('src/screens/tabs/HomeTabScreen.js'),/activityHeading: \{[^}]*color: colors\.textSecondary/)
 for(const file of ['src/screens/JobDetailScreen.js','src/screens/ServiceDetailScreen.js','src/screens/postjob/PostJobHeader.js'])
  assert.doesNotMatch(read(file),/<SideHeader[^>]*neutral/,file)
})

test('tab bar: grey icons and labels, the active one in mode primary; no amber/blue tab icons',()=>{
 const nav=read('src/navigation/AppNavigator.js')
 assert.match(nav,/const c = active \? theme\.primary : colors\.textMuted/)
 assert.match(nav,/return <Icon name=\{active \? filled : outline\} size=\{24\} color=\{c\} \/>/)
 assert.doesNotMatch(nav,/colors\.jobIcon|colors\.listingIcon/)
 assert.match(nav,/label:\s+\{ fontSize: 11, color: colors\.textMuted,/)
})

test('Button and EmptyState take the mode palette when given a theme, brand green otherwise',()=>{
 const work=MODE_THEMES.work
 const style=props=>flat(component('Button.js',{title:'Go',onPress(){},...props}).find(n=>n.type==='TouchableOpacity').props.style)
 const label=props=>flat(component('Button.js',{title:'Go',onPress(){},...props}).find(n=>n.type==='Text').props.style).color
 assert.equal(style({theme:work}).backgroundColor,work.primary);assert.equal(label({theme:work}),work.onPrimary)
 assert.equal(style({theme:work,variant:'secondary'}).backgroundColor,work.tint);assert.equal(label({theme:work,variant:'secondary'}),work.ink)
 assert.equal(style({}).backgroundColor,colors.primary,'unthemed stays brand green')
 assert.equal(style({theme:work,variant:'destructive'}).borderColor,colors.danger)
 const empty=component('EmptyState.js',{title:'None',actionLabel:'Create a listing',onAction(){},theme:work})
 assert.equal(flat(empty.find(n=>n.type==='TouchableOpacity').props.style).backgroundColor,work.primary)
 assert.equal(flat(empty.find(n=>n.type==='Text'&&n.props.children==='Create a listing').props.style).color,work.onPrimary)
 const plain=component('EmptyState.js',{title:'None',actionLabel:'Go',onAction(){}})
 assert.notEqual(flat(plain.find(n=>n.type==='TouchableOpacity').props.style).backgroundColor,work.primary)
})

test('Jobs, Listings and Activity theme every Button and EmptyState, their pills and chips',()=>{
 for(const tab of ['Jobs','Browse','Activity']){
  const source=read(`src/screens/tabs/${tab}TabScreen.js`)
  const tags=source.match(/<(Button|EmptyState)\b[^>]*/g)
  assert.ok(tags.length>0,tab)
  for(const tag of tags)assert.match(tag,/theme=\{theme\}/,`${tab}: ${tag.slice(0,60)}`)
 }
 const browse=read('src/screens/tabs/BrowseTabScreen.js')
 assert.match(browse,/selected&&\{backgroundColor:theme\.tint\}/);assert.match(browse,/<FilterChip key=\{value\}[^\n]*theme=\{theme\}\/>/)
 assert.match(browse,/backgroundColor: theme\.primary \}\]\}><Text style=\{\[styles\.filtersBadgeText, \{ color: theme\.onPrimary \}\]\}/)
 const activity=read('src/screens/tabs/ActivityTabScreen.js')
 assert.match(activity,/const chip = \{ backgroundColor: theme\.tint, borderWidth: 1, borderColor: theme\.tintBorder \}/)
 assert.equal(activity.match(/style=\{\[styles\.myJobsBtn, chip\]\}/g).length,3,'My jobs, Messages, Show all activity')
 assert.match(activity,/activityView === id && \[styles\.segmentBtnActive, \{ backgroundColor: theme\.tint \}\]/)
 const jobs=read('src/screens/tabs/JobsTabScreen.js')
 assert.match(jobs,/<OptionPill [^>]*theme=\{theme\}/)
 assert.match(jobs,/styles\.saveSearchButton, \{ backgroundColor: theme\.tint, borderColor: theme\.tintBorder \}/)
 // Screens used in both modes (and Property-only ones) keep brand green: no theme
 // on their buttons. Work-only screens wear Work's (mode-owned-screens.test.mjs).
 for(const file of ['src/screens/tabs/AccountTabScreen.js','src/screens/ManageTaskScreen.js','src/screens/JobDetailScreen.js'])
  assert.doesNotMatch(read(file),/<Button[^>]*theme=/,file)
})

test('cards keep their type colours',()=>{
 assert.match(read('src/components/JobCard.js'),/colors\.job(Fill|Icon|Ink|Line)/)
 assert.match(read('src/components/ServiceListCard.js'),/colors\.listing(Fill|Icon|Ink|Line)/)
})
