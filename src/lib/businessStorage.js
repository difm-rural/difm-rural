import AsyncStorage from '@react-native-async-storage/async-storage'
import * as SecureStore from 'expo-secure-store'
import * as FS from 'expo-file-system/legacy'
import {uuid} from 'expo-modules-core'
import {xchacha20poly1305} from '@noble/ciphers/chacha'
import {toByteArray,fromByteArray} from 'base64-js'

// Use the platform UUID generator. Drop the version and variant nibbles.
function randomBytes(count){
 let hex=''
 while(hex.length<count*2){
  const id=uuid.v4().replaceAll('-','')
  hex+=id.slice(0,12)+id.slice(13,16)+id.slice(17)
 }
 return Uint8Array.from(hex.slice(0,count*2).match(/../g),x=>parseInt(x,16))
}
const keys=new Map()
async function getKey(owner){
 const name='business.v1.'+owner
 const saved=await SecureStore.getItemAsync(name)
 if(saved)return toByteArray(saved)
 const key=randomBytes(32)
 await SecureStore.setItemAsync(name,fromByteArray(key),{keychainAccessible:SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY})
 return key
}
let writes=Promise.resolve()
export function phoneDiary(owner,active){
 const path=name=>'business.v1.'+owner+'.'+name
 const key=()=>{
  if(!keys.has(owner))keys.set(owner,getKey(owner).catch(error=>{keys.delete(owner);throw error}))
  return keys.get(owner)
 }
 const file=id=>FS.documentDirectory+'business-'+id
 const encoding={encoding:FS.EncodingType.Base64}
 const aad=name=>new TextEncoder().encode(path(name))
 let version=null
 // Publish the pointer only after a complete encrypted file exists. Keep
 // large photos out of Android's size-limited AsyncStorage rows.
 return {
  active,online:()=>true,
  async read(name){
   await writes
   const id=await AsyncStorage.getItem(path(name))
   if(!id)return null
   const raw=toByteArray(await FS.readAsStringAsync(file(id),encoding))
   const data=xchacha20poly1305(await key(),raw.subarray(0,24),aad(name)).decrypt(raw.subarray(24))
   if(name==='diary')version=id
   return data
  },
  write(name,bytes){
   const next=writes.then(async()=>{
    const old=await AsyncStorage.getItem(path(name))
    if(name==='diary'&&version!==old)throw Error('Diary changed on device')
    const nonce=randomBytes(24),id=uuid.v4()
    const encrypted=xchacha20poly1305(await key(),nonce,aad(name)).encrypt(bytes)
    const data=new Uint8Array(nonce.length+encrypted.length)
    data.set(nonce);data.set(encrypted,nonce.length)
    await FS.writeAsStringAsync(file(id),fromByteArray(data),encoding)
    await AsyncStorage.setItem(path(name),id)
    if(name==='diary')version=id
    if(old)await FS.deleteAsync(file(old),{idempotent:true}).catch(()=>{})
   })
   writes=next.catch(()=>{})
   return next
  },
  async remove(name){
   const id=await AsyncStorage.getItem(path(name))
   await AsyncStorage.removeItem(path(name))
   if(id)await FS.deleteAsync(file(id),{idempotent:true})
  }
 }
}
