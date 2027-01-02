import type { Database } from 'better-sqlite3'
import type { Config } from './config'
import { loadVoucherList, lookupVoucher, voucherDatedOn } from './voucherList'
import type { VoucherList, VoucherStatus } from './voucherList'
import { atLeast, computePrice, resolveTopupExempt, serviceOfVoucher, voucherRejected } from './pricing'
import type { ExtraBooking, PricedFields, VoucherService } from './pricing'
import { tablesForDay } from './dayTables'

/**
 * What the manifest list marks with a ⚠: the verdict of the club's voucher list
 * on a row's number, stored on the row. `status` is null when there is nothing
 * to warn about.
 */
export interface VoucherFlag {
  status: Exclude<VoucherStatus, 'ok'> | null
  /** The redemption date (YYYY-MM-DD) or the cancellation text, for the tooltip. */
  detail: string | null
  /** What the list's Art covers, whatever the verdict; null without a matching entry. */
  service: VoucherService | null
  /** What the top-up exemption counts from (AusstellDat, else EinzahlDat). */
  datedOn: string | null
}

const NO_FLAG: VoucherFlag = { status: null, detail: null, service: null, datedOn: null }
const NO_FLAG_ROW = {
  voucher_check_status: null, voucher_check_detail: null, voucher_list_service: null, voucher_dated_on: null,
}

export function flagFor(list: VoucherList, number: string): VoucherFlag {
  const { status, entry } = lookupVoucher(list, number)
  const service = entry?.service ?? null
  const datedOn = voucherDatedOn(entry)
  if (status === 'ok') return { status: null, detail: null, service, datedOn }
  if (status === 'redeemed') {
    return { status, detail: entry?.redeemedAt?.toISOString().slice(0, 10) ?? null, service, datedOn }
  }
  if (status === 'cancelled') return { status, detail: entry?.paidText ?? null, service, datedOn }
  return { status, detail: null, service, datedOn }
}

interface FlaggableRow extends ServiceRow {
  id: number
  voucher_number: string | null
  paid_at: string | null
  voucher_redeem_synced_at: string | null
  voucher_check_status: string | null
  voucher_check_detail: string | null
  voucher_list_service: string | null
  voucher_dated_on: string | null
}

function store(db: Database, cfg: Config, id: number, flag: VoucherFlag): number | null {
  db.prepare(`UPDATE registrations
    SET voucher_check_status=@status, voucher_check_detail=@detail,
      voucher_list_service=@service, voucher_dated_on=@datedOn WHERE id=@id`)
    .run({ id, ...flag })
  syncVoucherService(db, id)
  return syncTopupExempt(db, cfg, id)
}

export interface ServiceRow extends PricedFields {
  paid_at: string | null
  voucher_service_chosen?: number | null
  voucher_list_service?: string | null
}

/**
 * What an open voucher row's Gutschein-Leistung becomes when nobody picked one:
 * the Art the club's list gives it, else Sprung, since every voucher covers at
 * least the jump. The booking is raised to what that covers, unless the list
 * rejects the voucher: then it takes nothing off and a raised booking would add
 * a line to the bill. Null when the row keeps what it has: collected, not on a
 * voucher, picked in the manifest, or already right.
 */
export function resolvedService(row: ServiceRow):
  { voucher_service: VoucherService; extra_booking: ExtraBooking } | null {
  if (row.paid_at || row.payment_method !== 'voucher' || row.voucher_service_chosen) return null
  const service = (row.voucher_list_service ?? 'jump') as VoucherService
  if (service === row.voucher_service) return null
  const booking = row.extra_booking ?? 'none'
  return {
    voucher_service: service,
    extra_booking: voucherRejected(row) ? booking : atLeast(booking, serviceOfVoucher(service)),
  }
}

/** Writes `resolvedService` onto a stored row; the caller reprices. Returns whether it changed. */
export function syncVoucherService(db: Database, id: number): boolean {
  const row = db.prepare('SELECT * FROM registrations WHERE id=?').get(id) as ServiceRow | undefined
  const next = row && resolvedService(row)
  if (!next) return false
  db.prepare('UPDATE registrations SET voucher_service=@voucher_service, extra_booking=@extra_booking WHERE id=@id')
    .run({ id, ...next })
  return true
}

/**
 * Gives every open voucher row that nobody picked a service the one the rule
 * says, and reprices it. Run at startup, so rows from before the rule (a guest's
 * voucher waiting for a service) carry the jump at least. Returns how many
 * changed.
 */
export function settleVoucherServices(db: Database, cfg: Config): number {
  const ids = db.prepare(`SELECT id FROM registrations WHERE paid_at IS NULL AND payment_method='voucher'
    AND COALESCE(voucher_service_chosen, 0)=0`).all() as { id: number }[]
  let changed = 0
  for (const { id } of ids) {
    if (!syncVoucherService(db, id)) continue
    reprice(db, cfg, id)
    changed++
  }
  return changed
}

/**
 * Resolves an open row's top-up exemption again from its stored date and the
 * current setting; a collected row keeps the one it was collected under.
 * Returns the row's exemption, or null when the row is gone. The caller
 * reprices.
 */
export function syncTopupExempt(db: Database, cfg: Config, id: number): number | null {
  const row = db.prepare(
    'SELECT paid_at, voucher_dated_on, jump_date, voucher_topup_exempt FROM registrations WHERE id=?'
  ).get(id) as Parameters<typeof resolveTopupExempt>[0] | undefined
  if (!row) return null
  const exempt = resolveTopupExempt(row, cfg.voucherTopupFree)
  if (exempt !== row.voucher_topup_exempt) {
    db.prepare('UPDATE registrations SET voucher_topup_exempt=? WHERE id=?').run(exempt, id)
  }
  return exempt
}

/**
 * Prices an open row again from its day's table, now that the verdict it is
 * priced with may have changed: a rejected voucher takes nothing off the bill,
 * and a payment the club enters mid-day gives the deduction back. A manual
 * price and a collected row are left alone — the first is the operator's
 * word, the second is money already taken. Returns the price the row now has.
 */
function reprice(db: Database, cfg: Config, id: number): number | null {
  const row = db.prepare('SELECT * FROM registrations WHERE id=?').get(id) as
    (PricedFields & { price: number | null; price_override: number; paid_at: string | null;
      jump_date: string }) | undefined
  if (!row) return null
  if (row.price_override || row.paid_at) return row.price
  const price = computePrice(row, tablesForDay(db, row.jump_date, cfg).prices)
  if (price !== row.price) db.prepare('UPDATE registrations SET price=? WHERE id=?').run(price, id)
  return price
}

/**
 * Resolves the top-up exemption of every open row again and reprices it,
 * after the setting it is resolved from has changed. Collected rows and
 * manual prices are left alone, as `reprice` and `syncTopupExempt` always do.
 * Returns how many rows changed their exemption.
 */
export function resolveOpenRows(db: Database, cfg: Config): number {
  const open = db.prepare('SELECT id, voucher_topup_exempt FROM registrations WHERE paid_at IS NULL')
    .all() as { id: number; voucher_topup_exempt: number | null }[]
  let changed = 0
  for (const row of open) {
    if (syncTopupExempt(db, cfg, row.id) !== row.voucher_topup_exempt) changed++
    reprice(db, cfg, row.id)
  }
  return changed
}

// The row as stored once `store` and `reprice` are done, so the list shows what
// they wrote: the verdict, the exemption, the service, the booking and the price.
function reread<T extends FlaggableRow>(db: Database, row: T): T {
  const stored = db.prepare('SELECT * FROM registrations WHERE id=?').get(row.id) as Partial<T> | undefined
  return { ...row, ...stored }
}

/**
 * Re-checks the rows whose verdict can still change and returns every row with
 * the verdict the list should show.
 *
 * A collected row keeps the verdict it was collected under, and so does a row
 * whose redemption already reached the file: once our own date is in the
 * club's list, a live check would call the voucher redeemed and flag the very
 * row that redeemed it.
 *
 * Best-effort like every other use of the club's list: an unreadable file
 * leaves the stored verdicts alone rather than clearing them.
 */
export async function refreshVoucherFlags<T extends FlaggableRow>(
  db: Database,
  cfg: Config,
  rows: T[],
  log?: (err: unknown) => void
): Promise<T[]> {
  const path = cfg.voucherListPath?.trim()
  const live = rows.filter((row) => row.voucher_number && !row.paid_at && !row.voucher_redeem_synced_at)
  // A club that switched the feature off must not keep seeing warnings from
  // the days it was on. Open rows also drop the stored verdict, since their
  // price is computed from it: a list nobody consults rejects nothing.
  if (!path) {
    return rows.map((row) => {
      if (live.includes(row) && (row.voucher_check_status !== null || row.voucher_list_service !== null ||
          row.voucher_dated_on !== null || resolvedService({ ...row, voucher_list_service: null }))) {
        store(db, cfg, row.id, NO_FLAG)
        reprice(db, cfg, row.id)
        return reread(db, row)
      }
      return { ...row, ...NO_FLAG_ROW }
    })
  }
  if (live.length === 0) return rows

  let list: VoucherList
  try {
    list = await loadVoucherList(path)
  } catch (err) {
    log?.(err)
    return rows
  }

  return rows.map((row) => {
    if (!live.includes(row)) return row
    const flag = flagFor(list, row.voucher_number!)
    const verdict = {
      voucher_check_status: flag.status,
      voucher_check_detail: flag.detail,
      voucher_list_service: flag.service,
      voucher_dated_on: flag.datedOn,
    }
    if (flag.status !== row.voucher_check_status || flag.detail !== row.voucher_check_detail ||
      flag.service !== row.voucher_list_service || flag.datedOn !== row.voucher_dated_on ||
      resolvedService({ ...row, ...verdict })) {
      store(db, cfg, row.id, flag)
      reprice(db, cfg, row.id)
      return reread(db, row)
    }
    return { ...row, ...verdict }
  })
}

/**
 * Re-checks one row after the manifest changed its number or collected it.
 * Throws when the list cannot be read; the caller decides that is not fatal.
 */
export async function refreshVoucherFlag(
  db: Database,
  cfg: Config,
  id: number,
  number: string | null
): Promise<void> {
  const path = cfg.voucherListPath?.trim()
  store(db, cfg, id, !number || !path ? NO_FLAG : flagFor(await loadVoucherList(path), number))
  reprice(db, cfg, id)
}
