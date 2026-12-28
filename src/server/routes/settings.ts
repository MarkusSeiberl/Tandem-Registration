import { FastifyInstance } from 'fastify'
import type { FastifyRequest } from 'fastify'
import { DEFAULT_MAIL, EMAIL_RE, PAYOUT_KEYS, PRICE_KEYS } from '../config'
import type { Config, MailConfig } from '../config'
import { isLocal } from './isLocal'
import { TOPUP_FREE_VALUES } from '../pricing'

const MAIL_LOCAL_ONLY = 'E-Mail-Einstellungen nur am Manifest-PC änderbar'

/**
 * The config as any device may see it: the app password is replaced by
 * whether there is one, and the caller is told if it may change the mail
 * block. Every answer of these routes goes through here, so the password
 * cannot leak through a PUT either.
 */
export function publicConfig(cfg: Config, req: FastifyRequest) {
  const { appPassword, ...mail } = cfg.mail
  return {
    ...cfg,
    mail: { ...mail, hasPassword: appPassword !== '', editable: isLocal(req.ip) },
  }
}

/** The stored mail block after `body`, or the German reason it is refused. */
function nextMail(current: MailConfig, body: any): MailConfig | { error: string } {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { error: 'E-Mail-Einstellungen ungültig' }
  }
  const address = typeof body.address === 'string' ? body.address.trim() : current.address
  if (address !== '' && !EMAIL_RE.test(address)) return { error: 'E-Mail-Adresse ungültig' }
  // Google shows an app password in groups of four; pasted as shown, the
  // spaces are not part of it. An empty field means "keep the stored one".
  const typed = typeof body.appPassword === 'string' ? body.appPassword.replace(/\s+/g, '') : ''
  const appPassword = body.clearPassword === true ? '' : typed !== '' ? typed : current.appPassword
  const senderName = typeof body.senderName === 'string'
    ? body.senderName.trim() || DEFAULT_MAIL.senderName
    : current.senderName
  return { address, appPassword, senderName }
}

// `prices` and `payouts` are both flat blocks of non-negative amounts, so they
// are validated and merged by the same rule — only the keys and the German error
// text differ.
const AMOUNT_BLOCKS = [
  { field: 'prices', keys: PRICE_KEYS, blockError: 'Preise ungültig', valueError: 'Preis' },
  { field: 'payouts', keys: PAYOUT_KEYS, blockError: 'Vergütung ungültig', valueError: 'Vergütung' },
] as const

export function registerSettingsRoutes(
  app: FastifyInstance,
  cfgRef: { current: Config },
  persist?: (c: Config) => void,
  // Told after every successful save, with the config before and after it, so
  // what depends on a setting (the open rows' top-up exemption) can follow.
  onSettingsChanged?: (before: Config, after: Config) => void
) {
  app.get('/api/settings', async (req) => publicConfig(cfgRef.current, req))
  app.put('/api/settings', async (req, reply) => {
    const body = { ...((req.body as any) ?? {}) }
    // Another device could otherwise point the sender at its own account, or
    // put in an address of its own to collect the guest lists.
    let mail = cfgRef.current.mail
    if ('mail' in body) {
      if (!isLocal(req.ip)) return reply.code(403).send({ error: MAIL_LOCAL_ONLY })
      const next = nextMail(cfgRef.current.mail, body.mail)
      if ('error' in next) return reply.code(400).send(next)
      mail = next
      delete body.mail
    }
    if ('exportDir' in body && (typeof body.exportDir !== 'string' || body.exportDir.length === 0)) {
      reply.code(400)
      return { error: 'exportDir ungültig' }
    }
    // voucherListPath must be a string if present, but empty string is valid (switches the
    // feature off). A non-string here would reach .trim() calls downstream and turn an
    // unrelated request into a 500 error.
    if ('voucherListPath' in body && typeof body.voucherListPath !== 'string') {
      reply.code(400)
      return { error: 'voucherListPath ungültig' }
    }
    if ('manifestLayout' in body && body.manifestLayout !== 'table' && body.manifestLayout !== 'cards') {
      reply.code(400)
      return { error: 'manifestLayout ungültig' }
    }
    if ('voucherTopupFree' in body && !TOPUP_FREE_VALUES.includes(body.voucherTopupFree)) {
      reply.code(400)
      return { error: 'voucherTopupFree ungültig' }
    }
    for (const block of AMOUNT_BLOCKS) {
      if (!(block.field in body)) continue
      const b = body[block.field]
      if (typeof b !== 'object' || b === null || Array.isArray(b)) {
        reply.code(400)
        return { error: block.blockError }
      }
      for (const key of block.keys) {
        if (!(key in b)) continue
        if (typeof b[key] !== 'number' || !Number.isFinite(b[key]) || b[key] < 0) {
          reply.code(400)
          return { error: `${block.valueError} ${key} ungültig` }
        }
      }
    }
    // Both blocks are merged key by key. A plain spread would drop every amount
    // the caller did not send, and the manifest settings screen saves the whole
    // config object, so a stale client must not be able to wipe a new amount.
    const merged: Partial<Config> = {}
    for (const block of AMOUNT_BLOCKS) {
      merged[block.field] = block.field in body
        ? { ...cfgRef.current[block.field], ...pick(body[block.field], block.keys) } as any
        : cfgRef.current[block.field] as any
    }
    const before = cfgRef.current
    cfgRef.current = { ...cfgRef.current, ...body, ...merged, mail }
    persist?.(cfgRef.current)
    onSettingsChanged?.(before, cfgRef.current)
    return publicConfig(cfgRef.current, req)
  })
}

function pick(source: any, keys: readonly string[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const key of keys) if (key in source) out[key] = source[key]
  return out
}
