import { describe, expect, it } from 'vitest'
import type { Registration, VoucherCheck } from './api'
import {
  amountFromCheck, changedFields, dueOf, editOf, exemptOf, patchOf, verdictOf, withVoucherNumber, withVoucherService,
} from './rowRules'

const PRICES = {
  jump: 270, video: 100, video_photo: 120, weight_over_90: 40, weight_over_100: 60,
}

function makeRegistration(overrides: Partial<Registration> = {}): Registration {
  return {
    id: 1,
    first_name: 'Anna',
    last_name: 'Muster',
    gender: 'female',
    age: 30,
    height_cm: 170,
    weight_kg: 80,
    street: 'Hauptstraße 1',
    postal_code: '5020',
    city: 'Salzburg',
    email: 'anna@example.com',
    phone: '0664 1234567',
    contract_pdf_filename: null,
    photo_filename: null,
    accepted_terms: 1,
    tandem_master_id: null,
    load_number: null,
    price: 270,
    payment_method: null,
    voucher_payment_method: null,
    voucher_number: null,
    voucher_service: null,
    voucher_topup: 0,
    voucher_amount: null,
    extra_booking: 'none',
    weight_surcharge: 'none',
    price_override: 0,
    camera_flyer_id: null,
    created_at: '2026-07-09T10:00:00.000Z',
    jump_date: '2026-07-09',
    paid_at: null,
    notes: null,
    privacy_ack_at: '2026-07-09T09:59:00.000Z',
    voucher_redeemed_at: null,
    voucher_redeem_synced_at: null,
    voucher_check_status: null,
    voucher_list_service: null, voucher_dated_on: null, voucher_topup_exempt: null,
    voucher_check_detail: null,
    voucher_accepted: 0,
    ...overrides,
  }
}

// What the detail screen owes for an edit of `row`, the way it works it out:
// the verdict from the row alone (no live check back yet), then the total.
function dueFor(row: Registration, edit = editOf(row)): number {
  return dueOf(edit, verdictOf({ edit, row, check: null }), PRICES)
}

describe('rowRules', () => {
  it('prices a voucher without a service as the jump, the least a voucher covers', () => {
    const row = makeRegistration({ payment_method: 'voucher', voucher_number: '26-001', voucher_service: null })
    expect(dueFor(row)).toBe(0)
  })

  it('patchOf matches what the detail screen sends', () => {
    const voucherRow = makeRegistration({
      tandem_master_id: 3, load_number: 4, payment_method: 'voucher',
      voucher_number: '26-001', voucher_service: 'jump', extra_booking: 'video',
      voucher_payment_method: 'cash', voucher_topup: 1, voucher_amount: 250,
      camera_flyer_id: 7, notes: ' Rest am Sonntag ',
    })
    expect(patchOf(editOf(voucherRow), dueFor(voucherRow))).toEqual({
      tandem_master_id: 3,
      load_number: 4,
      price_override: 0,
      payment_method: 'voucher',
      voucher_number: '26-001',
      voucher_service: 'jump',
      voucher_topup: 1,
      voucher_amount: 250,
      voucher_accepted: 0,
      voucher_payment_method: 'cash',
      extra_booking: 'video',
      weight_surcharge: 'none',
      camera_flyer_id: 7,
      notes: 'Rest am Sonntag',
    })

    // A manual price travels as the price itself; the flyer and the voucher
    // fields have nothing to stand on and go.
    const cashRow = makeRegistration({
      payment_method: 'cash', price: 310, price_override: 1, camera_flyer_id: 7,
      voucher_number: '26-001', voucher_service: 'jump', voucher_payment_method: 'card',
    })
    expect(patchOf(editOf(cashRow), dueFor(cashRow))).toEqual({
      tandem_master_id: null,
      load_number: null,
      price: 310,
      payment_method: 'cash',
      voucher_number: null,
      voucher_service: null,
      voucher_topup: 0,
      voucher_amount: null,
      voucher_accepted: 0,
      voucher_payment_method: null,
      extra_booking: 'none',
      weight_surcharge: 'none',
      camera_flyer_id: null,
      notes: null,
    })
  })

  it('leaving the voucher clears everything voucher', () => {
    const row = makeRegistration({
      payment_method: 'voucher', voucher_number: '26-001', voucher_service: 'jump',
      extra_booking: 'video', voucher_topup: 1, voucher_amount: 250, voucher_accepted: 1,
      voucher_payment_method: 'cash',
    })
    const before = editOf(row)
    const after = { ...before, paymentMethod: 'cash' as const }
    // The guest owes the video on top of the voucher, so the till is part of it.
    expect(dueFor(row, before)).toBeGreaterThan(0)

    expect(changedFields(
      patchOf(before, dueFor(row, before)),
      patchOf(after, dueFor(row, after)),
    )).toEqual({
      payment_method: 'cash',
      voucher_number: null,
      voucher_service: null,
      voucher_topup: 0,
      voucher_amount: null,
      voucher_accepted: 0,
      voucher_payment_method: null,
    })
  })

  it('lowering the booking drops the flyer', () => {
    const row = makeRegistration({ payment_method: 'cash', extra_booking: 'video', camera_flyer_id: 3 })
    const before = editOf(row)
    const after = { ...before, extraBooking: 'none' as const }

    expect(changedFields(
      patchOf(before, dueFor(row, before)),
      patchOf(after, dueFor(row, after)),
    )).toEqual({ extra_booking: 'none', camera_flyer_id: null })
  })

  it('a voucher service raises the booking', () => {
    const none = editOf(makeRegistration({ payment_method: 'voucher', extra_booking: 'none' }))
    expect(withVoucherService(none, 'jump_video').extraBooking).toBe('video')
    expect(withVoucherService(none, 'jump_video').voucherService).toBe('jump_video')

    const more = editOf(makeRegistration({ payment_method: 'voucher', extra_booking: 'video_photo' }))
    expect(withVoucherService(more, 'jump_video').extraBooking).toBe('video_photo')
  })

  it('a new number withdraws the acceptance', () => {
    const accepted = editOf(makeRegistration({
      payment_method: 'voucher', voucher_number: '26-001', voucher_accepted: 1,
    }))
    expect(accepted.voucherAccepted).toBe(true)

    const next = withVoucherNumber(accepted, 'X')
    expect(next.voucherNumber).toBe('X')
    expect(next.voucherAccepted).toBe(false)
  })

  it('changedFields is empty for no change', () => {
    const row = makeRegistration({
      payment_method: 'voucher', voucher_number: '26-001', voucher_service: 'jump',
      extra_booking: 'video', camera_flyer_id: 7,
    })
    const patch = patchOf(editOf(row), dueFor(row))
    expect(changedFields(patch, patchOf(editOf(row), dueFor(row)))).toEqual({})
  })

  it('amountFromCheck takes the amount only from a list that could be read', () => {
    const check: VoucherCheck = {
      configured: true, readable: true, status: 'ok', number: '26-001', paidAt: '2026-01-14',
      paidText: null, amount: 355, art: 'Tandem + Video', service: 'jump_video', isAddOn: false,
      redeemedAt: null, datedOn: null, error: null,
    }
    expect(amountFromCheck(check, 200)).toBe(355)
    // A readable list that does not know the number names no amount, and
    // that is the answer: the previous voucher's amount does not stay.
    expect(amountFromCheck({ ...check, status: 'not_found', amount: null }, 200)).toBeNull()
    expect(amountFromCheck({ ...check, readable: false, amount: null }, 200)).toBe(200)
    expect(amountFromCheck({ ...check, configured: false, amount: null }, 200)).toBe(200)
    expect(amountFromCheck(null, 200)).toBe(200)
  })
})

describe('exemptOf', () => {
  const check = (datedOn: string | null): VoucherCheck => ({
    configured: true, readable: true, status: 'ok', number: '26-009', paidAt: '2026-01-14',
    paidText: null, amount: 245, art: 'Tandem', service: 'jump', isAddOn: false,
    redeemedAt: null, datedOn, error: null,
  })
  const onVoucher = {
    payment_method: 'voucher' as const, voucher_number: '26-009', jump_date: '2026-07-09',
  }

  it('takes the stored verdict until a check for the number is back', () => {
    const row = makeRegistration({ ...onVoucher, voucher_topup_exempt: 1 })
    expect(exemptOf({ edit: editOf(row), row, check: null, free: 'never' })).toBe(true)
  })

  it('lets a readable check decide for an open row', () => {
    const row = makeRegistration({ ...onVoucher, voucher_topup_exempt: 0 })
    expect(exemptOf({ edit: editOf(row), row, check: check('2026-01-10'), free: 'this_year' })).toBe(true)
    expect(exemptOf({ edit: editOf(row), row, check: check('2025-12-31'), free: 'this_year' })).toBe(false)
    // A list that could not be read says nothing about the date: the stored
    // verdict stands. Under 'always' every voucher is exempt anyway.
    expect(exemptOf({
      edit: editOf(row), row, check: { ...check('2026-01-10'), readable: false }, free: 'this_year',
    })).toBe(false)
    expect(exemptOf({
      edit: editOf(row), row, check: { ...check(null), readable: false }, free: 'always',
    })).toBe(true)
  })

  it('keeps a collected row on the verdict it was collected under', () => {
    const row = makeRegistration({ ...onVoucher, voucher_topup_exempt: 0, paid_at: '2026-07-09T10:00:00.000Z' })
    expect(exemptOf({ edit: editOf(row), row, check: check('2026-01-10'), free: 'always' })).toBe(false)
  })

  it('is no question for a guest who does not pay by voucher', () => {
    const row = makeRegistration({ payment_method: 'cash', voucher_topup_exempt: 1 })
    expect(exemptOf({ edit: editOf(row), row, check: null, free: 'always' })).toBe(false)
  })

  it('travels into the pricing but never into the save', () => {
    const row = makeRegistration({
      ...onVoucher, voucher_service: 'jump', voucher_topup: 1, voucher_amount: 245, voucher_topup_exempt: 1,
    })
    expect(editOf(row).voucherTopupExempt).toBe(true)
    expect(dueOf(editOf(row), null, PRICES)).toBe(0)
    expect(dueOf({ ...editOf(row), voucherTopupExempt: false }, null, PRICES)).toBe(25)
    expect(patchOf(editOf(row), 0)).not.toHaveProperty('voucher_topup_exempt')
  })
})
