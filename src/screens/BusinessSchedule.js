import React,{useEffect,useState,useSyncExternalStore} from 'react'
import {Alert,Linking,Platform,Share,Text,TextInput,View} from 'react-native'
import MapView,{Marker} from 'react-native-maps'
import {dayLabel,visitLabel} from '../../shared/business'
import {mapPlanner,pin,rainPlanner,visitTime} from '../../shared/businessSchedule'
import {mapsLink} from '../../shared/businessCustomers'
import {addDays} from '../../shared/requestedDate'
import {lookUpListingPin} from '../lib/listingPin'

function region(points){
 if(!points.length)return {latitude:-41,longitude:173,latitudeDelta:14,longitudeDelta:14}
 const lat=points.map(p=>p.latitude),lng=points.map(p=>p.longitude)
 const centre=a=>(Math.min(...a)+Math.max(...a))/2
 const span=a=>Math.max(.03,1.45*(Math.max(...a)-Math.min(...a)))
 return {latitude:centre(lat),longitude:centre(lng),latitudeDelta:span(lat),longitudeDelta:span(lng)}
}
export function PinEditor({m,css,Button,value}){
 const [show,toggle]=useState(false)
 const point=pin(value)
 return <View style={{gap:8}}>
  <Button label={show?'Hide map':point?'Edit private map pin':'+ Add private map pin'} onPress={()=>toggle(!show)}/>
  {show&&<>
   <Text style={css.detail}>Tap to place a private pin or enter latitude, longitude.</Text>
   <TextInput style={css.input} accessibilityLabel="Private map pin" placeholder="-35.72, 174.31" value={value} maxLength={48} onChangeText={t=>m.change('map_pin',t)}/>
   <MapView style={{height:290}} initialRegion={region(point?[point]:[])} onPress={e=>{
    const p=e.nativeEvent.coordinate
    m.change('map_pin',p.latitude.toFixed(6)+', '+p.longitude.toFixed(6))
   }}>{point&&<Marker coordinate={point}/>}</MapView>
   <Button label="Clear pin" onPress={()=>m.change('map_pin','')}/>
  </>}
 </View>
}
export function RainDelay({m,all,first,css,Button,Picker,open}){
 const [p]=useState(()=>rainPlanner(m,first))
 useSyncExternalStore(p.subscribe,p.snapshot,p.snapshot)
 const {plan,options,other,result,review,done,changed,preview,confirm,back,messages,write}=p.display(all)
 const picker=key=><Picker value={plan[key]} field={{type:'date',key}} m={{snapshot:m.snapshot,change:p.date}} required/>
 return <View style={css.card}>
  <Text style={css.heading}>{done?'Visits moved':review?'Review rain delay':'Rain delay'}</Text>
  {!review?<><Text style={css.bold}>Affected day</Text>{picker('from')}
   {options.map(v=>{
    const selected=plan.selected.some(x=>x.id===v.id)
    return <Button key={v.id} primary={selected} selected={selected} label={[selected?'✓':'',v.title,v.customer,visitTime(v)].filter(Boolean).join(' · ')} onPress={()=>p.choose(v)}/>
   })}
   {!options.length&&<Text>No unstarted private visits to move on this date.</Text>}
   {!!other.length&&<><Text style={css.detail}>Agree changes to Rural Connections work directly with the customer.</Text>
    {other.map(v=><Button key={v.kind+v.id} label={v.title+' →'} onPress={()=>open(v.kind==='private'?{kind:'job',id:v.source_job_id,title:v.title}:v)}/>)}</>}
   {!!options.length&&<><Text style={css.bold}>Replacement day</Text>{picker('to')}
    {!!plan.selected.length&&!!result.error&&<Text style={css.danger}>{result.error}</Text>}
    <Button primary label={'Review changes ('+plan.selected.length+')'} disabled={!!result.error} onPress={preview}/></>}
  </>:<>
   <Text style={css.bold}>{review.moving.length} {review.moving.length===1?'visit':'visits'} · {dayLabel(plan.from)} → {dayLabel(plan.to)}</Text>
   {!done&&<>
    <Text style={css.detail}>Already on {dayLabel(plan.to)} · {review.existing.map(v=>v.title+' ('+visitTime(v)+')').join(', ')||'No other visits'}</Text>
    {review.conflicts.map((c,i)=><Text style={css.danger} key={i}>{c}</Text>)}
    <Text style={css.detail}>Check travel time and job duration. Exact start times stay the same.</Text>
   </>}
   <Text style={css.heading}>Customer drafts</Text>
   <Text style={css.detail}>Nothing is sent automatically. Edit and share each message before leaving this screen.</Text>
   {messages.map((msg,i)=><View style={css.card} key={msg.id}>
    <Text style={css.bold}>{review.moving[i].title} · {msg.customer}</Text>
    <TextInput accessibilityLabel={'Message for '+msg.customer} style={[css.input,{minHeight:110,textAlignVertical:'top'}]} multiline value={msg.text} onChangeText={text=>write(msg.id,text)}/>
    <Button disabled={!msg.text.trim()} label="Share draft" onPress={async()=>{try{await Share.share({message:msg.text})}catch{Alert.alert('Select and copy the message instead.')}}}/>
   </View>)}
   {!!changed&&<Text style={css.danger}>The schedule changed. Review the dates again.</Text>}
   {!done&&<Button primary disabled={!!changed||m.snapshot().busy} label={'Confirm move ('+plan.selected.length+')'} onPress={confirm}/>}
   <Button disabled={m.snapshot().busy} label={done?'Plan another delay':'Back to selection'} onPress={back}/>
  </>}
 </View>
}
async function directions(destination){
 const q=encodeURIComponent(destination)
 try{await Linking.openURL(Platform.OS==='android'?'geo:0,0?q='+q:'https://maps.apple.com/?daddr='+q)}
 catch{try{await Linking.openURL(mapsLink(destination))}catch{Alert.alert('Unable to open directions')}}
}
export function ScheduleMap({m,first,all,css,Button,open}){
 const [p]=useState(()=>mapPlanner(m,first,lookUpListingPin))
 useSyncExternalStore(p.subscribe,p.snapshot,p.snapshot)
 const data=m.snapshot().data
 useEffect(()=>{void p.refresh()},[p,data])
 const a=p.display(all)
 return <View style={css.card}>
  <Text style={css.heading}>{dayLabel(first)} – {dayLabel(addDays(first,6))}</Text>
  <View style={css.line}><Button label="‹ Previous" onPress={()=>m.tab('Map',addDays(first,-7))}/>
   <Button label="This week" onPress={()=>m.tab('Map')}/><Button label="Next ›" onPress={()=>m.tab('Map',addDays(first,7))}/></View>
  <View style={css.line}><Button label="All" primary={a.filter===undefined} onPress={()=>a.choose()}/>
   {a.days.map(d=><View key={d.day} style={{borderBottomColor:d.colour,borderBottomWidth:4}}>
    <Button primary={a.filter===d.day} label={d.day?dayLabel(d.day):'To arrange'} onPress={()=>a.choose(d.day)}/></View>)}</View>
  {a.groups.length?<MapView key={JSON.stringify(a.groups.map(g=>g[0].point))} style={{height:300}} initialRegion={region(a.groups.map(g=>g[0].point))}>
   {a.groups.map(g=><Marker key={g[0].key} coordinate={g[0].point} pinColor={g[0].colour} title={g.length>1?g.length+' visits':g[0].v.title}
    onPress={()=>a.pick(g[0].key)}/>)}
  </MapView>:<Text>No mapped visits. Add a private map pin or town to a visit.</Text>}
  {!!a.warning&&<Text style={css.detail}>{a.warning}</Text>}
  {!!a.towns.length&&<><Button disabled={a.loading} label={a.loading?'Locating…':'Locate town centres'} onPress={a.locate}/>
   <Text style={css.detail}>Approximate town lookup · {a.towns.join(', ')}</Text></>}
  {!!a.nearby.length&&<><Text style={css.heading}>Combine trips</Text>
   {a.nearby.map(({match,waiting,reason})=><View key={waiting.key} style={{gap:6}}>
    <Text style={css.detail}>{match.v.title} · {dayLabel(match.day)} · {reason}</Text>
    <Button label={'Review '+waiting.v.title} onPress={()=>m.proposeDay(waiting.v.id,match.day)}/></View>)}</>}
  <Text style={css.heading}>Visits · {a.shown.length}</Text>
  {!!a.selected&&<Button label="Show all pins" onPress={()=>a.pick()}/>}
  {a.shown.map(r=><View key={r.key} style={{gap:6,borderLeftWidth:4,borderLeftColor:r.colour,paddingLeft:10}}>
   <Text style={css.bold}>{r.day?dayLabel(r.day):'To arrange'}{r.approx?' · Town centre':!r.point?' · No pin':''}</Text>
   <Button label={r.v.title} onPress={()=>open(r.v)}/><Text style={css.detail}>{visitLabel(r.v)}</Text>
   {!!r.destination&&<Button label="Directions" onPress={()=>directions(r.destination)}/>}</View>)}
 </View>
}
