import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createRequire} from 'node:module'
import vm from 'node:vm'
const require=createRequire(import.meta.url)
const source=await readFile(new URL('../src/screens/postjob/PostJobHeader.js',import.meta.url),'utf8')
const code=require('@babel/core').transformSync(source,{configFile:false,babelrc:false,presets:[['@babel/preset-react',{runtime:'automatic'}]],plugins:['@babel/plugin-transform-modules-commonjs']}).code
// PostJobHeader hands the shared WizardHeader an onStepPress; tapping a
// completed step returns to that step's registered route.
for(const first of ['PostJob','GuestPostJob'])test(`mobile completed Basics returns to registered ${first} route`,()=>{
 const calls=[],module={exports:{}}
 const jsx=(type,props)=>({type,props})
 vm.runInNewContext(code,{exports:module.exports,require(name){
  if(name==='react')return {}
  if(name==='react/jsx-runtime')return {jsx,jsxs:jsx}
  if(name==='@react-navigation/native')return {useNavigation:()=>({getState:()=>({routeNames:[first,'PostJobStep2Location']}),popTo:name=>calls.push(name)})}
  if(name==='../../components/WizardHeader')return {default:'WizardHeader',__esModule:true}
  if(name==='./usePostJobCancel')return {usePostJobCancel:()=>()=>{}}
  throw Error(name)
 }})
 const tree=module.exports.default({currentStep:3,onBack(){}})
 assert.equal(tree.type,'WizardHeader')
 assert.deepEqual([...tree.props.steps],['Basics','Location','Details','Budget','Review'])
 tree.props.onStepPress(0);assert.deepEqual(calls,[first])
 tree.props.onStepPress(1);assert.deepEqual(calls,[first,'PostJobStep2Location'])
})
