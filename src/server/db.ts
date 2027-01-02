import Database from 'better-sqlite3'

// `nativeBinding` lets us point better-sqlite3 at an explicit better_sqlite3.node
// file instead of letting the `bindings` package search the filesystem. This is
// required in the packaged .exe: pkg cannot serve a native addon out of its
// virtual /snapshot filesystem, so we ship the .node beside the exe and load it
// from that real path. In dev (nativeBinding undefined) the normal resolution runs.
export function openDb(path: string, nativeBinding?: string): Database.Database {
  const db = new Database(path, nativeBinding ? { nativeBinding } : {})
  db.pragma('journal_mode = WAL')
  db.exec(`
    CREATE TABLE IF NOT EXISTS registrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      first_name TEXT, last_name TEXT, gender TEXT, age INTEGER,
      height_cm INTEGER, weight_kg INTEGER,
      street TEXT, postal_code TEXT, city TEXT,
      email TEXT, phone TEXT, contract_pdf_filename TEXT,
      accepted_terms INTEGER,
      tandem_master_id INTEGER, load_number INTEGER, price REAL,
      payment_method TEXT, voucher_payment_method TEXT,
      voucher_number TEXT, voucher_service TEXT,
      voucher_topup INTEGER DEFAULT 0, voucher_amount REAL,
      extra_booking TEXT, weight_surcharge TEXT DEFAULT 'none',
      price_override INTEGER DEFAULT 0,
      camera_flyer_id INTEGER,
      created_at TEXT, jump_date TEXT,
      paid_at TEXT, notes TEXT, privacy_ack_at TEXT,
      voucher_redeemed_at TEXT, voucher_redeem_synced_at TEXT,
      voucher_check_status TEXT, voucher_check_detail TEXT,
      voucher_accepted INTEGER DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS tandem_masters (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, active INTEGER DEFAULT 1);
    CREATE TABLE IF NOT EXISTS camera_flyers (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, active INTEGER DEFAULT 1,
      email TEXT);
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
    -- The price list and payout rates one jump day runs on, frozen by that day's
    -- first registration. What a jump costs is a fact of the day it was flown,
    -- not of whatever the settings screen says when someone later opens the row.
    -- Who was on duty as Betriebsleiter that day. Its own table rather than a
    -- column on day_tables: a row in day_tables is what marks a day as flown
    -- (dayIsFrozen), so writing a name there would freeze the day's price list
    -- as a side effect of typing.
    CREATE TABLE IF NOT EXISTS day_manager (
      jump_date TEXT PRIMARY KEY,
      name TEXT NOT NULL
    );
    -- When a day's Tagesabschluss last went through. Recorded by the export
    -- route itself rather than read off the xlsx files: those get cleared out
    -- of the export folder after a while, and the day stays closed regardless.
    CREATE TABLE IF NOT EXISTS day_exports (
      jump_date TEXT PRIMARY KEY,
      exported_at TEXT NOT NULL
    );
    -- The Kassensturz of a day: what was counted in the cash box and read off
    -- the card terminal at closing, and why it differs if it does. NULL means
    -- the till was not counted, which is not the same as counting 0.
    CREATE TABLE IF NOT EXISTS day_close (
      jump_date TEXT PRIMARY KEY,
      counted_cash REAL,
      counted_card REAL,
      note TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );
    -- The last attempt to mail a camera flyer their guests of a day. A failure
    -- after a success keeps sent_at and guest_count, so a day closed again
    -- still knows the flyer already has a mail.
    CREATE TABLE IF NOT EXISTS flyer_mails (
      jump_date TEXT NOT NULL,
      flyer_id INTEGER NOT NULL,
      sent_at TEXT,
      guest_count INTEGER NOT NULL,
      error TEXT,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (jump_date, flyer_id)
    );
    CREATE TABLE IF NOT EXISTS day_tables (
      jump_date TEXT PRIMARY KEY,
      prices TEXT NOT NULL,
      payouts TEXT NOT NULL
    );
  `)
  migrate(db)
  return db
}

// The CREATE TABLE above only ever runs on a fresh file — IF NOT EXISTS makes it
// a no-op against a database that already has the table, so schema changes would
// otherwise never reach an existing tandem.db. Every column added after the
// initial release therefore has to be applied here as well. Both steps are
// idempotent (guarded by the live column list), so this runs on every startup.
function migrate(db: Database.Database): void {
  const columns = () =>
    new Set((db.pragma('table_info(registrations)') as { name: string }[]).map(c => c.name))

  const existing = columns()
  const added: [string, string][] = [
    ['gender', 'TEXT'],
    ['height_cm', 'INTEGER'],
    ['street', 'TEXT'],
    ['postal_code', 'TEXT'],
    ['city', 'TEXT'],
    ['voucher_number', 'TEXT'],
    ['contract_pdf_filename', 'TEXT'],
    ['voucher_service', 'TEXT'],
    ['weight_surcharge', "TEXT DEFAULT 'none'"],
    ['price_override', 'INTEGER DEFAULT 0'],
    ['voucher_payment_method', 'TEXT'],
    // NULL means "not collected yet" — no default, so existing rows stay open
    // instead of appearing as paid without anyone having taken the money.
    ['paid_at', 'TEXT'],
    ['notes', 'TEXT'],
    // NULL on a migrated row means "registered before the acknowledgement
    // existed", not "the guest refused" — the two must stay distinguishable.
    ['privacy_ack_at', 'TEXT'],
    // When we decided the voucher was used, and when that reached the club's
    // Excel file. Both NULL on an old row: it predates the voucher check.
    ['voucher_redeemed_at', 'TEXT'],
    ['voucher_redeem_synced_at', 'TEXT'],
    // Whether the guest pays the rise since the voucher was bought, and what the
    // club's list said the voucher was paid for. 0/NULL on a migrated row means
    // the club ate that rise, which is exactly how it worked until now.
    ['voucher_topup', 'INTEGER DEFAULT 0'],
    ['voucher_amount', 'REAL'],
    // The club list's verdict on the number, for the ⚠ in the manifest list.
    // NULL on a migrated row: the next list load checks it if it is still open.
    ['voucher_check_status', 'TEXT'],
    ['voucher_check_detail', 'TEXT'],
    // The operator honours a voucher the club's list rejects. 0 on a migrated
    // row: nobody has made that call for it yet.
    ['voucher_accepted', 'INTEGER DEFAULT 0'],
    // File name of the guest's photo in the photos folder. NULL = no photo.
    ['photo_filename', 'TEXT'],
    // The service the club list's Art names for the row's number, whatever the
    // verdict; the manifest prefills the booking from it and warns on a mismatch.
    // NULL = no number, no list, no matching entry, or an Art that maps to nothing.
    ['voucher_list_service', 'TEXT'],
    // The date the club list gives the row's voucher (AusstellDat, else
    // EinzahlDat), which the top-up exemption counts from. NULL = no number,
    // no list, no matching entry, or neither date in the list.
    ['voucher_dated_on', 'TEXT'],
    // Whether the row's voucher pays no top-up, as resolved from that date and
    // the setting. Kept current on open rows, left alone once collected. NULL on
    // a migrated row counts as not exempt, which is how it was charged.
    ['voucher_topup_exempt', 'INTEGER'],
    // Whether the Gutschein-Leistung was picked in the manifest (1) or follows
    // the club's list, else Sprung (0/NULL). A picked one is never overwritten.
    ['voucher_service_chosen', 'INTEGER'],
  ]
  for (const [name, type] of added) {
    if (!existing.has(name)) db.exec(`ALTER TABLE registrations ADD COLUMN ${name} ${type}`)
  }
  // Before the column, a service on a row was either picked or the list's own
  // Art, and the two cannot be told apart: both count as picked, so nothing an
  // operator saw changes under them.
  if (!existing.has('voucher_service_chosen')) {
    db.exec('UPDATE registrations SET voucher_service_chosen=1 WHERE voucher_service IS NOT NULL')
  }

  // `address` was replaced by street/postal_code/city, and `signature_png` by
  // contract_pdf_filename (a generated PDF replaces the raw signature image).
  // Dropping both gives a migrated database the same column set as a freshly
  // created one.
  if (existing.has('address')) db.exec('ALTER TABLE registrations DROP COLUMN address')
  if (existing.has('signature_png')) db.exec('ALTER TABLE registrations DROP COLUMN signature_png')

  // Where a flyer gets the contacts of the guests they filmed. NULL on a
  // migrated row: flyers added before this column existed have no email yet.
  const flyerColumns = new Set(
    (db.pragma('table_info(camera_flyers)') as { name: string }[]).map(c => c.name))
  if (!flyerColumns.has('email')) db.exec('ALTER TABLE camera_flyers ADD COLUMN email TEXT')
}
