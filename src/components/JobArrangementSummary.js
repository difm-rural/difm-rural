import {offerTerms} from '../../shared/offers'
import React from 'react'
import {Text,View} from 'react-native'
import {agreedJobDetails} from '../../shared/agreedJobDetails'
import {colors} from '../theme/tokens'

export function JobArrangementSummary({arrival,duration,offer}){
 const details=agreedJobDetails(arrival,duration,offer?.available_from,offer?.available_time,offer?.available_period)
 if(!offer&&!details.arrival&&!details.duration)return null
 return <View style={{backgroundColor:colors.white,padding:16,borderRadius:12,gap:6,marginBottom:12}}>
  <Text accessibilityRole="header" style={{color:colors.textPrimary,fontSize:18,fontWeight:'700'}}>Agreed arrangements</Text>
  {offer&&<Text style={{color:colors.textPrimary}}>Accepted offer · {offerTerms(offer)}</Text>}
  {details.proposedStart&&<Text style={{color:colors.textPrimary}}>Proposed start: {details.proposedStart} · Arrival unconfirmed</Text>}
  {details.arrival&&<Text style={{color:colors.textPrimary}}>Arrival: {details.arrival}</Text>}
  {details.duration&&<Text style={{color:colors.textPrimary}}>Estimated duration: {details.duration}</Text>}
 </View>
}

export function JobStatusNotice({children}){
 return <Text accessibilityLiveRegion="polite" style={{color:colors.white,backgroundColor:colors.primary,
   borderRadius:8,padding:10,marginTop:6,fontWeight:'700'}}>{children}</Text>
}
