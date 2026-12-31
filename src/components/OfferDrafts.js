import React,{useCallback,useState} from 'react'
import {Alert,View,Text,Pressable} from 'react-native'
import {useFocusEffect,useNavigation} from '@react-navigation/native'
import {usePostJob} from '../context/PostJobContext'
import {supabase} from '../lib/supabase'
import {newJobId} from '../lib/draftId'
import {colors} from '../theme/tokens'
import {offerSummaries,discardOffer,offerDraftError} from '../../shared/offerDraft'

export default function OfferDrafts({compact=false}){
 const {memberId}=usePostJob()
 const navigation=useNavigation()
 const [rows,setRows]=useState([])
 const [reload,setReload]=useState(0)
 const [failed,setFailed]=useState(false)
 useFocusEffect(useCallback(()=>{
  if(!memberId)return
  let active=true
  offerSummaries(supabase,memberId).then(list=>{
    if(active){setRows(list);setFailed(false)}
  },()=>{if(active)setFailed(true)})
  return ()=>{active=false}
 },[memberId,reload]))
 function discard(row){
  Alert.alert('Discard offer draft?', 'Remove your private offer for “'+row.title+'” on all devices?',[
    {text:'Keep draft',style:'cancel'},
    {text:'Discard',style:'destructive',onPress:async()=>{
     try{await discardOffer(supabase,memberId,row,newJobId())}
     catch(e){Alert.alert('Could not discard',offerDraftError(e))}
     setReload(n=>n+1)
    }},
  ])
 }
 if(!memberId||(!rows.length&&(!failed||compact)))return null
 const label={fontSize:16,fontWeight:'700',color:colors.text}
 return <View style={{padding:12,borderRadius:12,borderColor:colors.border,borderWidth:1,marginBottom:14}}>
  {compact?<Pressable accessibilityRole="button" style={{paddingVertical:10}} onPress={()=>navigation.getParent()?.navigate('Jobs',{screen:'JobsBoard'})}>
   <Text style={label}>View {rows.length} private offer draft{rows.length===1?'':'s'} →</Text>
  </Pressable>:<>
   <Text style={label}>Private offer drafts</Text>
   <Text>Only you can see these. Nothing has been sent.</Text>
   {failed&&<Pressable accessibilityRole="button" onPress={()=>setReload(n=>n+1)}><Text style={{paddingVertical:14}}>Could not load drafts. Retry</Text></Pressable>}
   {rows.map(row=><View key={row.job_id} style={{flexDirection:'row',alignItems:'center'}}>
    <Pressable disabled={!row.open} accessibilityRole="button" style={{flex:1,paddingVertical:12}}
      onPress={()=>navigation.push('JobDetail',{job:{id:row.job_id,title:row.title,_viewerRole:'provider'},focus:'offer'})}>
     <Text style={label}>{row.open?'Resume · ':''}{row.title}</Text>
     <Text>{row.open?new Date(row.updated_at).toLocaleString('en-NZ'):'No longer accepting offers'}</Text>
    </Pressable>
    <Pressable accessibilityRole="button" style={{padding:12}} onPress={()=>discard(row)}><Text style={{color:colors.danger}}>Discard</Text></Pressable>
   </View>)}
  </>}
 </View>
}
