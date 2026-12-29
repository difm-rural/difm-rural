import * as maintenance from '../shared/maintenance.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {jobNextMove} from '../shared/nextMove.ts'
import * as offers from '../shared/offers.ts'
import * as jobQuestions from '../shared/jobQuestions.ts'
import * as notSelected from '../shared/notSelected.ts'
const require=createRequire(import.meta.url)
const source=readFileSync(new URL('../src/screens/ManageTaskScreen.js',import.meta.url),'utf8')
const code=require('@babel/core').transformSync(source,{configFile:false,babelrc:false,plugins:['@babel/plugin-transform-react-jsx','@babel/plugin-transform-modules-commonjs']}).code
const stateNames=[...source.matchAll(/const \[([^,]+),[^\]]+\] = useState/g)].map(match=>match[1])
const nodes=value=>!value||typeof value!=='object'?[]:Array.isArray(value)?value.flatMap(nodes):[value,...nodes(value.props?.children)]
function screen(overrides={}) {
 const values={job:{id:'j',requester_id:'me',status:'open',title:'A very long rural job title '.repeat(8),category:'Fencing',location_name:'Exact farm address',price_type:'fixed',price:250,...overrides.job},authChecked:true,currentUserId:'me',bids:[],invites:[],questions:[],...overrides}
 values.job={id:'j',requester_id:'me',status:'open',title:'A very long rural job title '.repeat(8),category:'Fencing',location_name:'Exact farm address',price_type:'fixed',price:250,...overrides.job}
 let at=0,tree
 const log={navigate:[],alerts:[],share:[],updates:[],reads:[],badge:0,scroll:[]}
 const supabase={from(table){const q=new Proxy({},{get:(_,key)=>key==='then'?(resolve)=>resolve({data:[{id:'q1'}],error:null}):(...args)=>{if(key==='update')log.updates.push({table,write:args[0]});return q}});return q}}
 const react={createElement:(type,props,...children)=>{if(type==='ScrollView'&&props?.ref)props.ref.current={scrollTo:v=>log.scroll.push(v)};return typeof type==='function'?type({...props,children}):({type,props:{...props,children}})},useState:init=>{const name=stateNames[at++];return [name in values?values[name]:init,next=>values[name]=typeof next==='function'?next(values[name]):next]},useRef:init=>({current:init}),useEffect(){},useCallback:fn=>fn}
 const mocks={'../components/UnreadMessages':{useUnreadThreads:()=>null,UnreadMessages:'UnreadMessages'},'../../shared/maintenance':maintenance,'../components/JobCompletion':{useJobCompletion:job=>job.status==='completed'?{}:null,JobCompletion:'JobCompletion'},react,'react-native':{StyleSheet:{create:v=>v},Alert:{alert:(...v)=>log.alerts.push(v)},Share:{share:v=>log.share.push(v)},Platform:{OS:'android'},...Object.fromEntries(['Text','View','ScrollView','Image','TouchableOpacity','TextInput','KeyboardAvoidingView'].map(v=>[v,v]))},'../lib/supabase':{supabase},'../lib/notifications':{markNotificationsReadFor:(...v)=>log.reads.push(v)},'../lib/contactWarning':{confirmContactDetails:async()=>true},'../lib/badgeEvents':{requestBadgeRefresh:()=>log.badge++},'@react-navigation/native':{useIsFocused:()=>true,useFocusEffect(){}},'react-native-safe-area-context':{useSafeAreaInsets:()=>({top:0,bottom:0})},'../lib/lifecycle':{isJobAwarded:status=>['accepted','in_progress','awaiting_completion'].includes(status),isJobActive:status=>['open','accepted','in_progress'].includes(status),jobStatusLabel:status=>status},'../lib/nextMove':{jobNextMove},'../theme/tokens':{colors:{},typography:{}},'../../shared/formatting.js':{formatMoney:v=>`$${v}`,formatDate:v=>v},'../../shared/offers':offers,'../lib/offers':{formatOfferAmount:(v,t)=>offers.isSeparateQuote(t)?offers.formatOfferAmount(v,t):`$${v}`,isSeparateQuote:offers.isSeparateQuote,offerQuoteLine:offers.offerQuoteLine},'../../shared/jobReviewStatus':{jobReviewStatus:()=>[]},'../../shared/jobQuestions':jobQuestions,'../../shared/notSelected':notSelected,'../../shared/paymentAcknowledgement':{paymentAcknowledgementAvailable:()=>true}}
 const module={exports:{}}
 new Function('require','module','exports',code)(name=>mocks[name]??(name.includes('components/')?{__esModule:true,default:name.split('/').at(-1),JobArrangementSummary:'JobArrangementSummary',JobStatusNotice:'JobStatusNotice'}:{}),module,module.exports)
 const render=()=>{at=0;tree=module.exports.default({route:{params:{job:values.job,bidCount:values.bids.length,...overrides.params}},navigation:{getState:()=>({routeNames:['PostJob']}),push:(...v)=>log.navigate.push(v),navigate:(...v)=>log.navigate.push(v),goBack(){}}});return nodes(tree)}
 return {render,values,log,press(label){const node=render().find(n=>(n.props?.accessibilityLabel===label||n.props?.label===label));assert.ok(node,label);node.props.onPress()},text(){return render().filter(n=>n.type==='Text').flatMap(n=>n.props.children).join(' ')}}
}
test('open without offers: one status, compact performance, accessible edit/share and collapsed details',()=>{
 const s=screen();const n=s.render();assert.equal(n.filter(v=>v.type==='NextMoveBanner').length,1)
 assert.equal(n.find(v=>v.type==='NextMoveBanner').props.nextMove.label,'Waiting for offers')
 assert.equal(n.find(v=>v.type==='ListingPerformanceCard').props.compact,true)
 assert.ok(!s.text().includes('Job summary'));s.press('Edit job');assert.equal(s.log.navigate[0][0],'PostJob')
 s.press('Share job');assert.equal(s.log.share.length,1)
 assert.ok(!s.text().includes('Exact farm address'));s.press('Job details');assert.ok(s.text().includes('Exact farm address'));s.press('Job details');assert.ok(!s.text().includes('Exact farm address'))
 s.press('More actions');assert.ok(s.render().some(v=>v.props?.accessibilityLabel==='Delete job'));assert.ok(s.render().some(v=>v.props?.accessibilityLabel==='Cancel job'))
})
const bid=id=>({id,provider_id:id,amount:200,provider:{full_name:'A very long provider name '.repeat(5)}})
test('multiple offers retain individual amounts, profile and acceptance confirmations before supporting content',()=>{
 const s=screen({bids:[bid('a'),bid('b')]});const n=s.render();assert.equal(n.filter(v=>v.props?.accessibilityLabel?.startsWith('Accept offer from')).length,2)
 s.press('Accept offer from '+bid('a').provider.full_name);assert.equal(s.log.alerts[0][0],'Accept offer?')
 s.press('More actions');assert.ok(!s.render().some(v=>v.props?.accessibilityLabel==='Delete job'))
 assert.ok(n.findIndex(v=>v.props?.accessibilityLabel?.startsWith('Accept offer from'))<n.findIndex(v=>v.props?.accessibilityLabel==='Job details'))
})
const ask=(id,asker,answer=null)=>({id,asker_id:asker,question:'Question '+id,answer,created_at:'2026-12-01T01:00:00Z',askerName:'Asker '+asker})
test('questions are answered inline: no Waiting on you card, Needs your answer first, Accept stays available',()=>{
 const s=screen({questions:[ask('q1','a')],bids:[bid('a')]});const n=s.render()
 assert.equal(n.filter(v=>v.type==='NextMoveBanner').length,0)
 assert.ok(!n.some(v=>v.props?.accessibilityLabel==='Waiting on you: answer provider questions'))
 const t=s.text();assert.ok(t.indexOf('Needs your answer')<t.indexOf('Offers received'));assert.match(t,/1\s+question\b/)
 const input=n.find(v=>v.type==='TextInput');assert.equal(input.props.placeholder,'Answer each point on its own line');assert.equal(input.props.multiline,true);assert.notEqual(input.props.autoFocus,true)
 assert.ok(t.includes("Don't include exact addresses or gate codes."))
 assert.ok(n.some(v=>v.props?.accessibilityLabel?.startsWith('Accept offer from')))
})
test('0, 1 and 2 unanswered questions',()=>{
 assert.ok(!screen().text().includes('Needs your answer'))
 assert.match(screen({questions:[ask('q1','a'),ask('q2','b')]}).text(),/2\s+questions/)
 assert.equal(screen({questions:[ask('q1','a'),ask('q2','b')]}).render().filter(v=>v.type==='TextInput').length,2)
})
test('Send answer: disabled until typed, saves, moves to answered, toast and badge refresh',async()=>{
 const s=screen({questions:[ask('q1','a')]});const send=()=>s.render().find(v=>v.props?.accessibilityLabel==='Send answer to Asker a')
 assert.equal(send().props.disabled,true)
 s.render().find(v=>v.type==='TextInput').props.onChangeText('  Gate is on the left.  ')
 assert.equal(send().props.disabled,false)
 await send().props.onPress()
 assert.deepEqual(s.log.updates[0].write.answer,'Gate is on the left.');assert.equal(s.log.updates[0].table,'job_questions')
 assert.equal(s.values.questions[0].answer,'Gate is on the left.')
 assert.ok(!s.text().includes('Needs your answer'))
 assert.equal(s.values.toast,'Answer sent')
 assert.deepEqual(s.log.reads[0],[{jobId:'j',type:'new_question'}])
 // Answered list: collapsed by default, count in the header.
 assert.match(s.text(),/1\s+answered/);assert.ok(!s.text().includes('Gate is on the left.'))
 s.press('Questions and answers');assert.ok(s.text().includes('Gate is on the left.'))
})
test('two questions: answering one keeps the other and only refreshes the badge',async()=>{
 const s=screen({questions:[ask('q1','a'),ask('q2','b')]})
 s.render().find(v=>v.type==='TextInput').props.onChangeText('Yes')
 await s.render().find(v=>v.props?.accessibilityLabel==='Send answer to Asker a').props.onPress()
 assert.match(s.text(),/1\s+question\b/);assert.equal(s.log.reads.length,0);assert.equal(s.log.badge,1)
})
test('an offer from someone with an unanswered question is tagged, non-blocking',()=>{
 const s=screen({questions:[ask('q1','a')],bids:[bid('a'),bid('b')]})
 const name=bid('a').provider.full_name
 const tags=s.render().filter(v=>v.props?.accessibilityLabel?.endsWith('asked a question. Answer before accepting?'))
 assert.equal(tags.length,1);assert.equal(tags[0].props.accessibilityLabel,name+' asked a question. Answer before accepting?')
 assert.ok(s.render().some(v=>v.props?.accessibilityLabel==='Accept offer from '+name))
 const done=screen({questions:[ask('q1','a','Sure')],bids:[bid('a')]})
 assert.ok(!done.render().some(v=>v.props?.accessibilityLabel?.endsWith('Answer before accepting?')))
})
test('focus=questions scrolls to the question and highlights it, without focusing the input',()=>{
 const src=source
 assert.match(src,/questionFocusPending = useRef\(focusSection === 'questions'\)/)
 assert.match(src,/setTimeout\(\(\) => setHighlightQuestionId\(current => \(current === id \? null : current\)\), 1500\)/)
 assert.doesNotMatch(src.slice(src.indexOf('const needsAnswerJSX'),src.indexOf('const answeredJSX')),/autoFocus/)
 assert.match(src,/keyboardShouldPersistTaps="handled"/)
 // Home "Needs attention" question items open here, at the questions.
 assert.match(readFileSync(new URL('../src/screens/tabs/HomeTabScreen.js',import.meta.url),'utf8'),/unansweredQuestionCount > 0 \? \{ focus: 'questions' \}/)
 assert.match(src,/onFocus=\{\(\) => setTimeout\(\(\) => scrollToQuestion\(question\.id\), 250\)\}/)
})
for(const sorted of [null,'2026-11-23'])test('accepted provider: single status, chat available and no payment card before completion '+sorted,()=>{
 const s=screen({job:{status:'accepted'},acceptedBid:{bidId:'b',providerId:'p',providerName:'Peter Very Long Name',bidAmount:200,paymentSortedAt:sorted,paymentSortedBy:'me'}});const n=s.render()
 assert.equal(n.filter(v=>v.type==='NextMoveBanner').length,1);assert.ok(!s.text().includes('Job summary'))
 assert.equal(n.find(v=>v.type==='JobPaymentHandoff'),undefined)
 s.press('Chat with Peter');assert.equal(s.log.navigate[0][0],'Chat')
})
test('later lifecycle retains schedule/review actions and expanded original details',()=>{
 const s=screen({job:{status:'completed'}});assert.ok(s.render().some(v=>v.props?.accessibilityLabel==='Review provider'));assert.ok(s.text().includes('Job summary'))
})


test('More actions has a visible changing expand indicator and details summary uses a middle dot',()=>{
 const s=screen();const more=()=>s.render().find(n=>n.props?.accessibilityLabel==='More actions')
 assert.equal(more().props.accessibilityState.expanded,false)
 assert.ok(nodes(more()).some(n=>n.type==='Icon'&&n.props.name==='chevron-down'))
 s.press('More actions');assert.equal(more().props.accessibilityState.expanded,true)
 assert.ok(nodes(more()).some(n=>n.type==='Icon'&&n.props.name==='chevron-up'))
 assert.match(s.text(), /Fencing\s+\u00b7\s+\$250/)
})

test('Assigned provider card opens that provider\'s profile, which renders with their listings',async()=>{
 const {openProviderProfile}=await import('./support/provider-profile-screen.mjs')
 const s=screen({job:{status:'accepted',title:'Help clean barn'},acceptedBid:{bidId:'b',providerId:'peter',providerName:'Peter Provider',bidAmount:80}})
 s.press("View Peter Provider's profile")
 assert.deepEqual(s.log.navigate,[['ProviderProfile',{providerId:'peter'}]])
 const [route,params]=s.log.navigate[0]
 assert.equal(route,'ProviderProfile')
 // The listing that crashed it: an available-from date and no travel range.
 const {texts}=await openProviderProfile({params,rows:{profiles_public:{id:'peter',full_name:'Peter Provider',primary_role:'provider'},
  services_public:[{id:'t',provider_id:'peter',title:'Large trailer for hire',category:'Machinery',pricing_type:'day_rate',rate:50,travel_range_km:null,availability:['2026-11-18']}]}})
 assert.ok(texts.includes('Peter P.'));assert.ok(texts.includes('Large trailer for hire'))
})

test('Manage Job makes the full multiline job title the primary heading, with its section label above and status below',()=>{
 const s=screen();const all=s.render(),title=all.find(n=>n.type==='Text'&&n.props.accessibilityRole==='header')
 assert.equal(title.props.children[0],s.values.job.title);assert.equal(title.props.numberOfLines,undefined);assert.equal(title.props.accessibilityLabel,s.values.job.title)
 const label=all.find(n=>n.type==='Text'&&n.props.children[0]==='Manage job')
 assert.ok(label.props.style.fontSize<title.props.style.fontSize);assert.ok(all.indexOf(label)<all.indexOf(title))
 assert.ok(all.indexOf(title)<all.findIndex(n=>n.type==='NextMoveBanner'))
 assert.equal(title.props.style.minWidth,0);assert.equal(title.props.style.flexShrink,1)
 const completed=screen({job:{status:'completed'}}),rows=completed.render()
 assert.ok(rows.findIndex(n=>n.props?.accessibilityRole==='header')<rows.findIndex(n=>n.type==='JobStatusNotice'))
})

test('Share job is only offered while the job is open',()=>{
 for(const status of ['completed','cancelled']){
  const s=screen({job:{status}})
  assert.ok(!s.render().some(v=>v.props?.accessibilityLabel==='Share job'),status)
 }
})

test('Review offers opens Manage job at the offers (focus=offers scrolls there, no highlight)',()=>{
 assert.match(source,/function handleReviewBids\(\) \{\n?\r?\n?\s*if \(!ensureTaskOwner\(\)\) return\s*navigation\.navigate\('ManageTask', \{ job, bidCount, focus: 'offers' \}\)/)
 const s=screen({bids:[bid('a')],params:{focus:'offers'}})
 const card=s.render().find(n=>n.props?.onLayout&&nodes(n).some(c=>c.type==='Text'&&[c.props.children].flat().includes('Offers received')))
 card.props.onLayout({nativeEvent:{layout:{y:340,height:220}}})
 assert.deepEqual(s.log.scroll,[{y:328,animated:true}])
 assert.equal(s.values.highlightQuestionId,undefined)
 const plain=screen({bids:[bid('a')]})
 plain.render().find(n=>n.props?.onLayout&&nodes(n).some(c=>c.type==='Text'&&[c.props.children].flat().includes('Offers received'))).props.onLayout({nativeEvent:{layout:{y:340,height:220}}})
 assert.deepEqual(plain.log.scroll,[])
 // The live "Review offers" entries (Home Needs attention, new-offer notices) say focus: 'offers' too.
 assert.match(readFileSync(new URL('../src/screens/tabs/HomeTabScreen.js',import.meta.url),'utf8'),/item\.item\.bidCount > 0 \? \{ focus: 'offers' \}/)
 assert.match(readFileSync(new URL('../src/lib/notifications.js',import.meta.url),'utf8'),/\['new_bid', 'bid_updated'\]\.includes\(notification\.type\) \? \{ focus: 'offers' \}/)
})

// "Quote provided separately" offers: amount or "See quote", plus how it was sent.
test('offer card shows a separate quote as "See quote" (no total) or its total, plus the quote line',()=>{
 const s=screen({bids:[{...bid('a'),amount:null,pricing_type:'separate_quote',quote_sent_via:'email'},{...bid('b'),amount:1200,pricing_type:'separate_quote',quote_sent_via:'in_person'}]})
 const t=s.text()
 assert.match(t,/See quote/);assert.match(t,/\$1,200/)
 assert.match(t,/Quote provided separately · Email/);assert.match(t,/Quote provided separately · In person/)
 s.press(s.render().find(v=>v.props?.accessibilityLabel?.startsWith('Accept offer from')).props.accessibilityLabel)
 assert.match(s.log.alerts.at(-1)[1],/See quote/,'accept confirmation names the price')
})
test('Agreed line for an accepted separate quote, with and without a total',()=>{
 for(const [amount,price] of [[null,'See quote'],[950,'$950']]){
  const s=screen({job:{status:'accepted'},detailsExpanded:true,acceptedBid:{providerId:'a',providerName:'Sam',bidAmount:amount,pricingType:'separate_quote',quoteSentVia:'message'}})
  assert.ok(s.text().includes(`${price} · Quote provided separately · Message`),s.text())
 }
})

test('Ask again starts a repeat draft for the original provider without posting',()=>{
 const task=screen({job:{status:'completed'},acceptedBid:{providerId:'p',providerName:'Pat',pricingType:'fixed',bidAmount:135}})
 const items=task.render()
 const save=items.find(v=>v.type==='SaveWork')
 assert.equal(save.props.history.recordWork.cost,'135')
 assert.equal(save.props.reminder.source,'job:j')
 items.find(v=>v.props?.title==='Ask again').props.onPress()
 const [route,params]=task.log.navigate[0]
 assert.equal(route,'PostJob')
 assert.equal(params.mode,'repeat')
 assert.equal(params.inviteProviderId,'p')
 assert.equal(params.repeatJob.id,'j')
 assert.deepEqual(task.log.updates,[])
})
