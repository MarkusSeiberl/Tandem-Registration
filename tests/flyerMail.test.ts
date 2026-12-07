import { test, expect } from 'vitest'
import { openDb } from '../src/server/db'
import { buildFlyerMail, flyerGuests, flyersOfDay } from '../src/server/flyerMail'
import type { FlyerGuest } from '../src/server/flyerMail'

const DAY = '2026-11-08'

function setup() {
  const db = openDb(':memory:')
  const flyer = (name: string, email: string | null, active = 1) =>
    Number(db.prepare('INSERT INTO camera_flyers (name, email, active) VALUES (?,?,?)').run(name, email, active)
      .lastInsertRowid)
  const guest = (fields: Record<string, unknown>) => {
    const row = {
      first_name: 'Max', last_name: 'Muster', email: 'max@example.at', phone: '0664 1',
      jump_date: DAY, extra_booking: 'video', camera_flyer_id: null, load_number: null, ...fields,
    }
    const keys = Object.keys(row)
    db.prepare(`INSERT INTO registrations (${keys.join(',')}) VALUES (${keys.map(k => '@' + k).join(',')})`)
      .run(row)
  }
  return { db, flyer, guest }
}

const g = (over: Partial<FlyerGuest> = {}): FlyerGuest => ({
  firstName: 'Max', lastName: 'Muster', email: 'max@example.at', phone: '+43 664 1234',
  booking: 'video_photo', load: 1, ...over,
})

test('selects only video and video_photo guests of that flyer and day', () => {
  const { db, flyer, guest } = setup()
  const anna = flyer('Anna', 'anna@x.at')
  const ben = flyer('Ben', 'ben@x.at')
  guest({ camera_flyer_id: anna, last_name: 'Video', extra_booking: 'video' })
  guest({ camera_flyer_id: anna, last_name: 'Foto', extra_booking: 'video_photo' })
  guest({ camera_flyer_id: anna, last_name: 'Sprung', extra_booking: 'none' })
  guest({ camera_flyer_id: anna, last_name: 'Gestern', jump_date: '2026-11-07' })
  guest({ camera_flyer_id: ben, last_name: 'Ben' })
  expect(flyerGuests(db, DAY, anna).map(x => x.lastName).sort()).toEqual(['Foto', 'Video'])
  expect(flyerGuests(db, DAY, anna).find(x => x.lastName === 'Foto')!.booking).toBe('video_photo')
})

test('sorts by load with no load last, then last and first name', () => {
  const { db, flyer, guest } = setup()
  const anna = flyer('Anna', null)
  guest({ camera_flyer_id: anna, first_name: 'Z', last_name: 'Ohne', load_number: null })
  guest({ camera_flyer_id: anna, first_name: 'B', last_name: 'Berg', load_number: 2 })
  guest({ camera_flyer_id: anna, first_name: 'A', last_name: 'Berg', load_number: 2 })
  guest({ camera_flyer_id: anna, first_name: 'C', last_name: 'Zett', load_number: 1 })
  expect(flyerGuests(db, DAY, anna).map(x => `${x.firstName} ${x.lastName}`))
    .toEqual(['C Zett', 'A Berg', 'B Berg', 'Z Ohne'])
})

test('flyersOfDay includes inactive flyers and skips flyers without guests', () => {
  const { db, flyer, guest } = setup()
  const gone = flyer('Zoe', 'zoe@x.at', 0)
  flyer('Idle', 'idle@x.at')
  const anna = flyer('Anna', null)
  guest({ camera_flyer_id: gone })
  guest({ camera_flyer_id: anna })
  const day = flyersOfDay(db, DAY)
  expect(day.map(f => f.name)).toEqual(['Anna', 'Zoe'])
  expect(day[0]).toMatchObject({ id: anna, email: null })
  expect(day[1].guests).toHaveLength(1)
})

test('subject names the date and the club', () => {
  expect(buildFlyerMail('Anna Huber', [g()], DAY, 'HFSC Freistadt').subject)
    .toBe('Deine Tandemgäste vom 8.11.2026 – HFSC Freistadt')
})

test('greets with the first word of the name and counts the guests', () => {
  const { text } = buildFlyerMail('Anna Huber', [g(), g({ lastName: 'Zwei' })], DAY, 'Club')
  expect(text).toContain('Hallo Anna,')
  expect(text).toContain('hier sind deine Tandemgäste vom 8.11.2026 (2):')
})

test('plain text lists each guest as its own block, with a dash for what is missing', () => {
  const { text } = buildFlyerMail('Anna', [
    g(), g({ firstName: 'Eva', lastName: 'Leer', email: null, phone: null, booking: 'video' }),
  ], DAY, 'Club')
  expect(text).toContain(
    'Max Muster\n  E-Mail:   max@example.at\n  Telefon:  +43 664 1234\n  Gebucht:  Video + Foto\n')
  expect(text).toContain('Eva Leer\n  E-Mail:   –\n  Telefon:  –\n  Gebucht:  Video\n')
})

// Mail clients drop <style> blocks and cellpadding, so every cell carries its
// own spacing and rule; without them the columns run into each other.
test('html is a real table with spacing and a rule on every cell', () => {
  const { html } = buildFlyerMail('Anna', [
    g(), g({ firstName: 'Eva', lastName: 'Leer', email: null, phone: null, booking: 'video' }),
  ], DAY, 'Club')
  expect(html.match(/<t[dh][ >]/g) ?? []).toHaveLength(12)
  expect(html.match(/<t[dh] style="[^"]*padding:8px 16px[^"]*border-bottom:[^"]*"/g) ?? []).toHaveLength(12)
  expect(html).toMatch(/<td style="[^"]*">–<\/td>/)
  expect(html).toMatch(/<th style="[^"]*">Telefon<\/th>/)
})

test('escapes html', () => {
  const { html } = buildFlyerMail('Anna', [g({ firstName: '<b>Max</b>', lastName: 'A & "B"' })], DAY, 'Club')
  expect(html).toContain('&lt;b&gt;Max&lt;/b&gt; A &amp; &quot;B&quot;')
  expect(html).not.toContain('<b>Max')
})

test('ends with the no-reply paragraph in text and html', () => {
  const { text, html } = buildFlyerMail('Anna', [g()], DAY, 'Club')
  const noReply = 'Diese E-Mail wurde automatisch verschickt. Bitte nicht darauf antworten – ' +
    'das Postfach wird nicht gelesen.'
  expect(text.trim().endsWith(noReply)).toBe(true)
  expect(html).toContain(noReply)
  expect(text + html).not.toContain('Fragen bitte')
  expect(text).toContain('Bitte schick ihnen ihre Aufnahmen. Diese Daten sind nur dafür gedacht – bitte nicht weitergeben.')
})
