import fs from 'fs'
import path from 'path'
import os from 'os'
import { openDb } from '../../src/server/db'
import { buildServer } from '../../src/server/index'
import { DEFAULT_MAIL, DEFAULT_PAYOUTS, DEFAULT_PRICES } from '../../src/server/config'
import type { Config } from '../../src/server/config'
import type { PickPath } from '../../src/server/routes/pickPath'
import type { UpdateControls } from '../../src/server/routes/update'
import type { MailerFactory } from '../../src/server/mailer'

const templateBytes = fs.readFileSync(
  path.join(__dirname, '..', '..', 'assets', 'Befoerderungsvertrag.pdf')
)
const urkundeBytes = fs.readFileSync(
  path.join(__dirname, '..', '..', 'assets', 'Urkunde.pdf')
)

export function testServer(
  cfgOverrides: Partial<Config> = {},
  notify?: (guestName: string) => void,
  pickPath?: PickPath,
  shutdown?: () => void,
  update?: UpdateControls,
  now?: () => Date,
  mailer?: MailerFactory,
) {
  const cfgRef = {
    current: {
      exportDir: os.tmpdir(),
      contractText: '',
      privacyText: '',
      jumpLocation: '',
      backupDir: '',
      voucherListPath: '',
      prices: { ...DEFAULT_PRICES },
      payouts: { ...DEFAULT_PAYOUTS },
      mail: { ...DEFAULT_MAIL },
      manifestLayout: 'table' as const,
      voucherTopupFree: 'never' as const,
      ...cfgOverrides,
    },
  }
  const db = openDb(':memory:')
  const photosDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tandem-fotos-test-'))
  return {
    app: buildServer(db, cfgRef, templateBytes, urkundeBytes, undefined, notify, pickPath, shutdown, update, now,
      // Never the real one: a test must not send mail by accident.
      mailer ?? (() => ({ send: async () => { throw new Error('no mailer in this test') } })),
      photosDir),
    cfgRef,
    db,
    photosDir,
  }
}
