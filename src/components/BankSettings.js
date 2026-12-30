import React,{useState} from 'react'
import {Alert,Text,View,TextInput} from 'react-native'
import {bankDetails,bankHint} from '../../shared/workPayment'
import {supabase} from '../lib/supabase'
import Button from './Button'

export default function BankSettings(){
 const [name,setName]=useState(''),[number,setNumber]=useState('')
 const [busy,setBusy]=useState(false),[status,setStatus]=useState(''),[open,setOpen]=useState(false)
 async function run(action){
  const details=bankDetails(name,number)
  if(action==='save'&&!details){setStatus('Enter an account name and a 15 or 16 digit NZ account number.');return}
  setBusy(true);setStatus('')
  try{
   const {data:{user}}=await supabase.auth.getUser()
   if(!user)throw Error()
   const table=supabase.from('member_bank_details')
   const {data,error}=action==='load'?await table.select('account_name,account_number').eq('member_id',user.id).maybeSingle()
     :action==='remove'?await table.delete().eq('member_id',user.id)
     :await table.upsert({...details,member_id:user.id}).select('account_name,account_number').single()
   if(error)throw error
   setName(data?.account_name||'');setNumber(data?.account_number||'');setOpen(true)
   setStatus(action==='load'?'':action==='save'?'Payment details saved.':'Payment details removed.')
  }catch{setStatus('Could not update payment details. Check your connection and try again.')}
  finally{setBusy(false)}
 }
 const input={minHeight:48,borderWidth:1,borderColor:'#7e9184',borderRadius:8,padding:10,fontSize:16}
 return <View style={{padding:14,gap:10}}>
  <Button variant="secondary" disabled={busy} title={open?'Close payment details':'Payment details'} onPress={()=>{
   if(!open)return run('load')
   setOpen(false);setName('');setNumber('');setStatus('')
  }}/>
  {open&&<>
   <Text>{bankHint}</Text>
   <Text>Account name</Text><TextInput style={input} accessibilityLabel="Account name" editable={!busy} value={name} onChangeText={setName} maxLength={120}/>
   <Text>Account number</Text><TextInput style={input} accessibilityLabel="Account number" editable={!busy} value={number} onChangeText={setNumber} keyboardType="number-pad" placeholder="00-0000-0000000-00" maxLength={24}/>
   <Button disabled={busy} title="Save payment details" onPress={()=>run('save')}/>
   <Button disabled={busy} variant="secondary" title="Remove saved details" onPress={()=>Alert.alert('Remove your saved bank details?',undefined,[{text:'Cancel'},{text:'Remove',style:'destructive',onPress:()=>run('remove')}])}/>
  </>}
  {!!status&&<Text accessibilityLiveRegion="polite">{status}</Text>}
 </View>
}
