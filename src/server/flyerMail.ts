import type { Database } from 'better-sqlite3'

// What a camera flyer needs to send one guest their recording. Built from the
// same rule as payouts.ts: a guest counts for a flyer only with video booked.
export interface FlyerGuest {
  firstName: string
  lastName: string
  email: string | null
  phone: string | null
  booking: 'video' | 'video_photo'
  load: number | null
}

export interface FlyerOfDay {
  id: number
  name: string
  email: string | null
  guests: FlyerGuest[]
}

const BOOKING_LABELS: Record<FlyerGuest['booking'], string> = {
  video: 'Video',
  video_photo: 'Video + Foto',
}

const NO_VALUE = '–'

const GUEST_SQL = `
  SELECT first_name, last_name, email, phone, extra_booking, load_number
  FROM registrations
  WHERE jump_date = ? AND camera_flyer_id = ? AND extra_booking IN ('video', 'video_photo')
  ORDER BY load_number IS NULL, load_number, last_name COLLATE NOCASE, first_name COLLATE NOCASE`

const blankToNull = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() !== '' ? v.trim() : null

export function flyerGuests(db: Database, date: string, flyerId: number): FlyerGuest[] {
  return (db.prepare(GUEST_SQL).all(date, flyerId) as any[]).map(r => ({
    firstName: r.first_name ?? '',
    lastName: r.last_name ?? '',
    email: blankToNull(r.email),
    phone: blankToNull(r.phone),
    booking: r.extra_booking,
    load: r.load_number ?? null,
  }))
}

/**
 * Every flyer who filmed a guest on `date`, by name. Inactive flyers count
 * too: a flyer removed from Crew afterwards still filmed those guests.
 */
export function flyersOfDay(db: Database, date: string): FlyerOfDay[] {
  const flyers = db.prepare(`
    SELECT DISTINCT f.id, f.name, f.email
    FROM camera_flyers f JOIN registrations r ON r.camera_flyer_id = f.id
    WHERE r.jump_date = ? AND r.extra_booking IN ('video', 'video_photo')
    ORDER BY f.name COLLATE NOCASE`).all(date) as { id: number; name: string; email: string | null }[]
  return flyers.map(f => ({ ...f, email: blankToNull(f.email), guests: flyerGuests(db, date, f.id) }))
}

/** 2026-11-08 → 8.11.2026 */
function shortDate(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  return `${d}.${m}.${y}`
}

const escapeHtml = (s: string) => s
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;')

const PLEASE = 'Bitte schick ihnen ihre Aufnahmen. Diese Daten sind nur dafür gedacht – bitte nicht weitergeben.'
// Nobody reads the sending account's inbox, so a reply would go nowhere.
const NO_REPLY = 'Diese E-Mail wurde automatisch verschickt. Bitte nicht darauf antworten – ' +
  'das Postfach wird nicht gelesen.'

// Mail clients drop <style> blocks and often cellpadding too, so each cell
// carries its own spacing and rule. Without them the columns run together.
const CELL = 'padding:8px 16px 8px 0;border-bottom:1px solid #ddd;text-align:left;vertical-align:top;' +
  'white-space:nowrap'
const HEAD_CELL = `${CELL};border-bottom:2px solid #999;font-weight:bold`

export function buildFlyerMail(
  flyerName: string, guests: FlyerGuest[], date: string, senderName: string,
): { subject: string; text: string; html: string } {
  const day = shortDate(date)
  const firstName = flyerName.trim().split(/\s+/)[0] ?? ''
  const intro = `hier sind deine Tandemgäste vom ${day} (${guests.length}):`
  const cells = (x: FlyerGuest) => [
    `${x.firstName} ${x.lastName}`.trim(), x.email ?? NO_VALUE, x.phone ?? NO_VALUE, BOOKING_LABELS[x.booking],
  ]

  // Plain text has no columns to line up in a proportional font, so each
  // guest is a small block of labelled lines instead.
  const textGuest = (x: FlyerGuest) => {
    const [name, email, phone, booking] = cells(x)
    return `${name}\n  E-Mail:   ${email}\n  Telefon:  ${phone}\n  Gebucht:  ${booking}\n`
  }
  const text = [
    `Hallo ${firstName},`, '', intro, '',
    ...guests.map(textGuest),
    PLEASE, '', NO_REPLY, '',
  ].join('\n')

  const head = ['Name', 'E-Mail', 'Telefon', 'Gebucht'].map(h => `<th style="${HEAD_CELL}">${h}</th>`).join('')
  const rows = guests
    .map(x => `<tr>${cells(x).map(c => `<td style="${CELL}">${escapeHtml(c)}</td>`).join('')}</tr>`)
    .join('\n')
  const html = `<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#222">
<p>Hallo ${escapeHtml(firstName)},</p>
<p>${escapeHtml(intro)}</p>
<table cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;margin:8px 0 16px">
<thead><tr>${head}</tr></thead><tbody>
${rows}
</tbody></table>
<p>${escapeHtml(PLEASE)}</p>
<p style="color:#666">${escapeHtml(NO_REPLY)}</p>
</body></html>`

  return { subject: `Deine Tandemgäste vom ${day} – ${senderName}`, text, html }
}
