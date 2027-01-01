import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {SERVICE_PRICING_UNITS,applyPricingUnit,isPerMetre,pricingUnitId,quantityPrompt,servicePricingUnits,withMaterials,MATERIALS_OPTIONS} from '../shared/listingPricing.ts'
import {availableUntilError,listingAvailability,listingSeason,serviceAreaNeedsFix,workingHoursError} from '../shared/listingAvailability.ts'
import {listingEstimate,reviewBookingQuantity} from '../shared/listingEstimate.ts'
const read=path=>readFile(new URL('../'+path,import.meta.url),'utf8')

test('pricing units: the five choices, per metre stored as per_unit + metre',()=>{
 assert.deepEqual(SERVICE_PRICING_UNITS.map(u=>u.label),['Per hour','Per metre','Per day','Fixed price','Quote on request'])
 assert.deepEqual(applyPricingUnit('per_metre'),{pricingType:'per_unit',unitLabel:'metre'})
 assert.deepEqual(applyPricingUnit('hourly','metre'),{pricingType:'hourly',unitLabel:''})
 assert.equal(pricingUnitId('per_unit','metre'),'per_metre')
 assert.equal(pricingUnitId('per_unit','m'),'per_metre')
 assert.equal(pricingUnitId('per_unit','trough'),'per_unit')
 assert.equal(isPerMetre('fixed','metre'),false)
 // "Other unit" only for an offering that already has one.
 assert.equal(servicePricingUnits('per_unit').at(-1).label,'Other unit')
 assert.equal(servicePricingUnits('hourly').length,5)
})

test('plus materials: the existing "estimate" option, shown on the price',()=>{
 assert.equal(MATERIALS_OPTIONS.find(o=>o.id==='estimate').label,'Plus materials')
 assert.equal(withMaterials('$12/metre','estimate'),'$12/metre + materials')
 assert.equal(withMaterials('$12/metre','included'),'$12/metre')
 assert.equal(withMaterials('—','estimate'),'—')
})

test('booking estimate: per metre asks for approx. metres; quote shows none',()=>{
 const fence={kind:'service',pricing_type:'per_unit',unit_label:'metre',rate:12,minimum_units:1}
 assert.equal(quantityPrompt(fence.pricing_type,fence.unit_label),'Approx. metres')
 assert.equal(quantityPrompt('hourly','hour'),null)
 assert.equal(listingEstimate(fence,null,120).baseAmount,1440)
 assert.equal(reviewBookingQuantity(fence,null,'85.5').amount,1026)
 assert.equal(listingEstimate({pricing_type:'quote_required',rate:0},null,10).baseAmount,null)
 assert.equal(listingEstimate({pricing_type:'hourly',rate:95},null,4).baseAmount,380)
 assert.equal(listingEstimate({pricing_type:'fixed',rate:400},null,9).baseAmount,400)
})

test('usual working hours and season end',()=>{
 assert.equal(workingHoursError(''),'')
 assert.equal(workingHoursError('Mon–Fri 7am–5pm'),'')
 assert.match(workingHoursError('x'.repeat(81)),/80 characters/)
 assert.match(workingHoursError('<b>7am</b>'),/markup/)
 assert.equal(availableUntilError('','2026-12-01','2026-12-11'),'')
 assert.equal(availableUntilError('2027-03-31','2026-12-01','2026-12-11'),'')
 assert.match(availableUntilError('2026-11-30',null,'2026-12-11'),/past/)
 assert.match(availableUntilError('2027-01-01','2027-02-01','2026-12-11'),/on or after it starts/)
 assert.deepEqual(listingSeason({available_until:'2027-03-31'},'2026-12-11'),{label:'Available until 31 Mar 2027',ended:false})
 assert.equal(listingSeason({available_until:'2026-03-31'},'2026-12-11').label,'Season ended 31 Mar 2026')
 const shown=listingAvailability({working_hours:' Mon–Fri 7am–5pm ',available_until:'2099-03-31'})
 assert.equal(shown.hours,'Usual hours: Mon–Fri 7am–5pm')
 assert.match(shown.season,/^Available until /)
})

test('service area without a map point is flagged in My offerings',()=>{
 assert.equal(serviceAreaNeedsFix({location_name:'Out the back of Bulls',service_latitude:null}),true)
 assert.equal(serviceAreaNeedsFix({location_name:'Cambridge',service_latitude:-37.9}),false)
 assert.equal(serviceAreaNeedsFix({location_name:'',service_latitude:null}),false)
})

test('forms: pricing unit up front; optional hours and service towns; town picker reused',async()=>{
 const web=await read('provider-web/src/app/listings/listing-form.tsx')
 assert.match(web,/<TownSuggestions query=\{locationName\} onPick=\{setLocationName\}\/>/)
 assert.match(web,/Base town/)
 assert.match(web,/Other towns served/)
 assert.match(web,/Radius \(km\)/)
 const more=web.slice(web.indexOf('<details className="lform-pricing lform-more"'))
 assert.ok(more.indexOf('lf-hours')>0&&more.indexOf('lf-until')>0&&more.indexOf('lf-hours')<more.indexOf('</details>'))
 assert.match(web,/working_hours: workingHours\.trim\(\) \|\| null,\s*available_until: availableUntil \|\| null/)
 const app=await read('src/screens/CreateServiceScreen.js')
 assert.match(app,/kind === 'service' \? 'Pricing unit' : 'Pricing type'/)
 assert.match(app,/\{moreDetailsOpen && <>[\s\S]*Usual working hours[\s\S]*Available until \(season end\)/)
 assert.match(app,/useState\(!!\(editingService\?\.working_hours \|\| editingService\?\.available_until\)\)/)
 assert.match(app,/working_hours: workingHours\.trim\(\) \|\| null,\s*available_until: seasonEndDay\(\),/)
})
