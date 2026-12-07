import { test, expect } from 'vitest'
import { testServer } from './helpers/testServer'
import { mailErrorMessage } from '../src/server/mailer'
import type { MailerFactory, OutgoingMail } from '../src/server/mailer'

const DAY = '2026-11-08'
const TABLET = '192.168.0.42'
const MAIL = { address: 'club@gmail.com', appPassword: 'secretpass', senderName: 'HFSC Freistadt' }

/** A mailer that records what it was asked to send, or fails with `fail`. */
function fakeMailer() {
  const sent: { login: typeof MAIL; mail: OutgoingMail }[] = []
  let fail: (Error & { code?: string; responseCode?: number }) | null = null
  const factory: MailerFactory = (login) => ({
    async send(mail) {
      if (fail) throw fail
      sent.push({ login: { ...login }, mail })
    },
  })
  return { sent, factory, failWith: (e: typeof fail) => { fail = e } }
}

function setup(mail = MAIL) {
  const fake = fakeMailer()
  const ctx = testServer({ mail: { ...mail } }, undefined, undefined, undefined, undefined, undefined, fake.factory)
  const flyer = (name: string, email: string | null) =>
    Number(ctx.db.prepare('INSERT INTO camera_flyers (name, email) VALUES (?,?)').run(name, email).lastInsertRowid)
  const guest = (flyerId: number, last = 'Muster') => ctx.db.prepare(`
    INSERT INTO registrations (first_name, last_name, email, phone, jump_date, extra_booking, camera_flyer_id)
    VALUES ('Max', ?, 'max@example.at', '0664', ?, 'video', ?)`).run(last, DAY, flyerId)
  const record = (flyerId: number) =>
    ctx.db.prepare('SELECT * FROM flyer_mails WHERE jump_date=? AND flyer_id=?').get(DAY, flyerId) as any
  return { ...ctx, ...fake, flyer, guest, record }
}

const error = (message: string, fields: Record<string, unknown>) => Object.assign(new Error(message), fields)

test('flyer_mails exists after openDb', () => {
  const { db } = setup()
  expect(() => db.prepare('SELECT jump_date, flyer_id, sent_at, guest_count, error, updated_at FROM flyer_mails').all())
    .not.toThrow()
})

test('GET lists the day\'s flyers with their guests and sent state', async () => {
  const { app, flyer, guest } = setup()
  const ben = flyer('Ben', 'ben@x.at')
  const anna = flyer('Anna', null)
  guest(ben, 'Eins'); guest(ben, 'Zwei'); guest(anna)
  await app.inject({ method: 'POST', url: `/api/flyer-mails/${DAY}/${ben}` })
  const res = await app.inject({ method: 'GET', url: `/api/flyer-mails/${DAY}` })
  expect(res.statusCode).toBe(200)
  const body = res.json()
  expect(body.configured).toBe(true)
  expect(body.flyers.map((f: any) => f.name)).toEqual(['Anna', 'Ben'])
  expect(body.flyers[0]).toEqual({
    id: anna, name: 'Anna', email: null, guests: [{ name: 'Max Muster' }],
    sentAt: null, sentGuestCount: null, error: null,
  })
  expect(body.flyers[1].guests).toEqual([{ name: 'Max Eins' }, { name: 'Max Zwei' }])
  expect(body.flyers[1].sentAt).toEqual(expect.any(String))
  expect(body.flyers[1].sentGuestCount).toBe(2)
  await app.close()
})

test('GET says when mail is not set up', async () => {
  const { app } = setup({ ...MAIL, appPassword: '' })
  expect((await app.inject({ method: 'GET', url: `/api/flyer-mails/${DAY}` })).json().configured).toBe(false)
  await app.close()
})

test('POST sends to the flyer and records the attempt', async () => {
  const { app, flyer, guest, sent, record } = setup()
  const anna = flyer('Anna Huber', 'anna@x.at')
  guest(anna)
  const res = await app.inject({ method: 'POST', url: `/api/flyer-mails/${DAY}/${anna}` })
  expect(res.statusCode).toBe(200)
  expect(res.json().sentAt).toEqual(expect.any(String))
  expect(sent).toHaveLength(1)
  expect(sent[0].login).toEqual(MAIL)
  expect(sent[0].mail).toMatchObject({
    from: '"HFSC Freistadt" <club@gmail.com>', to: 'anna@x.at',
    subject: 'Deine Tandemgäste vom 8.11.2026 – HFSC Freistadt',
  })
  expect(sent[0].mail.text).toContain('Hallo Anna,')
  expect(sent[0].mail).not.toHaveProperty('replyTo')
  expect(record(anna)).toMatchObject({ guest_count: 1, error: null })
  expect(record(anna).sent_at).toEqual(expect.any(String))
  await app.close()
})

test('uses the current flyer email', async () => {
  const { app, flyer, guest, sent } = setup()
  const anna = flyer('Anna', 'old@x.at')
  guest(anna)
  await app.inject({ method: 'PATCH', url: `/api/flyers/${anna}`, payload: { name: 'Anna', email: 'new@x.at' } })
  await app.inject({ method: 'POST', url: `/api/flyer-mails/${DAY}/${anna}` })
  expect(sent[0].mail.to).toBe('new@x.at')
  await app.close()
})

test('a failure after a success keeps sent_at and sets the error', async () => {
  const { app, flyer, guest, record, failWith } = setup()
  const anna = flyer('Anna', 'anna@x.at')
  guest(anna)
  await app.inject({ method: 'POST', url: `/api/flyer-mails/${DAY}/${anna}` })
  const first = record(anna)
  guest(anna, 'Neu')
  failWith(error('Invalid login', { code: 'EAUTH', responseCode: 535 }))
  const res = await app.inject({ method: 'POST', url: `/api/flyer-mails/${DAY}/${anna}` })
  expect(res.statusCode).toBe(502)
  expect(res.json().error).toBe('Anmeldung abgelehnt – App-Passwort in Einstellungen prüfen')
  expect(record(anna)).toMatchObject({
    sent_at: first.sent_at, guest_count: 1, error: 'Anmeldung abgelehnt – App-Passwort in Einstellungen prüfen',
  })
  await app.close()
})

test('a first failure is recorded without sent_at', async () => {
  const { app, flyer, guest, record, failWith } = setup()
  const anna = flyer('Anna', 'anna@x.at')
  guest(anna)
  failWith(error('timeout', { code: 'ETIMEDOUT' }))
  await app.inject({ method: 'POST', url: `/api/flyer-mails/${DAY}/${anna}` })
  expect(record(anna)).toMatchObject({ sent_at: null, guest_count: 1, error: 'Keine Verbindung zu Gmail – Internet prüfen' })
  await app.close()
})

test('POST refuses what it cannot send', async () => {
  const { app, flyer, guest, sent } = setup()
  const noEmail = flyer('Anna', null)
  const noGuests = flyer('Ben', 'ben@x.at')
  guest(noEmail)
  const post = (path: string) => app.inject({ method: 'POST', url: `/api/flyer-mails/${path}` })
  expect((await post(`2026-1-8/${noEmail}`)).statusCode).toBe(400)
  expect((await post(`${DAY}/${noGuests}`)).statusCode).toBe(404)
  const missing = await post(`${DAY}/${noEmail}`)
  expect(missing.statusCode).toBe(409)
  expect(missing.json().error).toBe('Keine E-Mail hinterlegt')
  expect(sent).toHaveLength(0)
  await app.close()
})

test('POST refuses while mail is not set up', async () => {
  const { app, flyer, guest } = setup({ ...MAIL, address: '' })
  const anna = flyer('Anna', 'anna@x.at')
  guest(anna)
  const res = await app.inject({ method: 'POST', url: `/api/flyer-mails/${DAY}/${anna}` })
  expect(res.statusCode).toBe(409)
  expect(res.json().error).toBe('E-Mail-Versand ist nicht eingerichtet')
  await app.close()
})

test('mailErrorMessage speaks German', () => {
  expect(mailErrorMessage(error('x', { code: 'EAUTH' }))).toBe('Anmeldung abgelehnt – App-Passwort in Einstellungen prüfen')
  expect(mailErrorMessage(error('x', { responseCode: 535 }))).toBe('Anmeldung abgelehnt – App-Passwort in Einstellungen prüfen')
  for (const code of ['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS', 'ENOTFOUND']) {
    expect(mailErrorMessage(error('x', { code }))).toBe('Keine Verbindung zu Gmail – Internet prüfen')
  }
  expect(mailErrorMessage(error('x', { code: 'EENVELOPE' }))).toBe('Adresse abgelehnt')
  expect(mailErrorMessage(error('x', { responseCode: 550 }))).toBe('Adresse abgelehnt')
  expect(mailErrorMessage(error('boom', {}))).toBe('Senden fehlgeschlagen: boom')
})

test('test mail goes to the account itself, only from the manifest PC', async () => {
  const { app, sent } = setup()
  const tablet = await app.inject({ method: 'POST', url: '/api/mail/test', remoteAddress: TABLET })
  expect(tablet.statusCode).toBe(403)
  const res = await app.inject({ method: 'POST', url: '/api/mail/test' })
  expect(res.json()).toEqual({ ok: true })
  expect(sent[0].mail.to).toBe('club@gmail.com')
  expect(sent[0].mail.subject).toBe('Testmail vom Tandem-Manifest')
  await app.close()
})

test('test mail prefers unsaved values from the body', async () => {
  const { app, sent } = setup()
  await app.inject({
    method: 'POST', url: '/api/mail/test', payload: { address: 'new@gmail.com', appPassword: 'abcd efgh' },
  })
  expect(sent[0].login).toEqual({ ...MAIL, address: 'new@gmail.com', appPassword: 'abcdefgh' })
  expect(sent[0].mail.to).toBe('new@gmail.com')
  await app.close()
})

test('test mail reports the failure in German', async () => {
  const { app, failWith } = setup()
  failWith(error('x', { code: 'EAUTH' }))
  const res = await app.inject({ method: 'POST', url: '/api/mail/test' })
  expect(res.statusCode).toBe(502)
  expect(res.json().error).toBe('Anmeldung abgelehnt – App-Passwort in Einstellungen prüfen')
  await app.close()
})

test('test mail without an account says so', async () => {
  const { app } = setup({ ...MAIL, appPassword: '' })
  const res = await app.inject({ method: 'POST', url: '/api/mail/test' })
  expect(res.statusCode).toBe(409)
  expect(res.json().error).toBe('E-Mail-Versand ist nicht eingerichtet')
  await app.close()
})
