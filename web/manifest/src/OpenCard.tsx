import { useState } from 'react'
import type {
  ExtraBooking, PaymentMethod, Prices, Registration, StammdatenItem, VoucherService,
  WeightSurcharge,
} from './api'
import CrewSelect from './CrewSelect'
import {
  EXTRA_BOOKINGS, PAYMENT_METHODS, VOUCHER_SERVICES, WEIGHT_SURCHARGES, paymentLabel,
  voucherServiceLabel,
} from './labels'
import { formatEuro, surchargeForWeight } from './pricing'
import {
  cameraFlyerAllowed, editOf, fieldsToSave, showsVoucher, storedVerdict, withVoucherService,
} from './rowRules'
import type { RowEdit } from './rowRules'
import type { RowSaver } from './useRowSaver'
import { voucherWarningText } from './voucher'

export interface OpenCardProps {
  row: Registration
  prices: Prices | null
  masters: StammdatenItem[]
  flyers: StammdatenItem[]
  masterDayIds: Set<number>
  flyerDayIds: Set<number>
  dayLabel: string
  checked: boolean
  onToggleChecked: (id: number) => void
  onSelect: (r: Registration) => void
  onCollect: (r: Registration) => void
  onOpenVoucher: (r: Registration) => void
  saver: RowSaver
  busy: boolean
}

// Same wording as the detail screen's hint under Gewichtszuschlag.
function surchargeHint(weightKg: number, fromWeight: WeightSurcharge): string {
  return `${weightKg} kg — ${
    fromWeight === 'none'
      ? 'kein Zuschlag fällig.'
      : `Zuschlag ${fromWeight === 'over_90' ? 'ab 90 kg' : 'ab 100 kg'} wäre fällig.`
  }`
}

// Why the card carries a ⚠: the club's list rejects the voucher, or it names a
// different service than the row says the voucher covers. Not for a price
// difference: nearly every voucher bought before the last price rise has one.
function voucherFlags(row: Registration): string[] {
  const flags: string[] = []
  if (row.voucher_check_status) {
    flags.push(voucherWarningText(row.voucher_check_status, row.voucher_check_detail))
  }
  if (
    row.payment_method === 'voucher' && row.voucher_list_service && row.voucher_service &&
    row.voucher_list_service !== row.voucher_service
  ) {
    flags.push(`Laut Liste: ${voucherServiceLabel(row.voucher_list_service)}`)
  }
  return flags
}

// One open tandem, edited where it stands: every pick is saved at once.
export default function OpenCard({
  row, prices, masters, flyers, masterDayIds, flyerDayIds, dayLabel, checked,
  onToggleChecked, onSelect, onCollect, onOpenVoucher, saver, busy,
}: OpenCardProps) {
  // What the card shows while its saves are on the way: the last pick, not the
  // row as it was. A second pick builds on the first (a flyer right after
  // Video), and the field does not jump back while the server thinks it over.
  const [picked, setPicked] = useState<RowEdit | null>(null)
  // The load number being typed. Held apart from the row so a live refresh
  // cannot overwrite digits mid-entry; null when nothing is being typed.
  const [loadDraft, setLoadDraft] = useState<string | null>(null)

  // Once the row's last save has answered, the row is the truth again: the
  // server's values on success, the stored ones after a failure.
  const pending = saver.pending(row.id)
  const [wasPending, setWasPending] = useState(pending)
  if (pending !== wasPending) {
    setWasPending(pending)
    if (!pending) setPicked(null)
  }

  const shown = picked ?? editOf(row)
  // Picks can only be turned into a PATCH once the day's prices are in: the
  // till fields depend on what is owed (same reason the detail screen locks).
  const locked = prices === null
  const name = `${row.first_name} ${row.last_name}`
  const allowsFlyer = cameraFlyerAllowed(shown)
  const flyerMissing = allowsFlyer && shown.cameraFlyerId === ''
  const surchargeFromWeight = surchargeForWeight(row.weight_kg)
  const surchargeDeviates = shown.weightSurcharge !== surchargeFromWeight
  const voucher = showsVoucher(shown)
  const error = saver.error(row.id)
  const flag = voucherFlags(row).join(' ')

  // Sends what the change touches, built by the same rules as the detail
  // screen's Speichern.
  function save(after: RowEdit) {
    if (!prices) return
    const fields = fieldsToSave(shown, after, storedVerdict(row), prices)
    if (Object.keys(fields).length === 0) return
    setPicked(after)
    void saver.save(row.id, fields)
  }

  function commitLoad() {
    if (loadDraft === null) return
    const draft = loadDraft.trim()
    setLoadDraft(null)
    const next = draft === '' ? '' : Number(draft)
    if (Number.isNaN(next) || next === shown.loadNumber) return
    save({ ...shown, loadNumber: next })
  }

  function pickPayment(next: PaymentMethod) {
    // Leaving the voucher clears its number and everything that came with it,
    // which nobody wants by a slip on a dropdown.
    if (shown.paymentMethod === 'voucher' && next !== 'voucher' && row.voucher_number) {
      const ok = window.confirm(
        `Gutschein ${row.voucher_number} von ${name} entfernen und auf ${paymentLabel(next)} umstellen?`,
      )
      if (!ok) return
    }
    save({ ...shown, paymentMethod: next })
    if (next === 'voucher' && !row.voucher_number) onOpenVoucher(row)
  }

  return (
    <article
      className={flag ? 'open-card voucher-flagged' : 'open-card'}
      aria-label={name}
    >
      <input
        type="checkbox"
        className="open-card-check"
        checked={checked}
        onChange={() => onToggleChecked(row.id)}
        aria-label={`${name} auswählen`}
      />
      <label className="field open-card-load">
        Load
        <input
          type="number"
          className="numeral"
          min={0}
          disabled={locked}
          value={loadDraft ?? (shown.loadNumber === '' ? '' : String(shown.loadNumber))}
          onChange={(e) => setLoadDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') commitLoad() }}
          onBlur={commitLoad}
        />
      </label>
      <div className="open-card-guest">
        {flag && (
          <span className="voucher-flag" title={flag} aria-label={flag}>
            ⚠
          </span>
        )}
        <button type="button" className="open-card-name" onClick={() => onSelect(row)}>
          {name}
        </button>{' '}
        <span className="open-card-facts">({row.age} J. · {row.weight_kg} kg)</span>
      </div>
      {/* A manual price stays put whatever the booking says, so it is marked. */}
      <span
        className={row.price_override ? 'numeral open-card-price price-override' : 'numeral open-card-price'}
        title={row.price_override ? 'Abweichender Preis' : undefined}
      >
        {row.price != null ? formatEuro(row.price) : ''}
      </span>
      {/* Never collects a row whose last change is still on the way. */}
      <button
        type="button"
        className="btn small collect open-card-action"
        onClick={() => onCollect(row)}
        disabled={busy || pending}
        aria-label={`${name} kassieren`}
      >
        Kassieren
      </button>

      <label className="field open-card-field">
        Tandemmaster
        <CrewSelect
          value={shown.tandemMasterId}
          items={masters}
          dayIds={masterDayIds}
          dayLabel={dayLabel}
          disabled={locked}
          onChange={(v) => save({ ...shown, tandemMasterId: v })}
        />
      </label>
      <label className="field open-card-field">
        Leistung
        <select
          value={shown.extraBooking}
          disabled={locked}
          onChange={(e) => save({ ...shown, extraBooking: e.target.value as ExtraBooking })}
        >
          {EXTRA_BOOKINGS.map((x) => (
            <option key={x.value} value={x.value}>{x.label}</option>
          ))}
        </select>
      </label>
      <label
        className={flyerMissing ? 'field open-card-field warn' : 'field open-card-field'}
        title={flyerMissing ? 'Video gebucht — noch kein Kameraflieger.' : undefined}
      >
        Kamera
        <CrewSelect
          value={allowsFlyer ? shown.cameraFlyerId : ''}
          items={flyers}
          dayIds={flyerDayIds}
          dayLabel={dayLabel}
          disabled={locked || !allowsFlyer}
          onChange={(v) => save({ ...shown, cameraFlyerId: v })}
        />
      </label>
      <label
        className={surchargeDeviates ? 'field open-card-field warn' : 'field open-card-field'}
        title={surchargeDeviates ? surchargeHint(row.weight_kg, surchargeFromWeight) : undefined}
      >
        Zuschlag
        <select
          value={shown.weightSurcharge}
          disabled={locked}
          onChange={(e) => save({ ...shown, weightSurcharge: e.target.value as WeightSurcharge })}
        >
          {WEIGHT_SURCHARGES.map((w) => (
            <option key={w.value} value={w.value}>
              {w.label}
              {prices && w.value !== 'none'
                ? ` (${formatEuro(w.value === 'over_90' ? prices.weight_over_90 : prices.weight_over_100)})`
                : ''}
            </option>
          ))}
        </select>
      </label>
      <label className="field open-card-field">
        Zahlung
        <select
          value={shown.paymentMethod}
          disabled={locked}
          onChange={(e) => pickPayment(e.target.value as PaymentMethod)}
        >
          {/* Only for a row that has none yet; nobody picks "no payment". */}
          {shown.paymentMethod === '' && <option value="" disabled>— auswählen —</option>}
          {PAYMENT_METHODS.map((p) => (
            <option key={p.value} value={p.value}>{p.label}</option>
          ))}
        </select>
      </label>
      <label className="field open-card-field">
        Gutschein
        <select
          value={voucher ? shown.voucherService : ''}
          disabled={locked || !voucher}
          onChange={(e) => save(withVoucherService(shown, e.target.value as VoucherService | ''))}
        >
          <option value="">— auswählen —</option>
          {VOUCHER_SERVICES.map((v) => (
            <option key={v.value} value={v.value}>{v.label}</option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="btn small secondary open-card-voucher"
        disabled={locked || !voucher}
        onClick={() => onOpenVoucher(row)}
      >
        Gutschein…
      </button>

      {error && <p role="alert" className="error open-card-error">{error}</p>}
    </article>
  )
}
