import {reportGroups,reportView,loadUsage,rowText,reportFile,exportHint} from '../../shared/businessReports'
import {businessInbox,inboxCards} from '../../shared/businessInbox'
import {ConnectedEquipment} from '../components/ConnectedEquipment'
import {PinEditor,RainDelay,ScheduleMap} from './BusinessSchedule'
import {visitTime} from '../../shared/businessSchedule'
import {monday} from '../../shared/business'
import React,{useCallback,useEffect,useRef,useState,useSyncExternalStore} from 'react'
import * as ImagePicker from 'expo-image-picker'
import {shrinkPhoto} from '../lib/shrinkPhoto'
import {documentEditor} from '../../shared/businessDocumentEditor'
import {shareBusinessFile,shareBusinessPdf} from '../lib/shareBusinessPdf'
import {workFiles} from '../../shared/workFiles'
import {directory,customerProfile,sitesFor,siteDetails,mapsLink} from '../../shared/businessCustomers'
import {syncLabel,syncExplanation} from '../../shared/businessOffline'
import {phoneDiary} from '../lib/businessStorage'
import {Alert,AppState,Linking,Share,Image,BackHandler,KeyboardAvoidingView,Platform,RefreshControl,ScrollView,StyleSheet,Text,TextInput,TouchableOpacity,View} from 'react-native'
import {useFocusEffect} from '@react-navigation/native'
import {useSafeAreaInsets} from 'react-native-safe-area-context'
import DateTimePicker from '@react-native-community/datetimepicker'
import {panels,operationList,areaHint} from '../../shared/businessOperations'
import {moveWarnings,saveLabel,fieldDetails,startedLabel,fieldLinks,editorTitle,equipmentWarning,businessModel,choices,dayLabel,editorHelp,shiftMonth,schedule,mainNav,navigation as diaryNavigation,todayView,visitSummary,visitLabel} from '../../shared/business'
import {billingTarget,billingFields,billingFilters,billingHint,preview,sectionFor} from '../../shared/businessBilling'
import {addDays} from '../../shared/requestedDate'
import {formatDate} from '../../shared/formatting'
import {MODE_THEMES} from '../../shared/modeThemes'
import {supabase} from '../lib/supabase'
import {newJobId} from '../lib/draftId'
import Icon from '../components/Icon'

const theme=MODE_THEMES.work
function Button({label,onPress,primary,disabled,danger,selected,accessibilityLabel,wide,compact,field}){
 return <TouchableOpacity accessibilityRole="button" accessibilityLabel={accessibilityLabel||label} accessibilityState={{selected,disabled}}
  disabled={disabled} style={[css.button,field&&css.fieldButton,wide&&css.wide,compact&&css.compact,primary&&css.primary,disabled&&{opacity:.5}]} onPress={onPress}>
  <Text style={[css.bold,field&&{fontSize:16},primary&&css.white,danger&&css.danger]}>{label}</Text>
 </TouchableOpacity>
}
function Fold({label,children}){
 const [open,setOpen]=useState(false)
 return <>
  <TouchableOpacity accessibilityRole="button" accessibilityState={{expanded:open}} style={css.fold} onPress={()=>setOpen(!open)}>
   <Text style={[css.bold,{flex:1}]}>{label}</Text><Text style={css.heading}>{open?'−':'+'}</Text>
  </TouchableOpacity>
  {open&&children}
 </>
}
function Row({title,detail,onPress}){
 return <TouchableOpacity accessibilityRole="button" onPress={onPress} style={css.row}>
  <View style={{flex:1,gap:4}}><Text style={css.bold}>{title}</Text>{!!detail&&<Text style={css.detail}>{detail}</Text>}</View>
  <Icon name="chevron-forward" color={theme.primary} size={18}/>
 </TouchableOpacity>
}
function Picker({value,field,m,required}){
 const [open,setOpen]=useState(false)
 const date=field.type==='date'
 const current=new Date((date&&value?value:m.snapshot().today)+'T'+(!date&&value?value:'12:00')+':00')
 const pad=n=>String(n).padStart(2,'0')
 return <>
  <View style={css.line}>
   <Button label={value?(date?formatDate(value):value):date?'Choose date':'Choose time'} onPress={()=>setOpen(true)}/>
   {!required&&!!value&&<Button label="Clear" onPress={()=>{setOpen(false);m.change(field.key,'');if(field.key==='day')m.change('start_time','')}}/>}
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
function FieldPhotos({m,id,busy,setUploading}){
 const pending=m.snapshot().sync?.pending
 const [files]=useState(()=>workFiles(supabase,m.owner,id,newJobId,'business-work',m.uploads))
 const [rows,setRows]=useState([]),[error,setError]=useState('')
 useEffect(()=>{
  let active=true
  files.list().then(data=>{if(active)setRows(data)}).catch(()=>{if(active)setError('Could not load photos.')})
  return ()=>{active=false}
 },[files,pending])
 async function run(action){
  if(busy)return
  setUploading(true);setError('')
  try{await action();setRows(await files.list())}
  catch(e){setError(e.message||'Could not update photos.')}
  finally{setUploading(false)}
 }
 async function add(kind,camera){
  if(camera&&!(await ImagePicker.requestCameraPermissionsAsync()).granted)throw Error('Allow camera access or choose an existing photo.')
  const options={mediaTypes:['images'],quality:0.9}
  const picked=camera?await ImagePicker.launchCameraAsync(options):await ImagePicker.launchImageLibraryAsync(options)
  if(picked.canceled)return
  const original=picked.assets[0]
  const image=await shrinkPhoto(original,2048,{jpeg:true})
  if(image===original)throw Error('Could not prepare the photo. Try another image.')
  await files.add(kind,await (await fetch(image.uri)).arrayBuffer(),'image/jpeg')
 }
 return <>
  <Text style={css.detail}>Photos save separately, even if you cancel. Pending photos upload when connected.</Text>
  {rows.map(({name,label},i)=><View style={css.line} key={name}>
   <Button label={label+' · '+(i+1)} onPress={()=>files.open(name).then(url=>Linking.openURL(url)).catch(()=>setError('Could not open photo.'))}/>
   <Button label="Remove" disabled={busy} onPress={()=>Alert.alert('Remove this photo permanently?',label,[{text:'Cancel',style:'cancel'},{text:'Remove',style:'destructive',onPress:()=>run(()=>files.remove(name))}])}/>
  </View>)}
  <View style={css.line}>{['before','after'].map(kind=><Button field wide key={kind} label={'Take '+kind+' photo'} disabled={busy}
   onPress={()=>run(()=>add(kind,true))}/>)}</View>
  <Button label="Choose from photo library" disabled={busy} onPress={()=>Alert.alert('Add photo','When was it taken?',[
   {text:'Before work',onPress:()=>run(()=>add('before',false))},
   {text:'After work',onPress:()=>run(()=>add('after',false))},{text:'Cancel',style:'cancel'}])}/>
  {!!error&&<><Text accessibilityRole="alert">{error}</Text><Button label="Refresh photos" onPress={()=>run(async()=>{})}/></>}
 </>
}
function cancelEdit(m){
 if(!m.snapshot().dirty){m.cancel();return}
 Alert.alert('Discard unsaved changes?','Your saved photos will stay with the visit.',[
  {text:'Keep editing',style:'cancel'},{text:'Discard draft',style:'destructive',onPress:m.cancel}])
}
function DocumentForm({m,renderField}){
 const [revise,setRevise]=useState(false)
 const [loading,setLoading]=useState(false)
 const {form:f,busy,error}=m.snapshot()
 const {controls,locked}=documentEditor(m,revise)
 async function pick(change){
  setLoading(true)
  try{
   const result=await ImagePicker.launchImageLibraryAsync({mediaTypes:['images']})
   if(result.canceled)return
   const image=await shrinkPhoto(result.assets[0],200,{jpeg:true})
   if(!image.base64||image.base64.length>31970)throw Error()
   change('data:image/jpeg;base64,'+image.base64)
  }catch{Alert.alert('Choose a smaller logo')}finally{setLoading(false)}
 }
 return <View style={css.card} pointerEvents={loading||busy?'none':'auto'}>
  <Text style={css.heading}>{f.invoice?'Invoice':'Quote'}</Text>
  {!locked&&m.documentFields(f).map(renderField)}
  {controls.map((c,i)=>{
   if(c.type==='field')return renderField(c.field)
   if(c.type==='title'||c.type==='note')return <Text key={i} style={c.type==='title'?css.bold:css.detail}>{c.text}</Text>
   if(c.type==='options')return <View key={i} style={css.line}>{c.items.map(a=><Button key={a.label} primary={a.primary||a.selected} selected={a.selected} label={a.label} onPress={a.run}/>)}</View>
   if(c.type==='input')return <View key={i} style={{gap:6}}><Text style={css.bold}>{c.label}</Text>
    {c.format==='date'?<Picker value={c.value} field={{type:'date',key:'custom'}} m={{snapshot:m.snapshot,change:(_,value)=>c.change(value)}}/>:
     <TextInput accessibilityLabel={c.label} style={css.input} value={c.value} maxLength={c.size} keyboardType={c.format==='money'?'decimal-pad':'default'} multiline={c.format==='notes'} onChangeText={c.change}/>}</View>
   if(c.type==='logo')return c.value?<View key={i} style={css.line}><Image source={{uri:c.value}} style={{width:110,height:60}} resizeMode="contain"/><Button label="Remove logo" onPress={()=>c.change('')}/></View>:<Button key={i} label="Add logo (optional)" onPress={()=>pick(c.change)}/>
   if(c.type==='preview')return <View key={i} style={[css.card,{backgroundColor:theme.page}]}><Text style={css.detail}>{c.text}</Text></View>
   if(c.type==='copy')return <View key={i} style={css.line}><Text style={css.bold}>{c.label}</Text>
    <Button label="Share PDF" primary onPress={async()=>{try{const message=await shareBusinessPdf(c.copy);if(message)Alert.alert(message)}catch{Alert.alert('Unable to share PDF','Try sharing the saved text.')}}}/>
    <Button label="Share text" onPress={async()=>{try{await Share.share({message:c.copy.text})}catch{Alert.alert('Unable to share')}}}/></View>
  })}
  {!!error&&<Text style={css.danger}>{error}</Text>}
  <View style={css.line}>
   {locked&&<Button label={'Revise '+f.doc.kind} onPress={()=>setRevise(true)}/>}
   <Button label={locked?'Close':'Cancel'} onPress={()=>cancelEdit(m)}/>
  </View>
 </View>
}
function Editor({m,navigation}){
 const {form:f,data,confirm}=m.snapshot()
 const [uploading,setUploading]=useState(false)
 const busy=m.snapshot().busy||uploading
 const [query,setQuery]=useState('')
 const work=f.kind==='work',settings=f.kind==='settings'
 const [showRecord,choose]=useState(!!f.values.work_done)
 const doc=showRecord?preview(data,f.values,'Work record'):null
 const noteInput=useRef(null)
 const warning=f.quick==='Reschedule'||f.quick==='Rain delay'?moveWarnings(data,f).join(' · '):equipmentWarning(data,f)
 const people=directory(data)
 const customer=people.find(c=>c.key===(f.values.connection_id?'member-'+f.values.connection_id:f.values.customer_id))
 const sites=sitesFor(data,f.values.customer_id,f.values.connection_id)
 const renderField=field=>{
   if(field.type==='site'&&!sites.length)return null
   const value=f.values[field.key]
   const dictation=(f.quick==='Field notes'&&field.key==='notes')||(f.quick==='Finish visit'&&field.key==='work_done')
   if(field.key==='map_pin')return <PinEditor key={field.key} m={m} css={css} Button={Button} value={value}/>
   return <View style={{gap:6}} key={field.key}>
    <Text style={css.bold}>{field.label}</Text>
    {field.type==='site'?<View style={css.line}>
     <Button label="No property" primary={!value} onPress={()=>m.change(field.key,'')}/>
     {sites.map(site=><Button key={site.id} label={site.name} primary={value===site.id} onPress={()=>m.change(field.key,site.id)}/>)}
    </View>:field.type==='equipment'?<>
     {data.equipment?.length?<View style={css.line}>
      <Button label="No equipment" primary={!value} onPress={()=>m.change(field.key,'')}/>
      {data.equipment.map(e=><Button key={e.id} label={[e.name,e.reference].filter(Boolean).join(' · ')}
       primary={value===e.id} selected={value===e.id} onPress={()=>m.change(field.key,e.id)}/>)}
     </View>:<Text style={css.detail}>Add equipment under More.</Text>}
     {!!warning&&<Text style={css.danger}>{warning}</Text>}
    </>:field.type==='choice'?<View style={css.line}>
     {Object.entries(choices[field.key]).map(([key,label])=><Button key={key} selected={key===value} primary={key===value}
      label={label} disabled={busy} onPress={()=>m.change(field.key,key)}/>)}
    </View>:field.type==='customer'?<>
     {customer?<Button label={customer.name+' · Change'} onPress={()=>{m.change(field.key,'');setQuery('')}}/>:<>
      {!!people.length&&<TextInput style={css.input} accessibilityLabel="Search customers" placeholder="Search customers" value={query} onChangeText={setQuery}/>}
      {directory(data,query).slice(0,6).map(c=>
       <Row key={c.key} title={c.name} detail={c.detail} onPress={()=>m.change(field.key,c.key)}/>)}
      <Button label="+ Add customer" disabled={busy} onPress={()=>m.edit('customer')}/>
     </>}
    </>:field.type==='date'||field.type==='time'?<Picker m={m} value={value} field={field}/>:
     <TextInput ref={dictation?noteInput:undefined} style={[css.input,field.type==='notes'&&{minHeight:f.quick?66:100,textAlignVertical:'top'}]} value={value}
      editable={!busy} maxLength={field.size} accessibilityLabel={field.label} multiline={field.type==='notes'}
      autoCapitalize={field.type==='email'?'none':'sentences'}
      keyboardType={field.type==='money'?'decimal-pad':field.type==='email'?'email-address':field.type==='tel'?'phone-pad':'default'}
      onChangeText={t=>m.change(field.key,t)}/>}
    {dictation&&<>
     <Button label="Type or dictate" disabled={busy} onPress={()=>noteInput.current?.focus()}/>
     <Text style={css.detail}>Use the microphone on your keyboard if available. Check the wording before saving.</Text>
    </>}
    {!!f.quick&&['actual_hours','machine_hours'].includes(field.key)&&<View style={css.line}>
     {[15,30,60].map(minutes=><Button compact key={minutes} label={minutes===60?'+ 1 hr':'+'+minutes+' min'}
      accessibilityLabel={'Add '+minutes+' minutes to '+field.label} disabled={busy||!Number.isFinite(Number(value))}
      onPress={()=>m.change(field.key,String(Math.round((Number(value)+minutes/60)*100)/100))}/>)}
    </View>}
    {field.key==='day'&&(f.quick==='Reschedule'||f.quick==='Rain delay')&&<View style={css.line}>
     {[1,2,7].map(n=><Button key={n} compact label={n===1?'Tomorrow':n===2?'In 2 days':'In a week'} disabled={busy}
      onPress={()=>m.change('day',addDays(m.snapshot().today,n))}/>)}
    </View>}
   </View>
 }
 const charge=m.jobCharge()
 if(f.doc)return <DocumentForm key={f.revision} m={m} renderField={renderField}/>
 return <View style={css.card}>
  <Text style={css.heading}>{editorTitle(f)}</Text>
  <Text style={css.detail}>{editorHelp(data,f)}</Text>
  {charge&&<View style={css.card}>
   <Text style={css.detail}>{charge.text}</Text>
   {!!charge.action&&<Button disabled={busy} label={charge.action} onPress={m.applyJobCharge}/>}
  </View>}
  {!!f.source&&<Button label="Original job" onPress={()=>navigation.navigate('JobDetail',{job:{id:f.source,title:f.values.title,_viewerRole:'provider'}})}/>}
  {m.documentFields(f).map(renderField)}
  {work&&!!f.revision&&!f.invoice&&f.values.entry_type==='work'&&(!f.quick||f.quick==='Finish visit'||f.quick==='Field notes')&&
   (f.photos||f.quick==='Field notes'?<FieldPhotos m={m} id={f.id} busy={busy} setUploading={setUploading}/>:
    <Fold label="Before & after photos"><FieldPhotos m={m} id={f.id} busy={busy} setUploading={setUploading}/></Fold>)}
  {uploading&&<Text>Updating photos…</Text>}
  {!!f.quick&&!!warning&&<Text style={css.danger}>{warning}</Text>}
  {work&&!f.quick&&!f.previous&&f.values.entry_type==='work'&&<>
   <Text style={css.heading}>Work record &amp; billing</Text>
   <View style={css.line}>
    <Button label="Work record" primary={showRecord} onPress={()=>choose(!showRecord)}/>
    <Button label="Quote" onPress={()=>m.openDocument('quote')}/>
    <Button label="Invoice" onPress={()=>m.openDocument('invoice')}/>
   </View>
   {showRecord&&<>
    {fieldDetails.map(renderField)}
    <Text style={css.detail}>{billingHint}</Text>
    {billingFields.filter(field=>sectionFor(field.key)==='Work record'||field.key==='agreed_amount').map(renderField)}
    {doc?.text&&!m.snapshot().dirty&&!!f.revision?<View style={[css.card,{backgroundColor:theme.page}]}>
     <Text style={css.bold}>Saved work record</Text>
     <Text selectable style={css.detail}>{doc.text}</Text>
     <Button label="Share text" onPress={async()=>{try{await Share.share({message:doc.text})}catch{Alert.alert('Unable to share','Select and copy the preview instead.')}}}/>
    </View>:<Text style={css.detail}>{doc?.error||'Save your work record before sharing.'}</Text>}
   </>}
  </>}
  <View style={css.line}>
   <Button field={!!f.quick} wide={!!f.quick} primary label={busy?'Saving…':saveLabel(f)} disabled={busy} onPress={()=>m.save()}/>
   {f.quick==='Finish visit'&&<>
    <Button label="Prepare invoice" disabled={busy} onPress={()=>m.save('save','invoice')}/>
    <Button label="Schedule next visit" disabled={busy} onPress={()=>m.save('save','next')}/>
   </>}
   {!f.invoice&&!f.quick&&work&&!!f.revision&&<Button label={f.completed?'Reopen work':'Mark complete'} disabled={busy} onPress={()=>m.save('toggle')}/>}
   <Button label="Cancel" disabled={busy} onPress={()=>cancelEdit(m)}/>
   {!f.invoice&&!f.quick&&!settings&&!!f.revision&&!confirm&&<Button danger label="Delete" disabled={busy} onPress={()=>m.save('delete')}/>}
  </View>
  {confirm&&<><Text style={css.bold}>Delete this record permanently?</Text><View style={css.line}>
   <Button danger label="Yes, delete" disabled={busy} onPress={()=>m.save('delete')}/><Button label="Keep" onPress={m.keep}/>
  </View></>}
 </View>
}

function Inbox({m,local,permissions}){
 const [box]=useState(()=>businessInbox(supabase,m.owner,()=>m.load(),typeof permissions==='string'?permissions:undefined))
 const state=useSyncExternalStore(box.subscribe,box.snapshot,box.snapshot)
 const diary=m.snapshot().data
  useEffect(()=>{void box.load(permissions?'Permissions':'Pending')},[box,permissions])
 if(!diary)return null
 return <>
  <Button label={state.busy?'Checking inbox…':'Refresh inbox'} disabled={state.busy} onPress={()=>box.load()}/>
  {!!state.error&&<Text accessibilityRole="alert" style={css.danger}>{state.error}</Text>}
  {!!state.notice&&<Text accessibilityLiveRegion="polite" accessibilityRole="alert" style={css.bold}>{state.notice}</Text>}
  {local&&<Text style={css.detail}>Connect and sync your diary before reviewing suggestions.</Text>}
  {inboxCards(box,diary).map((c,i)=><View key={i} style={css.card}>
   <Text accessibilityLiveRegion={c.focused?'polite':undefined} accessibilityRole="header" style={css.heading}>{c.title}</Text>
   {c.lines.map((line,j)=><Text key={j} selectable style={css.detail}>{line}</Text>)}
   {c.fields?.map(field=><View key={field.key}>
    <Text style={css.detail}>{field.label}</Text>
    <TextInput style={css.input} accessibilityLabel={field.label} value={field.value} editable={!state.busy&&!local}
     autoCapitalize="none" onChangeText={value=>box.change(field.key,value)}/>
   </View>)}
   <View style={css.line}>{c.actions.map((a,j)=><Button key={j} label={a.label} accessibilityLabel={a.label+' · '+c.title} primary={a.primary||a.selected} selected={a.selected}
    disabled={state.busy||m.snapshot().busy||(local&&state.tab==='Pending'&&i>0)}
    onPress={()=>a.run()}/>)}</View>
  </View>)}
 </>
}

function Business({owner,navigation,account,sourceJob,permissions,openInbox}){
 const [m]=useState(()=>businessModel(supabase,owner,newJobId,phoneDiary(owner,()=>account.current===owner)))
 const s=useSyncExternalStore(m.subscribe,m.snapshot,m.snapshot)
 const {data:d,tab,form}=s
 const handledPermissions=useRef(false)
 useEffect(()=>{
  if(!permissions&&!openInbox){handledPermissions.current=false;return}
  if(!d||s.busy||form||handledPermissions.current)return
  handledPermissions.current=true
  m.operations('Business Inbox',undefined,permissions||false)
  navigation.setParams({permissions:undefined,openInbox:undefined})
 },[permissions,openInbox,d,s.busy,form,m,navigation])
 const scroll=useRef(null)
 const handledJob=useRef(null)
 useEffect(()=>{
  if(!sourceJob){handledJob.current=null;return}
  if(handledJob.current!==sourceJob&&d&&!s.busy&&!form&&m.jobRecord(sourceJob)){
   handledJob.current=sourceJob
   navigation.setParams({sourceJob:undefined})
  }
 },[m,sourceJob,d,s.busy,form,navigation])
 const insets=useSafeAreaInsets()
 useFocusEffect(useCallback(()=>{
  void m.load()
  const sub=BackHandler.addEventListener('hardwareBackPress',()=>{
   if(!m.snapshot().form){
    if(m.snapshot().person){m.profile('');return true}
    if(m.snapshot().tab!=='Operations')return false
    m.tab('Today')
    return true
   }
   cancelEdit(m)
   return true
  })
  const timer=setInterval(m.tick,60000)
  const state=AppState.addEventListener('change',value=>{
   if(value==='active')void m.load()
   else void m.flushDraft()
  })
  const retry=setInterval(()=>{
   const sync=m.snapshot().sync
   if(AppState.currentState==='active'&&sync&&!sync.conflict&&(sync.offline||sync.pending))void m.reconnect()
  },20000)
  const stop=navigation.addListener?.('beforeRemove',event=>{
   if(!m.snapshot().dirty||account.current!==owner)return
   event.preventDefault()
   Alert.alert('Leave this draft?','Your draft stays on this device. Reopen My Business to continue.',[
    {text:'Keep editing',style:'cancel'},{text:'Save draft and leave',onPress:async()=>{
     await m.flushDraft()
     if(m.snapshot().draftSaved){stop?.();navigation.dispatch(event.data.action)}
    }}])
  })
  return ()=>{void m.flushDraft();stop?.();state.remove();clearInterval(retry);sub.remove();clearInterval(timer)}
 },[m,navigation,account,owner]))
 useEffect(()=>{scroll.current?.scrollTo({y:0,animated:false})},[form?.id,form?.invoice,tab,s.error,s.person])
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
 const {secondary,active}=diaryNavigation(tab)
 const home=agenda&&tab==='Today'?todayView(agenda,s.today):null
 const [selectedVisit,selectVisit]=useState('')
 const todayJobs=home?.lead?[home.lead,...home.rest]:[]
 const focus=todayJobs.find(v=>v.kind+v.id===selectedVisit)||home?.lead
 function visit(v,heading){
  const key=v.kind+v.id
  const site=v.kind==='private'?d.sites?.find(x=>x.id===v.site_id):null
  return <View key={key} style={[css.card,!!heading&&css.featured]}>
   <View style={css.between}><Text style={css.bold}>{visitTime(v)}</Text>
    <Text style={css.kicker}>{heading||home.secondaryLabel(v)}</Text></View>
   <Text style={css.visitTitle}>{v.title}</Text>
   {!!visitSummary(v)&&<Text style={css.detail}>{visitSummary(v)}</Text>}
   {v.kind==='private'?<>
    {!!v.started_at&&<Text style={css.kicker}>Work in progress · {startedLabel(v.started_at)}</Text>}
    <View style={css.line}>{fieldLinks(v,d).map(link=><Button field wide key={link.label} label={link.label}
     onPress={()=>Linking.openURL(link.url).catch(()=>Alert.alert('Could not open '+link.label.toLowerCase()+' on this device.'))}/>)}</View>
    {!!v.source_job_id&&<Button label="Original job" onPress={()=>open({kind:'job',id:v.source_job_id,title:v.title})}/>}
    {!!site&&<><Text style={css.bold}>{site.name}</Text>
     {!!site.hazards&&<Text style={css.danger}>Hazards · {site.hazards}</Text>}
     <Fold label="Private access details">{siteDetails(site).filter(([label])=>label!=='Hazards').map(([label,text])=><Text key={label} style={css.detail}>{label} · {text}</Text>)}</Fold></>}
    {!!v.notes&&<Fold label="Private notes"><Text style={css.detail}>{v.notes}</Text></Fold>}
    <View style={css.line}>
     {!v.started_at&&<Button field wide primary label="Start work" disabled={s.busy||!!s.sync?.conflict} onPress={()=>m.start(v.id)}/>}
     <Button field wide primary={!!v.started_at} label="Finish visit" onPress={()=>m.quick(v.id,'Finish visit')}/>
     <Button field wide label="Photos, notes & hours" onPress={()=>m.quick(v.id,'Field notes')}/>
     {!v.started_at&&!v.source_job_id&&<><Button field wide label="Reschedule" onPress={()=>m.quick(v.id,'Reschedule')}/>
     <Button field wide label="Rain delay" onPress={()=>s.sync?.offline?m.quick(v.id,'Rain delay'):m.tab('Rain delay',s.today,v.id)}/></>}
     <Button wide label="Edit visit" onPress={()=>open(v)}/>
    </View>
   </>:<Button label={'Open '+v.kind} onPress={()=>open(v)}/>}
  </View>
 }
 const register=operationList(agenda?.dueItems||[],s.panel)
 const plan=agenda?.plan
 const [reportName,selectReport]=useState('Overview')
 const [annual,setAnnual]=useState(false)
 const [snapshot,setSnapshot]=useState()
 const reporting=tab==='Operations'&&s.panel==='Reports'
 const local=!!(s.sync?.offline||s.sync?.pending||s.sync?.conflict||s.sync?.storageError)
 useEffect(()=>{
  if(!reporting||reportName!=='Machine use'||local||!d)return
  return loadUsage(supabase,m.owner,d,s.anchor,annual,setSnapshot)
 },[reporting,reportName,local,m,d,s.anchor,annual])
 const report=reporting&&d&&agenda?reportView(d,agenda.all,s.today,s.anchor,annual,reportName,local,snapshot):null

 const checks=items=>items.map(e=><Row key={e.kind+e.id} title={e.name} detail={e.detail} onPress={()=>m.edit(e.kind,e.id)}/>)
 const q=s.search.trim().toLowerCase()
 const contacts=d&&tab==='My Customers'?directory(d,s.person?'':q):[]
 const person=contacts.find(c=>c.key===s.person)
 const profile=person&&agenda?customerProfile(d,agenda.all,person,s.today):null
 const launch=url=>Linking.openURL(url).catch(()=>Alert.alert('Unable to open this link on this device.'))
 return <KeyboardAvoidingView style={[css.screen,{paddingTop:insets.top}]} behavior={Platform.OS==='ios'?'padding':undefined}>
  <View style={css.bar}><Button label={form?'‹ Back':tab==='Operations'?'‹ Diary':'‹ My Work'} onPress={form?()=>cancelEdit(m):tab==='Operations'?()=>m.tab('Today'):()=>navigation.goBack()}/>
   <View style={{flex:1}}><Text accessibilityRole="header" style={css.heading}>My Business</Text>
    {!!d?.settings?.name&&<Text style={css.detail} numberOfLines={1}>{d.settings.name}</Text>}</View></View>
  <ScrollView ref={scroll} contentContainerStyle={{padding:16,gap:14,paddingBottom:insets.bottom+100}} keyboardShouldPersistTaps="handled"
   refreshControl={form?undefined:<RefreshControl refreshing={s.busy} onRefresh={()=>m.load()}/>}>
   {s.sync&&<View style={css.sync}>
    <View style={css.between}><Text accessibilityLiveRegion="polite" style={[css.bold,{flex:1},(s.sync.offline||s.sync.pending>0)&&css.warn]}>{syncLabel(s.sync,s.busy)}</Text>
     {(s.sync.offline||s.sync.pending>0)&&<Button label="Sync now" disabled={s.busy} onPress={()=>m.load()}/>}</View>
    {!!syncExplanation(s.sync)&&<Text style={css.detail}>{syncExplanation(s.sync)}</Text>}
    {!!s.dirty&&<Text style={css.detail}>{s.draftSaved?'Draft saved on this device':'Saving draft…'}</Text>}
    {!!s.sync.conflict&&<>
     <Text style={css.bold}>{s.sync.conflict.title}</Text><Text style={css.detail}>{s.sync.conflict.details}</Text>
     {s.sync.conflict.skipUsage&&<Button disabled={s.busy} label="Save visit without machine reading" onPress={()=>m.retry('skipUsage')}/>}
     <View style={css.line}>{s.sync.conflict.replace&&<Button disabled={s.busy} label="Use device changes" onPress={()=>m.retry(true)}/>}
      <Button disabled={s.busy} label="Discard local changes" onPress={()=>Alert.alert('Discard local changes for this entry?',s.sync.conflict.title,[{text:'Cancel'},{text:'Discard',style:'destructive',onPress:()=>m.retry(false)}])}/></View>
    </>}
   </View>}
   {!!s.error&&<Text accessibilityRole="alert"  style={css.danger}>{s.error}</Text>}
   {!!s.notice&&<Text style={css.detail}>{s.notice}</Text>}
   {form?<Editor key={form.id+(form.invoice?'invoice':'')} m={m} navigation={navigation}/>:!agenda?s.error?<Button label="Retry" onPress={()=>m.load()}/>:<Text>Loading schedule…</Text>:<>
    <View style={css.nav}>
     {mainNav.map(t=><TouchableOpacity accessibilityRole="button" accessibilityState={{selected:active===t.target}} key={t.target}
      style={[css.navItem,active===t.target&&css.primary]} onPress={()=>{if(t.target==='Billing'){setFilter('All');toggleFilters(false)}m.tab(t.target)}}>
      <Text style={[css.navLabel,active===t.target&&css.white]}>{t.label}</Text>
     </TouchableOpacity>)}
    </View>
    {!!secondary.length&&<View style={css.line}>{secondary.map(t=><Button key={t} label={t==='Follow-ups'&&agenda.due?t+' ('+agenda.due+')':t} primary={tab===t} onPress={()=>m.tab(t,s.anchor)}/>)}</View>}
    {tab==='Map'||tab==='Rain delay'?null:home?<View style={css.between}>
     <View style={{flex:1}}><Text style={css.title}>Today</Text><Text style={css.detail}>{dayLabel(s.today)}</Text><Text style={css.detail}>{home.count}</Text></View>
     <Button primary label="+ Add work" onPress={()=>m.edit('work')}/>
    </View>:tab==='My Customers'?person?<Button label="‹ All customers" onPress={()=>m.profile('')}/>:<View style={css.between}>
     <Text style={css.title}>My Customers</Text><Button primary label="+ Add customer" onPress={()=>m.edit('customer')}/>
    </View>:tab==='Operations'?<Button label={d.settings?'Edit business':'Set up my business'} onPress={()=>m.edit('settings')}/>:<>
     <View style={css.line}><Button wide primary label="+ Add work" onPress={()=>m.edit('work','','',tab==='Week'||tab==='Month'?s.anchor:s.today)}/>
      <Button wide label="+ Add customer" onPress={()=>m.edit('customer')}/></View>
    </>}
    {tab==='Rain delay'?<RainDelay m={m} first={s.anchor} all={agenda.all} open={open} css={css} Button={Button} Picker={Picker}/>:
     tab==='Map'?<ScheduleMap key={monday(s.anchor)} m={m} first={monday(s.anchor)} all={agenda.all} open={open} css={css} Button={Button}/>:
     home?<>
     {focus?visit(focus,focus===home.lead?home.label:'Selected visit'):<View style={css.card}>
      <Text style={css.heading}>No visits scheduled today</Text>
      {home.next?<><Text style={css.detail}>Coming up</Text>{rows([home.next],true)}</>:<Text style={css.detail}>Use Add work to plan a visit.</Text>}
     </View>}
     {todayJobs.length>1&&<View style={css.card}>
      <Text style={css.heading}>Other visits · {todayJobs.length-1}</Text>
      {todayJobs.filter(v=>v!==focus).map(v=><Row key={v.kind+v.id} title={visitTime(v)+' · '+v.title}
       detail={[v.kind==='private'&&v.started_at&&'In progress',visitSummary(v)].filter(Boolean).join(' · ')}
       onPress={()=>{selectVisit(v.kind+v.id);scroll.current?.scrollTo({y:0,animated:true})}}/>)}
     </View>}
     <View style={css.card}>
      <Text style={css.heading}>Needs attention</Text>
      <Button label="Business Inbox" onPress={()=>m.operations('Business Inbox')}/>
      {rows(home.due,true)}
      {home.billing.map(b=><Button key={b.stage} label={b.label+' · '+b.count} onPress={()=>{setFilter(b.stage);toggleFilters(false);m.tab('Billing')}}/>)}
      {checks(home.urgent)}
      {!!home.earlier.length&&<Fold label={'Earlier work still open · '+home.earlier.length}>{rows(home.earlier,true)}</Fold>}
      {!home.due.length&&!home.billing.length&&!home.urgent.length&&!home.earlier.length&&<Text style={css.detail}>No outstanding actions.</Text>}
      <View style={css.line}><Button label="All follow-ups" onPress={()=>m.tab('Follow-ups')}/><Button label="+ Follow-up" onPress={()=>m.followUp()}/></View>
     </View>
     {!!agenda.unscheduled.length&&<Fold label={'To arrange · '+agenda.unscheduled.length}>{rows(agenda.unscheduled)}</Fold>}
     {!!home.later.length&&<Fold label={'Upcoming services & renewals · '+home.later.length}>{checks(home.later)}</Fold>}
     {!d.settings&&<Button label="Set up my business" onPress={()=>m.edit('settings')}/>}
    </>:tab==='Operations'?<>
     <View style={css.line}>{panels.map(p=><Button wide key={p} primary={s.panel===p} selected={s.panel===p} label={p} onPress={()=>m.operations(p)}/>)}</View>
     {s.panel==='Business Inbox'?<Inbox key={String(s.permissionStart)} m={m} local={local} permissions={s.permissionStart}/>:report?<View style={css.card}>
      <Text style={css.heading}>{report.name} · {report.period}</Text>
      <Fold label="Choose report">
       {reportGroups.map(group=><View key={group.title} style={{gap:8}}><Text style={css.bold}>{group.title}</Text>
        <View style={css.line}>{group.options.map(n=><Button key={n} compact primary={n===reportName} selected={n===reportName} label={n} onPress={()=>{if(n!==reportName)setSnapshot(undefined);selectReport(n)}}/>)}</View>
       </View>)}
      </Fold>
      {!report.live&&<>
       <View style={css.line}>
        <Button compact primary={!annual} selected={!annual} label="Month" onPress={()=>setAnnual(false)}/>
        <Button compact primary={annual} selected={annual} label="Year" onPress={()=>setAnnual(true)}/>
        <Button compact label={annual?'This year':'This month'} onPress={()=>m.operations('Reports')}/>
       </View>
       <View style={css.line}><Button wide label="‹ Previous" onPress={()=>m.period(annual?-12:-1)}/>
        <Button wide label="Next ›" onPress={()=>m.period(annual?12:1)}/></View>
      </>}
      {report.loading?<Text style={css.detail}>Loading machine use…</Text>:<>
       {report.totals.map(t=><View key={t.label} style={[css.line,{justifyContent:'space-between'}]}><Text style={css.detail}>{t.label}</Text><Text style={css.heading}>{t.value}</Text></View>)}
       <Text style={css.detail}>{report.note}</Text>
       {!!report.warning&&<Text style={css.bold}>{report.warning}</Text>}
       {report.rows.length?<><View style={css.line}>
        {['CSV','PDF'].map(format=><Button key={format} wide label={'Export '+format} onPress={async()=>{
         try{
          const result=await shareBusinessFile(reportFile(report,format))
          if(result)Alert.alert(result)
         }catch{Alert.alert('Unable to export report','Try CSV for unsupported PDF characters.')}
        }}/>)}
       </View><Text style={css.detail}>{exportHint}</Text>
       {report.name==='Overview'&&<Text style={css.heading}>Period comparison</Text>}
       {report.rows.map(({visit:v,cells,edit,id},i)=>v||edit?
        <Row key={i} title={v?.title||cells.Item} detail={rowText({...cells,Work:'',Item:''})} onPress={()=>edit?m.edit(edit,id):report.invoice?m.openDocument('invoice',v.id):open(v)}/>:
        <View key={i} style={css.card}><Text style={css.detail}>{rowText(cells)}</Text></View>)}
       </>:<Text style={css.detail}>No matching records.</Text>}
      </>}
     </View>:s.panel==='By area'?<>
      <Text style={css.heading}>{plan.label}</Text>
      <View style={css.line}><Button label="‹ Previous" onPress={()=>m.period(-1)}/>
       <Button label="This week" onPress={()=>m.operations(s.panel)}/>
       <Button label="Next ›" onPress={()=>m.period(1)}/></View>
       <Text style={css.detail}>{areaHint}</Text>
       {!plan.groups.length&&<Text>No visits or work to arrange.</Text>}
       {plan.groups.map(g=><View key={g.name} style={css.card}><Text style={css.heading}>{g.name} · {g.items.length}</Text>
        {g.items.map(v=><View key={v.kind+v.id} style={{gap:6}}>{rows([v],true)}
         {!v.day&&v.kind==='private'&&!!g.suggested&&<Button label={'Plan for '+dayLabel(g.suggested)} onPress={()=>m.proposeDay(v.id,g.suggested)}/>}
        </View>)}</View>)}
     </>:<View style={css.card}>
      <Button primary label={register.label} onPress={()=>m.edit(register.form)}/>
      <Button label={'Renewal reminders · '+(d.settings?.renewal_enabled?'On':'Off')} onPress={()=>m.edit('settings')}/>
      <Text style={css.detail}>{register.hint}</Text>
      {s.panel==='Equipment'&&<ConnectedEquipment label="Link My Property asset" owner={m.owner} reload={()=>m.load()} disabled={!!s.sync?.pending||!!s.sync?.conflict||s.busy}/>}
      {register.list.map(e=><View key={e.id} style={{gap:8}}>
       {checks([e])}
       {e.kind==='equipment'&&<>
        <ConnectedEquipment label={e.asset_id?'Usage & servicing':'Usage & linking'} owner={m.owner} machine={e.id} reload={()=>m.load()} disabled={!!s.sync?.pending||!!s.sync?.conflict||s.busy}/>
        <View style={css.line}><Button label="+ Add work" onPress={()=>m.assign('work',e.id)}/>
         <Button label="+ Add renewal" onPress={()=>m.assign('compliance',e.id)}/>
         <Button label={expanded===e.id?'Hide diary':'View diary'} onPress={()=>expand(expanded===e.id?'':e.id)}/></View>
        {expanded===e.id&&<>
         {!agenda.dueItems.some(c=>c.kind==='compliance'&&c.equipment_id===e.id)&&!agenda.all.some(v=>v.kind==='private'&&v.equipment_id===e.id)&&<Text>No linked work or renewals yet.</Text>}
         {checks(agenda.dueItems.filter(c=>c.kind==='compliance'&&c.equipment_id===e.id))}
         {rows(agenda.all.filter(v=>v.kind==='private'&&v.equipment_id===e.id),true)}
        </>}
       </>}
      </View>)}
     </View>}
    </>:tab==='Billing'?<View style={css.card}>
     <Text style={css.heading}>Quotes &amp; invoices</Text>
     <View style={css.line}><Button primary label="New quote" onPress={()=>m.openDocument('quote')}/><Button label="New invoice" onPress={()=>m.openDocument('invoice')}/></View>
     <Text style={css.detail}>All private work · NZD. Outstanding includes overdue invoices.</Text>
     {agenda.billing.totals.map(t=><View key={t.label} style={[css.line,{justifyContent:'space-between'}]}><Text style={css.detail}>{t.label}</Text><Text style={css.heading}>{t.value}</Text></View>)}
     <TextInput accessibilityLabel="Search billing" placeholder="Search work, customer or invoice" style={css.input} value={s.search} onChangeText={m.search}/>
     <Button label={showFilters?'Hide filters':'Filter · '+filter} onPress={()=>toggleFilters(!showFilters)}/>
     {showFilters&&<View style={css.line}>{billingFilters.map(t=><Button key={t} label={t} primary={filter===t} selected={filter===t} onPress={()=>{setFilter(t);toggleFilters(false)}}/>)}</View>}
     {agenda.billing.filter(filter,s.search).map(({visit,detail})=><Row key={visit.id} title={visit.title}
      detail={[visit.customer,detail].filter(Boolean).join(' · ')} onPress={()=>{const target=billingTarget(visit,filter);if(target==='work')m.edit('work',visit.id);else m.openDocument(target,visit.id)}}/>)}
     {!agenda.billing.filter(filter,s.search).length&&<Text style={css.detail}>{agenda.billing.records.length?'No matching records.':'Add work or open a job in your private diary to record a quote, agreed price or invoice.'}</Text>}
    </View>:tab==='Follow-ups'?<View style={css.card}><Text style={css.heading}>Open follow-ups</Text>
     <Button primary label="+ Follow-up" onPress={()=>m.followUp()}/>
     <Text style={css.detail}>Open a private reminder to reschedule or mark complete.</Text>
     {rows(agenda.callbacks,true)}{!agenda.callbacks.length&&<Text>No follow-ups planned.</Text>}
    </View>:tab==='My Customers'?<>
     {person&&profile?<>

      <View style={[css.card,css.featured]}>
       <Text style={css.kicker}>{person.origin} customer</Text><Text style={css.title}>{person.name}</Text>
       {!!person.contact&&<Text style={css.detail}>{[person.contact.location,person.contact.phone,person.contact.email].filter(Boolean).join(' · ')}</Text>}
       <View style={css.line}>
        {profile.links.map(a=><Button key={a.label} label={a.label} onPress={()=>launch(a.url)}/>)}
        {!!profile.message&&<Button label="Message" onPress={()=>navigation.navigate('Chat',{...(profile.message.kind==='job'?{jobId:profile.message.id}:{bookingId:profile.message.id}),jobTitle:profile.message.title,otherUserId:person.memberId,otherUserName:person.name})}/>}
        {!!profile.connection&&<Button label="Connection history" onPress={()=>navigation.navigate('ConnectionDetail',{side:'customers',
         connection:{...profile.connection,personId:person.memberId,person:{id:person.memberId,full_name:person.name},times_worked:profile.connection.times,provider_id:owner,requester_id:person.memberId}})}/>}
        {!!person.contact&&<Button label="Edit customer" onPress={()=>m.edit('customer',person.customerId)}/>}
       </View>
       <View style={css.metrics}>{[['Next visit',profile.next],['Last visit',profile.last],['Outstanding',profile.outstanding]].map(([label,value])=>
        <View style={css.between} key={label}><Text style={css.detail}>{label}</Text><Text style={css.bold}>{value}</Text></View>)}</View>
       <View style={css.line}>
        <Button primary label="+ Add work" onPress={()=>m.customerAction(person,'work')}/>
        <Button label="New quote" onPress={()=>m.customerAction(person,'quote')}/>
        <Button label="Follow up" onPress={()=>m.customerAction(person,'followup')}/>
       </View>
      </View>
      <View style={css.card}>
       <View style={css.between}><Text style={css.heading}>Properties</Text><Button label="+ Add property" onPress={()=>m.property(person)}/></View>
       {!person.sites.length&&<Text style={css.detail}>Save private directions, access instructions and hazards for each property.</Text>}
       {person.sites.map(site=><View key={site.id} style={{gap:8}}>
        <Text style={css.bold}>{site.name}</Text>
        {!!site.location&&<Text style={css.detail}>{site.location}</Text>}
        {siteDetails(site).map(([label,text])=><Text key={label} style={label==='Hazards'?css.danger:css.detail}>{label} · {text}</Text>)}
        <View style={css.line}>
         <Button label="Add work here" onPress={()=>m.customerAction(person,'work',site)}/>
         {!!site.location&&<Button label="Directions" onPress={()=>launch(mapsLink(site.location))}/>}
         <Button label="Edit property" onPress={()=>m.property(person,site.id)}/>
        </View>
       </View>)}
      </View>
      <View style={css.card}>
       <Text style={css.heading}>Upcoming work</Text>{rows(profile.upcoming,true)}
       {!profile.upcoming.length&&<Text style={css.detail}>No upcoming work.</Text>}
       <Fold label={'Follow-ups · '+profile.followups.length}>{rows(profile.followups,true)}</Fold>
       <Fold label={'Quotes and invoices · '+profile.bills.length}>{rows(profile.bills.map(b=>b.visit),true)}</Fold>
       <Fold label={'Completed work · '+profile.completed.length}>{rows(profile.completed,true)}</Fold>
       <Fold label={'Photographs · '+profile.photos.length}>{profile.photos.map(v=><Button key={v.id} label={v.title+' · View photos'} onPress={()=>m.showPhotos(v.id)}/>)}</Fold>
       <Fold label="Private notes">
        {!!person.contact?.notes&&<Text style={css.detail}>{person.contact.notes}</Text>}
        {profile.notes.map(v=><Text key={v.id} style={css.detail}>{v.title} · {v.notes}</Text>)}
        {!person.contact?.notes&&!profile.notes.length&&<Text style={css.detail}>No notes yet.</Text>}
       </Fold>
       {!!profile.equipment.length&&<Text style={css.detail}>Equipment used · {profile.equipment.join(' · ')}</Text>}
      </View>
     </>:<View style={css.card}>
      <TextInput accessibilityLabel="Search customers" placeholder="Search customers or properties" style={css.input} value={s.search} onChangeText={m.search}/>
      {contacts.map(c=><Row key={c.key} title={c.name} detail={c.detail} onPress={()=>m.profile(c.key)}/>)}
      {!contacts.length&&<Text style={css.detail}>{q?'No matching customers.':'Add a customer to get started.'}</Text>}
      <Button label="View all customer connections" onPress={()=>navigation.navigate('Connections',{side:'customers'})}/>
     </View>}
    </>:tab==='Completed'?<View style={css.card}><Text style={css.heading}>Completed private work</Text>
     {agenda.completed.map(v=><View key={v.id} style={{gap:6}}>{rows([v],true)}
      {v.entry_type==='work'&&<Button label={s.data?.work.some(w=>w.previous_id===v.id)?'View next visit':'Schedule next visit'} onPress={()=>m.nextVisit(v.id)}/>}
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
      <Text style={css.detail}>Counts include work, follow-ups, services and renewals.</Text>
      <Button label="Back to today" onPress={()=>m.tab('Month')}/>
     </View>}
     {agenda.days.map(({day,items,checks:due})=><View style={[css.card,day===s.today&&css.current]} key={day}>
      <View style={[css.line,{justifyContent:'space-between'}]}><Text style={css.heading}>{dayLabel(day)} {day.slice(0,4)}</Text>
       <Button label="+ Add" accessibilityLabel={'Add work for '+dayLabel(day)} onPress={()=>m.edit('work','','',day)}/></View>
      {checks(due)}{rows(items)}{!items.length&&!due.length&&<Text style={css.detail}>Nothing scheduled</Text>}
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

export default function MyBusinessScreen({navigation,route}){
 const [owner,setOwner]=useState(null)
 const account=useRef(null)
 useEffect(()=>{
  const {data}=supabase.auth.onAuthStateChange((_,session)=>{account.current=session?.user.id||'';setOwner(account.current)})
  return ()=>data.subscription.unsubscribe()
 },[])
 return owner?<Business key={owner} openInbox={route?.params?.openInbox} permissions={route?.params?.permissions} sourceJob={route?.params?.sourceJob} account={account} owner={owner} navigation={navigation}/>:<View style={[css.screen,{justifyContent:'center',padding:24}]}>
  <Text>{owner===null?'Loading…':'Sign in to view My Business.'}</Text><Button label="Back" onPress={()=>navigation.goBack()}/></View>
}
const css=StyleSheet.create({
 metrics:{backgroundColor:'#eef5f3',padding:12,gap:8,borderRadius:12},
 sync:{gap:6,paddingHorizontal:4},warn:{color:'#884400'},
 screen:{flex:1,backgroundColor:theme.page},
 bar:{flexDirection:'row',alignItems:'center',gap:16,paddingHorizontal:16,paddingVertical:8},
 nav:{flexDirection:'row',alignItems:'stretch',backgroundColor:'white',borderRadius:12},
 navItem:{minHeight:44,borderRadius:10,alignItems:'center',justifyContent:'center',paddingHorizontal:3,flexGrow:1,flexShrink:1},
 navLabel:{fontSize:13,fontWeight:'700',color:theme.ink,textAlign:'center'},
 between:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},
 fieldButton:{minHeight:56,paddingHorizontal:9},
 featured:{borderTopColor:'#2b7766',borderTopWidth:5},
 kicker:{fontWeight:'700',color:'#276252',fontSize:13},
 visitTitle:{fontSize:21,fontWeight:'700',color:theme.ink},
 fold:{flexDirection:'row',alignItems:'center',minHeight:44,padding:10,borderRadius:10,backgroundColor:'white',borderColor:theme.tintBorder,borderWidth:1},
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
