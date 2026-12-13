import { useCallback, useEffect, useRef, useState } from 'react'
import { listPhotoGuests } from './api'
import type { PhotoGuest } from './api'
import { shrinkPhoto } from './shrink'
import { useChanged } from './useChanged'
import GuestList from './GuestList'
import GuestPhoto from './GuestPhoto'
import type { TakenPhoto } from './GuestPhoto'

interface Selection {
  guest: PhotoGuest
  /** Shrunk photo taken in this session; null while only the stored one is shown. */
  photo: TakenPhoto | null
}

const LOAD_ERROR = 'Die Liste konnte nicht geladen werden.'

export default function App() {
  const [guests, setGuests] = useState<PhotoGuest[] | null>(null)
  const [selection, setSelectionState] = useState<Selection | null>(null)
  const current = useRef<Selection | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  // The guest the camera is open for; the file arrives in a later event.
  const target = useRef<PhotoGuest | null>(null)

  // Owns the preview URLs: each is revoked once its photo is replaced or left.
  const setSelection = (next: Selection | null) => {
    if (current.current?.photo) URL.revokeObjectURL(current.current.photo.url)
    current.current = next
    setSelectionState(next)
  }

  const reload = useCallback(() => {
    listPhotoGuests()
      .then((list) => {
        setGuests(list)
        // Only the load error goes away; other notices stay until dismissed.
        setNotice((n) => (n === LOAD_ERROR ? null : n))
      })
      .catch(() => setNotice(LOAD_ERROR))
  }, [])

  useEffect(reload, [reload])
  useChanged(reload)

  // The phone sleeps between uses and misses SSE events meanwhile.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') reload()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [reload])

  const openCamera = (guest: PhotoGuest) => {
    target.current = guest
    // Must run inside the tap handler to count as a user gesture.
    input.current?.click()
  }

  const pick = (guest: PhotoGuest) => {
    setNotice(null)
    if (guest.has_photo) setSelection({ guest, photo: null })
    else openCamera(guest)
  }

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    const guest = target.current
    if (!file || !guest) return
    try {
      const { blob, width, height } = await shrinkPhoto(file)
      setSelection({ guest, photo: { blob, url: URL.createObjectURL(blob), landscape: width > height } })
    } catch {
      setNotice('Das Foto konnte nicht verarbeitet werden.')
      setSelection(null)
    }
  }

  const backToList = (message: string | null = null) => {
    setSelection(null)
    setNotice(message)
    reload()
  }

  return (
    <>
      <input ref={input} type="file" accept="image/*" capture="environment" hidden onChange={onFile} />
      {selection ? (
        <GuestPhoto
          key={selection.photo?.url ?? 'stored'}
          guest={selection.guest}
          photo={selection.photo}
          onRetake={() => openCamera(selection.guest)}
          onBack={() => backToList()}
          onSaved={() => backToList()}
          onGone={backToList}
        />
      ) : (
        <GuestList guests={guests} notice={notice} onPick={pick} />
      )}
    </>
  )
}
