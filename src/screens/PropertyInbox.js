import React,{useEffect,useState,useSyncExternalStore} from 'react'
import {KeyboardAvoidingView,Modal,Platform,Pressable,ScrollView,Share,StyleSheet,Text,TextInput,View} from 'react-native'

function Input({field:f}){
 const [opened,open]=useState(false)
 return <View style={styles.group}><Text style={styles.label}>{f.label}{f.date?' (YYYY-MM-DD)':''}</Text>
  {f.choices?<><Pressable accessibilityRole="button" style={styles.button} onPress={()=>open(!opened)}><Text>{f.value} ▾</Text></Pressable>
   {opened&&f.choices.map(v=><Pressable accessibilityRole="button" key={v} style={styles.button} onPress={()=>{f.set(v);open(false)}}><Text>{v}</Text></Pressable>)}</>:
   <TextInput accessibilityLabel={f.label} style={styles.input} value={f.value} onChangeText={f.set}/>}</View>
}
export function InboxContent({model}){
 const s=useSyncExternalStore(model.subscribe,model.snapshot,model.snapshot)
 const {cards,nav,title}=model.view()
 useEffect(()=>{void model.load()},[model])
 const actions=buttons=><View style={styles.line}>{buttons.map((b,i)=>
  <Pressable key={i} disabled={s.busy} accessibilityRole="button" accessibilityState={{selected:b.selected}} style={[styles.button,(b.primary||b.selected)&&styles.primary]} onPress={b.press}>
   <Text style={[styles.label,(b.primary||b.selected)&&styles.white]}>{b.selected?'✓ ':''}{b.label}</Text>
  </Pressable>)}</View>
 return <View style={styles.page}>
  <View style={styles.head}><View style={{flex:1}}><Text style={styles.white}>{title}</Text><Text style={[styles.title,styles.white]}>Property Inbox</Text></View>
   <Pressable accessibilityRole="button" style={styles.button} disabled={s.busy} onPress={model.close}><Text style={styles.label}>Close</Text></Pressable></View>
  {!!s.error&&<Text accessibilityRole="alert" style={{padding:12,color:'#943014'}}>{s.error}</Text>}
  <ScrollView key={s.page} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.list}>
   {actions(nav)}
   {!!(s.busy||s.notice)&&<Text>{s.busy?'Updating…':s.notice}</Text>}
   {cards.map((c,i)=><View key={i} style={styles.card}>
    {!!c.tag&&<Text style={styles.label}>{c.tag}</Text>}
    {!!c.title&&<Text style={styles.title}>{c.title}</Text>}
    {!!c.text&&<Text style={styles.body}>{c.text}</Text>}
    {!!c.note&&<Text style={styles.note}>{c.note}</Text>}
    {!!c.address&&<><Text selectable>{c.address}</Text>{actions([{label:'Share address',press:()=>Share.share({message:c.address})}])}</>}
    {c.fields?.map(f=><Input key={f.label} field={f}/>)}
    {!!c.actions?.length&&actions(c.actions)}
   </View>)}
  </ScrollView>
 </View>
}
export function PropertyInbox({model,insets}){
 return <Modal visible onRequestClose={()=>{if(!model.snapshot().busy)model.close()}} animationType="slide">
  <KeyboardAvoidingView behavior={Platform.OS==='ios'?'padding':undefined} style={{flex:1,paddingTop:insets.top,paddingBottom:insets.bottom}}>
   <InboxContent model={model}/>
  </KeyboardAvoidingView>
 </Modal>
}
const styles=StyleSheet.create({
 page:{flex:1,backgroundColor:'#f4f8f5'},head:{backgroundColor:'#246347',flexDirection:'row',padding:17,alignItems:'center'},
 list:{padding:14,gap:14,paddingBottom:48},group:{gap:6},line:{flexDirection:'row',gap:6,flexWrap:'wrap'},
 card:{padding:15,gap:11,borderRadius:14,borderWidth:1,borderColor:'#d6e1d8',backgroundColor:'white'},
 title:{fontSize:19,fontWeight:'700',color:'#15362d'},body:{fontSize:15,lineHeight:22,color:'#253832'},
 label:{fontSize:13,fontWeight:'600',color:'#205b43'},note:{backgroundColor:'#fff4dc',borderRadius:8,padding:10,color:'#73470c'},
 button:{paddingHorizontal:10,minHeight:44,justifyContent:'center',backgroundColor:'white',borderRadius:9,borderWidth:1,borderColor:'#ccddd2',maxWidth:'100%'},
 input:{padding:10,borderRadius:8,borderWidth:1,borderColor:'#b8cabc',fontSize:16,minHeight:46},
 primary:{backgroundColor:'#246347',borderColor:'#246347'},white:{color:'white'},
})
