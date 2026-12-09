// Run with: npm test   (whole suite), or on its own:
//   node --import ./tests/support/ts-resolve.mjs shared/displayLocation.test.ts
import assert from 'node:assert/strict'
import { AREA_RADIUS_M, areaCentre, areaLabel, jobDisplayLocation, listingDisplayLocation, type AreaLocation } from './displayLocation.ts'

const ownerJob = { location_exact: true, latitude: -37.787654, longitude: 175.279876, location_name: '12 Gordonton Road, Gordonton, New Zealand', location_area: 'Gordonton', hide_exact_location: false }

// Owner / awarded provider: jobs_public returns the exact row → a pin + address.
{
  const shown = jobDisplayLocation(ownerJob)
  assert.equal(shown?.mode, 'exact')
  assert.equal(shown?.lat, -37.787654)
  assert.equal(shown?.label, '12 Gordonton Road, Gordonton, New Zealand')
}

// Owner's own row from base jobs (no location_exact flag): still exact.
assert.equal(jobDisplayLocation({ ...ownerJob, location_exact: undefined })?.mode, 'exact')

// Another member: jobs_public sends the area name and ~1 km coordinates only.
{
  const shown = jobDisplayLocation({ location_exact: false, latitude: -37.79, longitude: 175.28, location_name: 'Gordonton', location_area: 'Gordonton', hide_exact_location: false, area_polygon: null }) as AreaLocation
  assert.equal(shown.mode, 'area')
  assert.equal(shown.label, 'Gordonton')
  assert.equal(shown.areaQuery, 'Gordonton')
  assert.equal(shown.radiusM, AREA_RADIUS_M)
  assert.equal(areaLabel(shown), 'Approximate area: Gordonton')
  // Centre on the locality centroid when it resolves, the coarse point otherwise.
  assert.deepEqual(areaCentre(shown, { latitude: -37.7, longitude: 175.3 }), { latitude: -37.7, longitude: 175.3 })
  assert.deepEqual(areaCentre(shown, null), { latitude: -37.79, longitude: 175.28 })
}

// An area label never shows a street, even if an address string slipped through.
{
  const shown = jobDisplayLocation({ location_exact: false, latitude: null, longitude: null, location_name: '12 Gordonton Road, Gordonton, New Zealand', location_area: null })
  assert.equal(shown?.mode, 'area')
  assert.equal(shown?.label, 'Gordonton')
}

// Hidden-location job (house sitting): no coordinates at all, suburb only.
{
  const shown = jobDisplayLocation({ location_exact: false, latitude: null, longitude: null, location_name: null, location_area: 'Near Cambridge', hide_exact_location: true }) as AreaLocation
  assert.equal(shown.mode, 'area')
  assert.equal(shown.label, 'Cambridge')
  assert.equal(shown.lat, null)
  assert.equal(areaCentre(shown, null), null) // centroid lookup failed → nothing to draw
  assert.deepEqual(areaCentre(shown, { latitude: -37.89, longitude: 175.47 }), { latitude: -37.89, longitude: 175.47 })
}

// Area with a polygon: draw the polygon, no circle centre needed.
{
  const polygon = [{ latitude: -37.1, longitude: 175.1 }, { latitude: -37.1, longitude: 175.2 }, { latitude: -37.2, longitude: 175.2 }]
  const shown = jobDisplayLocation({ location_exact: false, latitude: null, longitude: null, location_area: 'Tamahere', area_polygon: polygon }) as AreaLocation
  assert.equal(shown.mode, 'area')
  assert.deepEqual(shown.polygon, polygon)
  assert.equal(areaCentre(shown, null), null)
}

// Base-jobs row (no location_exact flag) pinned only at a town centre: no
// pretend pin, area instead.
{
  const shown = jobDisplayLocation({ latitude: -37.88, longitude: 175.47, location_name: 'Cambridge', location_area: 'Cambridge' })
  assert.equal(shown?.mode, 'area')
}

// jobs_public says this viewer may see the exact location (owner / accepted
// provider): a rural pin whose address is only a locality is still the pin.
{
  const shown = jobDisplayLocation({ location_exact: true, latitude: -36.612345, longitude: 174.534567, location_name: 'Kaukapakapa, New Zealand', location_area: 'Kaukapakapa' })
  assert.equal(shown?.mode, 'exact')
}

// Suburb-centre lookup failed or returned junk: fall back to the rounded
// point, never 0,0; nothing at all when there is no rounded point either.
{
  const withPoint = jobDisplayLocation({ location_exact: false, latitude: -37.79, longitude: 175.28, location_area: 'Gordonton' }) as AreaLocation
  for (const failed of [null, undefined, {}, { latitude: 0, longitude: 0 }, { latitude: NaN, longitude: 175 }, { latitude: '', longitude: '' }, { latitude: 200, longitude: 10 }, 'Gordonton']) {
    assert.deepEqual(areaCentre(withPoint, failed), { latitude: -37.79, longitude: 175.28 }, JSON.stringify(failed))
  }
  const hidden = jobDisplayLocation({ location_exact: false, latitude: null, longitude: null, location_area: 'Cambridge', hide_exact_location: true }) as AreaLocation
  for (const failed of [null, { latitude: 0, longitude: 0 }, { latitude: 'x', longitude: 'y' }]) assert.equal(areaCentre(hidden, failed), null)
  // A 0,0 row from the server is treated as no location, not a point.
  assert.equal(jobDisplayLocation({ location_exact: false, latitude: 0, longitude: 0, location_area: null }), null)
  assert.equal(listingDisplayLocation({ location_name: null, discovery_latitude: 0, discovery_longitude: 0 }, null), null)
  assert.equal(listingDisplayLocation({ location_name: 'Te Awamutu', discovery_latitude: 0, discovery_longitude: 0 }, { latitude: 0, longitude: 0 })?.mode, 'area')
}

// No location → nothing.
assert.equal(jobDisplayLocation({ location_exact: false, latitude: null, longitude: null, location_name: null, location_area: null }), null)
assert.equal(jobDisplayLocation({ location_exact: true, latitude: '', longitude: '', location_name: '', location_area: '' }), null)
assert.equal(jobDisplayLocation(null), null)

// Listings: the private row (owner / booked requester) → exact.
{
  const listing = { location_name: 'Te Awamutu', discovery_latitude: -38.0, discovery_longitude: 175.3 }
  const exact = listingDisplayLocation(listing, { location_name: '40 Ngaroto Road, Te Awamutu', latitude: '-38.0123', longitude: '175.3321' })
  assert.equal(exact?.mode, 'exact')
  assert.equal(exact?.lat, -38.0123)
  assert.equal(exact?.label, '40 Ngaroto Road, Te Awamutu')

  const area = listingDisplayLocation(listing, null) as AreaLocation
  assert.equal(area.mode, 'area')
  assert.equal(area.label, 'Te Awamutu')
  assert.deepEqual(areaCentre(area, null), { latitude: -38.0, longitude: 175.3 })
}
assert.equal(listingDisplayLocation({ location_name: null, discovery_latitude: null, discovery_longitude: null }, null), null)

console.log('displayLocation: ok')
