import type {LocalStore} from '@shared/businessOffline'

type Envelope={iv:Uint8Array<ArrayBuffer>;bytes:ArrayBuffer;version:string}

// The key is non-exportable. IndexedDB stores only authenticated ciphertext,
// scoped to the signed-in account. Never cache a signed-in document or token.
export function browserDiary(owner:string,active:()=>boolean):LocalStore{
 let connection:Promise<IDBDatabase>|undefined,key:Promise<CryptoKey>|undefined
 let version:string|undefined
 function open(){
  return connection??=new Promise((resolve,reject)=>{
   const req=indexedDB.open('rc-business-v1',1)
   req.onupgradeneeded=()=>req.result.createObjectStore('private')
   req.onsuccess=()=>resolve(req.result)
   req.onerror=()=>reject(req.error)
  })
 }
 async function transaction<T>(work:(store:IDBObjectStore,done:(value:T)=>void)=>void){
  const db=await open()
  return new Promise<T>((resolve,reject)=>{
   const tx=db.transaction('private','readwrite')
   let value:T
   tx.oncomplete=()=>resolve(value)
   tx.onabort=()=>reject(tx.error||Error('Diary changed in another tab'))
   work(tx.objectStore('private'),v=>{value=v})
  })
 }
 async function makeKey(){
  const fresh=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt'])
  return transaction<CryptoKey>((store,done)=>{
   const name=owner+'/key',read=store.get(name)
   read.onsuccess=()=>{
    if(!read.result)store.add(fresh,name)
    done(read.result||fresh)
   }
  })
 }
 const path=(name:string)=>owner+'/'+name
 const aad=(name:string)=>new TextEncoder().encode(path(name))
 return {
  active,online:()=>navigator.onLine!==false,
  async read(name){
   const entry=await transaction<Envelope|undefined>((store,done)=>{
    const read=store.get(path(name))
    read.onsuccess=()=>done(read.result)
   })
   if(!entry)return null
   const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:entry.iv,additionalData:aad(name)},await(key??=makeKey()),entry.bytes)
   if(name==='diary')version=entry.version
   return new Uint8Array(bytes)
  },
  async write(name,value){
   const iv=crypto.getRandomValues(new Uint8Array(12))
   const bytes=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(name)},await(key??=makeKey()),value.slice())
   const next=crypto.randomUUID()
   await transaction<void>((store,done)=>{
    const read=store.get(path(name))
    read.onsuccess=()=>{
     if(name==='diary'&&version!==read.result?.version){store.transaction.abort();return}
     store.put({bytes,iv,version:next},path(name))
     done()
    }
   })
   if(name==='diary')version=next
  },
  async remove(name){await transaction<void>((store,done)=>{store.delete(path(name));done()})}
 }
}
