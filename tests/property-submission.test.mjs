import test from 'node:test'
import assert from 'node:assert/strict'
import {supplierDetails,submissionError} from '../shared/propertySubmission.ts'
import {runGatedTool,ToolInputError} from '../shared/aiConnector.ts'

test('supplier account survives legacy proposals without changing transaction references',()=>{
 const provider={kind:'Provider',reference:'00123'}
 assert.deepEqual(supplierDetails(provider),{kind:'Provider',account:'00123'})
 assert.equal(supplierDetails({...provider,kind:'Provider update',account:'new'}).account,'new')
 const invoice={kind:'Invoice received',reference:'INV-99'}
 assert.deepEqual(supplierDetails(invoice),invoice)
})
test('submission failures are actionable and do not expose database contents',async()=>{
 const db={rpc(){return {data:{allowed:true,call_id:1}}}}
 const run=async error=>runGatedTool(db,'propose_property_updates',async()=>{throw error})
 const invalid=await run(new ToolInputError(submissionError({code:'P0001',message:'Invalid field evidence'})))
 assert.equal(invalid.ok,false)
 assert.match(invalid.message,/254/)
 assert.match(submissionError({code:'42501'}),/Suggest updates/)
 for(const failure of [{code:'23514',message:'private supplier'},{code:'P0001',message:'Invalid field private supplier'}]){
  assert.doesNotMatch(submissionError(failure),/private supplier/)
  assert.match((await run(failure)).message,/Submission/)
 }
})
