import type { FlyerMailsOfDay } from '../api'
import { flyerMailDefault } from './flyerMailMath'
import { formatClosedAt, plural } from './format'

export interface StepFlyersProps {
  /** null while loading. */
  day: FlyerMailsOfDay | null
  /** Why the flyers could not be loaded; nothing will be sent then. */
  loadError: string | null
  ticked: Set<number>
  onToggle: (flyerId: number) => void
  disabled: boolean
}

const guests = (n: number) => `${n} ${plural(n, 'Gast', 'Gäste')}`

export default function StepFlyers({ day, loadError, ticked, onToggle, disabled }: StepFlyersProps) {
  const configured = day?.configured ?? false
  return (
    <>
      <h3>Kameraflieger</h3>
      <p className="dc-lede">
        Wer bekommt seine Tandemgäste per E-Mail? Gesendet wird nach dem Abschluss.
      </p>
      {loadError && <p className="dc-message" role="alert">{loadError}</p>}
      {!day && !loadError && <p className="dc-hint">Kameraflieger werden geladen …</p>}
      {day && !configured && (
        <p className="dc-notice">
          E-Mail-Versand ist nicht eingerichtet
          <span className="dc-sub">Einrichten unter Einstellungen → E-Mail-Versand.</span>
        </p>
      )}
      {day && day.flyers.length === 0 && <p className="dc-hint">Heute keine Kameraflieger-Gäste</p>}
      {day && day.flyers.length > 0 && (
        <ul className="dc-flyers">
          {day.flyers.map((f) => {
            const { tickable } = flyerMailDefault(f)
            const id = `dc-flyer-${f.id}`
            const now = f.guests.length
            let sent: string | null = null
            if (f.sentAt !== null) {
              sent = `gesendet am ${formatClosedAt(f.sentAt)} (${guests(f.sentGuestCount ?? 0)})`
              if (f.sentGuestCount !== now) sent += ` · jetzt ${guests(now)}`
            }
            return (
              <li key={f.id} className={tickable && configured ? 'dc-flyer' : 'dc-flyer off'}>
                <input
                  id={id}
                  type="checkbox"
                  checked={configured && tickable && ticked.has(f.id)}
                  disabled={disabled || !configured || !tickable}
                  onChange={() => onToggle(f.id)}
                />
                <label htmlFor={id} className="dc-flyer-name">{f.name}</label>
                <span className="dc-flyer-count numeral">{guests(now)}</span>
                <span className="dc-flyer-mail">
                  {f.email ?? 'Keine E-Mail hinterlegt – in Crew eintragen'}
                </span>
                {sent && <span className="dc-flyer-sent">{sent}</span>}
                {f.error && f.sentAt === null && <span className="dc-flyer-error">{f.error}</span>}
                <details className="dc-flyer-guests">
                  <summary>Gäste anzeigen</summary>
                  <ul>{f.guests.map((g, i) => <li key={i}>{g.name}</li>)}</ul>
                </details>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}
