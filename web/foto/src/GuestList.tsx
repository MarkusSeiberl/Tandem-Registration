import { useState } from 'react'
import type { PhotoGuest } from './api'
import { masterLabel } from './masterLabel'

const dateFormat = new Intl.DateTimeFormat('de-AT', { weekday: 'short', day: '2-digit', month: '2-digit' })

interface Props {
  guests: PhotoGuest[] | null
  notice: string | null
  onPick: (guest: PhotoGuest) => void
}

export default function GuestList({ guests, notice, onPick }: Props) {
  const [today] = useState(() => dateFormat.format(new Date()))
  return (
    <main className="list-screen">
      <h1>Fotos – {today}</h1>
      <p className="hint">Handy quer halten.</p>
      {notice && (
        <p role="alert" className="notice">
          {notice}
        </p>
      )}
      {guests?.length === 0 && <p className="empty">Heute noch keine Anmeldungen.</p>}
      <ul className="guest-list">
        {guests?.map((g) => (
          <li key={g.id}>
            <button type="button" className="guest-row" onClick={() => onPick(g)}>
              <span className="guest-who">
                <span className="guest-name">
                  {g.first_name} {g.last_name}
                </span>{' '}
                <span className="guest-master">{masterLabel(g.tandem_master)}</span>
              </span>{' '}
              <span className={g.has_photo ? 'photo-state done' : 'photo-state'}>
                {g.has_photo ? 'Foto ✓' : 'kein Foto'}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </main>
  )
}
