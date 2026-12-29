// A device-local, unpublished offering. No photos, exact pins, imported source
// documents, availability dates or account credentials are retained.
export const offeringDraftKey=(owner:string)=>'rc.offering.v1.'+owner
export const draftReminder='Recheck photos, location and availability before publishing. Photos, map pins and dates are not saved.'
const week=7*86400000
type Draft={id:string;kind:string;step:number;title:string;locationName:string}

export function packOffering(owner:string, fields:Draft, now=Date.now()){
  if(!owner)throw Error('Sign in to keep a draft')
  return JSON.stringify({owner,fields,at:now})
}

export function readOffering<T extends Draft>(raw:string|null,owner:string,shape:T,now=Date.now()):T|null{
  if(!owner||!raw)return null
  try{
    const {owner:saved,fields,at}=JSON.parse(raw)
    if(saved!==owner||!Number.isFinite(at)||at>now||now-at>=week)return null
    if(typeof fields.id!=='string'||!/^[a-f0-9-]{36}$/i.test(fields.id)||!Number.isInteger(fields.step)||fields.step<0||fields.step>5)return null
    for(const [key,value] of Object.entries(shape)){
      const item=fields[key]
      if(Array.isArray(value)){
        if(!Array.isArray(item)||!item.every(v=>key==='paymentMethods'?typeof v==='string':
          v&&typeof v.label==='string'&&Object.values(v).every(x=>typeof x==='string'||typeof x==='boolean')))return null
      }else if(typeof item!==typeof value)return null
    }
    return fields
  }catch{return null}
}
