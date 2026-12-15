// This is also the compatibility path for already-discovered MCP schemas.
// For suppliers "reference" is the customer account, not an order number.
export function supplierDetails(details:Record<string,string>){
 if(!['Provider','Provider update'].includes(details.kind)||!details.reference)return details
 const {reference,...rest}=details
 return {...rest,account:rest.account?.trim()||reference}
}

// Only return allowlisted guidance. Database messages, hints and details can
// contain names, private contact information, request contents and SQL.
export function submissionError(error:{code?:string;message?:string}){
 const {code,message}=error
 if(code==='42501')return 'Check Suggest updates for this connection under Property Inbox → Settings and confirm the property ID.'
 if(code==='P0001'){
  if(message==='Try later')return 'Property Inbox has reached its hourly limit. Retry later with the same keys.'
  if(message==='Invalid field evidence')return 'Shorten evidence to 254 characters or fewer. Use brief document labels and dates.'
  if(message==='Invalid field description')return 'Shorten the description to 800 characters or fewer.'
  if(message==='Check cost and currency')return 'Use a decimal amount and a three-letter uppercase currency.'
  if(message==='Check date')return 'Check the dates. Use YYYY-MM-DD.'
  if(message==='Choose a title and activity')return 'Supply a non-empty title and a supported activity type.'
  if(message?.startsWith('Invalid field'))return 'Check proposal fields. Use text values, a title up to 100 characters, provider up to 80, description up to 800 and other fields up to 254.'
 }
 if(code==='22007'||code==='22008')return 'Check that every date is a real calendar date in YYYY-MM-DD format.'
 return 'Rural Connections could not confirm the submission. Check Property Inbox before retrying with the same keys.'
}
