// Session memory only. Reuse bytes only after the media endpoint confirms
// the current viewer can still read the same published photo.
export function createJobPhotoCache(maxChars=8*1024*1024,maxEntries=32){
 const photos=new Map(),pending=new Map()
 let size=0,viewer,epoch=0
 function setViewer(next){
  if(viewer===next)return
  viewer=next
  epoch++
  for(const request of pending.values())request.controller.abort()
  pending.clear()
  photos.clear()
  size=0
 }
 function remove(key){
  const entry=photos.get(key)
  if(entry){size-=entry.uri.length;photos.delete(key)}
 }
 function load(owner,url,headers,decode){
  if(owner!==viewer)return Promise.reject(Error('Viewer changed'))
  const current=pending.get(url)
  if(current)return current.promise
  const previous=photos.get(url)
  const generation=epoch
  const controller=new AbortController()
  const timer=setTimeout(()=>controller.abort(),20000)
  const promise=fetch(url,{
   signal:controller.signal,
   headers:previous?{...headers,'If-None-Match':previous.tag}:headers
  }).then(async response=>{
   const tag=response.headers.get('etag')
   if(generation!==epoch)throw Error('Viewer changed')
   if(previous&&response.status===304&&previous.tag===tag){
    if(photos.get(url)===previous){photos.delete(url);photos.set(url,previous)}
    return previous.uri
   }
   remove(url)
   if(!response.ok||response.headers.get('content-type')?.split(';')[0]!=='image/jpeg')throw Error('Photo unavailable')
   const uri=await decode(await response.blob())
   if(generation!==epoch)throw Error('Viewer changed')
   if(tag&&/^"rc-[a-f0-9]{64}"$/.test(tag)&&uri.length<=maxChars){
    photos.set(url,{tag,uri})
    size+=uri.length
    while(size>maxChars||photos.size>maxEntries)remove(photos.keys().next().value)
   }
   return uri
  }).finally(()=>{
   clearTimeout(timer)
   if(generation===epoch)pending.delete(url)
  })
  pending.set(url,{controller,promise})
  return promise
 }
 return {load,setViewer,remove}
}

export const jobPhotoCache=createJobPhotoCache()
