// Route questions to one already-authorised read. The original question is
// never forwarded to the database or another AI service.
export function propertyQuestion(question:unknown){
 if(typeof question!=='string'||!question.trim()||question.length>100)return
 const q=question.toLowerCase().trim().replace(/[?!.]+$/,'')
 if(/\b(delete|add|send|accept|approve|pay now|cancel|edit|update|change|order now|submit|create|book|remove|contact details|phone|email|password|address|account number)\b/.test(q))return
 if(/^(?:summarise|summarize|show|give me)(?: me)? (?:a |my )?(?:property overview|property summary|my property|property)$/.test(q))
  return {op:'summary',query:''}
 const op=/\b(inbox|pending|awaiting review)\b/.test(q)?'inbox':
  /\b(upcoming|due|overdue|reminders?|scheduled|coming up|next service)\b/.test(q)?'reminders':
  /\b(supplies|supplied|orders?|ordered|spend|spent|cost|paid|last|payments?|purchases?|deliveries|delivery|delivered|serviced|service history|repaired|invoices?|receipts?|history|work done)\b/.test(q)?'activities':
  /\b(suppliers?|providers?|contractors?)\b/.test(q)?'providers':
  /\b(assets?|equipment|machines?|machinery)\b/.test(q)?'assets':undefined
 if(!op)return
 const query=q.replace(/['’]s\b/g,'').replace(/\b(?:how much|service history|awaiting review|coming up|work done|next service|what|when|who|show|list|which|where|do|did|does|have|has|had|i|we|me|my|our|please|is|are|was|were|the|an?|of|on|in|to|for|from|with|by|all|any|last|most recent|this|week|month|year|property|inbox|pending|upcoming|due|overdue|reminders?|scheduled|supplies|supplied|orders?|ordered|spend|spent|cost|paid|payments?|purchases?|deliveries|delivery|delivered|serviced|service|repaired|invoices?|receipts?|history|suppliers?|providers?|contractors?|assets?|equipment|machines?|machinery)\b/g,' ').replace(/\s+/g,' ').trim()
 return {op,query}
}
