import {extractDocument} from './propertyDocument.ts'
// Parse evidence only. Never render markup, follow links or execute message text.
export function extractMail(mail:{subject:string;text?:string;html?:string}){
 const plain=mail.text||mail.html?.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' ')
  .replace(/<[^>]*>/g,' ').replace(/&nbsp;/gi,' ')||''
 const safe=(s:string)=>s.split(/\r?\n/).filter(line=>!/(?:ignore .*instructions?|system prompt|\bassistant\b|approve all|click here)/i.test(line)).join(' ')
 const title=safe(mail.subject).replace(/^(?:(?:fwd?|re):\s*)+/i,'').trim().slice(0,100)||'Forwarded email'
 const body=(title+' '+safe(plain.slice(0,40000))).replace(/\s+/g,' ')
 // Labelled receipts and invoices use the same conservative NZ date and
 // amount rules as pasted documents. Never use a due date as the event date.
 if(mail.text&&/\b(invoice|receipt)\b/i.test(body)){
  try{
   const doc=extractDocument(title+'\n'+plain)
   if(doc.kind==='Invoice received'||doc.kind==='Purchase'){
    return {...doc,title:doc.title||title,evidence:'Forwarded document · '+title,confidence:'Unclear until reviewed. Check the original document.'}
   }
  }catch{ /* No labelled document fields. Try ordinary email rules below. */ }
 }
 const rules:[RegExp,string][]=[
  [/\b(payment (received|confirmed)|paid in full)\b/i,'Payment confirmed'],
  [/\binvoice\s*(?:#|no\b|number|attached|[0-9])/i,'Invoice received'],
  [/\b(delivery completed|has been delivered|delivered on)\b/i,'Delivery completed'],
  [/\b(delivery scheduled|scheduled for delivery)\b/i,'Delivery scheduled'],
  [/\border (confirmation|confirmed)|confirmed your order/i,'Order confirmed'],
  [/\b(please (?:send|supply|deliver)|order placed|ordered|order request)\b/i,'Order placed'],
  [/\b(quote requested|please quote)\b/i,'Quote requested'],
  [/\b(service booked|booking confirmed)\b/i,'Service booked']
 ]
 const match=rules.find(([r])=>r.test(title))||rules.find(([r])=>r.test(body))
 const uncertain=/\b(?:not|never|cancelled|unpaid|pending|if|hasn't|wasn't|isn't|awaiting|will be|expected|estimate)\b|\?/i.test(body)
 const money=body.match(/\b(?:total|amount due|amount paid)\s*:?\s*(NZD|NZ\$|AUD|USD|\$)\s*\$?([0-9,]+(?:\.\d{1,2})?)(?![\d.])/i)
 const ref=body.match(/\b(?:order|reference|ref)\s*(?:number|no\.?)?\s*[#:]\s*([\w-]{2,60})/i)?.[1]
 // A forwarded display name is a suggestion, never sender authentication.
 const provider=body.match(/(?:supplier|provider):\s*([\w &.'-]{2,60}?)(?=\s+(?:order|ref|total|invoice|date)\b|$)/i)?.[1]
  ||title.match(/^([\w &.'-]{2,60}?)\s+[-–—]\s+/)?.[1]
  ||body.match(/\bFrom:\s*([\w &.'-]{2,60}?)\s*(?:<|&lt;)/i)?.[1]
  ||(/\brockgas\b/i.test(body)?'Rockgas':undefined)
 const day=body.match(/\b\d{4}-\d\d-\d\d\b/)?.[0]
 return {title,kind:!uncertain&&match?match[1]:'General activity',provider,reference:ref,
  day:day&&Number.isFinite(Date.parse(day))&&new Date(day).toISOString().startsWith(day)?day:undefined,
  asset:/\bLPG\b/i.test(body)?'LPG Gas Supply':undefined,quantity:body.match(/(?:\d+\s*[×x]\s*)?\d+\s*kg\b/i)?.[0],
  amount:money?.[2].replaceAll(',',''),currency:money?.[1].toUpperCase().replace(/^(NZ)?\$$/,'NZD'),
  confidence:uncertain||!match?'Unclear. Check the original email.':'Suggested from email. Check dates and amounts.',
  evidence:match?.[0].exec(body)?.[0]}
}

export async function verifyMail(raw:string,stamp:string,signature:string,secret:string,domain:string,now=Date.now()){
 if(!secret||secret.length<32||!domain||raw.length>160000||!/^\d{10}$/.test(stamp)||Math.abs(now/1000-Number(stamp))>300||!/^[a-f0-9]{64}$/.test(signature))throw Error('Invalid request')
 const enc=new TextEncoder()
 const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify'])
 const bytes=Uint8Array.from(signature.match(/../g)!,v=>parseInt(v,16))
 if(!await crypto.subtle.verify('HMAC',key,bytes,enc.encode(stamp+'.'+raw)))throw Error('Bad signature')
 const mail=JSON.parse(raw)
 const [local,host,extra]=String(mail.to).toLowerCase().split('@')
 if(extra!==undefined||host!==domain||!/^property-[a-f0-9-]{36}$/.test(local)||!mail.messageId||!mail.from||mail.authenticated!==true)throw Error('Invalid message')
 const digest=await crypto.subtle.digest('SHA-256',enc.encode(mail.messageId))
 return {address:local.slice(9),sender:mail.from,message_key:Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join(''),fields:extractMail(mail)}
}
