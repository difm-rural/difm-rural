import React,{useState,useSyncExternalStore} from 'react'
import {Alert,Platform,StyleSheet,Text,TextInput,TouchableOpacity,View} from 'react-native'
import DateTimePicker from '@react-native-community/datetimepicker'
import {equipmentControls,equipmentModel} from '../../shared/connectedEquipment'
import {formatDate} from '../../shared/formatting'
import {supabase} from '../lib/supabase'
import {newJobId} from '../lib/draftId'

function Button({text,run,disabled,primary,selected}){
 const active=primary||selected
 return <TouchableOpacity accessibilityRole="button" accessibilityState={{selected,disabled}} disabled={disabled}
  style={[styles.button,active&&styles.active,disabled&&{opacity:.5}]} onPress={run}>
  <Text style={[styles.label,active&&{color:'#fff'}]}>{text}</Text>
 </TouchableOpacity>
}
function Day({value,change}){
 const [show,toggle]=useState(false)
 const pad=n=>String(n).padStart(2,'0')
 return <><Button text={formatDate(value)} run={()=>toggle(!show)}/>
  {show&&<DateTimePicker mode="date" value={new Date(value+'T12:00:00')} onChange={(e,d)=>{
   if(Platform.OS!=='ios')toggle(false)
   if(d&&e.type!=='dismissed')change('day',[d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-'))
  }}/>}
  {show&&Platform.OS==='ios'&&<Button text="Done" run={()=>toggle(false)}/>}</>
}
export function ConnectedEquipment({owner,asset,machine,reload,label,disabled}){
 const [open,toggle]=useState(false)
 const [m]=useState(()=>equipmentModel(supabase,owner,{asset,machine},newJobId,reload))
 const s=useSyncExternalStore(m.subscribe,m.snapshot,m.snapshot)
 function press(){
  if(open&&s.draft){
   Alert.alert('Discard this unsaved equipment entry?',undefined,[{text:'Keep editing'},{text:'Discard',style:'destructive',onPress:()=>toggle(false)}])
   return
  }
  toggle(!open)
  if(!open)m.load()
 }
 return <>
  <Button text={open?'Close equipment':label} run={press} disabled={s.busy||(!open&&disabled)}/>
  {open&&<View style={styles.panel}>
   {s.busy&&<Text>Updating equipment…</Text>}
   {!!s.error&&<Text accessibilityRole="alert" style={{color:'#962d21'}}>{s.error}</Text>}
   {!!s.notice&&<Text style={styles.label}>{s.notice}</Text>}
   {!!disabled&&<Text>Sync the diary before changing connected equipment.</Text>}
   {!s.busy&&s.data&&equipmentControls(m).map((c,i)=>{
    if(c.type==='field')return <View key={c.key} style={{gap:6}}><Text style={styles.label}>{c.label}</Text>
     {c.key==='day'?<Day value={c.value} change={m.change}/>:<TextInput style={styles.input} accessibilityLabel={c.label}
      keyboardType="decimal-pad" maxLength={12} value={c.value} onChangeText={v=>m.change(c.key,v)}/>}</View>
    if(c.type==='actions')return <View key={i} style={styles.line}>{c.buttons.map((b,j)=><Button key={j} {...b} disabled={disabled}/>)}</View>
    return <Text key={i} style={c.type==='heading'?styles.label:styles.body}>{c.text}</Text>
   })}
  </View>}
 </>
}
const styles=StyleSheet.create({
 panel:{padding:14,gap:12,borderRadius:14,borderWidth:1,borderColor:'#cbdcd4',backgroundColor:'#f5f9f7'},
 line:{flexDirection:'row',flexWrap:'wrap',gap:6},
 label:{fontSize:15,fontWeight:'700',color:'#213f38'},body:{fontSize:15,lineHeight:21,color:'#213f38'},
 button:{minHeight:44,justifyContent:'center',padding:10,backgroundColor:'#fff',borderRadius:10,borderWidth:1,borderColor:'#b9d1c6'},
 input:{minHeight:46,padding:10,backgroundColor:'#fff',borderRadius:8,borderWidth:1,borderColor:'#b9d1c6',color:'#213f38'},
 active:{backgroundColor:'#25473d',borderColor:'#25473d'}
})
