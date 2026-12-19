import { useState } from 'react'
import type { ReactNode } from 'react'
import type {
  CollectedVia, ExtraBooking, Prices, Registration, StammdatenItem, VoucherService,
  WeightSurcharge,
} from './api'
import {
  ArrowIcon, CardIcon, CashIcon, JumpIcon, UndoIcon, VideoIcon, VideoPhotoIcon, VoucherIcon,
} from './ChoiceIcons'
import CloseIcon from './CloseIcon'
import Avatar from './Avatar'
import ChipSelect from './ChipSelect'
import type { ChipGroup } from './ChipSelect'
import { crewGroups } from './CrewSelect'
import {
  EXTRA_BOOKINGS, VOUCHER_SERVICES, WEIGHT_SURCHARGES, paymentLabel, voucherServiceLabel,
} from './labels'
import { formatEuro, surchargeForWeight } from './pricing'
import {
  cameraFlyerAllowed, dueOf, editOf, fieldsToSave, showsVoucher, storedVerdict,
  voucherTillApplies, withVoucherService,
} from './rowRules'
import type { RowEdit } from './rowRules'
import SegmentedPicker from './SegmentedPicker'
import type { SegmentOption } from './SegmentedPicker'
import type { RowSaver } from './useRowSaver'
import WarnIcon from './WarnIcon'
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

// The icon sliders' choices: the labels' texts, each with its picture.
const BOOKING_ICONS: Record<ExtraBooking, ReactNode> = {
  none: <JumpIcon />, video: <VideoIcon />, video_photo: <VideoPhotoIcon />,
}
const BOOKING_CHOICES: SegmentOption<ExtraBooking>[] =
  EXTRA_BOOKINGS.map((b) => ({ ...b, icon: BOOKING_ICONS[b.value] }))

// Where the money goes: the whole bill, or with a voucher whatever it leaves
// to pay. The voucher itself is the chip in the action column.
const TILL_CHOICES: SegmentOption<CollectedVia>[] = [
  { value: 'cash', label: paymentLabel('cash'), icon: <CashIcon /> },
  { value: 'card', label: paymentLabel('card'), icon: <CardIcon /> },
]

// What a voucher covers, drawn like the booking it stands under: Sprung is
// nur Sprung, Sprung+Video is Video, and so on.
const VOUCHER_ICONS: Record<VoucherService, ReactNode> = {
  jump: <JumpIcon />, jump_video: <VideoIcon />, jump_video_photo: <VideoPhotoIcon />,
}
const VOUCHER_CHOICES: SegmentOption<VoucherService>[] =
  VOUCHER_SERVICES.map((v) => ({ ...v, icon: VOUCHER_ICONS[v.value] }))

// A crew chip and its menu entries carry the person's initials; nobody picked
// is the empty circle.
function crewIcon(value: number | '', text: string) {
  return <Avatar name={value === '' ? '' : text} />
}

// Same wording as the detail screen's hint under Gewichtszuschlag.
function surchargeHint(weightKg: number, fromWeight: WeightSurcharge): string {
  return `${weightKg} kg — ${
    fromWeight === 'none'
      ? 'kein Zuschlag fällig.'
      : `Zuschlag ${fromWeight === 'over_90' ? 'ab 90 kg' : 'ab 100 kg'} wäre fällig.`
  }`
}

// Why the card carries a warning sign: the club's list rejects the voucher, or it names a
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
  // The voucher is on its way out and waits for Bar or Karte to fall back on.
  const [leaving, setLeaving] = useState(false)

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
  const leavingVoucher = leaving && voucher
  // With a voucher, Bar/Karte is only a question once something is left to pay,
  // or while the voucher is being removed. Before the prices are in it shows,
  // locked like every other field.
  const due = prices ? dueOf(shown, storedVerdict(row), prices) : null
  const tillShown = !voucher || leavingVoucher || due === null || voucherTillApplies(shown, due)
  const till: CollectedVia | '' = leavingVoucher
    ? ''
    : shown.paymentMethod === 'voucher' ? shown.voucherPaymentMethod : shown.paymentMethod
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

  function pickTill(next: CollectedVia) {
    if (leavingVoucher) leaveVoucher(next)
    else if (voucher) save({ ...shown, voucherPaymentMethod: next })
    else save({ ...shown, paymentMethod: next })
  }

  // Leaving the voucher clears its number and everything that came with it,
  // which nobody wants by a slip; the question names what it falls back to.
  function leaveVoucher(next: CollectedVia) {
    if (row.voucher_number) {
      const ok = window.confirm(
        `Gutschein ${row.voucher_number} von ${name} entfernen und auf ${paymentLabel(next)} umstellen?`,
      )
      if (!ok) return
    }
    setLeaving(false)
    save({ ...shown, paymentMethod: next })
  }

  // The server takes no "no payment", so a voucher only goes with a till to
  // fall back on: the one already picked for the rest, or one picked now.
  function removeVoucher() {
    if (shown.voucherPaymentMethod !== '') leaveVoucher(shown.voucherPaymentMethod)
    else setLeaving(true)
  }

  // A Bar or Karte already picked pays whatever the voucher leaves.
  function addVoucher() {
    const keptTill = shown.paymentMethod === 'cash' || shown.paymentMethod === 'card'
      ? shown.paymentMethod
      : shown.voucherPaymentMethod
    save({ ...shown, paymentMethod: 'voucher', voucherPaymentMethod: keptTill })
    if (!row.voucher_number) onOpenVoucher(row)
  }

  const surchargeGroups: ChipGroup<WeightSurcharge>[] = [{
    options: WEIGHT_SURCHARGES.map((w) => ({
      value: w.value,
      label: prices && w.value !== 'none'
        ? `${w.label} (${formatEuro(w.value === 'over_90' ? prices.weight_over_90 : prices.weight_over_100)})`
        : w.label,
    })),
  }]

  // No label row: a filled field speaks for itself and an empty one reads its
  // label as its empty text. Screen readers get the labels as the chips' names.
  // A field: its small label over the control, in its own cell, so one field
  // sits under the same field all the way down. The label is drawn only: the
  // chips and sliders carry it as their accessible name already.
  const cell = (column: string, label: string, control: ReactNode) => (
    <div className={`open-card-cell ${column}`}>
      <span className="open-card-label" aria-hidden="true">{label}</span>
      {control}
    </div>
  )

  return (
    <article
      className={flag ? 'open-card voucher-flagged' : 'open-card'}
      aria-label={name}
    >
      <div className="open-card-top">
        <input
          type="checkbox"
          className="open-card-check"
          checked={checked}
          onChange={() => onToggleChecked(row.id)}
          aria-label={`${name} auswählen`}
        />
        <div className="open-card-guest">
          <Avatar name={name} size="large" />
          <div className="open-card-who">
            <span className="open-card-name-line">
              {flag && (
                <span className="voucher-flag open-card-flag" role="img" title={flag} aria-label={flag}>
                  <WarnIcon size={16} />
                </span>
              )}
              <button type="button" className="open-card-name" onClick={() => onSelect(row)}>
                {name}
              </button>
            </span>
            <span className="open-card-facts">{row.age} J. · {row.weight_kg} kg</span>
          </div>
        </div>
        <label className="open-card-cell open-card-load">
          <span className="open-card-label">Load</span>
          <input
            type="number"
            min={0}
            placeholder="–"
            disabled={locked}
            value={loadDraft ?? (shown.loadNumber === '' ? '' : String(shown.loadNumber))}
            onChange={(e) => setLoadDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') commitLoad() }}
            onBlur={commitLoad}
          />
        </label>
        {cell('open-card-master', 'Tandemmaster', (
          <ChipSelect
            label="Tandemmaster"
            value={shown.tandemMasterId}
            groups={crewGroups(masters, masterDayIds, dayLabel)}
            emptyLabel="Tandemmaster wählen"
            clearLabel="Kein Tandemmaster"
            icon={crewIcon}
            disabled={locked}
            onChange={(v) => save({ ...shown, tandemMasterId: v })}
          />
        ))}
        {/* Only where the booking takes a flyer: a greyed box tells nothing. */}
        {allowsFlyer && cell('open-card-flyer', 'Kamera', (
          <ChipSelect
            className={flyerMissing ? 'warn' : undefined}
            title={flyerMissing ? 'Video gebucht — noch kein Kameraflieger.' : undefined}
            label="Kamera"
            value={shown.cameraFlyerId}
            groups={crewGroups(flyers, flyerDayIds, dayLabel)}
            emptyLabel="Kameraflieger wählen"
            clearLabel="Kein Kameraflieger"
            icon={crewIcon}
            disabled={locked}
            onChange={(v) => save({ ...shown, cameraFlyerId: v })}
          />
        ))}
        {cell('open-card-surcharge', 'Zuschlag', (
          <ChipSelect
            className={surchargeDeviates ? 'warn' : undefined}
            title={surchargeDeviates ? surchargeHint(row.weight_kg, surchargeFromWeight) : undefined}
            label="Zuschlag"
            value={shown.weightSurcharge}
            groups={surchargeGroups}
            emptyLabel="Zuschlag wählen"
            disabled={locked}
            onChange={(v) => { if (v !== '') save({ ...shown, weightSurcharge: v }) }}
          />
        ))}
        {/* A manual price stays put whatever the booking says, so it is marked. */}
        {cell('open-card-price-cell', 'Preis', (
          <span
            className={row.price_override ? 'open-card-price price-override' : 'open-card-price'}
            title={row.price_override ? 'Abweichender Preis' : undefined}
          >
            {row.price != null ? formatEuro(row.price) : ''}
          </span>
        ))}
        {/* The row's one action, as a pill with its knob. Never collects a row
            whose last change is still on the way. */}
        <button
          type="button"
          className="open-card-action"
          onClick={() => onCollect(row)}
          disabled={busy || pending}
          aria-label={`${name} kassieren`}
        >
          <span className="open-card-action-label">Kassieren</span>
          <span className="open-card-action-knob" aria-hidden="true">
            <ArrowIcon />
          </span>
        </button>
      </div>

      <div className="open-card-bottom">
        {cell('open-card-booking', 'Leistung', (
          <SegmentedPicker
            label="Leistung"
            value={shown.extraBooking}
            options={BOOKING_CHOICES}
            disabled={locked}
            onChange={(v) => save({ ...shown, extraBooking: v })}
          />
        ))}
        {/* The voucher's service, only when paying by voucher. Beside Leistung,
            with the same pictures: what is booked next to what the voucher
            covers. Clicking the picked one again clears it, as the dropdown's
            empty option did. */}
        {voucher && cell('open-card-voucher-service', 'Gutschein-Leistung', (
          <SegmentedPicker
            label="Gutschein-Leistung"
            value={shown.voucherService}
            options={VOUCHER_CHOICES}
            disabled={locked}
            onChange={(v) => save(withVoucherService(shown, v))}
            onClear={() => save(withVoucherService(shown, ''))}
          />
        ))}
        {/* A row with no payment yet shows neither picked. */}
        {tillShown && cell('open-card-payment', 'Zahlung', (
          <SegmentedPicker
            label="Zahlung"
            value={till}
            options={TILL_CHOICES}
            disabled={locked}
            onChange={pickTill}
          />
        ))}
        {/* The voucher as a chip: its number opens the dialog, × removes it. */}
        {cell('open-card-voucher', 'Gutschein', voucher ? (
          <div className={leavingVoucher ? 'voucher-chip leaving' : 'voucher-chip'}>
            <button
              type="button"
              className="voucher-chip-open"
              disabled={locked}
              onClick={() => onOpenVoucher(row)}
              aria-label={row.voucher_number ? `Gutschein ${row.voucher_number}` : 'Gutschein…'}
              title={row.voucher_number ? `Gutschein ${row.voucher_number}` : 'Gutschein-Nummer eintragen'}
            >
              <VoucherIcon />
              <span>{row.voucher_number ?? 'Gutschein…'}</span>
            </button>
            <button
              type="button"
              className="voucher-chip-remove"
              disabled={locked}
              onClick={leavingVoucher ? () => setLeaving(false) : removeVoucher}
              aria-label={leavingVoucher ? 'Entfernen abbrechen' : 'Gutschein entfernen'}
              title={leavingVoucher ? 'Entfernen abbrechen' : 'Gutschein entfernen'}
            >
              {leavingVoucher ? <UndoIcon /> : <CloseIcon size={14} />}
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="voucher-chip voucher-chip-add"
            disabled={locked}
            onClick={addVoucher}
          >
            + Gutschein
          </button>
        ))}
      </div>

      {error && <p role="alert" className="error open-card-error">{error}</p>}
    </article>
  )
}
