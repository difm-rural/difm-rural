import * as jobReviewStatus from '../shared/jobReviewStatus.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
const require=createRequire(import.meta.url)
const source=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8')
const nodes=n=>!n||typeof n!=='object'?[]:Array.isArray(n)?n.flatMap(nodes):[n,...nodes(n.props?.children)]

// Render the real ReviewModal with React and native UI replaced.
function modal(props){
 const slots=[];let index=0
 const jsx=(type,p)=>({type,props:p})
 const react={useState(v){const at=index++;if(!(at in slots))slots[at]=v;return [slots[at],n=>{slots[at]=n}]},useEffect(){}}
 react.default=react
 const mods={'../../shared/jobReviewStatus':jobReviewStatus,react:{...react,__esModule:true},'react/jsx-runtime':{jsx,jsxs:jsx,Fragment:'Fragment'},
  'react-native':{StyleSheet:{create:v=>v,absoluteFill:{}},Platform:{OS:'ios'},Keyboard:{addListener:()=>({remove(){}}),dismiss(){}},
   ...Object.fromEntries(['Modal','ScrollView','Text','TextInput','TouchableOpacity','TouchableWithoutFeedback','View'].map(n=>[n,n]))},
  '../theme/tokens':{colors:{}},'./Button':{__esModule:true,default:'Button'}}
 const exports={}
 const code=require('@babel/core').transformSync(source('src/components/ReviewModal.js'),{configFile:false,babelrc:false,presets:[['@babel/preset-react',{runtime:'automatic'}]],plugins:['@babel/plugin-transform-modules-commonjs']}).code
 new Function('exports','require',code)(exports,name=>{if(name in mods)return mods[name];throw Error('Missing '+name)})
 return {nodes:()=>{index=0;return nodes(exports.default({visible:true,title:'Review provider',onClose(){},onSubmit(){},...props}))}}
}
const skipButton=tree=>tree.find(n=>n.type==='TouchableOpacity'&&n.props.accessibilityLabel==='Skip this review')

test('ReviewModal shows "Skip this review" only when the screen offers it, and it calls onSkip',async()=>{
 assert.equal(skipButton(modal({}).nodes()),undefined)
 let skipped=0
 const button=skipButton(modal({onSkip:async()=>{skipped++}}).nodes())
 assert.ok(button)
 assert.ok(nodes(button).some(n=>n.type==='Text'&&n.props.children==='Skip this review'))
 await button.props.onPress()
 assert.equal(skipped,1)
})

test('review screens skip with the same dismissal, then go back (Activity just closes)',()=>{
 const reviews=source('src/lib/reviews.js')
 assert.match(reviews,/export async function skipReviewPrompt\(\{ kind, id, viewerRole \}\) \{\s+await dismissReviewPrompt\(supabase, \{ kind, id, viewerRole \}\)\s+requestBadgeRefresh\(\)/)
 const manage=source('src/screens/ManageTaskScreen.js')
 assert.match(manage,/skipReviewPrompt\(\{ kind: 'job', id: job\.id, viewerRole: 'requester' \}\)\s+setReviewVisible\(false\)\s+navigation\.goBack\(\)/)
 assert.match(manage,/onSkip=\{providerReview \? undefined : handleSkipReview\}/)
 const detail=source('src/screens/JobDetailScreen.js')
 assert.match(detail,/skipReviewPrompt\(\{ kind: 'job', id: job\.id, viewerRole \}\)\s+close\(\)\s+navigation\.goBack\(\)/)
 assert.match(detail,/onSkip=\{requesterReview \? undefined : \(\) => skipReview\('provider'/)
 assert.match(detail,/onSkip=\{providerReview \? undefined : \(\) => skipReview\('requester'/)
 assert.match(source('src/screens/ServiceBookingDetailScreen.js'),/onSkip=\{myReview \? undefined : async \(\) => \{\s+try \{ await skipReviewPrompt\(\{ kind: 'booking', id: booking\.id, viewerRole \}\); setReviewVisible\(false\); navigation\.goBack\(\) \}/)
 assert.match(source('src/screens/tabs/ActivityTabScreen.js'),/onSkip=\{reviewContext\?\.existing \? undefined : async/)
 // Home no longer has the inline link.
 assert.doesNotMatch(source('src/screens/tabs/HomeTabScreen.js'),/Not reviewing|dismissReviewPrompt/)
})
