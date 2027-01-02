import path from 'path'
import os from 'os'
import Fastify, { FastifyInstance } from 'fastify'
import { registerPhotoRoutes } from './routes/photos'
import type { Database } from 'better-sqlite3'
import { SseHub } from './sse'
import { registerRegistrationRoutes } from './routes/registrations'
import { registerStammdatenRoutes } from './routes/stammdaten'
import { registerExportRoutes } from './routes/export'
import { registerDayManagerRoutes } from './routes/dayManager'
import { registerDayCloseRoutes } from './routes/dayClose'
import { registerCalendarRoutes } from './routes/calendar'
import { registerStatsRoutes } from './routes/stats'
import { registerShutdownRoutes } from './routes/shutdown'
import { registerUpdateRoutes } from './routes/update'
import type { UpdateControls } from './routes/update'
import { registerSettingsRoutes } from './routes/settings'
import { resolveOpenRows, settleVoucherServices } from './voucherFlag'
import { registerBackupRoutes } from './routes/backup'
import { registerVoucherRoutes } from './routes/voucher'
import { registerPickPathRoutes } from './routes/pickPath'
import { registerPathRoutes } from './routes/paths'
import type { PickPath } from './routes/pickPath'
import { registerUrkundeRoutes } from './routes/urkunde'
import type { Config } from './config'
import { registerFlyerMailRoutes } from './routes/flyerMails'
import { createMailer } from './mailer'
import type { MailerFactory } from './mailer'

export function buildServer(
  db: Database,
  cfgRef: { current: Config },
  contractTemplate: Buffer,
  urkundeTemplate: Buffer,
  persist?: (c: Config) => void,
  notify?: (guestName: string) => void,
  pickPath?: PickPath,
  // Only the packaged exe passes this: it is the one build that owns its own
  // process and can end it cleanly (see main.ts).
  shutdown?: () => void,
  // Likewise: the one build that owns the files it runs from.
  update?: UpdateControls,
  // Tests pin the date the yearly report counts as today.
  now?: () => Date,
  // Tests swap in a mailer that records instead of sending.
  mailer: MailerFactory = createMailer,
  // Where the guests' photos live; main.ts passes a folder beside the database.
  photosDir: string = path.join(os.tmpdir(), 'tandem-fotos'),
): FastifyInstance {
  // Open voucher rows from before every voucher covered at least the jump get
  // their service now, so the first list already prices them so.
  settleVoucherServices(db, cfgRef.current)
  const app = Fastify({ bodyLimit: 5 * 1024 * 1024 }) // signatures
  const sse = new SseHub()
  app.get('/api/health', async () => ({ ok: true }))
  // Unlike /api/contract (registered in main.ts) this lives here, so the tests
  // that build a server without main.ts can reach it.
  app.get('/api/privacy', async () => ({ text: cfgRef.current.privacyText }))
  registerRegistrationRoutes(app, db, sse, cfgRef, contractTemplate, notify, photosDir)
  registerPhotoRoutes(app, db, sse, photosDir)
  registerUrkundeRoutes(app, db, urkundeTemplate, photosDir)
  registerStammdatenRoutes(app, db)
  registerExportRoutes(app, db, cfgRef, sse)
  registerDayManagerRoutes(app, db)
  registerDayCloseRoutes(app, db)
  registerCalendarRoutes(app, db)
  registerStatsRoutes(app, db, cfgRef, now)
  registerBackupRoutes(app, db, cfgRef)
  registerSettingsRoutes(app, cfgRef, persist, (before, after) => {
    // A new top-up rule applies to every open tandem at once, so their stored
    // prices follow now rather than the next time each row is touched.
    if (before.voucherTopupFree === after.voucherTopupFree) return
    resolveOpenRows(db, after)
    sse.broadcast('changed', {})
  })
  registerFlyerMailRoutes(app, db, cfgRef, mailer)
  registerVoucherRoutes(app, db, cfgRef)
  registerPickPathRoutes(app, pickPath)
  registerPathRoutes(app)
  registerShutdownRoutes(app, shutdown)
  registerUpdateRoutes(app, db, update)
  // The manifest's update screen redraws from this instead of polling a
  // 114 MB download's progress over HTTP.
  update?.state.onChange((status) => sse.broadcast('update', status))
  return app
}
