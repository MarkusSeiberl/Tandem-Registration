import { useId, useState } from 'react'
import { saveMailSettings, sendTestMail } from './api'
import type { MailSettings as MailState, MailSettingsInput, Settings } from './api'

interface MailSettingsProps {
  mail: MailState
  /** The server's answer after a save, for the screen to take over. */
  onSaved: (settings: Settings) => void
}

/**
 * The Gmail account the camera flyer mails go out from. Its own panel with its
 * own Speichern: the password follows different rules from the rest of the
 * screen (never shown, empty keeps it), and only the manifest PC may change it.
 */
export default function MailSettings({ mail, onSaved }: MailSettingsProps) {
  const id = useId()
  const [address, setAddress] = useState(mail.address)
  const [senderName, setSenderName] = useState(mail.senderName)
  const [hasPassword, setHasPassword] = useState(mail.hasPassword)
  // A stored password is never shown; Ändern swaps in an empty field.
  const [changingPassword, setChangingPassword] = useState(!mail.hasPassword)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const editable = mail.editable

  function report(next: { error?: string | null; notice?: string | null }) {
    setError(next.error ?? null)
    setNotice(next.notice ?? null)
  }

  async function handleSave() {
    setBusy(true)
    report({})
    const input: MailSettingsInput = { address: address.trim(), senderName }
    if (input.address === '') input.clearPassword = true
    else if (password.trim() !== '') input.appPassword = password
    try {
      const saved = await saveMailSettings(input)
      setAddress(saved.mail.address)
      setSenderName(saved.mail.senderName)
      setHasPassword(saved.mail.hasPassword)
      setChangingPassword(!saved.mail.hasPassword)
      setPassword('')
      report({ notice: 'Gespeichert' })
      onSaved(saved)
    } catch (err) {
      report({ error: err instanceof Error ? err.message : 'Speichern fehlgeschlagen' })
    } finally {
      setBusy(false)
    }
  }

  async function handleTest() {
    setBusy(true)
    report({})
    try {
      // What is typed is tested, so a new password can be checked before it
      // replaces the one that works.
      await sendTestMail({
        address: address.trim() || undefined,
        appPassword: password.trim() || undefined,
      })
      report({ notice: 'Testmail gesendet' })
    } catch (err) {
      report({ error: err instanceof Error ? err.message : 'Testmail fehlgeschlagen' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel" aria-label="E-Mail-Versand">
      <h3 className="panel-title">E-Mail-Versand</h3>
      <p className="field-hint">
        Von diesem Gmail-Konto bekommen die Kameraflieger beim Tagesabschluss ihre Gäste.
      </p>
      {!editable && <p className="field-hint warn">Nur am Manifest-PC änderbar</p>}

      <div className="field">
        <label htmlFor={`${id}-address`}>Gmail-Adresse</label>
        <input
          id={`${id}-address`} type="email" autoComplete="off" value={address}
          disabled={!editable || busy} onChange={(e) => setAddress(e.target.value)}
        />
      </div>

      <div className="field">
        <label htmlFor={`${id}-sender`}>Absendername</label>
        <input
          id={`${id}-sender`} type="text" value={senderName}
          disabled={!editable || busy} onChange={(e) => setSenderName(e.target.value)}
        />
      </div>

      <div className="field">
        {changingPassword && editable ? (
          <>
            <label htmlFor={`${id}-password`}>App-Passwort</label>
            <input
              id={`${id}-password`} type="password" autoComplete="new-password" value={password}
              placeholder={hasPassword ? 'leer lassen = bisheriges behalten' : undefined}
              disabled={busy} onChange={(e) => setPassword(e.target.value)}
              aria-describedby={`${id}-password-hint`}
            />
          </>
        ) : (
          <>
            <span className="field-label">App-Passwort</span>
            <div className="mail-password-stored">
              <span>{hasPassword ? 'gespeichert ••••' : 'nicht eingerichtet'}</span>
              {editable && (
                <button type="button" className="btn secondary" disabled={busy}
                  onClick={() => setChangingPassword(true)}>
                  Ändern
                </button>
              )}
            </div>
          </>
        )}
        <span id={`${id}-password-hint`} className="field-hint">
          App-Passwort in deinem Google-Konto unter Sicherheit → App-Passwörter erstellen
          (braucht Bestätigung in zwei Schritten).
        </span>
      </div>

      {editable && (
        <div className="mail-actions">
          <button type="button" className="btn primary" disabled={busy} onClick={() => void handleSave()}
            aria-label="E-Mail-Einstellungen speichern">
            Speichern
          </button>
          <button type="button" className="btn secondary" disabled={busy} onClick={() => void handleTest()}>
            Testmail senden
          </button>
        </div>
      )}
      <div role="status" aria-live="polite">
        {error && <p className="error">{error}</p>}
        {notice && !error && <p className="hint">{notice}</p>}
      </div>
    </section>
  )
}
