import type { SupabaseClient } from '@supabase/supabase-js'
import { PHOTO_MAX, PHOTO_QUALITY, PHOTO_UPLOAD_OPTIONS, THUMB_MAX, THUMB_QUALITY, thumbPath } from '@shared/photos'
import { resizePhoto } from '@/lib/resize-photo'

// Listing, job and chat photos (see shared/photos.ts): every photo is stored
// as a 1600px JPEG plus a 400px "<name>_thumb.jpg" next to it, both re-encoded
// (no EXIF), with a year of cache, never overwriting an existing path.

// A JPEG of the photo, longest side at most `max`. Throws if the browser can't
// decode it (resizePhoto then hands back the original, EXIF and all).
async function encodePhoto(photo: Blob, max: number, quality: number) {
  const out = await resizePhoto(photo, max, quality, { reencode: true })
  if (out === photo || out.type !== 'image/jpeg') throw new Error('Could not prepare this photo. Choose a JPG, PNG or WebP image.')
  return out
}

// Store a photo at `path` (a new, unique ".jpg" path) in `bucket`, with its
// thumbnail. Both or neither: if either upload fails the other is removed.
export async function uploadPhoto(client: SupabaseClient, bucket: string, path: string, photo: Blob): Promise<{ publicUrl: string; error?: undefined } | { publicUrl?: undefined; error: Error }> {
  const thumb = thumbPath(path)
  if (!thumb || !/\.jpg$/i.test(path)) return { error: new Error('Photo paths end in .jpg.') }
  try {
    const full = await encodePhoto(photo, PHOTO_MAX, PHOTO_QUALITY)
    const small = await encodePhoto(photo, THUMB_MAX, THUMB_QUALITY)
    const storage = client.storage.from(bucket)
    const thumbResult = await storage.upload(thumb, small, { ...PHOTO_UPLOAD_OPTIONS })
    if (thumbResult.error) return { error: thumbResult.error }
    const fullResult = await storage.upload(path, full, { ...PHOTO_UPLOAD_OPTIONS })
    if (fullResult.error) {
      await removeThumbnails(client, bucket, [thumb])
      return { error: fullResult.error }
    }
    return { publicUrl: storage.getPublicUrl(path).data.publicUrl }
  } catch (error) {
    return { error: error instanceof Error ? error : new Error('Could not upload this photo.') }
  }
}

// Delete thumbnails of photos removed in an edit. Missing objects are fine.
export async function removeThumbnails(client: SupabaseClient, bucket: string, paths: string[]) {
  if (!paths.length) return
  try { await client.storage.from(bucket).remove(paths) } catch { /* not found / offline: ignore */ }
}
