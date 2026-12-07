import type { FastifyInstance } from 'fastify'
import type { Database } from 'better-sqlite3'
import { mailConfigured } from '../config'
import type { Config, MailConfig } from '../config'
import { buildFlyerMail, flyerGuests, flyersOfDay } from '../flyerMail'
import { fromHeader, mailErrorCode, mailErrorMessage } from '../mailer'
import type { MailerFactory } from '../mailer'
import { isLocal } from './isLocal'

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const NOT_SET_UP = 'E-Mail-Versand ist nicht eingerichtet'

interface FlyerMailRow {
  flyer_id: number
  sent_at: string | null
  guest_count: number
  error: string | null
}

export function registerFlyerMailRoutes(
  app: FastifyInstance, db: Database, cfgRef: { current: Config }, mailer: MailerFactory,
) {
  const recordsOf = (date: string) => new Map(
    (db.prepare('SELECT flyer_id, sent_at, guest_count, error FROM flyer_mails WHERE jump_date=?')
      .all(date) as FlyerMailRow[]).map(r => [r.flyer_id, r]))

  app.get('/api/flyer-mails/:date', async (req, reply) => {
    const { date } = req.params as { date: string }
    if (!DATE_RE.test(date)) return reply.code(400).send({ error: 'Datum ungültig' })
    const records = recordsOf(date)
    return {
      configured: mailConfigured(cfgRef.current.mail),
      flyers: flyersOfDay(db, date).map(f => {
        const r = records.get(f.id)
        return {
          id: f.id, name: f.name, email: f.email,
          guests: f.guests.map(g => ({ name: `${g.firstName} ${g.lastName}`.trim() })),
          sentAt: r?.sent_at ?? null,
          sentGuestCount: r?.sent_at ? r.guest_count : null,
          error: r?.error ?? null,
        }
      }),
    }
  })

  // A success overwrites everything; a failure only sets the error, so an
  // earlier success still counts as "gesendet" when the day is closed again.
  const recordSuccess = db.prepare(`
    INSERT INTO flyer_mails (jump_date, flyer_id, sent_at, guest_count, error, updated_at)
    VALUES (@date, @flyer, @now, @count, NULL, @now)
    ON CONFLICT (jump_date, flyer_id) DO UPDATE SET
      sent_at = @now, guest_count = @count, error = NULL, updated_at = @now`)
  const recordFailure = db.prepare(`
    INSERT INTO flyer_mails (jump_date, flyer_id, sent_at, guest_count, error, updated_at)
    VALUES (@date, @flyer, NULL, @count, @error, @now)
    ON CONFLICT (jump_date, flyer_id) DO UPDATE SET error = @error, updated_at = @now`)

  app.post('/api/flyer-mails/:date/:flyerId', async (req, reply) => {
    const { date, flyerId: rawId } = req.params as { date: string; flyerId: string }
    const flyerId = Number(rawId)
    if (!DATE_RE.test(date)) return reply.code(400).send({ error: 'Datum ungültig' })
    if (!Number.isInteger(flyerId)) return reply.code(400).send({ error: 'Kameraflieger ungültig' })
    const login = cfgRef.current.mail
    if (!mailConfigured(login)) return reply.code(409).send({ error: NOT_SET_UP })
    const flyer = db.prepare('SELECT id, name, email FROM camera_flyers WHERE id=?').get(flyerId) as
      { id: number; name: string; email: string | null } | undefined
    // Built from what is stored now, so a corrected address or a guest added
    // since the step was opened is what goes out.
    const guests = flyer ? flyerGuests(db, date, flyerId) : []
    if (!flyer || guests.length === 0) return reply.code(404).send({ error: 'Keine Gäste für diesen Kameraflieger' })
    const to = flyer.email?.trim() ?? ''
    if (to === '') return reply.code(409).send({ error: 'Keine E-Mail hinterlegt' })

    const content = buildFlyerMail(flyer.name, guests, date, login.senderName)
    const now = new Date().toISOString()
    try {
      await mailer(login).send({ from: fromHeader(login), to, ...content })
    } catch (err) {
      const error = mailErrorMessage(err)
      recordFailure.run({ date, flyer: flyerId, count: guests.length, error, now })
      req.log.warn(`flyer mail failed: flyer=${flyerId} date=${date} code=${mailErrorCode(err)}`)
      return reply.code(502).send({ error })
    }
    recordSuccess.run({ date, flyer: flyerId, now, count: guests.length })
    return { sentAt: now }
  })

  // Lets the operator check a new app password before relying on it, so the
  // body's values win over the stored ones.
  app.post('/api/mail/test', async (req, reply) => {
    if (!isLocal(req.ip)) return reply.code(403).send({ error: 'E-Mail-Einstellungen nur am Manifest-PC änderbar' })
    const body = (req.body as any) ?? {}
    const typedAddress = typeof body.address === 'string' ? body.address.trim() : ''
    const typedPassword = typeof body.appPassword === 'string' ? body.appPassword.replace(/\s+/g, '') : ''
    const login: MailConfig = {
      ...cfgRef.current.mail,
      ...(typedAddress !== '' ? { address: typedAddress } : {}),
      ...(typedPassword !== '' ? { appPassword: typedPassword } : {}),
    }
    if (!mailConfigured(login)) return reply.code(409).send({ error: NOT_SET_UP })
    try {
      await mailer(login).send({
        from: fromHeader(login),
        to: login.address,
        subject: 'Testmail vom Tandem-Manifest',
        text: 'Der E-Mail-Versand für die Kameraflieger funktioniert.',
        html: '<p>Der E-Mail-Versand für die Kameraflieger funktioniert.</p>',
      })
    } catch (err) {
      req.log.warn(`test mail failed: code=${mailErrorCode(err)}`)
      return reply.code(502).send({ error: mailErrorMessage(err) })
    }
    return { ok: true }
  })
}
