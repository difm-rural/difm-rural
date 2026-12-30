import {useCallback,useState} from 'react'
import {useFocusEffect} from '@react-navigation/native'
import {supabase} from './supabase'
import {onBadgeRefresh} from './badgeEvents'

// Approval can arrive while the screen is open. Ignore out-of-order replies.
export function useWorkPrice(bidId,bookingId,version){
 const [record,setRecord]=useState(null)
 const key=[bidId,bookingId,version].join(':')
 useFocusEffect(useCallback(()=>{
  if(!bidId&&!bookingId)return
  let active=true,seq=0
  async function load(){
   const token=++seq
   try{
    const {data,error}=await supabase.rpc('work_price_action',{p_bid:bidId||null,p_booking:bookingId||null})
    if(error)throw error
    if(active&&seq===token)setRecord({key,data})
   }catch{if(active&&seq===token)setRecord({key,error:true})}
  }
  load()
  const off=onBadgeRefresh(load)
  return ()=>{active=false;off()}
 },[key,bidId,bookingId]))
 return record?.key===key?record:null
}
