// Uploaded photos: sizes, upload options and thumbnails. Shared by the mobile
// app and provider-web.
//
// Every photo stored in service-photos or job-photos is uploaded twice, both
// re-encoded as JPEG (which also strips EXIF, e.g. GPS): the full image
// (longest side at most 1600px) and a 400px thumbnail at the same path with
// "_thumb" before the extension — e.g. job-photos/<user>/<job>/<file>.jpg and
// .../<file>_thumb.jpg. Cards and lists show the thumbnail; detail pages and
// galleries show the full image. A missing thumbnail is not replaced by the
// full image (that would download the 1600px photo into every card):
// scripts/backfill-photo-thumbs.mjs makes them for photos stored before.

export const PHOTO_MAX = 1600      // longest side, px
export const PHOTO_QUALITY = 0.8   // JPEG quality
export const THUMB_MAX = 400       // longest side, px
export const THUMB_QUALITY = 0.8   // JPEG quality

// Paths are never reused (each upload gets a new unique name), so browsers and
// the CDN may keep a photo for a year.
export const PHOTO_CACHE_SECONDS = 31536000
export const PHOTO_UPLOAD_OPTIONS = Object.freeze({
  contentType: 'image/jpeg',
  cacheControl: String(PHOTO_CACHE_SECONDS),
  upsert: false,
})

// "<folder>/<unique>.jpg": a new photo's storage path. Uploads are always JPEG.
export function newPhotoPath(folder: string, unique: string): string {
  return folder.replace(/\/+$/, '') + '/' + unique + '.jpg'
}

// ".../abc.jpg" → ".../abc_thumb.jpg". Null when there is no extension or the
// path is already a thumbnail.
export function thumbPath(path: string): string | null {
  const slash = path.lastIndexOf('/')
  const dot = path.lastIndexOf('.')
  if (dot <= slash + 1) return null
  const stem = path.slice(0, dot)
  if (stem.endsWith('_thumb')) return null
  return stem + '_thumb' + path.slice(dot)
}

// The thumbnail URL for an uploaded photo; any query (e.g. ?t=cache-buster) or
// hash is kept. Anything that isn't an http(s) URL with a file extension — a
// local blob: preview, bundled artwork, an unknown address — is returned as is.
export function thumbUrl(url: string | null | undefined): string {
  const value = String(url ?? '')
  if (!/^https?:\/\//i.test(value)) return value
  const cut = value.search(/[?#]/)
  const base = cut < 0 ? value : value.slice(0, cut)
  const rest = cut < 0 ? '' : value.slice(cut)
  const thumb = thumbPath(base)
  return thumb ? thumb + rest : value
}

// "https://x.supabase.co/storage/v1/object/public/job-photos/a/b.jpg?t=1" →
// "a/b.jpg" for that bucket; null for anything else.
export function storagePathFromPublicUrl(url: string | null | undefined, bucket: string): string | null {
  const value = String(url ?? '')
  const marker = '/storage/v1/object/public/' + bucket + '/'
  const at = value.indexOf(marker)
  if (at < 0) return null
  const path = value.slice(at + marker.length).split(/[?#]/)[0]
  try { return decodeURIComponent(path) || null } catch { return path || null }
}

// The storage paths of the thumbnails to delete when photos are removed from a
// listing or job: those in `before` but no longer in `after`.
export function removedThumbPaths(before: unknown, after: unknown, bucket: string): string[] {
  const kept = new Set((Array.isArray(after) ? after : []).filter(p => typeof p === 'string'))
  const paths = (Array.isArray(before) ? before : [])
    .filter((p): p is string => typeof p === 'string' && !kept.has(p))
    .map(url => storagePathFromPublicUrl(url, bucket))
    .map(path => (path ? thumbPath(path) : null))
    .filter((path): path is string => !!path)
  return [...new Set(paths)]
}
