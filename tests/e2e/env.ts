// Single source of truth for the fixed test port and the on-disk data/export
// directory used by the e2e run. playwright.config.ts imports these for the
// webServer command/env and the baseURL/health url.
import path from 'path'

export const E2E_PORT = 8130
export const E2E_DIR = path.resolve(__dirname, '../../.tmp-e2e')

// The developer's own Gmail account for the camera flyer mail test. Both or
// nothing: one without the other cannot log in.
const mailAddress = process.env.TANDEM_E2E_MAIL_ADDRESS?.trim() ?? ''
const mailPassword = process.env.TANDEM_E2E_MAIL_APP_PASSWORD?.trim() ?? ''
export const E2E_MAIL = mailAddress && mailPassword
  ? { address: mailAddress, appPassword: mailPassword }
  : null
export const E2E_MAIL_MISSING = [
  !mailAddress && 'TANDEM_E2E_MAIL_ADDRESS',
  !mailPassword && 'TANDEM_E2E_MAIL_APP_PASSWORD',
].filter(Boolean).join(', ')
