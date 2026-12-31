import React,{useCallback,useState} from 'react'
import {Alert,View,Text,Pressable} from 'react-native'
import {useFocusEffect,useNavigation} from '@react-navigation/native'
import {usePostJob} from '../context/PostJobContext'
import {supabase} from '../lib/supabase'
import {newJobId} from '../lib/draftId'
import {colors} from '../theme/tokens'
import {LISTING_KINDS} from '../../shared/listingPricing'
import {listingSummaries,discardListing,listingError} from '../../shared/listingDraft'

export default function ListingDrafts({compact=false}){
 const {memberId}=usePostJob()
 const navigation=useNavigation()
 const [rows,setRows]=useState([])
 const [reload,setReload]=useState(0)
 const [failed,setFailed]=useState(false)
 useFocusEffect(useCallback(()=>{
  if(!memberId)return
  let active=true
  listingSummaries(supabase,memberId).then(list=>{
    if(active){setRows(list);setFailed(false)}
  },()=>{if(active)setFailed(true)})
  return ()=>{active=false}
 },[memberId,reload]))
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
 return <View style={{padding:12,borderRadius:12,borderColor:colors.border,borderWidth:1,marginBottom:14}}>
  {compact?<Pressable accessibilityRole="button" style={{paddingVertical:10}} onPress={()=>navigation.navigate('MyServices')}>
   <Text style={label}>View {rows.length} private listing draft{rows.length===1?'':'s'} →</Text>
  </Pressable>:<>
   <Text style={label}>Private listing drafts</Text>
   <Text>Only you can see these. Nothing has been advertised.</Text>
   {failed&&<Pressable accessibilityRole="button" onPress={()=>setReload(n=>n+1)}><Text style={{paddingVertical:14}}>Could not load drafts. Retry</Text></Pressable>}
   {rows.map(row=><View key={row.id} style={{flexDirection:'row',alignItems:'center'}}>
    <Pressable accessibilityRole="button" style={{flex:1,paddingVertical:12}}
      onPress={()=>navigation.push('CreateService',{newListing:Date.now(),listingDraftId:row.id})}>
     <Text style={label}>Resume · {(row.title||'Untitled offering')}</Text>
     <Text>{LISTING_KINDS.find(kind=>kind.id===row.kind)?.label||'Offering'} · {new Date(row.updated_at).toLocaleString('en-NZ')}</Text>
    </Pressable>
    <Pressable accessibilityRole="button" style={{padding:12}} onPress={()=>discard(row)}><Text style={{color:colors.danger}}>Discard</Text></Pressable>
   </View>)}
  </>}
 </View>
}
