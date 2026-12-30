export function bankDetails(name:string,number:string){
 const digits=number.replace(/[\s-]/g,'')
 const match=/^(\d{2})(\d{4})(\d{7})(\d{2,3})$/.exec(digits)
 if(!name.trim()||name.length>120||/[\r\n]/.test(name)||!match)return null
 return {account_name:name.trim(),account_number:match.slice(1).join('-')}
}

export type PriceState={
 total:number|null
 paid:boolean
 note?:string|null
 materials?:boolean|null
 pending:{id:string;mine:boolean;amount:number;note:string|null;materials:boolean|null}|null
 receipt:{amount:number;day:string}|null
}
export function receiptAmount(input:string,day:string,today:string,total?:number|string|null){
 const amount=Number(input)
 if(!/^\d{1,8}(\.\d{1,2})?$/.test(input)||amount<=0||total!=null&&amount!==Number(total))return null
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||day>today)return null
 const date=new Date(day+'T00:00:00Z')
 return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===day?amount:null
}
export const receiptHint='Record the full payment received. If the amount changed, agree a revised total first.'
export const bankHint='Private to you. Check the details before sharing them with a customer. Removing them here won’t change messages already sent.'
