import {JOB_COLUMNS} from '../../shared/selectColumns'
import {fetchBookingDetail} from '../lib/bookingDetail'
import {originalWork,linkedReminder,lastService} from '../../shared/maintenance'
import {ConnectedEquipment} from '../components/ConnectedEquipment'
import React,{useCallback,useEffect,useRef,useState,useSyncExternalStore} from 'react'
import * as ImagePicker from 'expo-image-picker'
import {jobPrimaryPhotoRequest} from '../lib/jobPrimaryPhoto'
import {shrinkPhoto} from '../lib/shrinkPhoto'
import {fileKinds,fileLabels,workFiles} from '../../shared/workFiles'
import {Alert,Switch,Image,KeyboardAvoidingView,Linking,Modal,Platform,ScrollView,StyleSheet,Text,TextInput,TouchableOpacity,View} from 'react-native'
import DateTimePicker from '@react-native-community/datetimepicker'
import {useFocusEffect} from '@react-navigation/native'
import {useSafeAreaInsets} from 'react-native-safe-area-context'
import {MODE_THEMES} from '../../shared/modeThemes'
import {SUPPORT_AREAS,propertyContactEmailHref,propertyContactPhoneHref} from '../../shared/propertyNetwork'
import {equipmentProgress,historyFilters} from '../../shared/propertyWeek'
import {moveOptions,actionDay,nextAction,diagramWork,checks,meterText,serviceReached,areaFor,basisLabels,calendarDays,displayDate,dueLabel,maintenanceModel,money,nextDate,reminderDay,reminderLabels,repeatLabels,status,statusLabels,tabs,timingLabels,titles,view} from '../../shared/maintenance'
import {registerForPushNotifications} from '../lib/push'
import {supabase} from '../lib/supabase'
import {newJobId} from '../lib/draftId'
import {applyTemplate,septicHint,assetKey,assetWork,equipmentExamples,taskAsset} from '../../shared/maintenance'
import {PropertyDiagram} from './PropertyNetworkScreen'
import {PropertyInbox} from './PropertyInbox'
import {inboxModel} from '../../shared/propertyInbox'
import {addEquipment,aiQuestion,setupLabel,setupView} from '../../shared/propertySetup'
import Icon from '../components/Icon'

const theme=MODE_THEMES.property
const tones=[['#fcedea','#a5382b'],['#fff4dd','#865306'],[theme.tint,theme.primary]]
function Action({label,onPress,icon,primary=false,disabled=false}){
 return <TouchableOpacity accessibilityRole="button" disabled={disabled} onPress={onPress} style={[css.action,primary&&css.primary,disabled&&{opacity:.5}]}>
  {!!icon&&<Icon name={icon} size={18} color={primary?'white':theme.primary}/>}
  <Text style={[css.bold,{color:primary?'white':theme.primary,flexShrink:1}]}>{label}</Text>
 </TouchableOpacity>
}
function Rows({m,items}){
 const {today,assets}=m.snapshot()
 if(!items.length)return <Text style={css.pad}>Nothing here yet.</Text>
 return items.map(t=>{
  const a=areaFor(t),i=status(t,today),action=t.completed?null:nextAction(t,today)
  return <TouchableOpacity accessibilityRole="button" key={t.id} style={css.row} onPress={()=>m.show(t)}>
   <View style={css.icon}><Icon name={a?.icon||'construct-outline'} size={19} color={theme.primary}/></View>
   <View style={css.grow}><Text style={css.bold}>{t.name}</Text><Text style={css.small}>{[taskAsset(t,assets)||a?.label,t.who,t.hours&&(t.completed?t.hours+' h':t.hours+' / '+t.targetHours+' h')].filter(Boolean).join(' · ')}</Text></View>
   <View style={css.end}><Text style={[css.badge,!t.completed&&{color:tones[i][1],backgroundColor:tones[i][0]}]}>
    {t.completed?t.cost?money(Number(t.cost)):'Done':action?.label}</Text>
    <Text style={css.small}>{action?.date||displayDate(t.day)}</Text></View>
  </TouchableOpacity>
 })
}
function Choice({label,value,options,onChange}){
 const [expanded,setExpanded]=useState(false)
 return <View style={css.field}>
  <Text style={css.bold}>{label}</Text>
  <TouchableOpacity accessibilityRole="button" accessibilityState={{expanded}} style={[css.input,css.inline]} onPress={()=>setExpanded(!expanded)}>
   <Text style={css.grow}>{options[value]||'Choose'}</Text><Icon name={expanded?'chevron-up':'chevron-down'} size={17}/>
  </TouchableOpacity>
  {expanded&&Object.entries(options).map(([k,v])=><Action key={k} label={v} onPress={()=>{onChange(k);setExpanded(false)}}/>)}
 </View>
}
function AssetForm({m}){
 const {assetDraft:a,panel,busy}=m.snapshot()
 if(panel==='removeAsset')return <>
  <Text>Remove {a.name} from My Property?</Text>
  <Action label="Keep asset" onPress={()=>m.openAsset('saved:'+a.id)}/>
  <Action label="Remove asset" onPress={()=>m.saveAsset()}/>
 </>
 const input=(key,label,maxLength,placeholder)=><View style={css.field}>
  <Text style={css.bold}>{label}</Text>
  <TextInput style={css.input} accessibilityLabel={label} placeholder={placeholder} value={a[key]} multiline={key==='notes'}
   maxLength={maxLength} onChangeText={value=>m.patchAsset({[key]:value})}/>
 </View>
 return <>
  {input('name','Asset name',120,'e.g. Orchard tractor')}
  {panel==='newAsset'&&!a.name&&<View style={css.inline}>{equipmentExamples.map(name=><Action key={name} label={name} onPress={()=>m.patchAsset({name,area:'machinery'})}/>)}</View>}
  <Choice label="Property area" value={a.area} options={{'':'Other',...Object.fromEntries(SUPPORT_AREAS.map(v=>[v.id,v.label]))}} onChange={area=>m.patchAsset({area})}/>
  {input('model','Make and model (optional)',100)}
  {input('notes','Private notes (optional)',1200)}
  <Action primary label={busy?'Saving…':'Save asset'} disabled={busy} onPress={()=>m.saveAsset()}/>
  <Action label="Cancel" onPress={()=>m.openAsset(panel==='editAsset'?'saved:'+a.id:undefined)}/>
 </>
}
function Assets({m}){
 const [query,setQuery]=useState('')
 const {asset,assets,rows,context}=m.snapshot()
 if(!asset)return <>
  <Action primary label="Add asset" icon="add" onPress={()=>m.assetForm('newAsset')}/>
  <Text style={css.note}>{context.saved===null?'Saved equipment could not load. Close and refresh.':'Add equipment here without a map pin. Saved map features and names from maintenance also appear here.'}</Text>
  <TextInput accessibilityLabel="Find equipment" style={css.input} value={query} onChangeText={setQuery} placeholder="Find equipment or a map feature"/>
  {assets.filter(a=>[a.label,a.subtitle,a.saved?.model].join(' ').toLowerCase().includes(query.trim().toLowerCase())).map(a=>{
   const {active,history}=assetWork(rows,a.key)
   return <TouchableOpacity accessibilityRole="button" style={css.row} key={a.key} onPress={()=>m.openAsset(a.key)}>
    <Icon name={a.seed.assetId?'map-outline':'construct-outline'} color={theme.primary}/>
    <View style={css.grow}>
     <Text style={css.bold}>{a.label}</Text><Text style={css.small}>{a.subtitle}</Text>
     <Text style={css.small}>{active.length?nextAction(active[0],m.snapshot().today).detail:'No upcoming work'} · {history.length} completed</Text>
    </View>
    <Icon name="chevron-forward" size={17}/>
   </TouchableOpacity>
  })}
  <Action label="Add maintenance" onPress={()=>m.start()}/>
 </>
 const {active,history,total}=assetWork(rows,asset.key)
 return <>
  <Action label="All assets" icon="chevron-back" onPress={()=>m.openAsset()}/>
  <Text style={css.heading}>{asset.label}</Text><Text>{asset.subtitle}</Text>
  {asset.saved&&<>
   <ConnectedEquipment key={asset.saved.id} owner={m.owner} asset={asset.saved.id} label="My Business equipment" reload={()=>m.load()}/>
   {!!asset.saved.notes&&<Text style={css.note}>{asset.saved.notes}</Text>}
   <View style={css.inline}><Action label="Edit asset" onPress={()=>m.assetForm('editAsset')}/>
    {!active.length&&!history.length&&<Action label="Remove asset" onPress={()=>m.assetForm('removeAsset')}/>}</View>
  </>}
  <Text style={css.note}>{total?total+' NZD recorded':'No costs recorded'} · {history.length} completed</Text>
  <Action primary label="Add maintenance" onPress={()=>m.start(asset.seed)}/>
  {active.filter(t=>t.checkMonths).map(t=>{
   const progress=equipmentProgress(t,history)
   return <View key={t.id} style={[css.card,css.pad]}>
    <Text style={css.bold}>{t.name}</Text><Text>{meterText(t)}</Text>
    {!!progress&&<>
     <View style={{backgroundColor:theme.tint,height:8,borderRadius:4}}>
      <View style={{backgroundColor:theme.primary,width:progress.percent+'%',height:8,borderRadius:4}}/>
     </View><Text style={css.small}>{progress.percent}% · {progress.caption}</Text></>}
    <Text style={css.bold}>{nextAction(t,m.snapshot().today).detail}</Text>
    <Action label="Update hours" onPress={()=>m.show(t)}/>
   </View>
  })}
  {asset.saved&&<Action label="Track service hours"  onPress={()=>m.trackHours(asset)}/>}
  <Action label="Log past work" onPress={()=>m.start(asset.seed,true)}/>
  <Text style={css.bold}>Upcoming</Text><Rows m={m} items={active}/>
  <Text style={css.bold}>Work history</Text><Rows m={m} items={history}/>
 </>
}
function TaskForm({m}){
 const s=m.snapshot(),{draft:d,context:c,panel,entry:t}=s,{past}=view(s)
 const [pick,setPick]=useState(false),[follow,setFollow]=useState(false)
 const next=panel==='complete'?nextDate(t,d.day):null
 const field=(k,label,maxLength=100)=><View style={css.field}><Text style={css.bold}>{label}</Text>
  <TextInput accessibilityLabel={label} value={d[k]} style={css.input} multiline={['notes','description','warranty'].includes(k)} maxLength={maxLength}
   keyboardType={['cost','hours','targetHours'].includes(k)?'decimal-pad':'default'} onChangeText={value=>m.patch({[k]:value,...(k==='who'?{provider:undefined,contact:undefined}:{})})}/></View>
 const choose=(k,label,options)=><Choice label={label} value={d[k]} options={options} onChange={v=>m.patch({[k]:v,snooze:undefined})}/>
 const choices=(label,items,key,select)=><Choice label={label} value="none" options={Object.fromEntries(items.map((v,i)=>[i,key(v)]))} onChange={i=>select(items[i])}/>
 return <>
  {panel==='complete'?<Text style={css.heading}>{d.name}</Text>:<>
   {panel==='create'&&!d.checkMonths&&!!c.templates.length&&choices('Suggestions from property areas',c.templates,v=>v.name,v=>m.patch(applyTemplate(d,v)))}
   {past&&<Text style={css.small}>Private to you. This record does not change the original job or notify a contractor.</Text>}
   {field('name',past?'Work completed':'What needs doing?')}
   {choose('area','Property area',{'':'Other',...Object.fromEntries(SUPPORT_AREAS.map(a=>[a.id,a.label]))})}
   {!!s.assets.length&&<Choice label="Saved asset (optional)" value={assetKey(d)}
    options={{'':'None or enter a name',...Object.fromEntries(s.assets.map(a=>[a.key,a.label+' · '+a.subtitle]))}}
    onChange={m.chooseAsset}/>}
   {!d.assetId&&!d.savedAssetId&&field('asset','Asset name (optional)',120)}
  </>}
  {(panel==='log'||panel==='record'&&!d.checkMonths)&&!!d.savedAssetId&&field('hours','Meter hours (optional)',11)}
  {panel==='complete'&&!!d.checkMonths&&<Text style={css.note}>History will include the last meter reading. Update it before marking the service done if needed.</Text>}
  {!past&&!!d.checkMonths&&<>
   <Text style={css.note}>Enter the meter reading yourself. We’ll remind you in the app to check it and flag service when your reading reaches the target. The date is an estimate.</Text>
   {field('hours','Current meter hours',11)}
   {field('targetHours','Next service at (hours)',11)}
   {choose('checkMonths','Check meter',checks)}
  </>}
  {!past&&choose('timing','Timing',timingLabels)}
  <Text style={css.bold}>{past?'Completed on':d.checkMonths?'Estimated service date':'Next due'}</Text>
  <Action icon="calendar-outline" label={dueLabel(d)} onPress={()=>setPick(!pick)}/>
  {pick&&<DateTimePicker value={new Date(d.day+'T12:00:00')} mode="date" display={Platform.OS==='ios'?'inline':'default'}
   minimumDate={new Date(1900,0,1)} maximumDate={past?new Date(s.today+'T23:59:59'):undefined}
   onChange={(event,v)=>{
    setPick(false)
    if(v&&event.type==='set')m.patch({day:[v.getFullYear(),String(v.getMonth()+1).padStart(2,'0'),String(v.getDate()).padStart(2,'0')].join('-'),snooze:undefined})
   }}/>}
  {!past&&<>
   {d.timing==='month'&&<Text style={css.small}>Pick any date in the month. The task is due by the last day.</Text>}
   {!d.checkMonths&&choose('repeat','Repeat',repeatLabels)}
   {!d.checkMonths&&d.area==='septic'&&<Text style={css.small}>{septicHint}</Text>}
   {d.repeat!=='once'&&choose('basis','Calculate next date from',basisLabels)}
   {choose('reminder',d.checkMonths?'Estimated date reminder':'Reminder',reminderLabels)}
  </>}
  {choices('Choose a linked contact',c.people,v=>v.who,v=>m.patch({provider:undefined,contact:undefined,...v}))}
  {field('who',past?'Provider or contractor':'Who does it?')}
  {past&&<>
   {field('description','Work description (optional)',1200)}
   {field('cost','Agreed cost in NZD (optional)',12)}
   {field('warranty','Warranty information (optional)',600)}
   <Action label={'Suggested follow-up · '+(d.followUp?displayDate(d.followUp):'Optional')} onPress={()=>setFollow(!follow)}/>
   {follow&&<DateTimePicker value={new Date((d.followUp||d.day)+'T12:00:00')} mode="date" display={Platform.OS==='ios'?'inline':'default'}
    onChange={(e,v)=>{
     setFollow(false)
     if(v&&e.type==='set')m.patch({followUp:[v.getFullYear(),String(v.getMonth()+1).padStart(2,'0'),String(v.getDate()).padStart(2,'0')].join('-')})
    }}/>}
   {!!d.followUp&&<Action label="Clear follow-up" onPress={()=>m.patch({followUp:''})}/>}
   <Text style={css.small}>Save first, then open the record to add private photos and paperwork or plan a reminder.</Text>
  </>}
  {field('notes',past?'Maintenance notes (optional)':'Notes (optional)',1200)}
  {!!next&&<Text style={css.note}>Next due {displayDate(next,t.timing==='month')}</Text>}
  <Action primary disabled={s.busy} label={s.busy?'Saving…':past?'Save to history':'Save maintenance'} onPress={()=>m.save(panel)}/>
 </>
}
function WorkFiles({owner,id}){
 const [files]=useState(()=>workFiles(supabase,owner,id,newJobId))
 const [rows,setRows]=useState([]),[busy,setBusy]=useState(false),[error,setError]=useState('')
 useEffect(()=>{
  let active=true
  files.list().then(data=>{if(active)setRows(data)}).catch(()=>{if(active)setError('Could not load files.')})
  return ()=>{active=false}
 },[files])
 async function run(action){
  if(busy)return
  setBusy(true);setError('')
  try{await action();setRows(await files.list())}
  catch(e){setError(e.message||'Could not update files.')}
  finally{setBusy(false)}
 }
 async function add(kind){
  const picked=await ImagePicker.launchImageLibraryAsync({mediaTypes:['images'],quality:0.9})
  if(picked.canceled)return
  const original=picked.assets[0]
  const image=await shrinkPhoto(original,2048,{jpeg:true})
  if(image===original)throw Error('Could not prepare the photo. Try another image.')
  await files.add(kind,await (await fetch(image.uri)).arrayBuffer(),'image/jpeg')
 }
 return <View style={css.field}>
  <Text style={css.bold}>Private attachments</Text>
  <Text style={css.small}>Choose photos from your phone. You can also attach PDFs on the website.</Text>
  {rows.map(({name,label},i)=><View style={css.inline} key={name}>
   <View style={css.grow}><Action label={label+' · '+(i+1)} onPress={()=>files.open(name).then(url=>Linking.openURL(url)).catch(()=>setError('Could not open file.'))}/></View>
   <Action label="Remove" disabled={busy} onPress={()=>Alert.alert('Remove this attachment permanently?',label,[{text:'Cancel',style:'cancel'},{text:'Remove',style:'destructive',onPress:()=>run(()=>files.remove(name))}])}/>
  </View>)}
  {fileKinds.map(kind=><Action key={kind} label={'+ '+fileLabels[kind]} disabled={busy} onPress={()=>run(()=>add(kind))}/>)}
  {busy&&<Text>Updating files…</Text>}
  {!!error&&<><Text accessibilityRole="alert">{error}</Text><Action label="Refresh files" onPress={()=>run(async()=>{})}/></>}
 </View>
}

function Detail({m,navigation}){
 const s=m.snapshot(),t=s.entry,{active,related}=view(s)
 const original=originalWork(t?.source),last=lastService(t,s.rows)
 async function openOriginal(){
  if(!original)return
  try{
   if(original.kind==='job'){
    const {data:job,error}=await supabase.from('jobs').select(JOB_COLUMNS).eq('id',original.id).eq('requester_id',m.owner).single()
    if(error||!job)throw new Error()
    m.close()
    navigation.push('ManageTask',{job})
   }else{
    const booking=await fetchBookingDetail(supabase,original.id)
    if(booking.requester_id!==m.owner)throw new Error()
    m.close()
    navigation.push('ServiceBookingDetail',{booking,viewerRole:'requester'})
   }
  }catch{Alert.alert('Could not open the original '+original.kind,'Check your connection or look in Activity history.')}
 }
 const current=active.find(a=>a.series_id===t.series_id)
 const contact=s.context.contacts.find(p=>p.id===t.contact)
 return <>
  <Text style={css.heading}>{t.name}</Text>
  <Text>{[areaFor(t)?.label,taskAsset(t,s.assets),t.who].filter(Boolean).join(' · ')}</Text>
  {!!assetKey(t)&&<Action label="View asset history" onPress={()=>m.openAsset(assetKey(t))}/>}
  <Text>{t.completed?'Completed '+displayDate(t.day)+(t.cost?' · '+money(Number(t.cost)):''):t.checkMonths?'Estimated service '+dueLabel(t):'Due '+dueLabel(t)+' · '+repeatLabels[t.repeat]}</Text>
  {!!t.hours&&<Text style={css.note}>{meterText(t)}</Text>}
  {!!last&&<Action label={['Last service',displayDate(last.day),last.who].filter(Boolean).join(' · ')} onPress={()=>m.show(last)}/>}
  {!t.completed&&!!t.checkMonths&&<>
   <Text style={css.bold}>Current meter hours</Text>
   <TextInput style={css.input} accessibilityLabel="Current meter hours" keyboardType="decimal-pad" maxLength={11} value={s.draft.hours} onChangeText={hours=>m.patch({hours})}/>
   <Action label="Update hours" disabled={s.busy} onPress={()=>m.updateHours()}/>
  </>}
  {!!t.notes&&<Text style={css.note}>{t.notes}</Text>}
  {!!original&&<Action label={'View original '+original.kind} onPress={openOriginal}/>}
  {t.completed&&<>
   {!!t.description&&<Text>{t.description}</Text>}
   {!!t.warranty&&<Text>Warranty · {t.warranty}</Text>}
   {!!t.followUp&&<Action primary label={(linkedReminder(s.rows,t)?'View follow-up':'Plan follow-up')+' · '+displayDate(t.followUp)} onPress={()=>m.followUp(t)}/>}
   <Action label="Edit work record" onPress={()=>m.show(t,'record')}/>
   <WorkFiles key={t.id} owner={m.owner} id={t.id}/>
  </>}
  {t.completed?(t.followUp&&!current?null:<Action primary label={current?'View next maintenance':'Schedule again'} onPress={()=>current?m.show(current):m.start({area:t.area,name:t.name,who:t.who,asset:t.asset,assetId:t.assetId,savedAssetId:t.savedAssetId,provider:t.provider,contact:t.contact})}/>):<>
   {!!reminderDay(t)&&<Text style={css.note}>Reminder from {displayDate(reminderDay(t))}</Text>}
   <Action primary label="Mark done" onPress={()=>m.show(t,'complete')}/>
   <Action label="Edit or reschedule" onPress={()=>m.show(t,'edit')}/>
   {!!reminderDay(t)&&reminderDay(t)<=s.today&&!serviceReached(t)&&<Action label="Snooze reminder for 7 days" onPress={()=>m.snooze()}/>}
   {!!t.provider&&<Action label="View provider" onPress={()=>{m.close();navigation.navigate('ProviderProfile',{providerId:t.provider})}}/>}
   {!!contact?.phone&&<Action label={'Call '+contact.name} onPress={()=>Linking.openURL(propertyContactPhoneHref(contact.phone))}/>}
   {!!contact?.email&&<Action label={'Email '+contact.name} onPress={()=>Linking.openURL(propertyContactEmailHref(contact.email))}/>}
   <Action label="Find local help" onPress={()=>{m.close();navigation.getParent()?.navigate('Browse',{screen:'BrowseMain',params:{category:areaFor(t)?.category||'General Rural Help',kind:'service'}})}}/>
   {!!related.length&&<View><Text style={css.bold}>Previous work</Text><Rows m={m} items={related}/></View>}
   <Action label="Remove from calendar" onPress={()=>m.show(t,'remove')}/>
  </>}
 </>
}
function Month({m,active}){
 const s=m.snapshot()
 return <View style={[css.card,css.pad]}>
  <View style={css.inline}>
   <Text style={[css.heading,css.grow]}>{displayDate(s.month,true)}</Text>
   {[-1,1].map(i=><TouchableOpacity key={i} accessibilityRole="button" accessibilityLabel={i<0?'Previous month':'Next month'} style={css.action} onPress={()=>m.month(i)}>
    <Icon name={i<0?'chevron-back':'chevron-forward'} size={18}/></TouchableOpacity>)}
  </View>
  <View style={css.days}>
   {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(day=><Text key={day} style={[css.day,css.small,{textAlign:'center',paddingTop:12}]}>{day}</Text>)}
   {calendarDays(s.month).map((day,i)=>{
    const rows=active.filter(t=>actionDay(t,s.today)===day)
    return day?<TouchableOpacity key={day} accessibilityRole="button" accessibilityLabel={displayDate(day)+', '+rows.length+' due'} style={[css.day,day===s.today&&css.primary]} onPress={()=>m.day(day)}>
     <Text style={{color:day===s.today?'white':theme.ink}}>{Number(day.slice(-2))}</Text>
     <View style={{height:6,flexDirection:'row',gap:2}}>{rows.slice(0,4).map(t=><View key={t.id} style={{width:5,height:5,borderRadius:3,backgroundColor:day===s.today?'white':tones[status(t,s.today)][1]}}/>)}</View>
    </TouchableOpacity>:<View style={css.day} key={i}/>
   })}
  </View>
  <Action label="This month" onPress={()=>m.month(0)}/>
 </View>
}

function PhoneReminders({owner}){
 const [enabled,setEnabled]=useState(null)
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 const [blocked,setBlocked]=useState(false)
 useFocusEffect(useCallback(()=>{
  let current=true
  supabase.from('maintenance_push_settings').select('enabled').eq('owner_id',owner).maybeSingle()
   .then(({data,error})=>{
    if(!current)return
    if(error)setError('Could not load phone reminders. Please try again.')
    else {setEnabled(!!data?.enabled);setError('')}
   })
  return ()=>{current=false}
 },[owner]))
 async function change(value){
  if(busy)return
  setBusy(true)
  setError('')
  setBlocked(false)
  try{
   if(value&&!await registerForPushNotifications()){
    setBlocked(true)
    setError('Could not register this phone. Check notification permissions and your connection, then try again.')
    return
   }
   const {error}=await supabase.from('maintenance_push_settings').upsert({owner_id:owner,enabled:value}).select('enabled').single()
   if(error)throw error
   setEnabled(value)
  }catch{setError('Could not confirm the change. Reopen My Property to check.')}
  finally{setBusy(false)}
 }
 return <View style={[css.card,css.pad]}>
  <View style={css.inline}>
   <Text style={[css.bold,css.grow]}>Maintenance phone alerts</Text>
   <Switch accessibilityLabel="Maintenance phone alerts" disabled={busy||enabled===null} value={!!enabled} onValueChange={change}/>
  </View>
  <Text style={css.small}>Send due reminders and meter checks to phones registered to your account, from 9 am to 6 pm NZ time. In-app reminders stay on.</Text>
  {!!error&&<Text accessibilityRole="alert">{error}</Text>}
  {blocked&&<Action label="Open phone settings" onPress={()=>Linking.openSettings()}/>}
 </View>
}

function PropertySetup({m,d}){
 const {context,assets,rows,busy,error}=m.snapshot()
 const v=setupView(d,context,assets,rows)
 const insets=useSafeAreaInsets()
 const exit=()=>m.advanceSetup('exit')
 const options=choices=><View style={css.inline}>{choices.map(o=>
  <TouchableOpacity key={o.label} accessibilityRole="checkbox" accessibilityState={{checked:o.active}}
   onPress={()=>m.changeSetup(o.next)} style={[css.action,o.active&&css.primary]}>
   <Text style={[css.bold,{color:o.active?'white':theme.primary,flexShrink:1}]}>
    {o.active?'✓  ':''}{o.label}{o.existing?' · Saved':''}</Text>
  </TouchableOpacity>)}</View>
 return <Modal visible animationType="slide" onRequestClose={exit}>
  <KeyboardAvoidingView style={[css.grow,{paddingTop:insets.top}]} behavior={Platform.OS==='ios'?'padding':undefined}>
   <View style={css.toolbar}><Text style={[css.bold,css.grow]}>{v.progress}</Text>
    <Action label="Save and exit" disabled={busy} onPress={exit}/></View>
   <ScrollView key={d.step} keyboardShouldPersistTaps="handled" contentContainerStyle={[css.stack,{paddingBottom:insets.bottom+24}]}>
    <Text accessibilityRole="header" style={css.title}>{v.title}</Text>
    <Text>{v.hint}</Text>
    {d.step===0&&options(v.areas)}
    {d.step===1&&<>
     {!!assets.length&&<Text style={css.bold}>Already saved</Text>}
     {assets.map(a=><View key={a.key}><Text>{a.label}</Text><Text style={css.small}>{a.subtitle}</Text></View>)}
     <View style={css.inline}>{v.examples.map(name=><Action key={name} icon="add" label={name}
      onPress={()=>m.changeSetup(addEquipment(d,assets,name))}/>)}</View>
     <Text style={css.bold}>Equipment name</Text>
     <View style={css.inline}><TextInput style={[css.input,css.grow]} accessibilityLabel="Equipment name"
      maxLength={120} value={d.input} placeholder="e.g. Blue tractor" onChangeText={input=>m.changeSetup({...d,input})}/>
      <Action label="Add" disabled={!d.input.trim()} onPress={()=>m.changeSetup(addEquipment(d,assets,d.input))}/></View>
     {d.equipment.map(name=><View style={css.inline} key={name}><Text style={css.grow}>{name} · New</Text>
      <Action label="Remove" onPress={()=>m.changeSetup({...d,equipment:d.equipment.filter(n=>n!==name)})}/></View>)}
     {(!!d.equipment.length||!!d.input.trim())&&<><Text style={css.bold}>Show machinery on the diagram?</Text>{options(v.machinery)}</>}
    </>}
    {d.step===2&&<>{options(v.toolOptions)}
     {!!v.updates.length&&<><Text style={css.bold}>{aiQuestion}</Text>{options(v.updates)}</>}
     <Text style={css.small}>Leave blank to skip. You can change your answers by rechecking My Property.</Text></>}
    {d.step===3&&v.summary.map(([label,value])=><View key={label}><Text style={css.bold}>{label}</Text><Text>{value}</Text></View>)}
    {!!error&&<><Text accessibilityRole="alert" style={{color:'#a5382b'}}>{error}</Text>
     <Action label="Close without saving this step" onPress={m.leaveSetup}/></>}
    <View style={css.inline}>
     {d.step>0&&<Action label="Back" disabled={busy} onPress={()=>m.advanceSetup('back')}/>}
     <View style={css.grow}><Action primary disabled={busy} label={busy?'Saving…':v.next} onPress={()=>m.advanceSetup('next')}/></View>
    </View>
   </ScrollView>
  </KeyboardAvoidingView>
 </Modal>
}

function Dashboard({m,navigation,seed,permissions,inboxRequested}){
 const s=useSyncExternalStore(m.subscribe,m.snapshot),{context:c,tab,panel}=s
 const [inbox,setInbox]=useState(null)
 const [diagram,setDiagram]=useState(false)
 const [menu,setMenu]=useState('')
 const openInbox=(openSuppliers=false,addSupplier=false,activityId,quick=false,permissionPage=false)=>setInbox(inboxModel(supabase,{permissions:permissionPage,quick,activityId,openSuppliers,addSupplier,contacts:c.contacts,assets:c.saved||[],owner:m.owner,history:s.rows,title:c.title,newId:newJobId,domain:process.env.EXPO_PUBLIC_PROPERTY_MAIL_DOMAIN||'',
  choosePhoto:async()=>{
   const result=await ImagePicker.launchImageLibraryAsync({mediaTypes:['images'],quality:1})
   if(result.canceled)return
   const asset=result.assets[0]
   return ()=>jobPrimaryPhotoRequest('property-document-draft',asset)
  },
  close:()=>{setInbox(null);void m.load()},
  plan:async seed=>{setInbox(null);await m.load();m.start(seed)},
  work:async id=>{setInbox(null);await m.load();const entry=m.snapshot().rows.find(t=>t.id===id);if(entry)m.show(entry)}}))
 const {active,visible,counts,total,attention,focusTask:first,overview:coming,suppliers,recent,week,idea,timeline}=view(s)
 const step=first&&nextAction(first,s.today)
 useEffect(()=>{
  if((permissions||inboxRequested)&&c&&!s.failed&&!inbox&&!panel){
   navigation.setParams({permissions:undefined,openInbox:undefined})
   openInbox(false,false,undefined,false,permissions||false)
  }
 },[permissions,inboxRequested,c,inbox,panel,s.failed])
 const lastSeed=useRef(null),scroll=useRef(null)
 const insets=useSafeAreaInsets()
 useFocusEffect(useCallback(()=>{
  void m.load(seed!==lastSeed.current?seed:undefined)
  lastSeed.current=seed
  const timer=setInterval(m.tick,60000)
  return ()=>clearInterval(timer)
 },[m,seed]))
 useEffect(()=>{scroll.current?.scrollTo({y:0,animated:false})},[tab])
 const home=tab==='Home',calendar=tab==='Calendar'
 const setup=c&&setupLabel(c,s.assets)
 const work=home?diagramWork(c?.areas||[],active,s.assets,s.today):undefined
 const other=work?.get('')
 const group=panel==='areaWork'?work?.get(s.selected):undefined
 return <>
  <View style={css.toolbar}><Action icon="chevron-back" label="Back" onPress={()=>navigation.goBack()}/><Text style={[css.bold,css.grow]}>My Property</Text>
   {home&&c&&!s.failed?<Action label="Settings" icon="settings-outline" onPress={()=>{scroll.current?.scrollTo({y:0});setMenu(menu==='settings'?'':'settings')}}/>:
    <Action label="Refresh" onPress={()=>m.load()}/>}</View>
  {!c||s.failed?<Text style={css.pad}>{s.failed?s.error:'Loading My Property…'}</Text>:
  <ScrollView ref={scroll} contentContainerStyle={[css.stack,{paddingBottom:32+insets.bottom}]}>
   <View style={home?css.hero:css.field}>
    {home&&<Image source={require('../../assets/brand/maintenance-hills.png')} style={css.hills} resizeMode="cover"/>}
    {home?<><View style={css.inline}>
     <View style={css.grow}>
      <Text style={css.title}>{c.title}</Text>
      <Text>{c.subtitle||'Your private property overview'}</Text>
     </View>
     <Action primary label="Add" icon="add" onPress={()=>setMenu(menu==='add'?'':'add')}/>
    </View>
    {setup!=='Recheck My Property'&&<Action label={setup} onPress={m.openSetup}/>}</>:<>
     <Text style={css.small}>{c.title}</Text><Text style={css.title}>Maintenance</Text>
     <Action primary icon="add" label="Add maintenance" onPress={()=>m.start(calendar&&!s.today.startsWith(s.month.slice(0,7))?{day:s.month}:{})}/>
    </>}
   </View>
   {home&&!!menu&&<View style={[css.card,css.pad]}>
    {menu==='add'?<>
     <Action primary label="Quick entry" onPress={()=>{setMenu('');openInbox(false,false,undefined,true)}}/>
     <Action label="Add maintenance" onPress={()=>{setMenu('');m.start()}}/>
     <Action label="Add asset" onPress={()=>{setMenu('');m.assetForm('newAsset')}}/>
     <Action label="Log past work" onPress={()=>{setMenu('');m.start({},true)}}/>
     <Action label="Add supplier" onPress={()=>{setMenu('');openInbox(true,true)}}/>
    </>:<>
     <Action label={setup} onPress={()=>{setMenu('');m.openSetup()}}/>
     <Action label="Property areas" onPress={()=>navigation.navigate('PropertyNetwork')}/>
     <Action label="View map" onPress={()=>navigation.navigate('PropertyMap')}/>
     <Action label="Refresh" onPress={()=>{setMenu('');void m.load()}}/>
     <View style={css.inline}>
      <Text style={[css.bold,css.grow]}>Monday summary</Text>
      <Switch accessibilityLabel="Monday summary" disabled={!c.preferences||!!s.preferenceBusy}
       value={!!c.preferences?.weekly_enabled} onValueChange={async value=>{
        if(value&&Platform.OS!=='web'&&!await registerForPushNotifications()){
         Alert.alert('Phone alerts unavailable','Check notification permissions and try again.')
         return
        }
        await m.preferences({weekly_enabled:value})
       }}/>
     </View>
     <Text style={css.small}>{c.preferences?'Notifications and registered phones only. Quiet weeks are skipped.':'Weekly settings unavailable. Try refreshing.'}</Text>
     {Platform.OS!=='web'&&<PhoneReminders owner={m.owner}/>}
    </>}
   </View>}
   {!!s.preferenceError&&<Text accessibilityRole="alert">{s.preferenceError}</Text>}
   {home&&!!first&&<View style={[css.card,css.pad,css.attention]}>
    <Text style={css.bold}>{attention.length?'Needs attention · '+attention.length:'Next maintenance'}</Text>
    <Text accessibilityRole="header" style={css.heading}>{first.name}</Text>
    <Text>{first.checkMonths&&!serviceReached(first)?step.label+' · '+step.date+' · '+meterText(first):step.detail}</Text>
    <View style={css.inline}>
     {first.checkMonths&&!serviceReached(first)?<Action primary label="Update hours" onPress={()=>m.show(first)}/>:
      !!attention.length&&<Action primary label="Mark done" onPress={()=>m.show(first,'quickDone')}/>}
     <Action label={first.checkMonths?'Edit service':'Reschedule'} onPress={()=>m.show(first,first.checkMonths?'edit':'reschedule')}/>
     <Action label={attention.length>1?'View all':'Details'} onPress={()=>attention.length>1?m.attention():m.show(first)}/>
    </View>
   </View>}
   {home&&<View style={css.inline}>
    <View style={css.grow}><Action label="My Suppliers" icon="storefront-outline" onPress={()=>openInbox(true)}/></View>
    <View style={css.grow}><Action label="My People" icon="people-outline" onPress={()=>navigation.navigate('Connections',{side:'locals'})}/></View>
   </View>}
   {home&&<View style={css.inline}>
    <View style={css.grow}><Action label={'Assets ('+s.assets.length+')'} icon="construct-outline" onPress={()=>m.openAsset()}/></View>
    <View style={css.grow}><Action label={'Inbox'+(c.inboxCount!=null?' ('+c.inboxCount+')':'')} icon="mail-outline" onPress={()=>openInbox()}/></View>
   </View>}
   <View style={css.tabs}>{['Home',...tabs].map(k=><TouchableOpacity key={k} accessibilityRole="tab" accessibilityState={{selected:tab===k}} style={[css.tab,tab===k&&css.primary]} onPress={()=>{setMenu('');m.tab(k)}}>
    <Text style={{fontWeight:'600',fontSize:13,color:tab===k?'white':theme.ink}}>{k==='Home'?'Overview':k}</Text></TouchableOpacity>)}</View>
   {!!s.message&&<Text style={css.note}>{s.message}</Text>}
   {c.partial&&<Text>Some map or property area suggestions could not load. Try refreshing My Property.</Text>}
   {home&&<Action label={diagram?'Hide property diagram':'View property'} onPress={()=>setDiagram(!diagram)}/>}
   {home&&diagram&&<View style={[css.card,{padding:10}]}>
    <View style={css.inline}><Text accessibilityRole="header" style={[css.heading,css.grow]}>Your property</Text>
     <Action label="Property areas" onPress={()=>navigation.navigate('PropertyNetwork')}/></View>
    {!c.areasAvailable?<Text>Use Settings to refresh your property diagram.</Text>:c.areas.length?<><Text style={css.small}>Choose an area for maintenance, services and people.</Text>
     <PropertyDiagram areas={c.areas} work={work} onSelect={area=>work.get(area)?.items.length?m.areaWork(area):navigation.push('PropertyNetwork',{area})} onOpenProperty={()=>navigation.navigate('PropertyMap')}/>
     <Text style={css.small}>{c.networkLabel}</Text></>:<>
     <Text>Choose the areas you look after to build your property diagram.</Text>
     <Action label="Choose property areas" onPress={()=>navigation.navigate('PropertyNetwork')}/></>}
    {!!other&&<Action label={'Other maintenance ('+other.items.length+') · '+other.items[0].detail} onPress={()=>m.areaWork('')}/>}
   </View>}
   {tab==='Upcoming'&&<Action label={'This week · '+week.length+' due or overdue'} onPress={m.week}/>}
   {calendar&&<Month m={m} active={active}/>}
   <View style={css.card}>
    <View style={css.pad}>
     <View style={css.inline}>
      <Text style={[css.heading,css.grow]}>{home?(attention.length>1?'More maintenance':'Coming up'):calendar?'Due this month':tab==='History'?'Property history':'Upcoming'}</Text>
      {tab==='History'?<Action label="Log past work" onPress={()=>m.start({},true)}/>:!calendar&&(home||s.filter>=0)&&<Action label={home?'View all':'Clear filter'} onPress={()=>m.tab('Upcoming')}/>}
     </View>
     {tab==='History'?<>
      <TextInput style={css.input} value={s.historyQuery} onChangeText={v=>m.search(v)}
       accessibilityLabel="Search property history" placeholder="Search work, suppliers, items or notes"/>
      {suppliers.map(person=><View key={person.id} style={css.inline}><Text style={css.bold}>{person.name}</Text>
       {person.links.map(link=><Action key={link.label} label={link.label} onPress={()=>Linking.openURL(link.href).catch(()=>Alert.alert('Could not open contact app'))}/>)}</View>)}
      {s.suppliers===null&&<Action label="Retry loading supplier contacts" onPress={m.loadHistory}/>}
      <View style={css.inline}>{historyFilters.map(f=><Action key={f} label={f} primary={s.historyFilter===f} onPress={()=>m.search(s.historyQuery,f)}/>)}</View>
      <Action label="Quick entry" onPress={()=>openInbox(false,false,undefined,true)}/>
      <Text style={css.note}>All completed work · {total} NZD</Text>
      {s.activities===undefined?<Text>Loading activities…</Text>:s.activities===null?<Action label="Only work loaded. Retry activities" onPress={m.loadHistory}/>:null}
     </>:!calendar&&!home&&
      <View style={css.inline}>{counts.map((n,i)=><TouchableOpacity accessibilityRole="button" key={i} style={[css.stat,{backgroundColor:tones[i][0],borderColor:s.filter===i?tones[i][1]:'transparent'}]} onPress={()=>m.filter(i)}>
       <Text style={{color:tones[i][1],fontWeight:'700',fontSize:13}}>{n} {statusLabels[i]}</Text></TouchableOpacity>)}</View>}
    </View>
    {tab==='History'?timeline.length?timeline.map(item=>item.completed?<Rows key={item.id} m={m} items={[item]}/>:
      <TouchableOpacity accessibilityRole="button" key={item.id} style={css.row} onPress={()=>openInbox(false,false,item.id)}>
       <View style={css.grow}><Text style={css.bold}>{item.details.title}</Text>
        <Text style={css.small}>{[item.details.kind,item.details.provider,item.details.quantity,displayDate(item.details.day)].filter(Boolean).join(' · ')}</Text></View>
       <Icon name="chevron-forward" size={16} color={theme.primary}/>
      </TouchableOpacity>):<Text style={css.pad}>{suppliers.length?'No matching work or deliveries.':'No matching records.'}</Text>:home&&!coming.length?<Text style={css.pad}>{active.length?'No other maintenance scheduled.':'Start with one task you want to remember.'}</Text>:<Rows m={m} items={home?coming:visible}/>}
   </View>
   {home&&<View style={css.card}>
    <View style={[css.inline,css.pad]}><Text style={[css.heading,css.grow]}>Recent activity</Text>
     <Action label="Work history" onPress={()=>m.tab('History')}/></View>
    {c.activities===null&&<Text style={css.pad}>Only work history loaded. Refresh in Settings to retry.</Text>}
    {recent.length?recent.map(item=>item.completed?<Rows key={item.id} m={m} items={[item]}/>:
     <TouchableOpacity accessibilityRole="button" key={item.id} style={css.row} onPress={()=>openInbox(false,false,item.id)}>
      <View style={css.grow}><Text style={css.bold}>{item.title}</Text><Text style={css.small}>{item.kind} · {displayDate(item.day)}</Text></View>
      <Icon name="chevron-forward" size={16} color={theme.primary}/>
     </TouchableOpacity>):<Action label="Log past work" onPress={()=>m.start({},true)}/>}
   </View>}
   {home&&!!idea&&!!c.preferences&&<View style={[css.card,css.pad]}>
    <Text style={css.small}>{idea.season} suggestion</Text>
    <Text style={css.heading}>{idea.name}</Text>
    <Action primary label="Plan reminder" onPress={()=>m.start({area:idea.area,name:idea.name,source:idea.source})}/>
    <Action label="Hide this season" disabled={s.preferenceBusy} onPress={()=>m.preferences({dismissed_season:idea.key})}/>
   </View>}
   {!home&&<Action label="Property Map"  icon="map-outline" onPress={()=>navigation.navigate('PropertyMap')}/>}
  </ScrollView>}
  {!!s.setup&&<PropertySetup m={m} d={s.setup}/>}
  {!!inbox&&<PropertyInbox model={inbox} insets={insets}/>}
  {!!panel&&<Modal visible animationType="slide" onRequestClose={m.close}>
   <KeyboardAvoidingView style={[css.grow,{paddingTop:insets.top}]} behavior={Platform.OS==='ios'?'padding':undefined}>
    <View style={css.toolbar}><Text style={[css.heading,css.grow]}>{group?group.label:panel==='day'?displayDate(s.selected):titles[panel]}</Text><Action label="Close" disabled={s.busy} onPress={m.close}/></View>
    <ScrollView key={panel+(s.entry?.id||'')} keyboardShouldPersistTaps="handled" contentContainerStyle={[css.stack,{paddingBottom:insets.bottom+32}]}>
     <View pointerEvents={s.busy?'none':'auto'} style={css.field}>
      {panel==='week'?<>
       <Text style={css.heading}>{c.title} · Next seven days</Text>
       <Text>Includes overdue work and meter checks.</Text>
       {c.inboxCount!=null&&<Text>{c.inboxCount} awaiting review in Property Inbox.</Text>}
       {week.length?<Rows m={m} items={week}/>:<Text>No maintenance due this week.</Text>}
       <Text style={css.bold}>Recently completed</Text><Rows m={m} items={view(s).history.slice(0,3)}/>
      </>:panel==='quickDone'?<>
       <Text style={css.bold}>{s.entry.name}</Text><Text>Record as completed today · {displayDate(s.draft.day)}</Text>
       {!!nextDate(s.entry,s.draft.day)&&<Text>Next due {displayDate(nextDate(s.entry,s.draft.day),s.entry.timing==='month')}</Text>}
       <Action primary label="Confirm done" onPress={()=>m.save('complete')}/>
       <Action label="Change date or add details" onPress={()=>m.show(s.entry,'complete')}/>
      </>:panel==='reschedule'?<>
       <Text style={css.bold}>{s.entry.name}</Text><Text>Move from {dueLabel(s.entry)} to a specific date</Text>
       {moveOptions(s.today).map(o=><Action key={o.day} label={o.label+' · '+displayDate(o.day)} onPress={()=>m.moveTo(o.day)}/>)}
       <Action label="Choose another date or month" onPress={()=>m.show(s.entry,'edit')}/>
      </>:group?<>
       {!!group.help.length&&<Text style={css.note}>Needs help · {group.help.join(', ')}</Text>}
       {!!group.id&&<Action label="Services and people" onPress={()=>{m.close();navigation.push('PropertyNetwork',{area:group.id})}}/>}
       {group.items.map(({task,detail,urgent})=><TouchableOpacity accessibilityRole="button" style={css.row} key={task.id} onPress={()=>m.show(task)}>
        <View style={css.grow}><Text style={css.bold}>{task.name}</Text>
         <Text style={css.small}>{taskAsset(task,s.assets)||areaFor(task)?.label}</Text>
         <Text style={[css.small,urgent&&{color:'#a5382b',fontWeight:'700'}]}>{detail}</Text>
        </View><Icon name="chevron-forward" size={16} color={theme.primary}/>
       </TouchableOpacity>)}
       <Action primary label="Add maintenance" onPress={()=>m.start({area:group.id})}/>
      </>:panel==='newAsset'||panel==='editAsset'||panel==='removeAsset'?<AssetForm m={m}/>:
       panel==='assets'||panel==='asset'?<Assets m={m}/>:panel==='attention'?<Rows m={m} items={attention}/>:panel==='alerts'?<Rows m={m} items={view(s).alerts}/>:panel==='detail'?<Detail m={m} navigation={navigation}/>:panel==='day'?<>
       <Rows m={m} items={active.filter(t=>actionDay(t,s.today)===s.selected)}/><Action primary label="Add maintenance" onPress={()=>m.start({day:s.selected})}/>
      </>:panel==='remove'?<>
       <Text>Remove {s.entry.name} from the calendar? Completed work stays in history.</Text>
       <Action label="Remove task" onPress={()=>m.save('remove')}/>
      </>:<TaskForm m={m}/>}
     </View>
     {!!s.error&&<Text accessibilityRole="alert" style={{color:tones[0][1]}}>{s.error}</Text>}
    </ScrollView>
   </KeyboardAvoidingView>
  </Modal>}
 </>
}
export default function MyPropertyScreen({navigation,route}){
 const [m,setModel]=useState(null),[error,setError]=useState(false)
 const insets=useSafeAreaInsets()
 useEffect(()=>{
  let current=true
  supabase.auth.getUser().then(({data:{user}})=>{
   if(!current)return
   if(user)setModel(maintenanceModel(supabase,user.id,newJobId))
   else setError(true)
  }).catch(()=>{if(current)setError(true)})
  return ()=>{current=false}
 },[])
 return <View style={[css.grow,{paddingTop:insets.top,backgroundColor:theme.page}]}>
  {m?<Dashboard navigation={navigation} m={m} seed={route.params?.seed} permissions={route.params?.permissions} inboxRequested={route.params?.openInbox}/>:<>
   <Action label="Back" onPress={()=>navigation.goBack()}/><Text style={css.pad}>{error?'Check your connection and sign in again.':'Loading My Property…'}</Text></>}
 </View>
}
const css=StyleSheet.create({
 grow:{flex:1},stack:{padding:14,gap:14},pad:{padding:13,gap:12},field:{gap:10},
 toolbar:{flexDirection:'row',alignItems:'center',padding:12,gap:10,backgroundColor:'white'},
 title:{fontSize:28,fontWeight:'800',color:theme.ink},heading:{fontSize:19,fontWeight:'700',color:theme.ink},
 bold:{fontSize:14,fontWeight:'600',color:theme.ink},small:{fontSize:12,color:'#526659',marginTop:3},
 hero:{backgroundColor:'#d9ebe6',borderRadius:14,padding:18,paddingBottom:60,gap:8,overflow:'hidden'},
 hills:{position:'absolute',bottom:0,left:0,width:'100%',height:56},
 inline:{flexDirection:'row',alignItems:'center',flexWrap:'wrap',gap:7},tabs:{flexDirection:'row',backgroundColor:theme.tint,borderRadius:8},
 tab:{flex:1,alignItems:'center',justifyContent:'center',minHeight:44},
 attention:{borderLeftWidth:5,borderLeftColor:'#bc6418',backgroundColor:'#fffbf1',gap:7},
 card:{borderRadius:12,backgroundColor:'white',borderWidth:1,borderColor:theme.tintBorder,overflow:'hidden'},
 row:{flexDirection:'row',alignItems:'center',paddingHorizontal:12,paddingVertical:16,borderTopWidth:1,borderColor:'#edf0ec',gap:9},
 end:{alignItems:'flex-end',maxWidth:'38%'},badge:{fontSize:12,fontWeight:'600',paddingHorizontal:7,paddingVertical:4,borderRadius:14},
 icon:{padding:8,borderRadius:9,backgroundColor:theme.tint},
 action:{minHeight:44,padding:10,flexDirection:'row',gap:6,alignItems:'center',justifyContent:'center',borderRadius:8,backgroundColor:'white',borderWidth:1,borderColor:theme.tintBorder},
 primary:{backgroundColor:theme.primary,borderColor:theme.primary,borderRadius:8},
 stat:{flex:1,borderRadius:8,alignItems:'center',justifyContent:'center',minHeight:46,borderWidth:1},
 days:{flexDirection:'row',flexWrap:'wrap'},day:{width:'14.28%',minHeight:44,justifyContent:'center',alignItems:'center',gap:3},
 note:{padding:12,borderRadius:8,backgroundColor:theme.tint,color:theme.ink},
 input:{padding:12,fontSize:16,borderWidth:1,borderRadius:8,borderColor:'#bccdc1',color:theme.ink,backgroundColor:'white',minHeight:46},
})
