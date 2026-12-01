import {addPublicJobAreas,createPublicAreaCache,lookupPublicArea} from '../../shared/publicJobArea'
import {MAPS_PROXY_URL} from './constants'
const resolve = createPublicAreaCache(area => lookupPublicArea(MAPS_PROXY_URL, area))
// "today", "1d ago", "12d ago", "2mo ago": job cards and your own job rows.
export function postedAgo(createdAt) {
  if (!createdAt) return 'recently'
  const created = new Date(createdAt)
  if (Number.isNaN(created.getTime())) return 'recently'
  const diffDays = Math.floor((Date.now() - created.getTime()) / (1000 * 60 * 60 * 24))
  if (diffDays <= 0) return 'today'
  if (diffDays === 1) return '1d ago'
  if (diffDays < 30) return `${diffDays}d ago`
  const diffMonths = Math.floor(diffDays / 30)
  return diffMonths === 1 ? '1mo ago' : `${diffMonths}mo ago`
}

export function resolvePublicJobLocations(jobs) { return addPublicJobAreas(jobs, resolve) }
