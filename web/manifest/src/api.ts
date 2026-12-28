// All API calls use ABSOLUTE root paths (e.g. fetch('/api/registrations')) so that
// they hit the Node server root, not the '/manifest' static prefix this app is served from.
// The optional apiBase (hidden operator setting) is prepended so the manifest PC can be
// pointed at a different server without a rebuild. Mirrors web/guest/src/api.ts.

import type { VoucherCheck, VoucherStatus } from './voucher'
import type { TopupFree } from './pricing'
export type { VoucherCheck } from './voucher'

const API_BASE_KEY = 'apiBase'

export function getApiBase(): string {
  try {
    return window.localStorage.getItem(API_BASE_KEY) ?? ''
  } catch {
    return ''
  }
}

export function setApiBase(base: string): void {
  try {
    if (base.trim() === '') {
      window.localStorage.removeItem(API_BASE_KEY)
    } else {
      window.localStorage.setItem(API_BASE_KEY, base.trim())
    }
  } catch {
    // ignore storage errors (e.g. private mode)
  }
}

function apiUrl(rootPath: string): string {
  return `${getApiBase()}${rootPath}`
}

export type Gender = 'male' | 'female' | 'diverse'
export type PaymentMethod = 'voucher' | 'cash' | 'card'
export type ExtraBooking = 'none' | 'video' | 'video_photo'
export type VoucherService = 'jump' | 'jump_video' | 'jump_video_photo'
// How a voucher guest paid the difference — a voucher itself moves no money.
export type CollectedVia = 'cash' | 'card'
export type WeightSurcharge = 'none' | 'over_90' | 'over_100'

export interface Prices {
  jump: number
  video: number
  video_photo: number
  weight_over_90: number
  weight_over_100: number
}

// Was der Verein pro Sprung an Tandemmaster und Kameraflieger auszahlt.
export interface Payouts {
  tandem_master: number
  video: number
  video_photo: number
  weight_over_90: number
  weight_over_100: number
}

export interface Registration {
  id: number
  first_name: string
  last_name: string
  gender: Gender | null
  age: number
  height_cm: number | null
  weight_kg: number
  street: string
  postal_code: string
  city: string
  email: string
  phone: string
  contract_pdf_filename: string | null
  // The guest photo taken on the club phone for the Urkunde; null when there is none.
  photo_filename: string | null
  accepted_terms: number
  tandem_master_id: number | null
  load_number: number | null
  price: number | null
  payment_method: PaymentMethod | null
  voucher_payment_method: CollectedVia | null
  voucher_number: string | null
  voucher_service: VoucherService | null
  // Ob der Gast die Preissteigerung seit dem Kauf des Gutscheins zahlt, und was
  // die Gutscheinliste als bezahlten Betrag ausweist.
  voucher_topup: number | null
  voucher_amount: number | null
  extra_booking: ExtraBooking | null
  weight_surcharge: WeightSurcharge | null
  price_override: number | null
  camera_flyer_id: number | null
  created_at: string
  jump_date: string
  // NULL heißt: noch nicht kassiert. Sonst der Zeitpunkt, den der Server gesetzt hat.
  paid_at: string | null
  // Freitext des Manifests zu Sondervereinbarungen.
  notes: string | null
  // Wann der Gast die Datenschutzinformation bestätigt hat. NULL bei Zeilen aus
  // der Zeit davor — das heißt nicht, dass jemand abgelehnt hätte.
  privacy_ack_at: string | null
  // Wann wir entschieden haben, dass der Gutschein eingelöst ist, und wann das
  // in der Gutscheinliste des Vereins angekommen ist.
  voucher_redeemed_at: string | null
  voucher_redeem_synced_at: string | null
  // What the club's voucher list says about the number, when there is something
  // to warn about; the detail is the redemption date or the cancellation text.
  voucher_check_status: Exclude<VoucherStatus, 'ok'> | null
  voucher_check_detail: string | null
  // The service the club list's Art names for the number, whatever the verdict.
  voucher_list_service: VoucherService | null
  // The date the club list gives the voucher (AusstellDat, else EinzahlDat),
  // and whether the server resolved it as paying no top-up. Both written by
  // the server only; a collected row keeps the exemption it was collected under.
  voucher_dated_on: string | null
  voucher_topup_exempt: number | null
  // 1 when the operator honours a voucher the list rejects; only then does a
  // rejected voucher take anything off the bill.
  voucher_accepted: number
}

export interface StammdatenItem {
  id: number
  name: string
  // Camera flyers only; null when none was entered.
  email?: string | null
}

export type ManifestLayout = 'table' | 'cards'

export interface Settings {
  exportDir: string
  contractText: string
  privacyText: string
  jumpLocation: string
  backupDir: string
  voucherListPath: string
  prices: Prices
  payouts: Payouts
  /** Read-only view of the mail account; the app password never comes back. */
  mail: MailSettings
  manifestLayout: ManifestLayout
  voucherTopupFree: TopupFree
}

export interface MailSettings {
  address: string
  senderName: string
  hasPassword: boolean
  /** Only the manifest PC may change the mail account. */
  editable: boolean
}

export interface ManifestPatch {
  tandem_master_id?: number | null
  load_number?: number | null
  // Only sent for a manual correction — otherwise the server derives the price
  // from the price table and `price_override: 0` hands control back to it.
  price?: number | null
  price_override?: 0 | 1
  // null: back to no payment yet (a voucher removed with no till picked).
  payment_method?: PaymentMethod | null
  voucher_payment_method?: CollectedVia | null
  voucher_number?: string | null
  voucher_service?: VoucherService | null
  voucher_topup?: 0 | 1
  voucher_amount?: number | null
  voucher_accepted?: 0 | 1
  extra_booking?: ExtraBooking
  weight_surcharge?: WeightSurcharge
  camera_flyer_id?: number | null
  // Ein Schalter, kein Zeitpunkt — den Zeitstempel setzt der Server.
  paid?: boolean
  notes?: string | null
}

export interface ExportResult {
  path: string
  count: number
  redemptionsWritten: number
  redemptionsPending: number
  redemptionsInvalid: number
}

export interface BackupResult {
  path: string
}

async function asJson<T>(res: Response): Promise<T> {
  return (await res.json()) as T
}

async function errorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { error?: string; errors?: string[] }
    return data.error ?? data.errors?.join(', ') ?? fallback
  } catch {
    return fallback
  }
}

export async function list(date: string): Promise<Registration[]> {
  const res = await fetch(apiUrl(`/api/registrations?date=${encodeURIComponent(date)}`))
  if (!res.ok) throw new Error('Registrierungen konnten nicht geladen werden')
  return asJson<Registration[]>(res)
}

export async function patch(id: number, fields: ManifestPatch): Promise<Registration> {
  const res = await fetch(apiUrl(`/api/registrations/${id}`), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(fields),
  })
  if (!res.ok) throw new Error(await errorMessage(res, 'Speichern fehlgeschlagen'))
  return asJson<Registration>(res)
}

export async function remove(id: number): Promise<void> {
  const res = await fetch(apiUrl(`/api/registrations/${id}`), { method: 'DELETE' })
  if (!res.ok) throw new Error('Löschen fehlgeschlagen')
}

export async function checkVoucher(number: string): Promise<VoucherCheck> {
  const res = await fetch(apiUrl(`/api/voucher?number=${encodeURIComponent(number)}`))
  if (!res.ok) throw new Error('Gutschein konnte nicht geprüft werden')
  return asJson<VoucherCheck>(res)
}

type StammdatenKind = 'masters' | 'flyers'

async function listKind(kind: StammdatenKind): Promise<StammdatenItem[]> {
  const res = await fetch(apiUrl(`/api/${kind}`))
  if (!res.ok) throw new Error('Liste konnte nicht geladen werden')
  return asJson<StammdatenItem[]>(res)
}

async function addKind(kind: StammdatenKind, name: string, email?: string): Promise<{ id: number }> {
  const res = await fetch(apiUrl(`/api/${kind}`), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(email === undefined ? { name } : { name, email }),
  })
  if (!res.ok) throw new Error(await errorMessage(res, 'Anlegen fehlgeschlagen'))
  return asJson<{ id: number }>(res)
}

async function updateKind(
  kind: StammdatenKind,
  id: number,
  fields: { name: string; email?: string },
): Promise<StammdatenItem> {
  const res = await fetch(apiUrl(`/api/${kind}/${id}`), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(fields),
  })
  if (!res.ok) throw new Error(await errorMessage(res, 'Speichern fehlgeschlagen'))
  return asJson<StammdatenItem>(res)
}

async function removeKind(kind: StammdatenKind, id: number): Promise<void> {
  const res = await fetch(apiUrl(`/api/${kind}/${id}`), { method: 'DELETE' })
  if (!res.ok) throw new Error('Löschen fehlgeschlagen')
}

export const masters = () => listKind('masters')
export const addMaster = (name: string) => addKind('masters', name)
export const updateMaster = (id: number, name: string) => updateKind('masters', id, { name })
export const deleteMaster = (id: number) => removeKind('masters', id)

export const flyers = () => listKind('flyers')
export const addFlyer = (name: string, email?: string) => addKind('flyers', name, email)
export const updateFlyer = (id: number, name: string, email: string) =>
  updateKind('flyers', id, { name, email })
export const deleteFlyer = (id: number) => removeKind('flyers', id)

export async function getSettings(): Promise<Settings> {
  const res = await fetch(apiUrl('/api/settings'))
  if (!res.ok) throw new Error('Einstellungen konnten nicht geladen werden')
  return asJson<Settings>(res)
}

export async function putSettings(fields: Partial<Settings>): Promise<Settings> {
  const res = await fetch(apiUrl('/api/settings'), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(fields),
  })
  if (!res.ok) throw new Error('Einstellungen konnten nicht gespeichert werden')
  return asJson<Settings>(res)
}

// What the operator is looking for, and what the server found at a path it was
// asked about. Both mirror src/server/routes/{pickPath,paths}.ts.
export type PickKind = 'directory' | 'excel-file'
export type PathState = 'ok' | 'missing' | 'wrong-type'
export type PathField = 'exportDir' | 'backupDir' | 'voucherListPath'
export type PathChecks = Partial<Record<PathField, PathState>>

// The dialog opens on the server's desktop, so the server decides whether this
// caller may have it. Any failure means "no picker" — the text field alone is a
// working screen, an error banner about a convenience feature is not.
export async function pickerAvailable(): Promise<boolean> {
  try {
    const res = await fetch(apiUrl('/api/pick-path'))
    if (!res.ok) return false
    return (await asJson<{ available: boolean }>(res)).available === true
  } catch {
    return false
  }
}

// Resolves with null when the operator closed the dialog without choosing.
export async function pickPath(kind: PickKind, current: string): Promise<string | null> {
  const res = await fetch(apiUrl('/api/pick-path'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind, current }),
  })
  if (!res.ok) throw new Error(await errorMessage(res, 'Auswahl fehlgeschlagen'))
  return (await asJson<{ path: string | null }>(res)).path ?? null
}

// Advisory. A server that cannot answer simply produces no warnings.
export async function checkPaths(fields: Partial<Record<PathField, string>>): Promise<PathChecks> {
  try {
    const res = await fetch(apiUrl('/api/paths/check'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fields),
    })
    if (!res.ok) return {}
    return asJson<PathChecks>(res)
  } catch {
    return {}
  }
}

export function contractPdfUrl(id: number): string {
  return apiUrl(`/api/registrations/${id}/contract.pdf`)
}

// The version is the stored file name, new for every upload: a browser reuses an
// image it already decoded for the same URL, so a retake needs a new one.
export function photoUrl(id: number, version: string): string {
  return apiUrl(`/api/registrations/${id}/photo.jpg?v=${encodeURIComponent(version)}`)
}

export async function removePhoto(id: number): Promise<void> {
  const res = await fetch(apiUrl(`/api/registrations/${id}/photo`), { method: 'DELETE' })
  if (!res.ok) throw new Error(await errorMessage(res, 'Foto entfernen fehlgeschlagen'))
}

export function urkundePdfUrl(id: number): string {
  return apiUrl(`/api/registrations/${id}/urkunde.pdf`)
}

// What the server reports while a Tagesabschluss runs, matched on `run`.
export type ExportProgress =
  | { run: string; date: string; phase: 'vouchers'; done: number; total: number }
  | { run: string; date: string; phase: 'sheet' }

/** `runId` makes the server report this run's progress over /api/events. */
export async function exportDay(date: string, runId?: string): Promise<ExportResult> {
  const run = runId === undefined ? '' : `&run=${encodeURIComponent(runId)}`
  const res = await fetch(apiUrl(`/api/export?date=${encodeURIComponent(date)}${run}`), {
    method: 'POST',
  })
  if (!res.ok) throw new Error(await errorMessage(res, 'Export fehlgeschlagen'))
  return asJson<ExportResult>(res)
}

export async function createBackup(): Promise<BackupResult> {
  const res = await fetch(apiUrl('/api/backup'), { method: 'POST' })
  if (!res.ok) throw new Error(await errorMessage(res, 'Backup fehlgeschlagen'))
  return asJson<BackupResult>(res)
}

export async function pendingRedemptions(date: string): Promise<{ count: number }> {
  const res = await fetch(apiUrl(`/api/voucher/pending?date=${encodeURIComponent(date)}`))
  if (!res.ok) throw new Error('Offene Einlösungen konnten nicht geladen werden')
  return asJson<{ count: number }>(res)
}

// What one jump day runs on: the price list and payout rates frozen by that
// day's first registration, plus what the settings say right now, so a screen
// can tell the operator that the two have parted ways.
export interface DayTables {
  prices: Prices
  payouts: Payouts
  /** False for a day nobody has registered on yet — it is quoted, not settled. */
  frozen: boolean
  current: { prices: Prices; payouts: Payouts }
  /** The current top-up rule; not frozen with the day. */
  voucherTopupFree: TopupFree
}

export async function dayTables(date: string): Promise<DayTables> {
  const res = await fetch(apiUrl(`/api/day-tables/${encodeURIComponent(date)}`))
  if (!res.ok) throw new Error(await errorMessage(res, 'Tagespreise konnten nicht geladen werden'))
  return asJson<DayTables>(res)
}

// Whether this client may stop the server: only the machine it runs on, and only
// a build that owns its process (the packaged exe). The manifest has no login and
// every device on the club WLAN can open it, so the answer is the server's.
export async function shutdownAllowed(): Promise<{ allowed: boolean }> {
  const res = await fetch(apiUrl('/api/shutdown-allowed'))
  if (!res.ok) throw new Error('Status des Beenden-Buttons konnte nicht geladen werden')
  return asJson<{ allowed: boolean }>(res)
}

/** Ends the program — for the guest tablets as well. Ask the operator first. */
export async function shutdownApp(): Promise<void> {
  const res = await fetch(apiUrl('/api/shutdown'), { method: 'POST' })
  if (!res.ok) throw new Error(await errorMessage(res, 'Beenden fehlgeschlagen'))
}

// Who was on duty as Betriebsleiter on one jump day. Stored against the date
// rather than in the settings, so the export of a day flown weeks ago still
// names whoever was there then. '' means nobody named one.
export async function dayManager(date: string): Promise<{ name: string }> {
  const res = await fetch(apiUrl(`/api/day-manager/${encodeURIComponent(date)}`))
  if (!res.ok) throw new Error(await errorMessage(res, 'Betriebsleiter konnte nicht geladen werden'))
  return asJson<{ name: string }>(res)
}

/** Answers with the stored name, which is the trimmed one — '' clears the day. */
export async function saveDayManager(date: string, name: string): Promise<{ name: string }> {
  const res = await fetch(apiUrl(`/api/day-manager/${encodeURIComponent(date)}`), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  })
  if (!res.ok) throw new Error(await errorMessage(res, 'Betriebsleiter speichern fehlgeschlagen'))
  return asJson<{ name: string }>(res)
}

// The Kassensturz of a day. null is "not counted", which is not the same as 0.
export interface DayCloseDraft {
  countedCash: number | null
  countedCard: number | null
  note: string
}

export interface DayCloseState extends DayCloseDraft {
  /** When this day's Tagesabschluss last went through; null if never. */
  exportedAt: string | null
}

export async function dayClose(date: string): Promise<DayCloseState> {
  const res = await fetch(apiUrl(`/api/day-close/${encodeURIComponent(date)}`))
  if (!res.ok) throw new Error(await errorMessage(res, 'Kassensturz konnte nicht geladen werden'))
  return asJson<DayCloseState>(res)
}

export async function saveDayClose(date: string, draft: DayCloseDraft): Promise<DayCloseState> {
  const res = await fetch(apiUrl(`/api/day-close/${encodeURIComponent(date)}`), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(draft),
  })
  if (!res.ok) throw new Error(await errorMessage(res, 'Kassensturz speichern fehlgeschlagen'))
  return asJson<DayCloseState>(res)
}

// --- camera flyer mail -------------------------------------------------------
// Mirrors src/server/routes/settings.ts and src/server/routes/flyerMails.ts.

export interface MailSettingsInput {
  address: string
  senderName: string
  /** Left out (or empty) keeps the stored password. */
  appPassword?: string
  /** Together with an empty address switches mail off. */
  clearPassword?: boolean
}

export async function saveMailSettings(mail: MailSettingsInput): Promise<Settings> {
  const res = await fetch(apiUrl('/api/settings'), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mail }),
  })
  if (!res.ok) throw new Error(await errorMessage(res, 'E-Mail-Einstellungen speichern fehlgeschlagen'))
  return asJson<Settings>(res)
}

/** Sends a test mail to the account itself; typed values win over stored ones. */
export async function sendTestMail(values: { address?: string; appPassword?: string } = {}): Promise<void> {
  const res = await fetch(apiUrl('/api/mail/test'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(values),
  })
  if (!res.ok) throw new Error(await errorMessage(res, 'Testmail fehlgeschlagen'))
}

export interface FlyerMailState {
  id: number
  name: string
  email: string | null
  guests: { name: string }[]
  /** When the last successful mail went out; null when none did. */
  sentAt: string | null
  /** Guests in that successful mail. */
  sentGuestCount: number | null
  /** Why the last attempt failed; null when it did not. */
  error: string | null
}

export interface FlyerMailsOfDay {
  configured: boolean
  flyers: FlyerMailState[]
}

export async function flyerMails(date: string): Promise<FlyerMailsOfDay> {
  const res = await fetch(apiUrl(`/api/flyer-mails/${encodeURIComponent(date)}`))
  if (!res.ok) throw new Error(await errorMessage(res, 'Kameraflieger konnten nicht geladen werden'))
  return asJson<FlyerMailsOfDay>(res)
}

export async function sendFlyerMail(date: string, flyerId: number): Promise<{ sentAt: string }> {
  const res = await fetch(apiUrl(`/api/flyer-mails/${encodeURIComponent(date)}/${flyerId}`), { method: 'POST' })
  if (!res.ok) throw new Error(await errorMessage(res, 'Senden fehlgeschlagen'))
  return asJson<{ sentAt: string }>(res)
}

// Copies today's settings onto one day and re-prices its registrations, apart
// from those carrying a manual correction.
export async function repriceDay(date: string): Promise<{ updated: number }> {
  const res = await fetch(apiUrl(`/api/day-tables/${encodeURIComponent(date)}/reprice`), {
    method: 'POST',
  })
  if (!res.ok) throw new Error(await errorMessage(res, 'Preise übernehmen fehlgeschlagen'))
  return asJson<{ updated: number }>(res)
}

export type UpdatePhase =
  | 'disabled' | 'idle' | 'checking' | 'up-to-date' | 'check-failed'
  | 'available' | 'downloading' | 'verifying' | 'ready'
  | 'download-failed' | 'installing' | 'install-failed'

export interface UpdateStatus {
  phase: UpdatePhase
  currentVersion: string
  latestVersion: string | null
  notes: string | null
  downloadedBytes: number
  totalBytes: number
  error: string | null
  checkedAt: string | null
  /** Whether THIS client may act — true only on the machine the server runs on. */
  allowed: boolean
  promptPending: boolean
  openToday: number
}

export async function getUpdateStatus(): Promise<UpdateStatus> {
  const res = await fetch(apiUrl('/api/update/status'))
  if (!res.ok) throw new Error('Update-Status nicht abrufbar')
  return res.json() as Promise<UpdateStatus>
}

async function updateAction(rootPath: string): Promise<void> {
  const res = await fetch(apiUrl(rootPath), { method: 'POST' })
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string }
    throw new Error(body.error ?? 'Aktion fehlgeschlagen')
  }
}

export const checkForUpdate = () => updateAction('/api/update/check')
export const startUpdateDownload = () => updateAction('/api/update/download')
export const installUpdate = () => updateAction('/api/update/install')
export const markUpdatePromptSeen = () => updateAction('/api/update/prompt-seen')

/**
 * Used while waiting for the restarted server to come back. Not /api/health:
 * the old process keeps answering that for a moment while it shuts down
 * (src/server/update/install.ts), and a reload against it lands on a server
 * about to vanish. The old process reports `installing` until it is gone, and
 * `ready` for the instant before it says so; a freshly started one reports
 * neither, whether the new version came up or the old one was restored.
 */
export async function restartFinished(): Promise<boolean> {
  try {
    const res = await fetch(apiUrl('/api/update/status'), { cache: 'no-store' })
    if (!res.ok) return false
    const status = (await res.json()) as Partial<UpdateStatus>
    return status.phase !== 'installing' && status.phase !== 'ready'
  } catch {
    return false
  }
}

// A seam, not a wrapper for its own sake: jsdom makes window.location
// non-configurable, so a test cannot spy on it. Going through here lets the
// update screen's restart path be tested like any other api call.
export function reloadPage(): void {
  window.location.reload()
}

// How many tandems each day of one month had, how many of them have not paid
// yet, and whether its Tagesabschluss went through, for the calendar on the
// Übersicht. `month` is YYYY-MM; days without a registration are left out.
export interface CalendarDay {
  date: string
  count: number
  open: number
  exported: boolean
}

export async function calendar(month: string): Promise<CalendarDay[]> {
  const res = await fetch(apiUrl(`/api/calendar/${encodeURIComponent(month)}`))
  if (!res.ok) throw new Error(await errorMessage(res, 'Kalender konnte nicht geladen werden'))
  return (await asJson<{ days: CalendarDay[] }>(res)).days
}

// The yearly report on the Statistik page. Mirrors src/server/stats.ts — the
// manifest is a separate build and cannot import from the server.
export interface DayCount {
  date: string
  count: number
}

export interface MasterStats {
  /** null: registrations without a tandem master. */
  name: string | null
  tandems: number
  days: number
  bestDay: DayCount
  video: number
  /** Tandems in the comparison period, null without one. */
  previous: number | null
}

export interface FlyerStats {
  /** null: video booked, but no camera flyer entered. */
  name: string | null
  jumps: number
  days: number
  bestDay: DayCount
  videoPhoto: number
}

export interface JumpTotals {
  tandems: number
  jumpDays: number
  video: number
  voucher: number
  /** Tandems per month, January first. */
  months: number[]
}

export interface Comparison {
  year: number
  /** 'MM-DD' the previous year was cut at, or null for the whole year. */
  asOf: string | null
}

export interface JumpStats extends JumpTotals {
  year: number
  years: number[]
  firstDay: string | null
  lastDay: string | null
  busiestDay: DayCount | null
  monthDays: number[]
  /** Monday first. */
  weekdays: { tandems: number; days: number }[]
  services: { none: number; video: number; video_photo: number }
  masters: MasterStats[]
  flyers: FlyerStats[]
  gender: { female: number; male: number; diverse: number }
  /** <18, 18–25, 26–35, 36–50, 51–65, >65. */
  ageGroups: number[]
  cities: { city: string; count: number }[]
  previous: JumpTotals | null
  comparedTo: Comparison | null
}

export interface MoneyTotals {
  collected: number
  voucherValue: number
  /** Collected per month, January first. */
  months: number[]
}

export interface MoneyStats extends MoneyTotals {
  year: number
  tills: { cash: number; card: number; unrecorded: number }
  /** Redeemed vouchers against what was paid for them; unknown: no price on the list. */
  vouchers: { count: number; value: number; paid: number; unknown: number }
  previous: MoneyTotals | null
  comparedTo: Comparison | null
}

export async function statistik(year: number): Promise<JumpStats> {
  const res = await fetch(apiUrl(`/api/stats?year=${year}`))
  if (!res.ok) throw new Error(await errorMessage(res, 'Statistik konnte nicht geladen werden'))
  return asJson<JumpStats>(res)
}

/** The yearly report as a PDF; `withMoney` adds the takings (honoured on the manifest PC only). */
export function statistikPdfUrl(year: number, withMoney: boolean): string {
  return apiUrl(`/api/stats/report.pdf?year=${year}${withMoney ? '&money=1' : ''}`)
}

/** null: this device is not the manifest PC, and money is not shown on it. */
export async function statistikMoney(year: number): Promise<MoneyStats | null> {
  const res = await fetch(apiUrl(`/api/stats/money?year=${year}`))
  if (res.status === 403) return null
  if (!res.ok) throw new Error(await errorMessage(res, 'Umsatz konnte nicht geladen werden'))
  return asJson<MoneyStats>(res)
}
