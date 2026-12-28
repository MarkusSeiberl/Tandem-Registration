import { useEffect, useId, useState } from 'react'
import type { ReactNode } from 'react'
import type {
  CollectedVia, ExtraBooking, ManifestPatch, Prices, Registration, StammdatenItem, VoucherService,
  WeightSurcharge,
} from './api'
import CheckIcon from './CheckIcon'
import {
  JumpIcon, VideoIcon, VideoPhotoIcon, VoucherIcon,
} from './ChoiceIcons'
import CloseIcon from './CloseIcon'
import Avatar from './Avatar'
import ChipSelect from './ChipSelect'
import type { ChipGroup } from './ChipSelect'
import { crewGroups } from './CrewSelect'
import {
  EXTRA_BOOKINGS, VOUCHER_SERVICES, WEIGHT_SURCHARGES, paymentLabel, voucherServiceLabel,
} from './labels'
import { collectedVia, formatEuro, surchargeForWeight } from './pricing'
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

// The service pills' choices, each with its picture. Leistung is worded as
// Gutschein-Leistung beside it (Sprung, Sprung+Video, Sprung+Video+Foto), so
// what is booked and what the voucher covers read alike; the detail screen,
// the table and the export keep the booking's own words.
const BOOKING_ICONS: Record<ExtraBooking, ReactNode> = {
  none: <JumpIcon />, video: <VideoIcon />, video_photo: <VideoPhotoIcon />,
}
const BOOKING_AS_SERVICE: Record<ExtraBooking, VoucherService> = {
  none: 'jump', video: 'jump_video', video_photo: 'jump_video_photo',
}
const BOOKING_CHOICES: SegmentOption<ExtraBooking>[] = EXTRA_BOOKINGS.map((b) => ({
  value: b.value,
  label: voucherServiceLabel(BOOKING_AS_SERVICE[b.value]),
  icon: BOOKING_ICONS[b.value],
}))

// Where the money goes: the whole bill, or with a voucher whatever it leaves
// to pay. In words: the two short ones read faster than any picture of cash.
// The voucher itself is its own chip.
const TILL_CHOICES: SegmentOption<CollectedVia>[] = [
  { value: 'cash', label: paymentLabel('cash') },
  { value: 'card', label: paymentLabel('card') },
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

// What Kassieren will do, read off the row the way List's startCollect reads
// it: nothing owed books at once (a voucher is redeemed), a till already
// named books into it, and otherwise the dialog asks for one (the dots).
function actionLabel(row: Registration): string {
  if ((row.price ?? 0) <= 0) return row.payment_method === 'voucher' ? 'Einlösen' : 'Kassieren'
  const till = collectedVia(row)
  if (till === 'cash') return 'Bar kassieren'
  if (till === 'card') return 'Karte kassieren'
  return 'Kassieren…'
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

// How long "Gespeichert" stands beside Kassieren once a save has answered.
const SAVED_MS = 1500

// The field on the card a saved key belongs to, by its label, so a failed save
// can mark the field it was about. A payment_method that comes or goes with
// the voucher is the voucher's; otherwise it is the till.
function cellsOf(fields: ManifestPatch): Set<string> {
  const voucherKeys = ['voucher_number', 'voucher_topup', 'voucher_amount', 'voucher_accepted'] as const
  const aboutVoucher = voucherKeys.some((k) => k in fields) ||
    fields.payment_method === 'voucher' || fields.payment_method === null
  const cells = new Set<string>()
  if ('load_number' in fields) cells.add('Load')
  if ('tandem_master_id' in fields) cells.add('Tandemmaster')
  if ('camera_flyer_id' in fields) cells.add('Kamera')
  if ('weight_surcharge' in fields) cells.add('Zuschlag')
  if ('extra_booking' in fields) cells.add('Leistung')
  if ('voucher_service' in fields && !aboutVoucher) cells.add('Gutschein-Leistung')
  if ('voucher_payment_method' in fields && !aboutVoucher) cells.add('Zahlung')
  if ('payment_method' in fields) cells.add(aboutVoucher ? 'Gutschein' : 'Zahlung')
  else if (aboutVoucher) cells.add('Gutschein')
  return cells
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
  // The fields the card's last failed save was about, marked until a save
  // goes through; null when there is nothing to mark.
  const [failed, setFailed] = useState<Set<string> | null>(null)
  // "Gespeichert" stands for a moment once the last save went through.
  const [saved, setSaved] = useState(false)
  const flagId = useId()

  // Once the row's last save has answered, the row is the truth again: the
  // server's values on success, the stored ones after a failure.
  const pending = saver.pending(row.id)
  const [wasPending, setWasPending] = useState(pending)
  if (pending !== wasPending) {
    setWasPending(pending)
    if (!pending) setPicked(null)
    setSaved(!pending && saver.error(row.id) === null)
  }

  useEffect(() => {
    if (!saved) return
    const timer = window.setTimeout(() => setSaved(false), SAVED_MS)
    return () => window.clearTimeout(timer)
  }, [saved])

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
  // With a voucher, Bar/Karte is only a question once something is left to pay;
  // until the prices are in that is not known, so it waits rather than show
  // and then vanish again.
  const due = prices ? dueOf(shown, storedVerdict(row), prices) : null
  const tillShown = !voucher || (due !== null && voucherTillApplies(shown, due))
  const till: CollectedVia | '' =
    shown.paymentMethod === 'voucher' ? shown.voucherPaymentMethod : shown.paymentMethod
  const error = saver.error(row.id)
  const failedCells = error !== null ? failed : null
  const action = actionLabel(row)
  const status = pending ? 'Speichert…' : saved ? 'Gespeichert' : ''
  const flags = voucherFlags(row)
  const flag = flags.join(' ')

  // Sends what the change touches, built by the same rules as the detail
  // screen's Speichern.
  function save(after: RowEdit) {
    if (!prices) return
    const fields = fieldsToSave(shown, after, storedVerdict(row), prices)
    if (Object.keys(fields).length === 0) return
    setPicked(after)
    void saver.save(row.id, fields).then((answer) => setFailed(answer === null ? cellsOf(fields) : null))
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
    if (voucher) save({ ...shown, voucherPaymentMethod: next })
    else save({ ...shown, paymentMethod: next })
  }

  // Removing the voucher puts the card back as it was before: the till picked
  // for the rest becomes the payment, or with none picked there is no payment
  // yet, as after registering. It clears the number and everything that came
  // with it, which nobody wants by a slip, so a number is asked about first.
  function removeVoucher() {
    const next = shown.voucherPaymentMethod
    if (row.voucher_number) {
      const ok = window.confirm(next === ''
        ? `Gutschein ${row.voucher_number} von ${name} entfernen?`
        : `Gutschein ${row.voucher_number} von ${name} entfernen und auf ${paymentLabel(next)} umstellen?`)
      if (!ok) return
    }
    save({ ...shown, paymentMethod: next })
  }

  // Without a number the dialog asks for one, and nothing changes until it
  // is entered. A row that still holds a number is a voucher at once, with a
  // Bar or Karte already picked kept for whatever the voucher leaves.
  function addVoucher() {
    if (!row.voucher_number) {
      onOpenVoucher(row)
      return
    }
    const keptTill = shown.paymentMethod === 'cash' || shown.paymentMethod === 'card'
      ? shown.paymentMethod
      : shown.voucherPaymentMethod
    save({ ...shown, paymentMethod: 'voucher', voucherPaymentMethod: keptTill })
  }

  const surchargeGroups: ChipGroup<WeightSurcharge>[] = [{
    options: WEIGHT_SURCHARGES.map((w) => ({
      value: w.value,
      label: prices && w.value !== 'none'
        ? `${w.label} (${formatEuro(w.value === 'over_90' ? prices.weight_over_90 : prices.weight_over_100)})`
        : w.label,
    })),
  }]

  // A field: its small label over the control, in its own cell, so one field
  // sits under the same field on every ticket. The label is drawn only: the
  // chips and pills carry it as their accessible name already.
  const cell = (column: string, label: string, control: ReactNode) => (
    <div className={`open-card-cell ${column}${failedCells?.has(label) ? ' failed' : ''}`}>
      <span className="open-card-label" aria-hidden="true">{label}</span>
      {control}
    </div>
  )
  // The pick in words beside a row of picture pills, as on the ticket; the
  // pills carry it as their names, so it is drawn only.
  const current = (text: string | undefined) =>
    text ? <span className="open-card-current" aria-hidden="true">{text}</span> : null

  // A ticket: the passenger and the flight on the left, and behind the
  // perforation the stub with what is owed, the till and Kassieren. The stub
  // comes last in the markup, so Tab reaches Kassieren after everything it
  // books.
  return (
    <article
      className={flag ? 'open-card voucher-flagged' : 'open-card'}
      aria-label={name}
    >
      <div className="open-card-main">
        <div className="open-card-head">
          <input
            type="checkbox"
            className="open-card-check"
            checked={checked}
            onChange={() => onToggleChecked(row.id)}
            aria-label={`${name} auswählen`}
          />
          <div className="open-card-who">
            <span className="open-card-name-line">
              {flag && (
                // The reason is written under the name, so the sign is drawn only.
                <span className="voucher-flag open-card-flag" aria-hidden="true">
                  <WarnIcon size={18} />
                </span>
              )}
              <button
                type="button"
                className="open-card-name"
                onClick={() => onSelect(row)}
                aria-describedby={flag ? flagId : undefined}
              >
                {name}
              </button>
            </span>
            <span className="open-card-facts">{row.age} J. · {row.weight_kg} kg</span>
            {/* Why the card is marked, in words: hidden behind the sign it was
                only found by those who already knew to look. */}
            {flag && <span id={flagId} className="open-card-flag-text">{flags.join(' · ')}</span>}
          </div>
          <label className={`open-card-cell open-card-load${failedCells?.has('Load') ? ' failed' : ''}`}>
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
        </div>

        <div className="open-card-fields">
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
              className={surchargeDeviates ? 'warn' : shown.weightSurcharge === 'none' ? 'is-default' : undefined}
              title={surchargeDeviates ? surchargeHint(row.weight_kg, surchargeFromWeight) : undefined}
              label="Zuschlag"
              value={shown.weightSurcharge}
              groups={surchargeGroups}
              emptyLabel="Zuschlag wählen"
              disabled={locked}
              onChange={(v) => { if (v !== '') save({ ...shown, weightSurcharge: v }) }}
            />
          ))}
          {/* The voucher as a chip: its number opens the dialog, × removes it. */}
          {cell('open-card-voucher', 'Gutschein', voucher ? (
            <div className="voucher-chip">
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
                onClick={removeVoucher}
                aria-label="Gutschein entfernen"
                title="Gutschein entfernen"
              >
                <CloseIcon size={14} />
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

        <div className="open-card-services">
          {cell('open-card-booking', 'Leistung', (
            <div className="open-card-pills">
              <SegmentedPicker
                label="Leistung"
                value={shown.extraBooking}
                options={BOOKING_CHOICES}
                disabled={locked}
                onChange={(v) => save({ ...shown, extraBooking: v })}
              />
              {current(BOOKING_CHOICES.find((o) => o.value === shown.extraBooking)?.label)}
            </div>
          ))}
          {/* The voucher's service, only when paying by voucher. Beside Leistung,
              with the same pictures: what is booked next to what the voucher
              covers. Clicking the picked one again clears it, as the dropdown's
              empty option did. */}
          {voucher && cell('open-card-voucher-service', 'Gutschein-Leistung', (
            <div className="open-card-pills">
              <SegmentedPicker
                label="Gutschein-Leistung"
                value={shown.voucherService}
                options={VOUCHER_CHOICES}
                disabled={locked}
                onChange={(v) => save(withVoucherService(shown, v))}
                onClear={() => save(withVoucherService(shown, ''))}
              />
              {current(VOUCHER_CHOICES.find((o) => o.value === shown.voucherService)?.label)}
            </div>
          ))}
        </div>

        {/* Names the field it was about, which is marked too, and says the old
            value is back: the card shows the stored row again. */}
        {error && (
          <p role="alert" className="error open-card-error">
            {failedCells && failedCells.size > 0
              ? `${[...failedCells].join(', ')} nicht gespeichert: ${/[.!?]$/.test(error) ? error : `${error}.`} Der vorige Wert steht wieder da.`
              : error}
          </p>
        )}
      </div>

      <div className="open-card-stub">
        {/* What the guest still pays: with a voucher only the rest. A manual
            price stays put whatever the booking says, so it is marked. Beside
            it, what the card's saves are doing: empty most of the time. */}
        <div className="open-card-price-row">
          {cell('open-card-price-cell', 'Zu zahlen', (
            <span
              className={row.price_override ? 'open-card-price price-override' : 'open-card-price'}
              title={row.price_override ? 'Abweichender Preis' : undefined}
            >
              {row.price != null ? formatEuro(row.price) : ''}
              {row.price_override ? <span className="visually-hidden"> (abweichender Preis)</span> : null}
            </span>
          ))}
          <span className="open-card-status" aria-live="polite">
            {status === 'Gespeichert' && <CheckIcon size={12} />}
            {status}
          </span>
        </div>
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
        {/* The row's one action, a plain button: nothing on it to drag. Never
            collects a row whose last change is still on the way. */}
        <button
          type="button"
          className="open-card-action"
          onClick={() => onCollect(row)}
          disabled={busy || pending}
          aria-label={`${name}: ${action}`}
          aria-describedby={flag ? flagId : undefined}
        >
          {action}
        </button>
      </div>
    </article>
  )
}
