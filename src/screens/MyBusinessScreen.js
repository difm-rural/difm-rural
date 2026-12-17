import React,{useCallback,useEffect,useRef,useState,useSyncExternalStore} from 'react'
import {Alert,Share,BackHandler,KeyboardAvoidingView,Platform,RefreshControl,ScrollView,StyleSheet,Text,TextInput,TouchableOpacity,View} from 'react-native'
import {useFocusEffect} from '@react-navigation/native'
import {useSafeAreaInsets} from 'react-native-safe-area-context'
import DateTimePicker from '@react-native-community/datetimepicker'
import {businessModel,choices,dayLabel,editorFields,editorHelp,shiftMonth,schedule,tabs,visitLabel} from '../../shared/business'
import {billingFields,billingFilters,billingHint,initialSection,preview,sectionFor,sections} from '../../shared/businessBilling'
import {addDays} from '../../shared/requestedDate'
import {formatDate} from '../../shared/formatting'
import {MODE_THEMES} from '../../shared/modeThemes'
import {supabase} from '../lib/supabase'
import {newJobId} from '../lib/draftId'
import Icon from '../components/Icon'

const theme=MODE_THEMES.work
function Button({label,onPress,primary,disabled,danger,selected,accessibilityLabel,wide,compact}){
 return <TouchableOpacity accessibilityRole="button" accessibilityLabel={accessibilityLabel||label} accessibilityState={{selected,disabled}}
  disabled={disabled} style={[css.button,wide&&css.wide,compact&&css.compact,primary&&css.primary,disabled&&{opacity:.5}]} onPress={onPress}>
  <Text style={[css.bold,primary&&css.white,danger&&css.danger]}>{label}</Text>
 </TouchableOpacity>
}
function Row({title,detail,onPress}){
 return <TouchableOpacity accessibilityRole="button" onPress={onPress} style={css.row}>
  <View style={{flex:1,gap:4}}><Text style={css.bold}>{title}</Text>{!!detail&&<Text style={css.detail}>{detail}</Text>}</View>
  <Icon name="chevron-forward" color={theme.primary} size={18}/>
 </TouchableOpacity>
}
function Picker({value,field,m}){
 const [open,setOpen]=useState(false)
 const date=field.type==='date'
 const current=new Date((date&&value?value:m.snapshot().today)+'T'+(!date&&value?value:'12:00')+':00')
 const pad=n=>String(n).padStart(2,'0')
 return <>
  <View style={css.line}>
   <Button label={value?(date?formatDate(value):value):date?'Choose date':'Choose time'} onPress={()=>setOpen(true)}/>
   {!!value&&<Button label="Clear" onPress={()=>{setOpen(false);m.change(field.key,'');if(field.key==='day')m.change('start_time','')}}/>}
  </View>
  {open&&<DateTimePicker value={current} mode={field.type} display={Platform.OS==='ios'?'spinner':'default'} is24Hour
   onChange={(event,picked)=>{
    if(Platform.OS!=='ios')setOpen(false)
    if(!picked||event.type==='dismissed')return
    m.change(field.key,date?[picked.getFullYear(),pad(picked.getMonth()+1),pad(picked.getDate())].join('-'):pad(picked.getHours())+':'+pad(picked.getMinutes()))
   }}/>}
  {open&&Platform.OS==='ios'&&<Button label="Done" onPress={()=>{if(!value)m.change(field.key,date?m.snapshot().today:'12:00');setOpen(false)}}/>}
 </>
}
function Editor({m}){
 const {form:f,data,busy,confirm}=m.snapshot()
 const [query,setQuery]=useState('')
 const work=f.kind==='work',settings=f.kind==='settings'
 const [section,choose]=useState(()=>initialSection(f.values))
 const doc=section?preview(data,f.values,section):null
 const customer=data.customers.find(c=>c.id===f.values.customer_id)
 const renderField=field=>{
   const value=f.values[field.key]
   return <View style={{gap:6}} key={field.key}>
    <Text style={css.bold}>{field.label}</Text>
    {field.type==='choice'?<View style={css.line}>
     {Object.entries(choices[field.key]).map(([key,label])=><Button key={key} selected={key===value} primary={key===value}
      label={label} disabled={busy} onPress={()=>m.change(field.key,key)}/>)}
    </View>:field.type==='customer'?<>
     {customer?<Button label={customer.name+' · Change'} onPress={()=>{m.change(field.key,'');setQuery('')}}/>:<>
      {!!data.customers.length&&<TextInput style={css.input} accessibilityLabel="Search private customers" placeholder="Search private customers" value={query} onChangeText={setQuery}/>}
      {data.customers.filter(c=>[c.name,c.location,c.phone].join(' ').toLowerCase().includes(query.toLowerCase())).slice(0,6).map(c=>
       <Row key={c.id} title={c.name} detail={c.location||c.phone} onPress={()=>m.change(field.key,c.id)}/>)}
      <Button label="+ Add customer" disabled={busy} onPress={()=>m.edit('customer')}/>
     </>}
    </>:field.type==='date'||field.type==='time'?<Picker m={m} value={value} field={field}/>:
     <TextInput style={[css.input,field.type==='notes'&&{minHeight:100,textAlignVertical:'top'}]} value={value}
      editable={!busy} maxLength={field.size} accessibilityLabel={field.label} multiline={field.type==='notes'}
      autoCapitalize={field.type==='email'?'none':'sentences'}
      keyboardType={field.type==='money'?'decimal-pad':field.type==='email'?'email-address':field.type==='tel'?'phone-pad':'default'}
      onChangeText={t=>m.change(field.key,t)}/>}
   </View>
 }
 return <View style={css.card}>
  <Text style={css.heading}>{settings?'Set up my business':(f.revision?'Edit ':'Add ')+(work?(f.values.entry_type==='followup'?'follow-up':'work'):'customer')}</Text>
  <Text style={css.detail}>{editorHelp(data,f)}</Text>
  {editorFields(f).map(renderField)}
  {work&&(f.values.entry_type==='work'||section)&&<>
   <Text style={css.heading}>Work record &amp; billing</Text>
   <View style={css.line}>{sections.map(t=><Button key={t} label={t} primary={section===t} selected={section===t} onPress={()=>choose(section===t?undefined:t)}/>)}</View>
   {section&&<>
    <Text style={css.detail}>{billingHint}</Text>
    {billingFields.filter(field=>sectionFor(field.key)===section).map(renderField)}
    {section==='Quote'&&!!f.values.quote_amount&&<Button label="Use quote as agreed price" onPress={()=>m.change('agreed_amount',f.values.quote_amount)}/>}
    {section==='Invoice'&&!!f.values.agreed_amount&&<Button label="Use agreed price" onPress={()=>m.change('invoice_amount',f.values.agreed_amount)}/>}
    {section==='Invoice'&&!!f.values.invoice_amount&&<Button label="Paid in full" onPress={()=>m.change('received_amount',f.values.invoice_amount)}/>}
    {doc?.text?<View style={[css.card,{backgroundColor:theme.page}]}>
     <Text style={css.bold}>Customer preview</Text>
     <Text selectable style={css.detail}>{doc.text}</Text>
     <Text style={css.detail}>Review before sharing. Save your changes separately.</Text>
     <Button label="Share text" onPress={async()=>{try{await Share.share({message:doc.text})}catch{Alert.alert('Unable to share','Select and copy the preview instead.')}}}/>
    </View>:<Text style={css.detail}>{doc?.error}</Text>}
   </>}
  </>}
  <View style={css.line}>
   <Button primary label={busy?'Saving…':'Save'} disabled={busy} onPress={()=>m.save()}/>
   {work&&!!f.revision&&<Button label={f.completed?'Reopen work':'Mark complete'} disabled={busy} onPress={()=>m.save('toggle')}/>}
   <Button label="Cancel" disabled={busy} onPress={m.cancel}/>
   {!settings&&!!f.revision&&!confirm&&<Button danger label="Delete" disabled={busy} onPress={()=>m.save('delete')}/>}
  </View>
  {confirm&&<><Text style={css.bold}>Delete this record permanently?</Text><View style={css.line}>
   <Button danger label="Yes, delete" disabled={busy} onPress={()=>m.save('delete')}/><Button label="Keep" onPress={m.keep}/>
  </View></>}
 </View>
}

function Business({owner,navigation}){
 const [m]=useState(()=>businessModel(supabase,owner,newJobId))
 const s=useSyncExternalStore(m.subscribe,m.snapshot,m.snapshot)
 const {data:d,tab,form}=s
 const scroll=useRef(null)
 const insets=useSafeAreaInsets()
 useFocusEffect(useCallback(()=>{
  void m.load()
  const sub=BackHandler.addEventListener('hardwareBackPress',()=>{
   if(!m.snapshot().form)return false
   m.cancel()
   return true
  })
  return ()=>sub.remove()
 },[m]))
 useEffect(()=>{scroll.current?.scrollTo({y:0,animated:false})},[form?.id,tab,s.error])
 const [showFilters,toggleFilters]=useState(false)
 const [filter,setFilter]=useState('All')
 const [expanded,expand]=useState('')
 const agenda=d&&schedule(d,s.today,tab,s.anchor)
 function open(v){
  if(v.kind==='private')m.edit('work',v.id)
  else if(v.kind==='job')navigation.navigate('JobDetail',{job:{id:v.id,title:v.title,_viewerRole:'provider'}})
  else navigation.navigate('ServiceBookingDetail',{booking:{id:v.id},viewerRole:'provider'})
 }
 const rows=(list,dated=false)=>list.map(v=><Row key={v.kind+v.id} title={v.title} onPress={()=>open(v)}
  detail={(dated&&v.day?formatDate(v.day)+' · ':'')+visitLabel(v,s.today)}/>)
 const q=s.search.trim().toLowerCase()
 const contacts=d?.customers.filter(c=>[c.name,c.phone,c.email,c.location].join(' ').toLowerCase().includes(q))||[]
 const members=d?.connections.filter(c=>c.name.toLowerCase().includes(q))||[]
 return <KeyboardAvoidingView style={[css.screen,{paddingTop:insets.top}]} behavior={Platform.OS==='ios'?'padding':undefined}>
  <View style={css.bar}><Button label={form?'‹ Back':'‹ My Work'} onPress={form?m.cancel:()=>navigation.goBack()}/>
   <Text accessibilityRole="header" style={css.heading}>My Business</Text></View>
  <ScrollView ref={scroll} contentContainerStyle={{padding:16,gap:14,paddingBottom:insets.bottom+100}} keyboardShouldPersistTaps="handled"
   refreshControl={form?undefined:<RefreshControl refreshing={s.busy} onRefresh={()=>m.load()}/>}>
   {!!s.error&&<Text accessibilityRole="alert" style={css.danger}>{s.error}</Text>}
   {!!s.notice&&<Text style={css.detail}>{s.notice}</Text>}
   {form?<Editor key={form.id} m={m}/>:!agenda?s.error?<Button label="Retry" onPress={()=>m.load()}/>:<Text>Loading schedule…</Text>:<>
    {tab!=='Billing'&&<View style={[css.card,css.hero]}>
     <Text style={[css.title,css.white]}>{d.settings?.name||'My work schedule'}</Text>
     <Text style={css.white}>{[d.settings?.services,d.settings?.area].filter(Boolean).join(' · ')||'Plan your Rural Connections and private work together.'}</Text>
     <View style={css.line}><Button label={d.settings?'Edit business':'Set up my business'} onPress={()=>m.edit('settings')}/></View>
    </View>}
    <View style={css.line}><Button wide primary label="+ Add work" onPress={()=>m.edit('work','','',tab==='Week'||tab==='Month'?s.anchor:s.today)}/><Button wide label="+ Add customer" onPress={()=>m.edit('customer')}/>
    </View>
    <View style={css.line}>{tabs.map(t=><Button compact key={t} primary={tab===t} selected={tab===t} label={t==='Follow-ups'&&agenda.due?t+' ('+agenda.due+')':t} onPress={()=>m.tab(t)}/>)}</View>
    {tab==='Billing'?<View style={css.card}>
     <Text style={css.heading}>Private billing</Text>
     <Text style={css.detail}>All private work · NZD. Outstanding includes overdue invoices.</Text>
     {agenda.billing.totals.map(t=><View key={t.label} style={[css.line,{justifyContent:'space-between'}]}><Text style={css.detail}>{t.label}</Text><Text style={css.heading}>{t.value}</Text></View>)}
     <TextInput accessibilityLabel="Search billing" placeholder="Search work, customer or invoice" style={css.input} value={s.search} onChangeText={m.search}/>
     <Button label={showFilters?'Hide filters':'Filter · '+filter} onPress={()=>toggleFilters(!showFilters)}/>
     {showFilters&&<View style={css.line}>{billingFilters.map(t=><Button key={t} label={t} primary={filter===t} selected={filter===t} onPress={()=>{setFilter(t);toggleFilters(false)}}/>)}</View>}
     {agenda.billing.filter(filter,s.search).map(({visit,detail})=><Row key={visit.id} title={visit.title}
      detail={[visit.customer,detail].filter(Boolean).join(' · ')} onPress={()=>open(visit)}/>)}
     {!agenda.billing.filter(filter,s.search).length&&<Text style={css.detail}>{agenda.billing.records.length?'No matching records.':'Add work or open a job in your private diary to record a quote, agreed price or invoice.'}</Text>}
    </View>:tab==='Follow-ups'?<View style={css.card}><Text style={css.heading}>Open follow-ups</Text>
     <Button primary label="+ Follow-up" onPress={()=>m.followUp()}/>
     <Text style={css.detail}>Open a private reminder to reschedule or mark complete.</Text>
     {rows(agenda.callbacks,true)}{!agenda.callbacks.length&&<Text>No follow-ups planned.</Text>}
    </View>:tab==='My Customers'?<>
     <TextInput accessibilityLabel="Search customers" placeholder="Search customers" style={css.input} value={s.search} onChangeText={m.search}/>
     <View style={css.card}><Text style={css.heading}>Private customers</Text>
      {!contacts.length&&<Text style={css.detail}>{q?'No matching customers.':'Add a customer from outside Rural Connections. They don’t need an account.'}</Text>}
      {contacts.map(c=><View key={c.id} style={{gap:6}}><Row title={c.name} detail={[c.location,c.phone,c.email].filter(Boolean).join(' · ')} onPress={()=>m.edit('customer',c.id)}/>
       <View style={css.line}><Button label="+ Add work" accessibilityLabel={'Add work for '+c.name} onPress={()=>m.edit('work','',c.id)}/>
        <Button label="+ Follow-up" onPress={()=>m.followUp(c.id)}/>
        {agenda.history.has(c.id)&&<Button label={(expanded===c.id?'Hide':'View')+' diary ('+agenda.history.get(c.id).length+')'} onPress={()=>expand(expanded===c.id?'':c.id)}/>}
       </View>{expanded===c.id&&rows(agenda.history.get(c.id)||[],true)}</View>)}
     </View>
     <View style={css.card}><Text style={css.heading}>Rural Connections customers</Text>
      {!members.length&&<Text style={css.detail}>{q?'No matching customers.':'Customers appear here after you complete work together.'}</Text>}
      {members.map(c=><View key={c.id} style={{gap:6}}><Row title={c.name} detail="Work history" onPress={()=>navigation.navigate('ConnectionDetail',{side:'customers',
       connection:{...c,personId:c.id,person:{id:c.id,full_name:c.name},times_worked:c.times,provider_id:owner,requester_id:c.id}})}/><View style={css.line}>
        <Button label="+ Add work" onPress={()=>m.edit('work','','',s.today,c.id)}/>
        <Button label="+ Follow-up" onPress={()=>m.followUp('',c.id)}/>
        {agenda.history.has('member-'+c.id)&&<Button label={expanded==='member-'+c.id?'Hide diary':'View diary'} onPress={()=>expand(expanded==='member-'+c.id?'':'member-'+c.id)}/>}
       </View>{expanded==='member-'+c.id&&rows(agenda.history.get('member-'+c.id)||[],true)}</View>)}
      <Button label="View all customer connections" onPress={()=>navigation.navigate('Connections',{side:'customers'})}/>
     </View>
    </>:tab==='Completed'?<View style={css.card}><Text style={css.heading}>Completed private work</Text>
     {agenda.completed.map(v=><View key={v.id} style={{gap:6}}>{rows([v],true)}
      <Button label="+ Follow-up" onPress={()=>m.followUp(v.customer_id||'',v.connection_id||'','Follow up · '+v.title)}/></View>)}{!agenda.completed.length&&<Text style={css.detail}>No completed private work yet.</Text>}
     <Button label="Rural Connections history" onPress={()=>navigation.getParent()?.navigate('Activity',{screen:'ActivityMain',params:{showHistory:true,homeFocus:null}})}/>
    </View>:<>
     {tab==='Week'&&<View style={css.line}><Button label="‹ Previous" onPress={()=>m.tab('Week',addDays(s.anchor,-7))}/>
      <Button label="This week" onPress={()=>m.tab('Week')}/><Button label="Next ›" onPress={()=>m.tab('Week',addDays(s.anchor,7))}/></View>}
     {tab==='Month'&&<View style={css.card}>
      <View style={[css.line,{justifyContent:'space-between'}]}>
       <Button label="‹" accessibilityLabel="Previous month" onPress={()=>m.tab('Month',shiftMonth(s.anchor,-1))}/>
       <Text style={css.heading}>{agenda.month.label}</Text>
       <Button label="›" accessibilityLabel="Next month" onPress={()=>m.tab('Month',shiftMonth(s.anchor,1))}/>
      </View>
      <View style={{flexDirection:'row',flexWrap:'wrap'}}>
       {['Mo','Tu','We','Th','Fr','Sa','Su'].map(x=><Text key={x} style={[css.bold,{width:'14.28%',textAlign:'center'}]}>{x}</Text>)}
       {agenda.month.cells.map(({day,number,count})=>number?<TouchableOpacity key={day} accessibilityRole="button"
        accessibilityLabel={dayLabel(day)+' · '+count+' open'} accessibilityState={{selected:day===s.anchor}}
        style={[css.cell,day===s.today&&{borderColor:theme.primary},day===s.anchor&&css.primary]} onPress={()=>m.tab('Month',day)}>
        <Text style={[css.bold,day===s.anchor&&css.white]}>{number}</Text>
        <Text style={[css.detail,day===s.anchor&&css.white]}>{count||''}</Text>
       </TouchableOpacity>:<View key={day} style={css.cell}/>)}
      </View>
      <Text style={css.detail}>Counts include open work and follow-ups.</Text>
      <Button label="Back to today" onPress={()=>m.tab('Month')}/>
     </View>}
     {agenda.days.map(({day,items})=><View style={[css.card,day===s.today&&css.current]} key={day}>
      <View style={[css.line,{justifyContent:'space-between'}]}><Text style={css.heading}>{dayLabel(day)} {day.slice(0,4)}</Text>
       <Button label="+ Add" accessibilityLabel={'Add work for '+dayLabel(day)} onPress={()=>m.edit('work','','',day)}/></View>
      {rows(items)}{!items.length&&<Text style={css.detail}>Nothing scheduled</Text>}
     </View>)}
     <View style={css.card}><Text style={css.heading}>To arrange</Text>
      {rows(agenda.unscheduled)}{!agenda.unscheduled.length&&<Text style={css.detail}>No work waiting for a date.</Text>}</View>
     {agenda.next&&<View style={css.card}><Text style={css.heading}>Coming up</Text>{rows([agenda.next],true)}</View>}
     {!!agenda.earlier.length&&<View style={css.card}><Text style={css.heading}>Earlier work still open</Text>{rows(agenda.earlier,true)}</View>}
     <Text style={css.detail}>New Zealand time · Requested dates stay under To arrange until confirmed.</Text>
    </>}
   </>}
  </ScrollView>
 </KeyboardAvoidingView>
}

export default function MyBusinessScreen({navigation}){
 const [owner,setOwner]=useState(null)
 useEffect(()=>{
  const {data}=supabase.auth.onAuthStateChange((_,session)=>setOwner(session?.user.id||''))
  return ()=>data.subscription.unsubscribe()
 },[])
 return owner?<Business key={owner} owner={owner} navigation={navigation}/>:<View style={[css.screen,{justifyContent:'center',padding:24}]}>
  <Text>{owner===null?'Loading…':'Sign in to view My Business.'}</Text><Button label="Back" onPress={()=>navigation.goBack()}/></View>
}
const css=StyleSheet.create({
 screen:{flex:1,backgroundColor:theme.page},
 bar:{flexDirection:'row',alignItems:'center',gap:16,paddingHorizontal:16,paddingVertical:8},
 hero:{backgroundColor:theme.dark,padding:20},
 card:{backgroundColor:'white',padding:16,borderRadius:16,borderWidth:1,borderColor:theme.tintBorder,gap:12},
 cell:{width:'14.28%',minHeight:46,alignItems:'center',justifyContent:'center',borderWidth:1,borderRadius:10,borderColor:'transparent'},
 current:{borderTopWidth:4,borderTopColor:'#47778a'},
 line:{flexDirection:'row',flexWrap:'wrap',gap:8,alignItems:'center'},
 button:{borderRadius:12,paddingHorizontal:13,minHeight:44,paddingVertical:10,alignItems:'center',justifyContent:'center',borderWidth:1,borderColor:theme.tintBorder,backgroundColor:'white'},
 compact:{flexBasis:'30%',flexGrow:1,paddingHorizontal:3,paddingVertical:6},
 wide:{flexBasis:'46%',flexGrow:1},
 primary:{backgroundColor:theme.primary,borderColor:theme.primary},
 title:{fontWeight:'800',fontSize:24},
 heading:{fontWeight:'700',fontSize:18,color:theme.ink},
 bold:{fontWeight:'700',fontSize:14,color:theme.ink},
 detail:{fontSize:14,color:'#485c66',lineHeight:20},
 row:{flexDirection:'row',alignItems:'center',gap:8,backgroundColor:theme.page,padding:12,borderRadius:10},
 input:{padding:12,fontSize:16,minHeight:48,borderRadius:9,borderWidth:1,borderColor:theme.tintBorder,color:theme.ink,backgroundColor:'white'},
 white:{color:'white'},danger:{color:'#a53223'}
})
