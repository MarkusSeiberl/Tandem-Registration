import { useEffect, useId, useRef, useState } from 'react'
import type { SyntheticEvent } from 'react'
import type { ManifestPatch, Prices, Registration, VoucherService } from './api'
import { VOUCHER_SERVICES } from './labels'
import { REJECTED_VOUCHER_STATUSES, formatEuro, voucherCovered, voucherValue } from './pricing'
import {
  amountFromCheck, editOf, exemptOf, fieldsToSave, pricedFieldsOf, verdictOf, withVoucherNumber, withVoucherService,
} from './rowRules'
import type { TopupFree } from './pricing'
import type { RowEdit } from './rowRules'
import { useVoucherCheck } from './useVoucherCheck'
import { formatDate, voucherAmountText, voucherServiceText, voucherStatusText } from './voucher'

export interface VoucherDialogProps {
  row: Registration                 // re-read from List's rows on every render, so saves show up
  prices: Prices | null
  // The current top-up rule (from the day tables), to judge a voucher just checked.
  topupFree: TopupFree | null
  save: (fields: ManifestPatch) => Promise<Registration | null>  // RowSaver.save bound to row.id
  onClose: () => void
  // The row's last failed save (RowSaver.error): the card that would show it
  // sits under the modal.
  error?: string | null
}

// The detail screen's voucher block and Kassa voucher parts for one row of the
// list, with the same rules and wording. Every change is saved at once, so the
// dialog can be closed at any time. The Zuzahlung till is not here: Kassieren
// asks for it.
//
// Opened from + Gutschein on a row that does not pay by voucher yet, nothing
// is stored until a number is there: the first save with a number makes it a
// voucher, with a Bar or Karte already picked kept for the rest. Closed with
// no number, the row stays as it was, as if no voucher had been entered.
//
// List mounts this to open it and unmounts it to close it, as with
// CollectDialog: there is no `open` prop and no close() to call.
export default function VoucherDialog({ row, prices, topupFree, save, onClose, error }: VoucherDialogProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const numberRef = useRef<HTMLInputElement>(null)
  const ids = { title: useId(), number: useId(), checks: useId() }
  // What the dialog shows while its saves are on the way: the last change, not
  // the row as it was, so a tick does not jump back while the server answers.
  const [picked, setPicked] = useState<RowEdit | null>(null)
  const inFlight = useRef(0)
  // The number being typed; saved on Enter or on leaving the field, so a live
  // refresh cannot overwrite it mid-entry. null while nothing is typed.
  const [numberDraft, setNumberDraft] = useState<string | null>(null)
  // The row as it was when the dialog was opened to add a voucher; null when
  // it already paid by one. Closing without a number puts it back to this.
  const [addedFrom] = useState<RowEdit | null>(() => row.payment_method === 'voucher' ? null : editOf(row))

  // Mount-only, as in CollectDialog. Opened right after Gutschein was picked,
  // the number is what is wanted next, so it gets the cursor.
  useEffect(() => {
    ref.current?.showModal()
    numberRef.current?.focus()
  }, [])

  // The dialog is about the voucher, so the row pays by one here: opened right
  // after Gutschein was picked, the stored row can still say Bar while that
  // save is on its way, and a number typed meanwhile would otherwise be
  // cleared by the rules for a guest who does not pay by voucher.
  const stored = editOf(row)
  const adding = row.payment_method !== 'voucher'
  // A Bar or Karte already picked pays whatever the voucher leaves.
  const keptTill = stored.paymentMethod === 'cash' || stored.paymentMethod === 'card'
    ? stored.paymentMethod
    : stored.voucherPaymentMethod
  const base: RowEdit = picked
    ? { ...picked, paymentMethod: 'voucher' }
    : { ...stored, paymentMethod: 'voucher', voucherPaymentMethod: adding ? keptTill : stored.voucherPaymentMethod }
  const voucherNumber = numberDraft ?? base.voucherNumber
  const check = useVoucherCheck(voucherNumber, true)
  // As on the detail screen: no number, no amount. A check that comes back
  // brings the amount the club's list names, and the next save carries it; one
  // that could not read the list or is still out leaves the amount alone.
  const typed: RowEdit = {
    ...base,
    voucherNumber,
    voucherAmount: voucherNumber.trim() === '' ? null : amountFromCheck(check, base.voucherAmount),
  }
  const shown: RowEdit = {
    ...typed,
    voucherTopupExempt: exemptOf({ edit: typed, row, check, free: topupFree }),
  }
  const locked = prices === null
  const verdict = verdictOf({ edit: shown, row, check })
  const rejectedByList = (REJECTED_VOUCHER_STATUSES as readonly string[]).includes(verdict ?? '')

  const statusLine = check ? voucherStatusText(check) : null
  const artLine = check ? voucherServiceText(check, shown.voucherService) : null
  const redemptionLine = row.voucher_redeem_synced_at
    ? `Einlösung am ${formatDate(row.voucher_redeem_synced_at)} in die ` +
      'Gutscheinliste eingetragen. Das Datum bleibt dort stehen.'
    : row.voucher_redeemed_at
      ? 'Einlösung vermerkt, aber noch nicht in die Gutscheinliste geschrieben.'
      : null
  // Shown only once the check has come back, so the sentence is never about a
  // number nobody has looked up.
  const covered = prices ? voucherCovered(pricedFieldsOf(shown, verdict), prices) : 0
  const difference = check?.amount != null && prices ? covered - check.amount : 0
  // As on the detail screen: a voucher from an exempt year has nothing to decide.
  const showDifference = difference > 0 && !shown.voucherTopupExempt
  const amountLine =
    check && prices && !showDifference
      ? voucherAmountText(
          check, check.service ? voucherValue(check.service, prices) : null, formatEuro,
          shown.voucherTopupExempt ? { year: check.datedOn?.slice(0, 4) ?? null } : undefined,
        )
      : null

  // Sends what the change touches against the row as stored, so an amount the
  // check brought in travels with it. While the row is not a voucher yet, a
  // change without a number is only held, and the first one with a number is
  // measured against the stored row, so it carries the switch to voucher.
  function send(after: RowEdit) {
    if (!prices) return
    if (adding && after.voucherNumber.trim() === '') {
      setPicked(after)
      return
    }
    const fields = fieldsToSave(adding ? stored : base, after, verdict, prices)
    if (Object.keys(fields).length === 0) return
    setPicked(after)
    inFlight.current += 1
    void save(fields).then(() => {
      inFlight.current -= 1
      // Once the last save has answered, the row is the truth again: the
      // server's values on success, the stored ones after a failure.
      if (inFlight.current === 0) setPicked(null)
    })
  }

  // A number saved before its check was back kept the old voucher's amount,
  // and with the top-up charged that amount is in the stored price. Once the
  // check for the saved number answers with a different amount, it is stored
  // at once, or Kassieren would collect the old voucher's difference. Without
  // the top-up the amount moves no money and rides on the next save, as on
  // the detail screen. Runs once per check result: a number change drops the
  // check before the next one arrives, so a stale answer never gets here.
  useEffect(() => {
    if (!check || numberDraft !== null || !base.voucherTopup) return
    if (amountFromCheck(check, base.voucherAmount) === base.voucherAmount) return
    send(shown)
    // Only a new check result is a reason to store; everything else is read
    // as it stands at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [check])

  function commitNumber() {
    if (numberDraft === null) return
    setNumberDraft(null)
    if (numberDraft.trim() === base.voucherNumber.trim()) return
    send(withVoucherNumber(shown, numberDraft))
  }

  // Opened to add a voucher and left without a number: no voucher. Whatever
  // was stored on the way (a number typed and then cleared) is taken back,
  // queued after any save still out.
  function close(commit: boolean) {
    const number = (numberDraft ?? base.voucherNumber).trim()
    if (addedFrom && number === '') {
      if (prices && (!adding || inFlight.current > 0)) {
        const fields = fieldsToSave(base, addedFrom, verdict, prices)
        if (Object.keys(fields).length > 0) void save(fields)
      }
    } else if (commit) {
      commitNumber()
    }
    onClose()
  }

  // Escape leaves the field without a blur; what was typed is kept all the
  // same, as Schließen keeps it.
  function handleCancel(event: SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault()
    close(true)
  }

  return (
    <dialog ref={ref} className="voucher-dialog" onCancel={handleCancel} aria-labelledby={ids.title}>
      <h2 id={ids.title}>Gutschein — {row.first_name} {row.last_name}</h2>

      {/* The verdict lines sit outside the label and are tied to the input by
          aria-describedby, as on the detail screen. */}
      <div className="field">
        <label htmlFor={ids.number}>Gutschein-Nr.</label>
        <input
          ref={numberRef}
          id={ids.number}
          type="text"
          value={voucherNumber}
          disabled={locked}
          aria-describedby={ids.checks}
          onChange={(e) => setNumberDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') commitNumber() }}
          onBlur={commitNumber}
        />
        <div id={ids.checks} className="voucher-checks" aria-live="polite">
          {statusLine && (
            <p className={`field-hint voucher-check ${statusLine.tone}`}>{statusLine.text}</p>
          )}
          {artLine && (
            <p className={`field-hint voucher-check ${artLine.tone}`}>{artLine.text}</p>
          )}
          {amountLine && (
            <p className={`field-hint voucher-check ${amountLine.tone}`}>{amountLine.text}</p>
          )}
        </div>
      </div>

      <label className="field">
        Gutschein-Leistung
        <select
          name="voucher_service"
          value={shown.voucherService}
          disabled={locked}
          onChange={(e) => send(withVoucherService(shown, e.target.value as VoucherService | ''))}
        >
          <option value="">— auswählen —</option>
          {VOUCHER_SERVICES.map((v) => (
            <option key={v.value} value={v.value}>{v.label}</option>
          ))}
        </select>
        <span className="field-hint">Was der Gutschein abdeckt. Wird vom Preis abgezogen.</span>
      </label>

      {redemptionLine && <p className="field-hint">{redemptionLine}</p>}

      {/* The club's list says this voucher is not worth anything. It takes
          nothing off the bill until someone decides to honour it anyway. */}
      {rejectedByList && (
        <div className="kassa-alert">
          <p role="alert">
            <strong>Gutschein laut Liste ungültig</strong>
            {shown.voucherAccepted ? ' — wird trotzdem abgezogen.' : ' — volle Summe kassieren.'}
          </p>
          <label className="voucher-topup-toggle">
            <input
              type="checkbox"
              name="voucher_accepted"
              checked={shown.voucherAccepted}
              disabled={locked}
              onChange={(e) => send({ ...shown, voucherAccepted: e.target.checked })}
            />
            trotzdem anerkennen
          </label>
        </div>
      )}

      {showDifference && (
        <div className="voucher-difference">
          <p className="voucher-difference-line">
            Gutschein damals {formatEuro(check!.amount!)}, die gedeckte Leistung
            kostet heute {formatEuro(covered)} — Differenz{' '}
            <strong>{formatEuro(difference)}</strong>.
          </p>
          <label className="voucher-topup-toggle">
            <input
              type="checkbox"
              name="voucher_topup"
              checked={shown.voucherTopup}
              disabled={locked}
              onChange={(e) => send({ ...shown, voucherTopup: e.target.checked })}
            />
            Differenz dazurechnen
          </label>
        </div>
      )}

      {error && <p role="alert" className="error">{error}</p>}

      <div className="voucher-dialog-actions">
        <button type="button" className="btn secondary" onClick={() => close(false)}>
          Schließen
        </button>
      </div>
    </dialog>
  )
}
