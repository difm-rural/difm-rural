import React,{useCallback,useState} from 'react'
import {Alert,View,Text,Pressable} from 'react-native'
import {useFocusEffect,useNavigation} from '@react-navigation/native'
import {usePostJob} from '../context/PostJobContext'
import {supabase} from '../lib/supabase'
import {newJobId} from '../lib/draftId'
import {draftColumns,draftError,mobileFields} from '../../shared/privateJobDraft'

export default function JobDrafts({compact=false}){
 const {memberId,resumeAccountDraft}=usePostJob()
 const navigation=useNavigation()
 const [rows,setRows]=useState([])
 const [reload,setReload]=useState(0)
 const [failed,setFailed]=useState(false)
 const [busy,setBusy]=useState(false)
 useFocusEffect(useCallback(()=>{
   if(!memberId)return
   let active=true
   supabase.from('private_job_drafts').select(draftColumns).eq('owner_id',memberId).order('updated_at',{ascending:false})
    .then(({data,error})=>{if(active){setFailed(!!error);setRows(data||[])}})
   return ()=>{active=false}
 },[memberId,reload]))
 async function resume(row){
   setBusy(true)
   try{
    const {data,error}=await supabase.from('private_job_drafts').select('id,revision,step,body,photos')
     .eq('id',row.id).eq('owner_id',memberId).single()
    if(error)throw error
    if(!navigation.isFocused())return
    resumeAccountDraft(mobileFields(data))
    navigation.push('PostJob',{origin:'Jobs',resumeAccountId:data.id,resumeStep:data.step})
   }catch{Alert.alert('Could not open this draft','Refresh Jobs and check your connection.')}
   finally{setBusy(false)}
 }
 function discard(row){
  Alert.alert('Discard draft?', 'Remove “'+(row.title||'Untitled job')+'” and its photos from all devices?',[
   {text:'Keep draft',style:'cancel'},
   {text:'Discard',style:'destructive',onPress:async()=>{
    const {error}=await supabase.rpc('write_job_draft',{p_owner:memberId,p_id:row.id,p_revision:row.revision,p_write:newJobId(),p_action:'discard'})
    if(error)Alert.alert('Could not discard',draftError(error))
    setReload(n=>n+1)
   }},
  ])
 }
 if(!memberId||(!rows.length&&(!failed||compact)))return null
 const label={fontSize:16,fontWeight:'700',color:'#194531'}
 return <View style={{padding:12,borderRadius:12,backgroundColor:'#edf6ef',marginBottom:14}}>
  {compact?<Pressable accessibilityRole="button" style={{paddingVertical:10}} onPress={()=>navigation.getParent()?.navigate('Jobs',{screen:'JobsBoard'})}>
    <Text style={label}>View {rows.length} private job draft{rows.length===1?'':'s'} →</Text>
  </Pressable>:<>
   <Text style={label}>Private drafts</Text>
   <Text>Only you can see these jobs until you post them.</Text>
   {failed&&<Pressable accessibilityRole="button" onPress={()=>setReload(n=>n+1)}><Text style={{paddingVertical:14}}>Could not load drafts. Retry</Text></Pressable>}
   {rows.map(row=><View key={row.id} style={{flexDirection:'row',alignItems:'center'}}>
    <Pressable disabled={busy} accessibilityRole="button" style={{flex:1,paddingVertical:12}} onPress={()=>resume(row)}>
     <Text style={label}>Resume · {row.title||'Untitled job'}</Text>
     <Text>Step {row.step+1} of 5 · {new Date(row.updated_at).toLocaleString('en-NZ')}</Text>
    </Pressable>
    <Pressable disabled={busy} accessibilityRole="button" style={{padding:12}} onPress={()=>discard(row)}><Text style={{color:'#972d22'}}>Discard</Text></Pressable>
   </View>)}
  </>}
 </View>
}
