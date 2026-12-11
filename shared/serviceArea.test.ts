import test from 'node:test'
import assert from 'node:assert/strict'
import {areaLabel,serviceAreaLocation,serviceCoverText,SERVICE_AREA_MAX_RADIUS_M} from './displayLocation.ts'
import {bookingJobLocation} from './bookingLocation.ts'

test('offering map: town centre + radius circle, only with a map point',()=>{
 const pat={location_name:'Cambridge',discovery_latitude:-37.9,discovery_longitude:175.5,travel_range_km:40}
 const area=serviceAreaLocation(pat,'Pat')!
 assert.equal(area.mode,'area');assert.equal(area.radiusM,40000);assert.equal(area.areaQuery,'Cambridge')
 assert.equal(areaLabel(area),'Pat covers: Cambridge + 40 km')
 assert.equal(serviceAreaLocation({...pat,travel_range_km:null})!.radiusM,4000)
 assert.equal(serviceAreaLocation({...pat,travel_range_km:2000})!.radiusM,SERVICE_AREA_MAX_RADIUS_M)
 // No coordinates: no box (the caller shows the text instead).
 assert.equal(serviceAreaLocation({location_name:'Out the back of Bulls',discovery_latitude:null,discovery_longitude:null}),null)
 assert.equal(serviceCoverText({location_name:'Out the back of Bulls'}),'Covers: Out the back of Bulls')
 assert.equal(serviceCoverText({location_name:''}),null)
})

test('booking job location: approximate for the provider until confirmed, like jobs',()=>{
 const b={location_name:'12 Rita Road, Waitoki 0871, New Zealand',latitude:-36.6412,longitude:174.7123,location_note:'Gate code 1234'}
 for(const status of ['pending','quote_sent','declined','withdrawn']){
  const p=bookingJobLocation({...b,status},'provider','Pat')
  assert.equal(p.exact,false);assert.equal(p.address,'Near Waitoki');assert.equal(p.note,null);assert.equal(p.gps,null)
  assert.deepEqual([p.location!.mode,p.location!.lat,p.location!.lng],['area',-36.64,174.71])
 }
 for(const status of ['confirmed','in_progress','completed','cancellation_requested']){
  const p=bookingJobLocation({...b,status},'provider','Pat')
  assert.equal(p.exact,true);assert.equal(p.address,b.location_name);assert.equal(p.note,'Gate code 1234');assert.equal(p.location!.mode,'exact')
 }
 const r=bookingJobLocation({...b,status:'pending'},'requester','Pat')
 assert.equal(r.exact,true);assert.match(r.caption,/Pat sees only the area until the booking is confirmed/)
 // No pin: the town only; no address at all: nothing to draw.
 assert.equal(bookingJobLocation({status:'pending',location_name:'Waitoki'},'provider').location!.areaQuery,'Waitoki')
 assert.equal(bookingJobLocation({status:'pending'},'provider').location,null)
})
