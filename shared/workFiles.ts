export const fileLabels={before:'Before photo',after:'After photo',invoice:'Invoice',receipt:'Receipt'}
export type WorkFileKind=keyof typeof fileLabels
export const fileKinds=Object.keys(fileLabels) as WorkFileKind[]
const ext:Record<string,string>={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','application/pdf':'pdf'}
type Result<T>=PromiseLike<{data:T|null;error:unknown}>
type Bucket={
 list(path:string,options:{limit:number;offset:number;sortBy:{column:string;order:string}}):Result<{name:string}[]>
 upload(path:string,body:ArrayBuffer,options:{contentType:string;upsert:boolean;cacheControl:string}):Result<unknown>
 createSignedUrl(path:string,seconds:number):Result<{signedUrl:string}>
 remove(paths:string[]):Result<unknown[]>
}
export type PhotoQueue={
 list:(id:string)=>{name:string}[]
 add:(id:string,name:string,type:string,bytes:ArrayBuffer)=>Promise<void>
 remove:(name:string)=>Promise<boolean>
 offline:()=>boolean
}
export function workFiles(client:unknown,owner:string,id:string,newId:()=>string,bucketName:'property-work'|'business-work'='property-work',queue?:PhotoQueue){
 const bucket=(client as {storage:{from(name:string):Bucket}}).storage.from(bucketName)
 const folder=owner+'/'+id
 const path=(name:string)=>{
  if(!/^(before|after|invoice|receipt)-[a-f0-9-]{36}\.(jpg|png|webp|pdf)$/.test(name))throw Error('Invalid work file')
  return folder+'/'+name
 }
 return {
  async list(){
   const pending=()=>queue?.list(id).map(({name})=>({name,label:(name.startsWith('before-')?'Before':'After')+' photo · Waiting to sync'}))||[]
   if(queue?.offline())return pending()
   const rows:{name:string;label:string}[]=[]
   for(let offset=0;;offset+=100){
    const {data,error}=await bucket.list(folder,{limit:100,offset,sortBy:{column:'created_at',order:'asc'}})
    if(error||!data){if(pending().length)return pending();throw Error('Could not load files.')}
    for(const {name} of data){
     const kind=fileKinds.find(k=>name.startsWith(k+'-'))
     if(kind)rows.push({name,label:fileLabels[kind]+(name.endsWith('.pdf')?' (PDF)':'')})
    }
    if(data.length<100)return [...rows,...pending().filter(p=>!rows.some(r=>r.name===p.name))]
   }
  },
  async add(kind:WorkFileKind,bytes:ArrayBuffer,type:string){
   if(bucketName==='business-work'&&kind!=='before'&&kind!=='after')throw Error('Choose a before or after photo.')
   if(!bytes.byteLength||bytes.byteLength>10485760)throw Error('Choose a file up to 10 MB.')
   if(!Object.hasOwn(ext,type)||(type==='application/pdf'&&kind!=='invoice'&&kind!=='receipt'))throw Error('Use a JPEG, PNG or WebP photo, or a PDF for paperwork.')
   const name=kind+'-'+newId()+'.'+ext[type]
   if(queue)return queue.add(id,name,type,bytes)
   const {error}=await bucket.upload(path(name),bytes,{contentType:type,upsert:false,cacheControl:'0'})
   if(error)throw Error('Upload failed. Check your connection and try again.')
  },
  async open(name:string){
   const {data,error}=await bucket.createSignedUrl(path(name),120)
   if(!data||error)throw Error('Could not open this attachment.')
   return data.signedUrl
  },
  async remove(name:string){
   if(queue&&await queue.remove(name))return
   const {data,error}=await bucket.remove([path(name)])
   if(error||!data?.length)throw Error('Could not confirm removal. Refresh to check.')
  }
 }
}
