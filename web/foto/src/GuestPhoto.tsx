import { useState } from 'react'
import { photoUrl, uploadPhoto } from './api'
import type { PhotoGuest } from './api'
import { masterLabel } from './masterLabel'

interface Props {
  guest: PhotoGuest
  /** The freshly taken, shrunk photo and its preview URL; null shows the stored one. */
  photo: { blob: Blob; url: string } | null
  onRetake: () => void
  onBack: () => void
  onSaved: () => void
  onGone: (message: string) => void
}

export default function GuestPhoto({ guest, photo, onRetake, onBack, onSaved, onGone }: Props) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const save = async () => {
    if (!photo) return
    setSaving(true)
    setError(null)
    const result = await uploadPhoto(guest.id, photo.blob)
    if (result.ok) {
      onSaved()
      return
    }
    if (result.gone) {
      onGone(result.message)
      return
    }
    setError(result.message)
    setSaving(false)
  }

  const src = photo ? photo.url : guest.photo_version ? photoUrl(guest.id, guest.photo_version) : null

  return (
    <main className="photo-screen">
      <h1>
        {guest.first_name} {guest.last_name}
      </h1>
      <p className="photo-master">{masterLabel(guest.tandem_master)}</p>
      <div className="preview">
        {src && <img src={src} alt={`Foto von ${guest.first_name} ${guest.last_name}`} />}
      </div>
      {error && (
        <p role="alert" className="notice">
          {error}
        </p>
      )}
      <div className="actions">
        <button type="button" className="secondary" onClick={onRetake} disabled={saving}>
          Neu aufnehmen
        </button>
        {photo ? (
          <button type="button" className="primary" onClick={save} disabled={saving}>
            {saving ? 'Speichert…' : 'Speichern'}
          </button>
        ) : (
          <button type="button" className="primary" onClick={onBack}>
            Zurück
          </button>
        )}
      </div>
    </main>
  )
}
