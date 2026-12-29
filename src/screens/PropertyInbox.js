import React,{useEffect,useState,useSyncExternalStore} from 'react'
import {Alert,KeyboardAvoidingView,Linking,Modal,Platform,Pressable,ScrollView,Share,StyleSheet,Text,TextInput,View} from 'react-native'

function Input({field:f}){
 const [opened,open]=useState(false)
 return <View style={styles.group}><Text style={styles.label}>{f.label}{f.date?' (YYYY-MM-DD)':''}</Text>
  {f.choices?<><Pressable accessibilityRole="button" accessibilityState={{expanded:opened}} accessibilityLabel={f.label+' · '+(f.value||'None')} style={styles.button} onPress={()=>open(!opened)}><Text>{f.value||'None'} ▾</Text></Pressable>
   {opened&&f.choices.map(v=><Pressable accessibilityRole="button" accessibilityState={{selected:v===f.value}} key={v} style={styles.button} onPress={()=>{f.set(v);open(false)}}><Text>{v||'None'}</Text></Pressable>)}</>:
   <TextInput multiline={!!f.multiline} maxLength={f.multiline?40000:undefined} accessibilityLabel={f.label} style={[styles.input,f.multiline&&{height:145,textAlignVertical:'top'}]} value={f.value} onChangeText={f.set}/>}</View>
}
function DocumentPhoto({model,busy}){
 const [read,setRead]=useState(null)
 async function choose(){
  setRead(null)
  try{
   const fn=await model.choosePhoto()
   if(fn)setRead(()=>fn)
  }catch{Alert.alert('Unable to open photos','Choose a photo from your library or paste the text instead.')}
 }
 return <View style={styles.group}>
  <Pressable accessibilityRole="button" disabled={busy} style={styles.button} onPress={choose}>
   <Text style={styles.label}>{read?'Choose a different photo':'Choose photo'}</Text>
  </Pressable>
  {!!read&&<Pressable accessibilityRole="button" disabled={busy} style={[styles.button,styles.primary]} onPress={()=>model.scanPhoto(read)}>
   <Text style={styles.white}>Analyse photo with OpenAI</Text>
  </Pressable>}
 </View>
}
export function InboxContent({model}){
 const s=useSyncExternalStore(model.subscribe,model.snapshot,model.snapshot)
 const {cards,nav,title,heading,count}=model.view()
 useEffect(()=>{void model.load()},[model])
 const actions=(buttons,context)=><View style={styles.line}>{buttons.map((b,i)=>
  <Pressable key={i} disabled={s.busy} accessibilityRole="button" accessibilityLabel={context?b.label+' · '+context:b.label} accessibilityState={{selected:b.selected,disabled:s.busy}} style={[styles.button,(b.primary||b.selected)&&styles.primary]} onPress={b.press}>
   <Text style={[styles.label,(b.primary||b.selected)&&styles.white]}>{b.selected?'✓ ':''}{b.label}</Text>
  </Pressable>)}</View>
 return <View style={styles.page}>
  <View style={styles.head}><View style={{flex:1}}><Text style={styles.white}>{title}</Text><Text style={[styles.title,styles.white]}>{heading}{count!=null?' ('+count+')':''}</Text></View>
   <Pressable accessibilityRole="button" style={styles.button} disabled={s.busy} onPress={model.close}><Text style={styles.label}>Close</Text></Pressable></View>
  {!!s.error&&<Text accessibilityRole="alert" style={{padding:12,color:'#943014'}}>{s.error}</Text>}
  <ScrollView key={s.page} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.list}>
   {!!nav.length&&actions(nav)}
   {!!(s.busy||s.notice)&&<Text accessibilityLiveRegion="polite" accessibilityRole="alert">{s.busy?'Updating…':s.notice}</Text>}
   {cards.map((c,i)=>c.openSupplier?<Pressable key={i} disabled={s.busy} onPress={c.openSupplier} accessibilityRole="button" style={[styles.card,styles.supplier]}>
    <View style={{flex:1,gap:4}}><Text style={styles.name}>{c.title}</Text>
     {!!c.tag&&<Text style={styles.label}>{c.tag}</Text>}{!!c.text&&<Text style={styles.body}>{c.text}</Text>}
    </View><Text style={styles.title}>›</Text>
   </Pressable>:<View key={i} style={styles.card}>
    {!!c.tag&&<Text style={styles.label}>{c.tag}</Text>}
    {!!c.title&&<Text accessibilityLiveRegion={c.focused?'polite':undefined} accessibilityRole="header" style={styles.title}>{c.title}</Text>}
    {!!c.text&&<Text selectable style={styles.body}>{c.text}</Text>}
    {!!c.note&&<Text style={styles.note}>{c.note}</Text>}
    {!!c.address&&<><Text selectable>{c.address}</Text>{actions([{label:'Share address',press:()=>Share.share({message:c.address})}])}</>}
    {!!c.photo&&!!model.choosePhoto&&<DocumentPhoto model={model} busy={s.busy}/>}
    {c.fields?.map(f=><Input key={f.label} field={f}/>)}
    {!!c.links?.length&&actions(c.links.map(link=>({label:link.label,press:()=>Linking.openURL(link.href).catch(()=>Alert.alert('Unable to open','Check your phone or email app.'))})))}
    {!!c.actions?.length&&actions(c.actions,c.title)}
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
 supplier:{flexDirection:'row',alignItems:'center'},name:{fontSize:16,fontWeight:'700',color:'#15362d'},
 page:{flex:1,backgroundColor:'#f4f8f5'},head:{backgroundColor:'#246347',flexDirection:'row',padding:17,alignItems:'center'},
 list:{padding:14,gap:14,paddingBottom:48},group:{gap:6},line:{flexDirection:'row',gap:6,flexWrap:'wrap'},
 card:{padding:15,gap:11,borderRadius:14,borderWidth:1,borderColor:'#d6e1d8',backgroundColor:'white'},
 title:{fontSize:19,fontWeight:'700',color:'#15362d'},body:{fontSize:15,lineHeight:22,color:'#253832'},
 label:{fontSize:13,fontWeight:'600',color:'#205b43'},note:{backgroundColor:'#fff4dc',borderRadius:8,padding:10,color:'#73470c'},
 button:{paddingHorizontal:10,minHeight:44,justifyContent:'center',backgroundColor:'white',borderRadius:9,borderWidth:1,borderColor:'#ccddd2',maxWidth:'100%'},
 input:{padding:10,borderRadius:8,borderWidth:1,borderColor:'#b8cabc',fontSize:16,minHeight:46},
 primary:{backgroundColor:'#246347',borderColor:'#246347'},white:{color:'white'},
})
