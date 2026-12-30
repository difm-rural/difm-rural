import React,{useCallback,useRef,useState} from 'react'
import {Alert,Text,View,StyleSheet} from 'react-native'
import {useFocusEffect} from '@react-navigation/native'
import {supabase} from '../lib/supabase'
import {requestBadgeRefresh} from '../lib/badgeEvents'
import {pauseLabels,previousTerms,previousOfferChoice,relistHint} from '../../shared/pausedJob'
import Button from './Button'
import {colors} from '../theme/tokens'

export default function PausedJob({job,onRefresh,onRelist}){
 const [pause,setPause]=useState(null)
 const [error,setError]=useState('')
 const [busy,setBusy]=useState(false)
 const [expanded,setExpanded]=useState(false)
 const seq=useRef(0)
 const saving=useRef(false)
 const load=useCallback(async()=>{
  const token=++seq.current
  try{
   const {data,error}=await supabase.rpc('paused_job',{p_job:job.id})
   if(error||!data)throw Error()
   if(token===seq.current){setPause(data);setError('')}
  }catch{if(token===seq.current)setError('Could not load the paused job. Refresh to check its status.')}
 },[job.id])
 useFocusEffect(useCallback(()=>{load();return ()=>{seq.current++}},[load]))
 async function save(action,bid){
  if(saving.current)return
  saving.current=true
  setBusy(true)
  try{
   const {error}=await supabase.rpc('paused_job',{p_job:job.id,p_action:action,p_revision:pause.revision,p_bid:bid||null})
   if(error)throw Error()
   requestBadgeRefresh()
   await onRefresh()
   if(!['close','accept'].includes(action))await load()
  }catch{setError('Could not confirm the change. Refresh to check the current job.')}
  finally{saving.current=false;setBusy(false)}
 }
 function button(action,bid){
  const title=pauseLabels[action]
  return <Button key={action} title={title} disabled={busy} variant={['keep','close','decline'].includes(action)?'secondary':'primary'}
   onPress={()=>action==='close'||action==='accept'
    ?Alert.alert(title,action==='close'?'Move this job to history without advertising it again?':'Book this provider on the terms shown?',[
     {text:'Cancel',style:'cancel'},{text:title,onPress:()=>save(action,bid)}])
    :save(action,bid)}/>
 }
 if(error)return <View style={s.card}><Text accessibilityRole="alert">{error}</Text>
  <Button title="Refresh" onPress={()=>{load();onRefresh().catch(()=>setError('Refresh failed. Try again.'))}}/></View>
 if(!pause)return <Text>Loading paused job…</Text>
 const {owner,offers}=pause
 return <View style={s.card}>
  <Text style={s.title}>{owner?(pause.name||'The provider')+' withdrew':'Are you still available?'}</Text>
  {owner&&<><Text style={s.text}>{pause.reason}</Text>
   <Text style={s.text}>This job is paused. It isn’t advertised and no previous offer has been accepted.</Text>
   {offers.length>0&&<Button variant="secondary" title={(expanded?'Hide':'Review')+' previous offers ('+offers.length+')'} onPress={()=>setExpanded(!expanded)}/>}</>}
  {(!owner||expanded)&&offers.map(o=>{
   const choice=previousOfferChoice(owner,o.response)
   return <View key={o.id} style={s.offer}>
    <Text style={s.title}>{owner?o.name||'Provider':'Your previous offer'}</Text>
    <Text style={s.text}>{previousTerms(o)}</Text><Text style={s.text}>{choice.hint}</Text>
    {choice.actions.map(a=>button(a,o.id))}
   </View>
  })}
  {owner&&<><Text style={s.text}>{relistHint}</Text>
   <Button title="Review and re-list" disabled={busy} onPress={()=>onRelist?.(pause.revision)}/>
   {pause.kept?<Text>Kept paused. Come back through Activity whenever you’re ready.</Text>:button('keep')}
   {button('close')}</>}
 </View>
}
const s=StyleSheet.create({
 card:{padding:16,borderRadius:14,backgroundColor:'#fff6e8',gap:12,marginBottom:14},
 offer:{backgroundColor:colors.white,padding:12,borderRadius:10,gap:8},
 title:{fontWeight:'700',fontSize:18,color:colors.textPrimary},
 text:{fontSize:15,lineHeight:22,color:colors.textPrimary}
})
