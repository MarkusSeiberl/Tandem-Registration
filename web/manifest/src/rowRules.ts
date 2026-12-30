import type {
  CollectedVia, ExtraBooking, ManifestPatch, PaymentMethod, Prices, Registration,
  VoucherCheck, VoucherService, WeightSurcharge,
} from './api'
import { atLeast, priceLines, serviceOfVoucher, topupExempt } from './pricing'
import type { PricedFields, TopupFree } from './pricing'

// The rules behind every field the manifest edits on a row: which fields count,
// what a change takes with it, and the PATCH that stores the lot. The detail
// screen and the list both build their saves from here, so a value saved from
// the list is the value the detail screen would have saved for the same change.

// Everything the manifest edits on one row, in the shape of the detail screen's
// fields: '' for a select or number left empty.
export interface RowEdit {
  tandemMasterId: number | ''; loadNumber: number | ''; price: number | ''
  priceOverride: boolean; paymentMethod: PaymentMethod | ''
  voucherPaymentMethod: CollectedVia | ''; voucherNumber: string
  voucherService: VoucherService | ''; voucherAmount: number | null
  voucherTopup: boolean; voucherAccepted: boolean; extraBooking: ExtraBooking
  weightSurcharge: WeightSurcharge; cameraFlyerId: number | ''; notes: string
  // Not edited by anyone: whether the voucher pays no top-up, as the server
  // resolved it for the row or exemptOf judges it from a live check. It prices
  // the row and is never sent: the server resolves it for itself.
  voucherTopupExempt: boolean
}

// The fields as the row stores them, before anybody edits anything.
export function editOf(r: Registration): RowEdit {
  return {
    tandemMasterId: r.tandem_master_id ?? '',
    loadNumber: r.load_number ?? '',
    price: r.price ?? '',
    priceOverride: !!r.price_override,
    paymentMethod: r.payment_method ?? '',
    voucherPaymentMethod: r.voucher_payment_method ?? '',
    voucherNumber: r.voucher_number ?? '',
    voucherService: r.voucher_service ?? '',
    voucherAmount: r.voucher_amount ?? null,
    voucherTopup: !!r.voucher_topup,
    voucherAccepted: !!r.voucher_accepted,
    extraBooking: r.extra_booking ?? 'none',
    weightSurcharge: r.weight_surcharge ?? 'none',
    cameraFlyerId: r.camera_flyer_id ?? '',
    notes: r.notes ?? '',
    voucherTopupExempt: !!r.voucher_topup_exempt,
  }
}

// A voucher number and the covered service only exist when the guest actually
// paid with one.
export function showsVoucher(e: Pick<RowEdit, 'paymentMethod'>): boolean {
  return e.paymentMethod === 'voucher'
}

// Kameraflieger only with video booked. A video voucher is covered by this:
// choosing it raises the booking to match. Lowering the booking below video
// afterwards drops the flyer, because the flyer's mail, payouts and
// statistics all go by the booking and would leave the row out.
export function cameraFlyerAllowed(e: Pick<RowEdit, 'extraBooking'>): boolean {
  return e.extraBooking === 'video' || e.extraBooking === 'video_photo'
}

// One description of this row's money, used for the breakdown and for the
// voucher difference alike, so the two can never disagree about what the
// voucher covers.
export function pricedFieldsOf(e: RowEdit, verdict: string | null): PricedFields {
  const showVoucherNumber = showsVoucher(e)
  return {
    payment_method: e.paymentMethod,
    // No service yet counts as Sprung, the least a voucher covers, as the server
    // stores it.
    voucher_service: showVoucherNumber ? e.voucherService || 'jump' : null,
    extra_booking: e.extraBooking,
    weight_surcharge: e.weightSurcharge,
    voucher_topup: showVoucherNumber && e.voucherTopup,
    voucher_amount: e.voucherAmount,
    voucher_topup_exempt: showVoucherNumber && e.voucherTopupExempt,
    voucher_check_status: verdict,
    voucher_accepted: showVoucherNumber && e.voucherAccepted,
  }
}

// What the guest owes: a manual price where one is set, otherwise the sum of
// the breakdown.
export function dueOf(e: RowEdit, verdict: string | null, prices: Prices): number {
  const computed = priceLines(pricedFieldsOf(e, verdict), prices).reduce((sum, l) => sum + l.amount, 0)
  return e.priceOverride && e.price !== '' ? e.price : computed
}

// A voucher moves no money by itself, so the till it lands in is only a
// question once the guest actually owes something on top of it.
export function voucherTillApplies(e: RowEdit, due: number): boolean {
  return showsVoucher(e) && due > 0
}

// Everything the manifest edits, as the PATCH that stores it.
export function patchOf(e: RowEdit, due: number): ManifestPatch {
  const showVoucherNumber = showsVoucher(e)
  const showVoucherPayment = voucherTillApplies(e, due)
  const showCameraFlyer = cameraFlyerAllowed(e)
  return {
    tandem_master_id: e.tandemMasterId === '' ? null : e.tandemMasterId,
    load_number: e.loadNumber === '' ? null : e.loadNumber,
    // Without an override the price is left to the server, which derives it
    // from the price table — sending our preview back would let two manifest
    // clients with stale settings disagree.
    ...(e.priceOverride
      ? { price: e.price === '' ? null : e.price }
      : { price_override: 0 as const }),
    payment_method: e.paymentMethod === '' ? undefined : e.paymentMethod,
    // Clear a stale voucher number if the guest no longer pays by voucher.
    voucher_number: showVoucherNumber ? (e.voucherNumber.trim() === '' ? null : e.voucherNumber.trim()) : null,
    voucher_service: showVoucherNumber ? (e.voucherService === '' ? null : e.voucherService) : null,
    // The amount travels with the flag so the server can price this row
    // again — on a save, on a reprice — without reaching for the club's
    // Excel file, which may be locked, edited or gone by then.
    voucher_topup: showVoucherNumber && e.voucherTopup ? 1 : 0,
    voucher_amount: showVoucherNumber ? e.voucherAmount : null,
    voucher_accepted: showVoucherNumber && e.voucherAccepted ? 1 : 0,
    // Likewise drop the till once there is nothing left to collect.
    voucher_payment_method: showVoucherPayment
      ? (e.voucherPaymentMethod === '' ? null : e.voucherPaymentMethod)
      : null,
    extra_booking: e.extraBooking,
    weight_surcharge: e.weightSurcharge,
    // Clear a stale flyer selection if the booking no longer includes video.
    camera_flyer_id: showCameraFlyer ? (e.cameraFlyerId === '' ? null : e.cameraFlyerId) : null,
    notes: e.notes.trim() === '' ? null : e.notes.trim(),
  }
}

// The keys of `after` that differ from `before`, so a save sends only what
// the change touched. A key present on one side only counts as a difference.
export function changedFields(before: ManifestPatch, after: ManifestPatch): ManifestPatch {
  const changed: Record<string, unknown> = {}
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]) as Set<keyof ManifestPatch>
  for (const key of keys) {
    if (before[key] !== after[key]) changed[key] = after[key]
  }
  return changed as ManifestPatch
}

// What one change from `before` to `after` sends from the list: the fields of
// the rule-built PATCH it touches, built as the detail screen's Speichern would.
// Keys the PATCH leaves undefined (no payment method picked) are not sent,
// except a payment taken away: that goes as null, back to no payment yet.
export function fieldsToSave(
  before: RowEdit, after: RowEdit, verdict: string | null, prices: Prices,
): ManifestPatch {
  const diff = changedFields(
    patchOf(before, dueOf(before, verdict, prices)),
    patchOf(after, dueOf(after, verdict, prices)),
  )
  const fields = Object.fromEntries(
    Object.entries(diff).filter(([, value]) => value !== undefined),
  ) as ManifestPatch
  if (before.paymentMethod !== '' && after.paymentMethod === '') fields.payment_method = null
  return fields
}

export function withVoucherService(e: RowEdit, s: VoucherService | ''): RowEdit {
  // The guest flies at least what the voucher covers, so raise
  // the booking to match — otherwise the voucher would be worth
  // more than the service and the difference would read as 0.
  return { ...e, voucherService: s, extraBooking: atLeast(e.extraBooking, serviceOfVoucher(s)) }
}

export function withVoucherNumber(e: RowEdit, n: string): RowEdit {
  // Honouring a rejected voucher is a decision about that
  // voucher, not about whatever number is typed next.
  return { ...e, voucherNumber: n, voucherAccepted: false }
}

// The verdict stored with the row, for as long as the row is paid by voucher.
export function storedVerdict(r: Registration): string | null {
  return r.payment_method === 'voucher' ? r.voucher_check_status : null
}

// The verdict this row is priced with, the same one the server prices it
// with. A collected row — and one whose redemption already reached the club's
// file — keeps the verdict it was collected under: a live check would call
// the voucher redeemed by this very row. Otherwise the live check wins once
// it is back, and until then the verdict stored with the number stands.
export function verdictOf(
  { edit, row, check }: { edit: RowEdit; row: Registration; check: VoucherCheck | null }
): string | null {
  const paid = row.paid_at != null
  const numberAsSaved = edit.voucherNumber.trim() === (row.voucher_number ?? '')
  return !showsVoucher(edit)
    ? null
    : numberAsSaved && (paid || row.voucher_redeem_synced_at)
      ? row.voucher_check_status
      : check && !check.configured
        ? null
        : check?.readable
          ? (check.status === 'ok' ? null : check.status)
          : numberAsSaved ? row.voucher_check_status : null
}

// Whether the row's voucher pays no top-up, judged the way the server judges
// it. A collected row keeps the verdict it was collected under. An open row
// follows a readable check for the number in the field, which is what the
// server will store once the number is saved; until one is back, the stored
// verdict stands for the number as saved.
export function exemptOf(
  { edit, row, check, free }: {
    edit: Pick<RowEdit, 'paymentMethod' | 'voucherNumber'>; row: Registration
    check: VoucherCheck | null; free: TopupFree | null
  }
): boolean {
  if (!showsVoucher(edit)) return false
  if (row.paid_at != null) return !!row.voucher_topup_exempt
  if (free === 'always') return true
  if (check?.configured && check.readable) return topupExempt(check.datedOn, row.jump_date, free ?? 'never')
  const numberAsSaved = edit.voucherNumber.trim() === (row.voucher_number ?? '')
  return numberAsSaved && !!row.voucher_topup_exempt
}

// The voucher amount once a check is back. A list that is switched on and
// could be read has the last word, also when it names no amount (number not on
// it): the previous voucher's amount must not price this one. A check that
// could not read the list, or a list switched off, leaves the amount as it is,
// or a top-up already charged against it would be repriced away.
export function amountFromCheck(check: VoucherCheck | null, current: number | null): number | null {
  return check && check.configured && check.readable ? check.amount : current
}
