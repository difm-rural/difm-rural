import type {DisplayLocation, MapPoint} from '@shared/displayLocation'

// What a location map draws, as one string. The page re-renders (and builds new
// location objects) on every refresh; the map redraws only when this changes.
export function mapGeometryKey(location: DisplayLocation | null, centre: MapPoint | null, kind: 'job' | 'listing'): string {
  if (!location) return ''
  const point = (p: MapPoint) => p.latitude + ',' + p.longitude
  return [
    location.mode,
    centre ? point(centre) : '',
    location.mode === 'area' ? String(location.radiusM) : '',
    (location.polygon || []).map(point).join(';'),
    kind,
    // The pin's tooltip, so a renamed place isn't left with the old title.
    location.mode === 'exact' ? location.label : '',
  ].join('|')
}
