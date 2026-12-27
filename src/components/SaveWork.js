import React, {useState} from 'react'
import {Text, View} from 'react-native'
import Button from './Button'
import {supabase} from '../lib/supabase'
import {setProviderSaved} from '../../shared/trustedLocals'

export default function SaveWork({owner, provider, navigation, history, reminder, children}) {
  const [open,setOpen] = useState(false)
  const [state,setState] = useState('idle')
  function openMaintenance(seed) {
    navigation.getParent()?.navigate('Home',{screen:'MyProperty',params:{seed}})
  }
  async function savePerson() {
    if (!owner || !provider || state==='busy' || state==='saved') return
    setState('busy')
    try {
      await setProviderSaved(supabase,owner,provider,true)
      setState('saved')
    } catch { setState('error') }
  }
  return <View style={{gap:10}}>
    <Button title={open?'Hide save options':'Save this work'} variant="secondary" onPress={()=>setOpen(!open)}/>
    {open && <>
      <Text>Choose what to keep in My Property. Each choice is optional and private.</Text>
      {history ? <Button title="Save to work history" variant="secondary" onPress={()=>openMaintenance(history)}/>
        : <Text>Work history needs the completion details. Refresh to try again.</Text>}
      <Button title="Set maintenance reminder" variant="secondary" onPress={()=>openMaintenance(reminder)}/>
      {!!provider && !!owner && <Button title={state==='saved'?'Saved to My People':'Save provider to My People'}
        variant="secondary" disabled={state==='saved'||state==='busy'} loading={state==='busy'} onPress={savePerson}/>}
      {children}
      {state==='error' && <Text accessibilityRole="alert">Could not save the provider. Try again.</Text>}
    </>}
  </View>
}
