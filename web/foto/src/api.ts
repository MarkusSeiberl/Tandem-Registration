export interface PhotoGuest {
  id: number
  first_name: string
  last_name: string
  /** Staff tell guests apart by who flew them; null until the manifest assigns one. */
  tandem_master: string | null
  has_photo: boolean
  /** The stored photo's file name, new for every upload; null without photo. */
  photo_version: string | null
}

export async function listPhotoGuests(): Promise<PhotoGuest[]> {
  const res = await fetch('/api/photo-guests')
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

// no-store is not enough: a browser reuses an image it already decoded for the
// same URL. Every upload has a new file name, and that name is the version.
export function photoUrl(id: number, version: string): string {
  return `/api/registrations/${id}/photo.jpg?v=${encodeURIComponent(version)}`
}

export type UploadResult = { ok: true } | { ok: false; gone: boolean; message: string }

const GONE = 'Diesen Gast gibt es nicht mehr.'
const FAILED = 'Speichern fehlgeschlagen. Prüfe das WLAN und versuche es noch einmal.'

export async function uploadPhoto(id: number, jpeg: Blob): Promise<UploadResult> {
  try {
    const res = await fetch(`/api/registrations/${id}/photo`, {
      method: 'PUT',
      headers: { 'content-type': 'image/jpeg' },
      body: jpeg,
    })
    if (res.ok) return { ok: true }
    if (res.status === 404) return { ok: false, gone: true, message: GONE }
    return { ok: false, gone: false, message: FAILED }
  } catch {
    return { ok: false, gone: false, message: FAILED }
  }
}
