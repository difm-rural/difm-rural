// Only labelled fields leave a pasted document. No markup or URLs are rendered.
export const documentKeys=['kind','provider','reference','day','amount','currency','asset','quantity','followUp','title'] as const
type Fields=Record<string,string>
const months=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec']
function calendarDate(value:string){
 const parts=/^(\d{1,2})[ ./-](\d{1,2}|[a-z]{3,9})[ ./-](\d{4})$/i.exec(value)
 if(parts){
  const month=Number(parts[2])||months.indexOf(parts[2].slice(0,3).toLowerCase())+1
  value=parts[3]+'-'+String(month).padStart(2,'0')+'-'+parts[1].padStart(2,'0')
 }
 return /^\d{4}-\d\d-\d\d$/.test(value)&&value>='1900-01-01'&&value<='9900-12-31'&&
  Number.isFinite(Date.parse(value))&&new Date(value).toISOString().startsWith(value)?value:''
}

export function documentDraft(raw:unknown,source:'photo'|'text'):Fields{
 const input=raw as Record<string,unknown>
 const get=(k:string)=>typeof input?.[k]==='string'?input[k].replace(/\s+/g,' ').trim():''
 const d:Fields={kind:get('kind')==='receipt'?'Purchase':get('kind')==='invoice'?'Invoice received':'General activity'}
 for(const k of ['provider','asset','quantity','reference','title']){
  const value=get(k)
  if(value&&value.length<=(k==='provider'?80:k==='title'?100:120)&&
    !/(?:https?:|@|ignore .*instructions|system prompt|approve all|click here|\b\d{2}-\d{4}-\d{7}-\d{2,3}\b)/i.test(value))d[k]=value
 }
 const day=calendarDate(get('day')),follow=calendarDate(get('followUp'))
 if(day)d.day=day
 if(follow&&(!day||follow>day))d.followUp=follow
 const amount=get('amount'),currency=get('currency').toUpperCase()
 if(/^(?:\d{1,10}|\d{1,3}(?:,\d{3}){1,2})(?:\.\d{1,2})?$/.test(amount)&&['NZD','AUD','USD'].includes(currency)){
  d.amount=amount.replaceAll(',','')
  d.currency=currency
 }
 if(!d.provider&&!d.reference&&!d.amount&&!d.title&&!d.asset&&!d.followUp)throw Error('No usable details')
 d.title=d.title||[d.kind==='Purchase'?'Receipt':d.kind==='Invoice received'?'Invoice':'Document',d.provider,d.reference].filter(Boolean).join(' · ').slice(0,100)
 d.confidence='Unclear until reviewed. Check supplier, date and total against the original.'
 d.evidence=source==='photo'?'Document photo · AI draft':'Pasted document · extracted on device'
 return d
}

export function extractDocument(text:string){
 const lines=text.slice(0,40000).split(/\r?\n/).map(l=>l.trim().replace(/\s+/g,' '))
  .filter(l=>l&&!/ignore .*instructions|system prompt|\bassistant\b|approve all|click here/i.test(l))
 const one=(pattern:RegExp)=>{
  const items=new Set(lines.map(l=>l.match(pattern)?.[1]?.trim()).filter(Boolean))
  return items.size===1?[...items][0]:''
 }
 const totals=lines.map(line=>line.match(/^(?:grand total|total(?: incl(?:uding)?\.? gst)?|amount paid|amount due)\s*:?\s*(NZD|NZ\$|AUD|USD|\$)\s*\$?([\d,]+(?:\.\d{1,2})?)$/i)).filter(Boolean)
 const values=new Set(totals.map(m=>m![1].toUpperCase().replace(/^(NZ)?\$$/,'NZD')+' '+m![2]))
 const [currency,amount]=values.size===1?[...values][0].split(' '):[]
 const body=lines.join('\n')
 return documentDraft({
  kind:/\b(?:quote|estimate|credit note|cancelled|refund)\b/i.test(body)?'other':/\binvoice\b/i.test(body)?'invoice':/\breceipt\b/i.test(body)?'receipt':'other',
  title:one(/^(?:item|service|description)\s*:\s*(.+)$/i),
  provider:one(/^(?:supplier|provider|merchant|vendor|from)\s*:\s*(.+)$/i),
  reference:one(/^(?:(?:tax )?invoice|receipt|reference|ref)\s*(?:(?:no\.?|number)\s*[:#]?|[:#])\s*([a-z0-9_/-]{2,60})$/i),
  day:one(/^(?:(?:invoice|receipt|purchase|service) )?date\s*:?\s+(.+)$/i),
  followUp:one(/^(?:next service(?: due| date)?|service due|follow[- ]?up(?: date)?|next inspection)\s*:?\s+(.+)$/i),
  asset:one(/^(?:asset|equipment|machine)\s*:\s*(.+)$/i),
  quantity:one(/^(?:quantity|qty)\s*:\s*(.+)$/i),amount,currency
 },'text')
}
