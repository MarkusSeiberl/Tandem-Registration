import CheckIcon from '../CheckIcon'
import AlertIcon from './AlertIcon'
import type { MailOutcome } from './flyerMailMath'
import { plural } from './format'

export interface FlyerMailResultsProps {
  outcomes: MailOutcome[]
  onResend: () => void
  /** While the failed ones go out again: the button waits, nothing else. */
  resending: boolean
}

/**
 * The flyer mails after the day is closed. A failure here never undoes the
 * Tagesabschluss; it only says who still has no mail, and offers to retry.
 */
export default function FlyerMailResults({ outcomes, onResend, resending }: FlyerMailResultsProps) {
  const sent = outcomes.filter((o) => o.ok).length
  const failed = outcomes.length - sent
  const title = failed === 0
    ? `${sent} ${plural(sent, 'E-Mail', 'E-Mails')} gesendet`
    : `${sent} von ${outcomes.length} E-Mails gesendet`
  return (
    <section className={failed === 0 ? 'dc-mails' : 'dc-mails warn'} aria-label="E-Mails an Kameraflieger">
      <h4>{title}</h4>
      <ul>
        {outcomes.map((o) => (
          <li key={o.id} className={o.ok ? 'ok' : 'failed'}>
            <span className="dc-marker" aria-hidden="true">{o.ok ? <CheckIcon size={14} /> : <AlertIcon />}</span>
            <span>{o.name}</span>
            {!o.ok && <span className="dc-sub">{o.error}</span>}
          </li>
        ))}
      </ul>
      {failed > 0 && (
        <button type="button" className="btn secondary" disabled={resending} onClick={onResend}>
          {resending ? 'Wird gesendet …' : 'Erneut senden'}
        </button>
      )}
    </section>
  )
}
