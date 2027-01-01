import JobCard from './JobCard'
import {listingPreview} from '../../shared/workDraftCard'
import React,{useCallback,useState} from 'react'
import {Alert,View,Text,Pressable} from 'react-native'
import {useFocusEffect,useNavigation} from '@react-navigation/native'
import {usePostJob} from '../context/PostJobContext'
import {supabase} from '../lib/supabase'
import {newJobId} from '../lib/draftId'
import {colors} from '../theme/tokens'
import {listingSummaries,discardListing,listingError} from '../../shared/listingDraft'

export default function ListingDrafts({compact=false}){
 const {memberId}=usePostJob()
 const navigation=useNavigation()
 const [result,setRows]=useState(null)
 const rows=result?.owner===memberId?result.rows:[]
 const [reload,setReload]=useState(0)
 const [failed,setFailed]=useState(false)
 useFocusEffect(useCallback(()=>{
  if(!memberId)return
  let active=true
  listingSummaries(supabase,memberId,compact).then(list=>{
    if(active){setRows({owner:memberId,rows:list});setFailed(false)}
  },()=>{if(active)setFailed(true)})
  return ()=>{active=false}
 },[memberId,reload,compact]))
 function discard(row){
  Alert.alert('Discard listing draft?', 'Remove your private listing for “'+(row.title||'Untitled offering')+'” on all devices?',[
    {text:'Keep draft',style:'cancel'},
    {text:'Discard',style:'destructive',onPress:async()=>{
     try{await discardListing(supabase,memberId,row,newJobId())}
     catch(e){Alert.alert('Could not discard',listingError(e))}
     setReload(n=>n+1)
    }},
  ])
 }
 if(!memberId||(!rows.length&&(!failed||compact)))return null
 const label={fontSize:16,fontWeight:'700',color:colors.text}
 return <View style={compact?{padding:12,borderRadius:12,borderColor:colors.border,borderWidth:1,marginBottom:14}:{paddingHorizontal:0,marginBottom:14}}>
  {compact?<Pressable accessibilityRole="button" style={{paddingVertical:10}} onPress={()=>navigation.navigate('MyServices')}>
   <Text style={label}>View {rows.length} private listing draft{rows.length===1?'':'s'} →</Text>
  </Pressable>:<>
   <Text style={label}>Private listing drafts</Text>
   {failed&&<Pressable accessibilityRole="button" onPress={()=>setReload(n=>n+1)}><Text style={{paddingVertical:14}}>Could not load drafts. Retry</Text></Pressable>}
   {rows.map(row=><View key={row.id} style={{marginTop:10}}>
    <JobCard draft job={listingPreview(row)} style={{marginBottom:0}}
      onPress={()=>navigation.push('CreateService',{newListing:Date.now(),listingDraftId:row.id})}/>
    <Pressable accessibilityRole="button" accessibilityLabel={'Discard listing draft '+(row.title||'Untitled offering')}
      style={{alignSelf:'flex-end',padding:12,minHeight:44}} onPress={()=>discard(row)}>
      <Text style={{color:colors.danger}}>Discard draft</Text>
    </Pressable>
   </View>)}
  </>}
 </View>
}
