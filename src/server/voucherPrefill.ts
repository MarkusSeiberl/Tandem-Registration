import type { Database } from 'better-sqlite3'
import type { Config } from './config'
import { loadVoucherList, lookupVoucher } from './voucherList'
import { atLeast, computePrice, serviceOfVoucher, voucherRejected } from './pricing'
import type { ExtraBooking, PricedFields } from './pricing'
import { tablesForDay } from './dayTables'

type PrefillRow = PricedFields & {
  voucher_number: string | null
  paid_at: string | null
  price_override: number
  jump_date: string
}

/**
 * Fills the Gutschein-Leistung of a voucher row from the club's list, so the
 * manifest does not have to read it off the sheet and type it in. Only an empty
 * field is filled and only on a row nothing was collected on yet: a service the
 * operator chose is their word, and a collected row is money already counted
 * (the same rule `reprice` in voucherFlag.ts follows).
 *
 * A rejected voucher still gets its service — the verdict, not the service,
 * decides what comes off the bill, and the price below is computed with it.
 * An add-on or an Art that maps to nothing leaves the field empty.
 *
 * Returns whether anything was written. Throws when the list cannot be read;
 * callers treat that as non-fatal.
 */
export async function prefillVoucherService(db: Database, cfg: Config, id: number): Promise<boolean> {
  const path = cfg.voucherListPath?.trim()
  if (!path) return false
  const row = db.prepare('SELECT * FROM registrations WHERE id=?').get(id) as PrefillRow | undefined
  if (!row || row.payment_method !== 'voucher' || !row.voucher_number?.trim() ||
      row.voucher_service != null || row.paid_at) return false

  const { status, entry } = lookupVoucher(await loadVoucherList(path), row.voucher_number)
  if (!entry || entry.service === null || entry.isAddOn) return false

  // A rejected voucher takes nothing off the bill, so raising the booking to
  // what it covers would charge the guest a Video line that was not on the
  // bill before. The booking stays until the voucher is honoured anyway.
  const rejected = voucherRejected({ voucher_check_status: status, voucher_accepted: row.voucher_accepted })
  const booking = (row.extra_booking ?? 'none') as ExtraBooking
  const filled = {
    voucher_service: entry.service,
    extra_booking: rejected ? booking : atLeast(booking, serviceOfVoucher(entry.service)),
    voucher_amount: row.voucher_amount ?? entry.amount,
  }
  // The verdict is not stored yet when a guest has just registered, so the
  // price is computed with the one just looked up.
  const price = row.price_override
    ? undefined
    : computePrice({ ...row, ...filled, voucher_check_status: status }, tablesForDay(db, row.jump_date, cfg).prices)

  db.prepare(`UPDATE registrations
    SET voucher_service=@voucher_service, extra_booking=@extra_booking, voucher_amount=@voucher_amount,
      price=COALESCE(@price, price) WHERE id=@id`)
    .run({ id, ...filled, price: price ?? null })
  return true
}
