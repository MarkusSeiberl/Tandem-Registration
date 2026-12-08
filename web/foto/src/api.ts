export interface PhotoGuest {
  id: number
  first_name: string
  last_name: string
  has_photo: boolean
}

export async function listPhotoGuests(): Promise<PhotoGuest[]> {
  const res = await fetch('/api/photo-guests')
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res.json()
}

// The server sends no-store, so a retake never shows the old photo.
export function photoUrl(id: number): string {
  return `/api/registrations/${id}/photo.jpg`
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
