import nodemailer from 'nodemailer'
import type { MailConfig } from './config'

export interface OutgoingMail {
  from: string
  to: string
  subject: string
  text: string
  html: string
}

export interface Mailer {
  send(mail: OutgoingMail): Promise<void>
}

/** Takes the login per send, so a changed setting needs no restart. */
export type MailerFactory = (login: MailConfig) => Mailer

// The flyers' mails go out at the end of the day on an airfield's internet;
// a dead line should fail within the dialog's patience, not hang it.
const TIMEOUT_MS = 20_000

export const createMailer: MailerFactory = (login) => {
  const transport = nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user: login.address, pass: login.appPassword },
    connectionTimeout: TIMEOUT_MS,
    greetingTimeout: TIMEOUT_MS,
    socketTimeout: TIMEOUT_MS,
  })
  return {
    async send(mail) {
      try {
        await transport.sendMail(mail)
      } finally {
        transport.close()
      }
    },
  }
}

export function fromHeader(login: MailConfig): string {
  return `"${login.senderName.replace(/["\\]/g, '')}" <${login.address}>`
}

const NO_CONNECTION = new Set(['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS', 'ENOTFOUND', 'ECONNREFUSED'])

/** Nodemailer's failure as the operator should read it. */
export function mailErrorMessage(err: unknown): string {
  const e = (err ?? {}) as { code?: string; responseCode?: number; message?: string }
  if (e.code === 'EAUTH' || e.responseCode === 535) {
    return 'Anmeldung abgelehnt – App-Passwort in Einstellungen prüfen'
  }
  if (e.code && NO_CONNECTION.has(e.code)) return 'Keine Verbindung zu Gmail – Internet prüfen'
  if (e.code === 'EENVELOPE' || (e.responseCode !== undefined && e.responseCode >= 550 && e.responseCode <= 553)) {
    return 'Adresse abgelehnt'
  }
  return `Senden fehlgeschlagen: ${e.message ?? String(err)}`
}

/** For logs: the error's code only, never the login or the mail itself. */
export function mailErrorCode(err: unknown): string {
  const e = (err ?? {}) as { code?: string; responseCode?: number }
  return e.code ?? (e.responseCode !== undefined ? String(e.responseCode) : 'unknown')
}
