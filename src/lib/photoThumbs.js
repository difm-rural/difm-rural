import { manipulateAsync, SaveFormat } from 'expo-image-manipulator'
import { PHOTO_MAX, PHOTO_QUALITY, PHOTO_UPLOAD_OPTIONS, THUMB_MAX, THUMB_QUALITY, thumbPath } from '../../shared/photos'

// Listing, job and chat photos (see shared/photos.ts): every photo is stored
// as a 1600px JPEG plus a 400px "<name>_thumb.jpg" next to it, both re-encoded
// (no EXIF), with a year of cache, never overwriting an existing path.

// Decodes a base64 image string to an ArrayBuffer for Supabase storage upload.
export function base64ToArrayBuffer(base64) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  const clean = String(base64 || '').replace(/=+$/, '')
  const bytes = []; let buffer = 0; let bits = 0
  for (let i = 0; i < clean.length; i++) {
    const value = chars.indexOf(clean[i])
    if (value < 0) continue
    buffer = (buffer << 6) | value; bits += 6
    if (bits >= 8) { bits -= 8; bytes.push((buffer >> bits) & 0xff) }
  }
  return new Uint8Array(bytes).buffer
}

// A JPEG of the photo ({ uri, width?, height? } or a uri) with its longest side
// at most `max` (never enlarged), as an ArrayBuffer. Always re-encoded, which
// drops EXIF. Throws if the photo can't be read.
export async function encodePhoto(photo, max, quality) {
  const uri = typeof photo === 'string' ? photo : photo?.uri
  if (!uri) throw new Error('No photo to upload.')
  let width = Number(photo?.width) || 0
  let height = Number(photo?.height) || 0
  if (!width || !height) {
    // The picker didn't say: read the size first so a small photo isn't enlarged.
    const probe = await manipulateAsync(uri, [])
    width = probe.width; height = probe.height
  }
  const actions = Math.max(width, height) > max
    ? [{ resize: height > width ? { height: max } : { width: max } }]
    : []
  const result = await manipulateAsync(uri, actions, { compress: quality, format: SaveFormat.JPEG, base64: true })
  if (!result?.base64) throw new Error('Could not prepare this photo.')
  return base64ToArrayBuffer(result.base64)
}

// Store a photo at `path` (a new, unique ".jpg" path) in `bucket`, with its
// thumbnail. Both or neither: if either upload fails the other is removed.
// Resolves { publicUrl } or { error }.
export async function uploadPhoto(supabase, bucket, path, photo) {
  const thumb = thumbPath(path)
  if (!thumb || !/\.jpg$/i.test(path)) return { error: new Error('Photo paths end in .jpg.') }
  try {
    const [full, small] = [await encodePhoto(photo, PHOTO_MAX, PHOTO_QUALITY), await encodePhoto(photo, THUMB_MAX, THUMB_QUALITY)]
    const storage = supabase.storage.from(bucket)
    const thumbResult = await storage.upload(thumb, small, { ...PHOTO_UPLOAD_OPTIONS })
    if (thumbResult.error) return { error: thumbResult.error }
    const fullResult = await storage.upload(path, full, { ...PHOTO_UPLOAD_OPTIONS })
    if (fullResult.error) {
      await removeThumbnails(supabase, bucket, [thumb])
      return { error: fullResult.error }
    }
    return { publicUrl: storage.getPublicUrl(path).data.publicUrl }
  } catch (error) {
    return { error }
  }
}

// Delete thumbnails of photos removed in an edit. Missing objects are fine.
export async function removeThumbnails(supabase, bucket, paths) {
  if (!paths?.length) return
  try { await supabase.storage.from(bucket).remove(paths) } catch { /* not found / offline: ignore */ }
}
