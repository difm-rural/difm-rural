import test from 'node:test'
import assert from 'node:assert/strict'
import {acceptanceDetails,offerTerms,pricingGuidance,quoteRequests} from '../shared/offers.ts'

test('offer review differentiates rates, estimates, fixed amounts and external arrangements',()=>{
 const terms=type=>acceptanceDetails({pricing_type:type,amount:125})
 assert.match(terms('fixed'),/Fixed price · \$125/)
 assert.match(terms('hourly'),/\$125\/hr\nThe final cost depends on hours worked/)
 assert.match(terms('per_unit'),/\$125\/unit\nThe final cost depends on the quantity/)
 assert.match(terms('quote'),/Estimate · \$125\nAgree the final price together/)
 assert.match(pricingGuidance('per_unit'),/Name the unit/)
 const separate=acceptanceDetails({pricing_type:'separate_quote',quote_sent_via:'email',amount:null})
 assert.match(separate,/Email · See quote/)
 assert.doesNotMatch(separate,/\$0|Fixed price/)
 assert.equal(offerTerms({amount:null}), 'Price to confirm')
})
test('availability is proposed and any material charges remain visible before acceptance',()=>{
 const preview=acceptanceDetails({pricing_type:'hourly',amount:115,materials:'estimate',available_from:'2027-02-03',available_time:'13:15',estimated_duration:'Half a day'})
 assert.match(preview,/actual cost/)
 assert.match(preview,/Available from .*3 Feb 2027, 1:15 pm/)
 assert.match(preview,/Estimated duration: Half a day/)
 assert.match(preview,/provider confirms arrival after acceptance/)
})
test('quick requests only contain editable non-sensitive wording',()=>{
 assert.deepEqual(quoteRequests.map(r=>r.label),['Request photos','Ask for measurements','Ask about access'])
 for(const {draft} of quoteRequests)assert.ok(draft.length>10&&draft.length<1000)
 assert.match(quoteRequests[0].draft,/leave out people, addresses, gate codes/)
})

test('time of day is a suggestion with or without a proposed date',()=>{
 const flexible=acceptanceDetails({pricing_type:'fixed',amount:125,available_period:'Midday'})
 assert.match(flexible,/Time of day: Midday/)
 const dated=acceptanceDetails({pricing_type:'fixed',amount:125,available_from:'2027-02-03',available_period:'Morning'})
 assert.match(dated,/3 Feb 2027, Morning/)
 assert.doesNotMatch(dated,/9:00/)
})
