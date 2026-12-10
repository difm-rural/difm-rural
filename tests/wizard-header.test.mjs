// The shared WizardHeader on every create/edit flow: Home's page colour, no
// colour band, a "<MODE> · <FLOW>" eyebrow in the mode accent, a neutral
// Cancel, and "Step N of M · <name>" over a mode-accent bar on a grey track.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {MODE_THEMES,colors,spacing,typography} from '../src/theme/tokens.js'
import {HOME_MODES} from '../shared/homeMode.ts'

const require=createRequire(import.meta.url)
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8')
const jsx=(type,props)=>({type,props})
const nodes=n=>!n||typeof n!=='object'?[]:Array.isArray(n)?n.flatMap(nodes):[n,...nodes(n.props?.children)]
const flat=style=>Object.assign({},...[style].flat(Infinity).filter(Boolean))
const text=n=>[n.props?.children].flat(Infinity).filter(c=>typeof c==='string'||typeof c==='number').join('')

const code=require('@babel/core').transformSync(read('src/components/WizardHeader.js'),{configFile:false,babelrc:false,presets:[['@babel/preset-react',{runtime:'automatic'}]],plugins:['@babel/plugin-transform-modules-commonjs']}).code
const mods={react:{},'react/jsx-runtime':{jsx,jsxs:jsx},
 'react-native':{StyleSheet:{create:v=>v},View:'View',Text:'Text',TouchableOpacity:'Button'},
 'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:30})},
 '../theme/tokens':{colors,spacing,typography},'../theme/modeTheme':{modeTheme:m=>MODE_THEMES[m]||MODE_THEMES.property},
 '../../shared/homeMode':{HOME_MODES},'./Icon':{__esModule:true,default:'Icon'}}
const exports={};new Function('exports','require',code)(exports,name=>{if(name in mods)return mods[name];throw Error('Unexpected import '+name)})
const render=props=>nodes(exports.default(props))
const STEPS=['Basics','Location','Details','Budget','Review']

for(const mode of ['property','work'])test(`${mode}: light page, mode-accent eyebrow and bar, dark title, muted progress`,()=>{
 const theme=MODE_THEMES[mode],tree=render({mode,flow:'Post a job',title:'Post a job',step:2,steps:STEPS,onCancel(){}})
 const root=flat(tree[0].props.style)
 assert.equal(root.backgroundColor,theme.page)
 assert.equal(root.paddingTop,30+spacing.xs,'clears the status bar / notch')
 const texts=tree.filter(n=>n.type==='Text')
 const eyebrow=texts.find(n=>text(n).includes(' · Post a job'))
 assert.equal(text(eyebrow),HOME_MODES.find(m=>m.id===mode).label+' · Post a job')
 assert.equal(flat(eyebrow.props.style).color,theme.primary)
 assert.equal(flat(eyebrow.props.style).textTransform,'uppercase')
 const title=texts.find(n=>n.props.accessibilityRole==='header')
 assert.equal(text(title),'Post a job');assert.equal(flat(title.props.style).color,colors.textPrimary);assert.equal(flat(title.props.style).fontWeight,'700')
 const progress=texts.find(n=>text(n).startsWith('Step'))
 assert.equal(text(progress),'Step 2 of 5 · Location');assert.equal(flat(progress.props.style).color,colors.textSecondary)
 const segments=tree.filter(n=>flat(n.props?.style).height===4).map(n=>flat(n.props.style).backgroundColor)
 assert.deepEqual(segments,[theme.primary,theme.primary,colors.border,colors.border,colors.border])
 // No colour band, no briefcase, no WANTED.
 assert.ok(!tree.some(n=>flat(n.props?.style).height===5))
 assert.ok(!tree.some(n=>n.type==='Icon'&&n.props.name==='briefcase'))
 assert.ok(!texts.some(n=>/WANTED/i.test(text(n))))
})

test('Cancel is a neutral text button; Back only when given; busy blocks leaving and jumping',()=>{
 let cancelled=0,back=0;const jumps=[]
 const props={flow:'Post a job',title:'Post a job',step:3,steps:STEPS,onCancel:()=>cancelled++,onStepPress:i=>jumps.push(i)}
 let tree=render(props)
 const cancel=tree.find(n=>n.props?.accessibilityLabel==='Cancel')
 assert.equal(flat(cancel.props.style).backgroundColor,undefined);assert.equal(flat(cancel.props.style).borderWidth,undefined)
 assert.equal(flat(nodes(cancel).find(n=>n.type==='Text').props.style).color,colors.textSecondary)
 cancel.props.onPress();assert.equal(cancelled,1)
 assert.equal(tree.filter(n=>n.props?.accessibilityLabel==='Go back').length,0)
 tree=render({...props,onBack:()=>back++})
 tree.find(n=>n.props?.accessibilityLabel==='Go back').props.onPress();assert.equal(back,1)
 const go=label=>tree.find(n=>n.props?.accessibilityLabel==='Go to '+label)
 assert.equal(go('Basics').props.disabled,false);go('Basics').props.onPress();assert.deepEqual(jumps,[0])
 assert.equal(go('Details').props.disabled,true);assert.equal(go('Review').props.disabled,true)
 tree=render({...props,busy:true})
 assert.equal(tree.find(n=>n.props?.accessibilityLabel==='Cancel').props.disabled,true)
 assert.equal(go('Basics').props.disabled,true)
 // A start screen with no steps shows no progress.
 assert.ok(!render({flow:'Add an offering',title:'What are you offering?',onCancel(){}}).some(n=>n.type==='Text'&&text(n).startsWith('Step')))
})

test('every create/edit flow uses WizardHeader in its own mode; no colour strip left on them',()=>{
 assert.match(read('src/screens/postjob/PostJobHeader.js'),/<WizardHeader\s+mode="property"\s+flow="Post a job"/)
 const create=read('src/screens/CreateServiceScreen.js')
 assert.equal((create.match(/<WizardHeader\s+mode="work"/g)||[]).length,4,'kind choice, start choice, website, 5-step wizard')
 assert.match(create,/const flowName = isEditing \? 'Edit offering' : 'Add an offering'/)
 for(const file of ['src/screens/postjob/PostJobHeader.js','src/screens/CreateServiceScreen.js'])
  assert.doesNotMatch(read(file),/SideHeader|WANTED|briefcase/,file)
 // The on-green strip tokens went with the green header.
 for(const token of ['jobIconOnDark','listingIconOnDark','onPrimaryMuted','onPrimaryFaint'])assert.equal(colors[token],undefined,token)
})
