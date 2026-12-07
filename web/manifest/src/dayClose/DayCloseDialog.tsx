import { useEffect, useRef, useState } from 'react'
import type { SyntheticEvent } from 'react'
import { dayClose, exportDay, flyerMails, saveDayClose, sendFlyerMail } from '../api'
import type { CollectedVia, ExportProgress, ExportResult, FlyerMailsOfDay, FlyerMailState, Registration } from '../api'
import { useExportProgress } from '../useEvents'
import ExportDone from './ExportDone'
import ExportRunning from './ExportRunning'
import CheckIcon from '../CheckIcon'
import CloseIcon from '../CloseIcon'
import AlertIcon from './AlertIcon'
import {
  difference, expectedTills, formatAmountInput, groupTandems, needsReason, openCount, parseAmount,
} from './cashMath'
import { formatClosedAt, formatLongDate, formatSigned, plural } from './format'
import StepCash, { type CashInputs } from './StepCash'
import StepManager from './StepManager'
import StepSummary from './StepSummary'
import StepTandems from './StepTandems'
import StepFlyers from './StepFlyers'
import FlyerMailResults from './FlyerMailResults'
import { flyerMailDefault } from './flyerMailMath'
import type { MailOutcome } from './flyerMailMath'

export interface DayCloseDialogProps {
  date: string
  /** Live from List, so a row collected on another tablet updates the steps. */
  rows: Registration[]
  masterNames: Map<number, string>
  /** The day's one Betriebsleiter value, shared with the toolbar field. */
  manager: string
  onManagerChange: (name: string) => void
  /** List's own save; answers whether the name is safe on the server. */
  saveManager: () => Promise<boolean>
  /** Collects a row or names its till; throws with a message on failure. */
  settleRow: (row: Registration, method: CollectedVia | null) => Promise<void>
  onClose: () => void
}

type StepId = 'tandems' | 'cash' | 'manager' | 'flyers' | 'summary'
const STEPS: { id: StepId; label: string }[] = [
  { id: 'tandems', label: 'Tandems' },
  { id: 'cash', label: 'Kasse' },
  { id: 'manager', label: 'Betriebsleiter' },
  { id: 'flyers', label: 'Kameraflieger' },
  { id: 'summary', label: 'Abschluss' },
]

type Marker = 'todo' | 'current' | 'done' | 'warn' | 'failed'

// The server's own wording for a day another PC is closing right now.
const ALREADY_RUNNING = 'Tagesabschluss läuft bereits'

function newRunId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  return Date.now().toString(36) + Math.random().toString(36).slice(2)
}

export default function DayCloseDialog({
  date, rows, masterNames, manager, onManagerChange, saveManager, settleRow, onClose,
}: DayCloseDialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const [stepIndex, setStepIndex] = useState(0)
  const [inputs, setInputs] = useState<CashInputs>({ cash: '', card: '', note: '' })
  // Typed since the draft was last saved or loaded; only then is closing
  // worth a write.
  const dirty = useRef(false)
  const [closedAt, setClosedAt] = useState<string | null>(null)
  const [cashMessage, setCashMessage] = useState<string | null>(null)
  const [managerMessage, setManagerMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // The export run: its id while it runs, its answer once it succeeded, its
  // failure for the summary to show. `starting` guards the button against a
  // second press before React has re-rendered it disabled.
  const [runId, setRunId] = useState<string | null>(null)
  const [progress, setProgress] = useState<ExportProgress | null>(null)
  const [result, setResult] = useState<ExportResult | null>(null)
  const [exportError, setExportError] = useState<string | null>(null)
  const starting = useRef(false)
  // The camera flyers of the day, who is ticked, and how their mails went.
  // Ticks live here only: they are worked out afresh each time the dialog
  // opens, from who already has this day's mail.
  const [flyerDay, setFlyerDay] = useState<FlyerMailsOfDay | null>(null)
  const [flyerError, setFlyerError] = useState<string | null>(null)
  const [ticked, setTicked] = useState<Set<number>>(new Set())
  const [mailProgress, setMailProgress] = useState<{ done: number; total: number } | null>(null)
  const [outcomes, setOutcomes] = useState<MailOutcome[]>([])
  const [resending, setResending] = useState(false)
  const running = runId !== null
  const locked = busy || running
  const step = STEPS[stepIndex].id

  useExportProgress(runId, setProgress)

  // Mount-only, like CollectDialog: List unmounts this to close it.
  useEffect(() => {
    ref.current?.showModal()
  }, [])

  useEffect(() => {
    let stale = false
    dayClose(date)
      .then((state) => {
        if (stale) return
        setClosedAt(state.exportedAt)
        // An operator who already typed wins over a draft that arrived late.
        if (dirty.current) return
        setInputs({
          cash: formatAmountInput(state.countedCash),
          card: formatAmountInput(state.countedCard),
          note: state.note,
        })
      })
      .catch((err: unknown) => {
        if (!stale) setCashMessage(err instanceof Error ? err.message : 'Kassensturz konnte nicht geladen werden')
      })
    return () => { stale = true }
  }, [date])

  useEffect(() => {
    let stale = false
    flyerMails(date)
      .then((day) => {
        if (stale) return
        setFlyerDay(day)
        setTicked(new Set(day.flyers.filter((f) => flyerMailDefault(f).ticked).map((f) => f.id)))
      })
      .catch((err: unknown) => {
        if (!stale) setFlyerError(err instanceof Error ? err.message : 'Kameraflieger konnten nicht geladen werden')
      })
    return () => { stale = true }
  }, [date])

  // Who gets a mail once the day is closed, in the order the step lists them.
  const toMail: FlyerMailState[] = flyerDay?.configured
    ? flyerDay.flyers.filter((f) => flyerMailDefault(f).tickable && ticked.has(f.id))
    : []

  function toggleFlyer(id: number) {
    setTicked((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  /**
   * One request per flyer, in order. A failed flyer does not stop the next:
   * each mail is its own thing, and the day is closed whatever they answer.
   */
  async function sendMails(flyers: { id: number; name: string }[]): Promise<MailOutcome[]> {
    const done: MailOutcome[] = []
    setMailProgress({ done: 0, total: flyers.length })
    for (const f of flyers) {
      try {
        await sendFlyerMail(date, f.id)
        done.push({ id: f.id, name: f.name, ok: true })
      } catch (err) {
        done.push({ id: f.id, name: f.name, ok: false, error: err instanceof Error ? err.message : 'Senden fehlgeschlagen' })
      }
      setMailProgress({ done: done.length, total: flyers.length })
    }
    return done
  }

  async function resendFailed() {
    const failed = outcomes.filter((o) => !o.ok)
    if (failed.length === 0 || resending) return
    setResending(true)
    const again = new Map((await sendMails(failed)).map((o) => [o.id, o]))
    setMailProgress(null)
    setOutcomes((current) => current.map((o) => again.get(o.id) ?? o))
    setResending(false)
  }

  const expected = expectedTills(rows)
  const groups = groupTandems(rows)
  const open = openCount(rows)
  const parsed = { cash: parseAmount(inputs.cash), card: parseAmount(inputs.card) }
  const invalid = parsed.cash === 'invalid' || parsed.card === 'invalid'
  const counted = {
    cash: parsed.cash === 'invalid' ? null : parsed.cash,
    card: parsed.card === 'invalid' ? null : parsed.card,
  }
  const reasonMissing = needsReason(counted, expected) && inputs.note.trim() === ''
  const managerMissing = manager.trim() === ''

  function changeInputs(next: CashInputs) {
    dirty.current = true
    setInputs(next)
  }

  /**
   * Writes the Kassensturz draft. Answers null once it is safe on the server,
   * or why it is not.
   */
  async function saveDraft(force: boolean): Promise<string | null> {
    if (!force && !dirty.current) return null
    if (invalid) return 'Betrag ungültig'
    try {
      await saveDayClose(date, { countedCash: counted.cash, countedCard: counted.card, note: inputs.note.trim() })
      dirty.current = false
      setCashMessage(null)
      return null
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Kassensturz speichern fehlgeschlagen'
      setCashMessage(message)
      return message
    }
  }

  async function goTo(index: number) {
    if (step === 'cash' && (await saveDraft(true)) !== null) return
    setStepIndex(index)
  }

  async function handleNext() {
    if (step === 'manager') {
      setBusy(true)
      const saved = await saveManager()
      setBusy(false)
      if (!saved) {
        setManagerMessage('Betriebsleiter konnte nicht gespeichert werden.')
        return
      }
      setManagerMessage(null)
    }
    await goTo(stepIndex + 1)
  }

  async function close() {
    if (result === null) {
      await saveDraft(false)
      // A name typed on step 3 lives in List's state only until it is saved;
      // the toolbar field's blur never fires for it. Writes nothing when the
      // name is unchanged; a failure shows in the list and does not keep the
      // dialog open.
      await saveManager()
    }
    onClose()
  }

  // Chromium lets a second Esc close a <dialog> natively even though its
  // cancel event was refused. While a run is under way that would hide the
  // only view of it, so the dialog puts itself back; otherwise the browser's
  // close is taken as Abbrechen.
  function handleNativeClose() {
    if (locked) {
      ref.current?.showModal()
      return
    }
    void close()
  }

  function handleCancel(event: SyntheticEvent<HTMLDialogElement>) {
    // The dialog closes by being unmounted, never by the browser on its own.
    event.preventDefault()
    if (locked) return
    void close()
  }

  async function runExport() {
    if (starting.current) return
    starting.current = true
    setExportError(null)
    try {
      // "Kassensturz gespeichert" is this write: the sheet is built from what
      // the server has, so it has to have exactly what stands in the fields.
      const saveFailure = await saveDraft(true)
      if (saveFailure !== null) {
        setExportError(saveFailure)
        return
      }
      const id = newRunId()
      setProgress(null)
      setRunId(id)
      try {
        const exported = await exportDay(date, id)
        // Only after the day is safely closed, and still inside the locked
        // run: a mail failure must never undo or block the Tagesabschluss.
        // sendMails catches each flyer's failure itself, so the catch below
        // only ever sees the export's.
        setOutcomes(toMail.length > 0 ? await sendMails(toMail) : [])
        setResult(exported)
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Export fehlgeschlagen'
        setExportError(message === ALREADY_RUNNING ? `${ALREADY_RUNNING} (anderer Rechner).` : message)
      } finally {
        setMailProgress(null)
        setRunId(null)
      }
    } finally {
      starting.current = false
    }
  }

  // --- the rail: each step's marker and one line of what it holds ---------
  const tandemWork = open + groups.noMethod.length
  function status(id: StepId): string {
    switch (id) {
      case 'tandems': {
        if (tandemWork === 0) return 'Alles kassiert'
        if (stepIndex > 0) return `${open} ${plural(open, 'bleibt', 'bleiben')} offen`
        const parts = []
        if (open > 0) parts.push(`${open} offen`)
        if (groups.noMethod.length > 0) parts.push(`${groups.noMethod.length} ohne Zahlungsart`)
        return parts.join(' · ')
      }
      case 'cash': {
        if (stepIndex < 1) return ''
        const diffs = (['cash', 'card'] as const)
          .map((t) => ({ t, d: difference(counted[t], expected[t]) }))
          .filter(({ d }) => d !== null && d !== 0)
          .map(({ t, d }) => `${t === 'cash' ? 'Bar' : 'Karte'} ${formatSigned(d!)}`)
        if (counted.cash === null && counted.card === null) return 'nicht gezählt'
        if (diffs.length === 0) return 'stimmt'
        return inputs.note.trim() !== '' ? `${diffs.join(' · ')} · begründet` : `Differenz ${diffs.join(' · ')}`
      }
      case 'manager':
        if (stepIndex < 2) return ''
        return managerMissing ? 'fehlt noch' : manager.trim()
      case 'flyers':
        if (stepIndex < 3) return ''
        if (flyerError !== null) return 'nicht geladen'
        if (flyerDay !== null && !flyerDay.configured && flyerDay.flyers.length > 0) return 'nicht eingerichtet'
        return toMail.length === 0 ? 'keine' : `${toMail.length} ${plural(toMail.length, 'E-Mail', 'E-Mails')}`
      case 'summary':
        if (result !== null) return 'Abgeschlossen'
        if (running) return 'läuft …'
        if (exportError !== null) return 'Fehlgeschlagen'
        return ''
    }
  }
  function marker(index: number): Marker {
    if (STEPS[index].id === 'summary' && result !== null) return 'done'
    if (STEPS[index].id === 'summary' && exportError !== null && !running) return 'failed'
    if (index === stepIndex) return 'current'
    if (index > stepIndex) return 'todo'
    if (STEPS[index].id === 'tandems' && open > 0) return 'warn'
    return 'done'
  }

  const finished = result !== null
  const nextDisabled = locked ||
    (step === 'cash' && (invalid || reasonMissing)) ||
    (step === 'manager' && managerMissing) ||
    // Closing on an empty list would silently mail nobody.
    (step === 'flyers' && flyerDay === null && flyerError === null)

  return (
    <dialog ref={ref} className="dc" aria-labelledby="dc-title" onCancel={handleCancel} onClose={handleNativeClose}>
      <header className="dc-head">
        <h2 id="dc-title">Tagesabschluss</h2>
        <span className="dc-date">{formatLongDate(date)}</span>
        {/* Once the day is closed the footer's Schließen is the only way out;
            a second button of the same name would only make the reader ask
            which one. */}
        {!finished && (
          <button type="button" className="dc-x" aria-label="Schließen" disabled={locked} onClick={() => void close()}>
            <CloseIcon size={20} />
          </button>
        )}
      </header>
      {closedAt && (
        <div className="dc-closed">
          <CheckIcon size={16} />
          Bereits abgeschlossen am {formatClosedAt(closedAt)} · erneut abschließen überschreibt das Blatt.
          Die Werte von damals sind eingesetzt.
        </div>
      )}
      <ol className="dc-rail" aria-label="Schritte">
        {STEPS.map((s, i) => {
          const m = marker(i)
          const reachable = i < stepIndex && !locked && !finished
          return (
            <li key={s.id} className={i === stepIndex ? `current ${m}` : m}>
              <button
                type="button"
                className="dc-step"
                disabled={!reachable && i !== stepIndex}
                aria-current={i === stepIndex ? 'step' : undefined}
                onClick={() => { if (reachable) void goTo(i) }}
              >
                <span className="dc-marker" aria-hidden="true">
                  {m === 'done' ? <CheckIcon size={16} /> : m === 'warn' || m === 'failed' ? <AlertIcon /> : i + 1}
                </span>
                <span className="dc-step-label">{s.label}</span>
                <span className="dc-step-status">{status(s.id) || ' '}</span>
              </button>
            </li>
          )
        })}
      </ol>
      <div className="dc-pane">
        <div className="dc-body">
          {step === 'tandems' && (
            <StepTandems rows={rows} masterNames={masterNames} settleRow={settleRow} disabled={locked} />
          )}
          {step === 'cash' && (
            <StepCash
              inputs={inputs}
              expected={expected}
              onChange={changeInputs}
              onFieldBlur={() => void saveDraft(false)}
              message={cashMessage}
              disabled={locked}
            />
          )}
          {step === 'manager' && (
            <StepManager manager={manager} onManagerChange={onManagerChange} message={managerMessage} disabled={locked} />
          )}
          {step === 'flyers' && (
            <StepFlyers
              day={flyerDay}
              loadError={flyerError}
              ticked={ticked}
              onToggle={toggleFlyer}
              disabled={locked}
            />
          )}
          {step === 'summary' && running && (
            <ExportRunning progress={progress} mails={mailProgress} mailsPlanned={toMail.length > 0} />
          )}
          {step === 'summary' && finished && (
            <ExportDone
              date={date}
              result={result}
              diffs={{ cash: difference(counted.cash, expected.cash), card: difference(counted.card, expected.card) }}
              note={inputs.note}
              openLeft={open}
            >
              {outcomes.length > 0 && (
                <FlyerMailResults outcomes={outcomes} onResend={() => void resendFailed()} resending={resending} />
              )}
            </ExportDone>
          )}
          {step === 'summary' && !running && !finished && (
            <StepSummary
              rows={rows}
              manager={manager}
              counted={counted}
              expected={expected}
              note={inputs.note}
              error={exportError}
              onGoToTandems={() => setStepIndex(0)}
              mailTo={toMail.map((f) => f.name)}
            />
          )}
        </div>
        <footer className="dc-foot">
          {finished ? (
            <>
              <span className="dc-spacer" />
              <button type="button" className="btn primary" onClick={onClose}>Schließen</button>
            </>
          ) : (
            <>
              {stepIndex > 0 && (
                <button type="button" className="btn secondary" disabled={locked}
                  onClick={() => void goTo(stepIndex - 1)}>
                  Zurück
                </button>
              )}
              <span className="dc-spacer" />
              {step === 'manager' && managerMissing && <span className="dc-foot-note">Name fehlt</span>}
              <button type="button" className="btn secondary" disabled={locked} onClick={() => void close()}>
                Abbrechen
              </button>
              {step !== 'summary' ? (
                <button type="button" className="btn primary" disabled={nextDisabled}
                  onClick={() => void handleNext()}>
                  Weiter
                </button>
              ) : (
                <button
                  type="button"
                  className="btn primary"
                  disabled={locked}
                  // The second click of a double-click on Weiter lands here,
                  // where Weiter stood; closing the day takes a click of its own.
                  onClick={(e) => { if (e.detail <= 1) void runExport() }}
                >
                  {running ? 'Wird abgeschlossen …' : exportError !== null ? 'Erneut versuchen' : 'Tagesabschluss durchführen'}
                </button>
              )}
            </>
          )}
        </footer>
      </div>
    </dialog>
  )
}
