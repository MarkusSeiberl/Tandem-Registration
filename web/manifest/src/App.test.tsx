import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from './App'
import * as api from './api'
import type { UpdateStatus } from './api'
import { today } from './date'
import { eventSourceOpenCount, fireUpdateEvent } from './setupTests'

// The whole app tree is mounted here, so the module is kept and only the calls
// this test drives are replaced — a hand-written list of exports would need a
// new line every time another screen learns to talk to the server.
vi.mock('./api', async (importOriginal) => ({
  ...(await importOriginal<typeof api>()),
  list: vi.fn(),
  calendar: vi.fn(),
  statistik: vi.fn(),
  statistikMoney: vi.fn(),
  masters: vi.fn(),
  flyers: vi.fn(),
  dayTables: vi.fn(),
  pendingRedemptions: vi.fn(),
  shutdownAllowed: vi.fn(),
  shutdownApp: vi.fn(),
  getUpdateStatus: vi.fn(),
  checkForUpdate: vi.fn(),
  startUpdateDownload: vi.fn(),
  installUpdate: vi.fn(),
  markUpdatePromptSeen: vi.fn(),
  getSettings: vi.fn(),
  putSettings: vi.fn(),
}))

const SETTINGS: api.Settings = {
  exportDir: 'C:/Tandem', contractText: 'Vertrag', privacyText: 'Datenschutz', jumpLocation: 'Freistadt',
  backupDir: '', voucherListPath: '', manifestLayout: 'table', voucherTopupFree: 'never',
  prices: { jump: 270, video: 100, video_photo: 120, weight_over_90: 40, weight_over_100: 60 },
  payouts: { tandem_master: 45, video: 60, video_photo: 80, weight_over_90: 15, weight_over_100: 25 },
  mail: { address: '', senderName: 'HFSC Skydive Freistadt', hasPassword: false, editable: true },
}

// The app opens on the Übersicht; most tests here are about the manifest.
async function renderOnManifest() {
  const result = render(<App />)
  await userEvent.click(screen.getByRole('button', { name: 'Manifest' }))
  return result
}

// The pages behind "Verwaltung": unfolds the group first when it is closed.
async function adminTab(user: ReturnType<typeof userEvent.setup>, name: string) {
  const toggle = screen.getByRole('button', { name: 'Verwaltung' })
  if (toggle.getAttribute('aria-expanded') === 'false') await user.click(toggle)
  return screen.getByRole('button', { name })
}

const dateInput = () => screen.getByLabelText('Datum') as HTMLInputElement

const registration = (): api.Registration => ({
  id: 1, first_name: 'Anna', last_name: 'Muster', gender: 'female', age: 30,
  height_cm: 170, weight_kg: 70, street: 'Hauptstraße 1', postal_code: '5020',
  city: 'Salzburg', email: 'anna@example.com', phone: '0664 1234567',
  contract_pdf_filename: null, photo_filename: null, accepted_terms: 1, tandem_master_id: null,
  load_number: null, price: null, payment_method: null, voucher_payment_method: null,
  voucher_number: null, voucher_service: null, voucher_topup: 0, voucher_amount: null,
  extra_booking: null, weight_surcharge: 'none', price_override: 0, camera_flyer_id: null,
  created_at: `${today()}T10:00:00.000Z`, jump_date: today(), paid_at: null, notes: null,
  privacy_ack_at: `${today()}T09:59:00.000Z`, voucher_redeemed_at: null,
  voucher_redeem_synced_at: null,
  voucher_check_status: null,
    voucher_list_service: null, voucher_dated_on: null, voucher_topup_exempt: null,
  voucher_check_detail: null,
  voucher_accepted: 0,
})

beforeEach(() => {
  sessionStorage.clear()
  vi.mocked(api.list).mockResolvedValue([])
  vi.mocked(api.calendar).mockResolvedValue([])
  // Rejected rather than faked: no test here is about the report's figures.
  vi.mocked(api.statistik).mockRejectedValue(new Error('Statistik konnte nicht geladen werden'))
  vi.mocked(api.statistikMoney).mockResolvedValue(null)
  vi.mocked(api.masters).mockResolvedValue([])
  vi.mocked(api.flyers).mockResolvedValue([])
  vi.mocked(api.pendingRedemptions).mockResolvedValue({ count: 0 })
  vi.mocked(api.dayTables).mockResolvedValue({
    prices: SETTINGS.prices, payouts: SETTINGS.payouts, frozen: false, voucherTopupFree: 'never' as const,
    current: { prices: SETTINGS.prices, payouts: SETTINGS.payouts },
  })
  vi.mocked(api.shutdownAllowed).mockResolvedValue({ allowed: true })
  vi.mocked(api.shutdownApp).mockResolvedValue(undefined)
  // Default: an older server with no update routes. App's own describe block
  // below overrides this per test; every other test here should behave as if
  // updates do not exist — no entry, no dialog, nothing to await.
  vi.mocked(api.getUpdateStatus).mockRejectedValue(new Error('not found'))
  vi.mocked(api.getSettings).mockResolvedValue({ ...SETTINGS })
  vi.mocked(api.putSettings).mockImplementation(async (fields) => ({ ...SETTINGS, ...fields }))
  vi.spyOn(window, 'confirm').mockReturnValue(false)
})

// The guest signs what Einstellungen holds; a corrected clause lost to a click
// on another tab would be noticed only on the next signed contract.
describe('unsaved Einstellungen', () => {
  async function editSettings() {
    const user = userEvent.setup()
    render(<App />)
    await user.click(await adminTab(user, 'Einstellungen'))
    await user.type(await screen.findByLabelText('Ort (für Vertragsunterschrift)'), ' Ost')
    return user
  }

  it('asks before another tab drops them, and stays when the answer is no', async () => {
    const user = await editSettings()
    vi.mocked(window.confirm).mockReturnValue(false)

    await user.click(await adminTab(user, 'Crew'))

    expect(window.confirm)
      .toHaveBeenCalledWith('Ungespeicherte Änderungen an den Einstellungen verwerfen?')
    expect((screen.getByLabelText('Ort (für Vertragsunterschrift)') as HTMLInputElement).value)
      .toBe('Freistadt Ost')
  })

  it('does not ask once they are saved', async () => {
    const user = await editSettings()
    await user.click(screen.getByRole('button', { name: 'Einstellungen speichern' }))
    await screen.findByText('Gespeichert.')
    vi.mocked(window.confirm).mockClear()

    await user.click(await adminTab(user, 'Crew'))

    expect(window.confirm).not.toHaveBeenCalled()
    expect(await screen.findByRole('heading', { name: 'Tandemmaster' })).toBeInTheDocument()
  })

  it('asks only once when the Manifest tab drops them', async () => {
    const user = await editSettings()
    vi.mocked(window.confirm).mockClear()
    vi.mocked(window.confirm).mockReturnValue(true)

    await user.click(screen.getByRole('button', { name: 'Manifest' }))

    await screen.findByText('Keine Registrierungen für dieses Datum.')
    expect(window.confirm).toHaveBeenCalledTimes(1)
  })
})

// A guest's load and master, typed and then left when the operator is called
// away, would otherwise vanish on Zurück without a word.
describe('unsaved detail', () => {
  async function editDetail() {
    const user = userEvent.setup()
    vi.mocked(api.list).mockResolvedValue([registration()])
    vi.mocked(api.dayTables).mockResolvedValue({
      prices: SETTINGS.prices, payouts: SETTINGS.payouts, frozen: false, voucherTopupFree: 'never' as const,
      current: { prices: SETTINGS.prices, payouts: SETTINGS.payouts },
    })
    await renderOnManifest()
    await user.click(await screen.findByText(/Anna Muster/))
    await user.type(await screen.findByLabelText('Load-Nr.'), '3')
    return user
  }

  it('asks before Zurück drops them, and stays when the answer is no', async () => {
    const user = await editDetail()
    vi.mocked(window.confirm).mockReturnValue(false)

    await user.click(screen.getByRole('button', { name: '← Zurück' }))

    expect(window.confirm)
      .toHaveBeenCalledWith('Ungespeicherte Änderungen an dieser Registrierung verwerfen?')
    expect((screen.getByLabelText('Load-Nr.') as HTMLInputElement).value).toBe('3')
  })

  it('leaves when the answer is yes', async () => {
    const user = await editDetail()
    vi.mocked(window.confirm).mockReturnValue(true)

    await user.click(screen.getByRole('button', { name: '← Zurück' }))

    expect(screen.queryByLabelText('Load-Nr.')).not.toBeInTheDocument()
  })

  it('asks only once when Zurück leaves', async () => {
    const user = await editDetail()
    vi.mocked(window.confirm).mockClear()
    vi.mocked(window.confirm).mockReturnValue(true)

    await user.click(screen.getByRole('button', { name: '← Zurück' }))

    await vi.waitFor(() => expect(screen.queryByLabelText('Load-Nr.')).not.toBeInTheDocument())
    expect(window.confirm).toHaveBeenCalledTimes(1)
  })
})

// Prices apply to every future day; an edit lost to a stray click on another
// tab would be noticed only when a guest is charged the old price.
describe('unsaved Tarife', () => {
  async function editTarife() {
    const user = userEvent.setup()
    render(<App />)
    await user.click(await adminTab(user, 'Tarife'))
    const jump = await screen.findByLabelText('Tandemsprung')
    await user.clear(jump)
    await user.type(jump, '290')
    return user
  }

  it('asks before another tab drops them, and stays when the answer is no', async () => {
    const user = await editTarife()
    vi.mocked(window.confirm).mockReturnValue(false)

    await user.click(await adminTab(user, 'Crew'))

    expect(window.confirm).toHaveBeenCalledWith('Ungespeicherte Änderungen an den Tarifen verwerfen?')
    expect((screen.getByLabelText('Tandemsprung') as HTMLInputElement).value).toBe('290')
  })

  it('leaves when the answer is yes', async () => {
    const user = await editTarife()
    vi.mocked(window.confirm).mockReturnValue(true)

    await user.click(await adminTab(user, 'Crew'))

    expect(await screen.findByRole('heading', { name: 'Tandemmaster' })).toBeInTheDocument()
  })

  it('asks only once when the Manifest tab drops them', async () => {
    const user = await editTarife()
    vi.mocked(window.confirm).mockClear()
    vi.mocked(window.confirm).mockReturnValue(true)

    await user.click(screen.getByRole('button', { name: 'Manifest' }))

    await screen.findByText('Keine Registrierungen für dieses Datum.')
    expect(window.confirm).toHaveBeenCalledTimes(1)
  })

  it('does not ask when nothing is unsaved', async () => {
    // The spy outlives the tests above it, and with it their calls.
    vi.mocked(window.confirm).mockClear()
    const user = userEvent.setup()
    render(<App />)
    await user.click(await adminTab(user, 'Tarife'))
    await screen.findByLabelText('Tandemsprung')

    await user.click(await adminTab(user, 'Crew'))

    expect(window.confirm).not.toHaveBeenCalled()
    expect(await screen.findByRole('heading', { name: 'Tandemmaster' })).toBeInTheDocument()
  })

  it('asks before the browser back button drops them', async () => {
    await editTarife()
    vi.mocked(window.confirm).mockReturnValue(false)

    window.history.back()

    await vi.waitFor(() => expect(window.confirm).toHaveBeenCalled())
    expect((screen.getByLabelText('Tandemsprung') as HTMLInputElement).value).toBe('290')
  })

  it('asks the browser to warn before the window closes or reloads', async () => {
    await editTarife()

    const event = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(true)
  })
})

describe('App', () => {
  it('opens on the Übersicht', async () => {
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Übersicht' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Übersicht' })).toHaveClass('active')
  })

  it('keeps the admin pages folded under Verwaltung', async () => {
    const user = userEvent.setup()
    render(<App />)
    const toggle = await screen.findByRole('button', { name: 'Verwaltung' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('button', { name: 'Tarife' })).toBeNull()

    await user.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: 'Tarife' })).toBeInTheDocument()

    await user.click(toggle)
    expect(screen.queryByRole('button', { name: 'Tarife' })).toBeNull()
  })

  it('folds Verwaltung away again once back at the day', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(await adminTab(user, 'Crew'))
    expect(screen.getByRole('button', { name: 'Verwaltung' })).toHaveAttribute('aria-expanded', 'true')

    await user.click(screen.getByRole('button', { name: 'Manifest' }))
    await vi.waitFor(() =>
      expect(screen.getByRole('button', { name: 'Verwaltung' })).toHaveAttribute('aria-expanded', 'false'))
  })

  it('the sidebar opens Statistik', async () => {
    const user = userEvent.setup()
    render(<App />)
    await user.click(await adminTab(user, 'Statistik'))
    expect(await screen.findByRole('heading', { name: /^Jahresbericht/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Statistik' })).toHaveClass('active')
  })

  it('"Heute öffnen" opens the manifest on today', async () => {
    const user = userEvent.setup()
    sessionStorage.setItem('manifest.date', '2026-07-09')
    render(<App />)

    await user.click(await screen.findByRole('button', { name: /^Heute öffnen/ }))

    await screen.findByText('Keine Registrierungen für dieses Datum.')
    expect(dateInput().value).toBe(today())
    expect(api.list).toHaveBeenLastCalledWith(today())
  })

  it('a click on a calendar day opens the manifest on that day', async () => {
    const user = userEvent.setup()
    const month = today().slice(0, 7)
    vi.mocked(api.calendar).mockResolvedValue([{ date: `${month}-01`, count: 16, open: 0, exported: true }])
    render(<App />)

    await user.click(await screen.findByRole('button', { name: /, 1\. .*, 16 Tandems$/ }))

    await screen.findByText('Keine Registrierungen für dieses Datum.')
    expect(dateInput().value).toBe(`${month}-01`)
  })

  it('starts the manifest on today', async () => {
    await renderOnManifest()
    await screen.findByText('Keine Registrierungen für dieses Datum.')
    expect(dateInput().value).toBe(today())
  })

  it('keeps a chosen day across a trip to another tab', async () => {
    const user = userEvent.setup()
    await renderOnManifest()
    await screen.findByText('Keine Registrierungen für dieses Datum.')

    await user.clear(dateInput())
    await user.type(dateInput(), '2026-07-09')
    expect(dateInput().value).toBe('2026-07-09')

    // The list is unmounted here — which is exactly what used to lose the day.
    await user.click(await adminTab(user, 'Crew'))
    await user.click(screen.getByRole('button', { name: 'Manifest' }))

    expect(dateInput().value).toBe('2026-07-09')
    expect(api.list).toHaveBeenLastCalledWith('2026-07-09')
  })

  it('remembers the day for the next reload of the window', async () => {
    const user = userEvent.setup()
    const { unmount } = await renderOnManifest()
    await screen.findByText('Keine Registrierungen für dieses Datum.')

    await user.clear(dateInput())
    await user.type(dateInput(), '2026-07-09')

    unmount()
    await renderOnManifest()
    await screen.findAllByText('Keine Registrierungen für dieses Datum.')
    expect(dateInput().value).toBe('2026-07-09')
  })

  // Ending the program ends it for the guest tablets too, so it is asked about
  // once and then said plainly on screen.
  describe('Programm beenden', () => {
    const button = () => screen.getByRole('button', { name: 'Programm beenden' })

    it('asks before stopping the server', async () => {
      const user = userEvent.setup()
      vi.mocked(window.confirm).mockReturnValue(false)
      await renderOnManifest()
      await screen.findByText('Keine Registrierungen für dieses Datum.')

      await user.click(button())

      expect(window.confirm).toHaveBeenCalled()
      expect(api.shutdownApp).not.toHaveBeenCalled()
    })

    it('stops the server once the question is answered with yes', async () => {
      const user = userEvent.setup()
      vi.mocked(window.confirm).mockReturnValue(true)
      await renderOnManifest()
      await screen.findByText('Keine Registrierungen für dieses Datum.')

      await user.click(button())

      await vi.waitFor(() => expect(api.shutdownApp).toHaveBeenCalledTimes(1))
      // The screen it was pressed on is talking to a server that is gone — it
      // has to say so rather than sit there looking alive.
      expect(await screen.findByText(/Tandem wurde beendet/)).toBeInTheDocument()
    })

    it('is not offered on a device that may not stop the server', async () => {
      vi.mocked(api.shutdownAllowed).mockResolvedValue({ allowed: false })
      await renderOnManifest()
      await screen.findByText('Keine Registrierungen für dieses Datum.')

      await vi.waitFor(() => expect(button()).toBeDisabled())
      expect(screen.getByText(/nur an dem Rechner/i)).toBeInTheDocument()
    })

    it('says so when the server refused to stop', async () => {
      const user = userEvent.setup()
      vi.mocked(window.confirm).mockReturnValue(true)
      vi.mocked(api.shutdownApp).mockRejectedValue(new Error('Beenden fehlgeschlagen'))
      await renderOnManifest()
      await screen.findByText('Keine Registrierungen für dieses Datum.')

      await user.click(button())

      expect(await screen.findByText('Beenden fehlgeschlagen')).toBeInTheDocument()
      expect(screen.queryByText(/Tandem wurde beendet/)).not.toBeInTheDocument()
    })
  })

  // The browser's back button is what an operator reaches for first; it must
  // land on the manifest, not leave the app.
  describe('browser back button', () => {
    it('returns from a guest\'s detail view to the manifest', async () => {
      const user = userEvent.setup()
      vi.mocked(api.list).mockResolvedValue([registration()])
      await renderOnManifest()
      await user.click(await screen.findByRole('cell', { name: /^Anna Muster \(/ }))
      expect(await screen.findByRole('button', { name: '← Zurück' })).toBeInTheDocument()

      window.history.back()

      expect(await screen.findByRole('cell', { name: /^Anna Muster \(/ })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: '← Zurück' })).toBeNull()
    })

    it('returns from another tab to the manifest', async () => {
      const user = userEvent.setup()
      await renderOnManifest()
      await screen.findByText('Keine Registrierungen für dieses Datum.')

      await user.click(await adminTab(user, 'Crew'))
      await user.click(await adminTab(user, 'Einstellungen'))
      window.history.back()

      // One step back is always enough, however many tabs were visited.
      expect(await screen.findByText('Keine Registrierungen für dieses Datum.')).toBeInTheDocument()
    })

    it('leaves no entry behind when the app itself goes back to the manifest', async () => {
      const user = userEvent.setup()
      await renderOnManifest()
      await screen.findByText('Keine Registrierungen für dieses Datum.')
      const before = window.history.length

      for (let round = 0; round < 3; round++) {
        await user.click(await adminTab(user, 'Crew'))
        await user.click(screen.getByRole('button', { name: 'Manifest' }))
        await screen.findByText('Keine Registrierungen für dieses Datum.')
        await vi.waitFor(() => expect(window.history.state).toBeNull())
      }

      // Every trip re-uses the one entry instead of stacking a new one, which
      // would make back walk through old trips before it leaves the app.
      expect(window.history.length).toBeLessThanOrEqual(before + 1)
    })
  })

  it('"Heute" brings the operator back to the running day', async () => {
    const user = userEvent.setup()
    await renderOnManifest()
    await screen.findByText('Keine Registrierungen für dieses Datum.')

    await user.clear(dateInput())
    await user.type(dateInput(), '2026-07-09')
    await user.click(screen.getByRole('button', { name: 'Heute' }))

    expect(dateInput().value).toBe(today())
    expect(screen.getByRole('button', { name: 'Heute' })).toBeDisabled()
  })
})

// Explicit return type (rather than letting it be inferred) so `phase` stays
// pinned to UpdatePhase — a typo or future phase value here fails to compile
// instead of silently passing through as `string`.
const updateStatus = (over: Partial<UpdateStatus> = {}): UpdateStatus => ({
  phase: 'available', currentVersion: '1.1.0', latestVersion: '1.2.0',
  notes: null, downloadedBytes: 0, totalBytes: 0, error: null,
  checkedAt: null, allowed: true, promptPending: false, openToday: 0,
  ...over,
})

describe('App und das Update', () => {
  beforeEach(() => {
    // clearAllMocks resets call history only (implementations set by the
    // outer beforeEach, e.g. api.list, survive it) — without this, a later
    // test's toHaveBeenCalledTimes(1) would also count an earlier test's call.
    vi.clearAllMocks()
    vi.mocked(api.getUpdateStatus).mockResolvedValue(updateStatus())
    vi.mocked(api.markUpdatePromptSeen).mockResolvedValue()
    vi.mocked(api.startUpdateDownload).mockResolvedValue()
  })

  // Every device, whatever the update phase: it is what the operator reads out
  // when asked which version runs.
  it('shows the running version below "Programm beenden"', async () => {
    vi.mocked(api.getUpdateStatus).mockResolvedValue(
      updateStatus({ phase: 'up-to-date', allowed: false, currentVersion: '1.1.0' }),
    )
    render(<App />)
    expect(await screen.findByText('Version 1.1.0')).toBeInTheDocument()
  })

  it('shows the sidebar entry once an update is available', async () => {
    render(<App />)
    expect(await screen.findByRole('button', { name: /Update/, hidden: true })).toBeInTheDocument()
  })

  // Folded away, the waiting update must still be visible from the sidebar.
  it('marks Verwaltung while an update waits and the group is closed', async () => {
    const user = userEvent.setup()
    render(<App />)
    await screen.findByRole('button', { name: /Update/, hidden: true })
    const toggle = screen.getByRole('button', { name: 'Verwaltung' })
    expect(toggle.querySelector('.update-dot')).not.toBeNull()
    await user.click(toggle)
    expect(toggle.querySelector('.update-dot')).toBeNull()
    expect(screen.getByRole('button', { name: 'Update' }).querySelector('.update-dot')).not.toBeNull()
  })

  // The manifest runs on every tablet in the club WLAN; only the machine the
  // server runs on can do anything about an update.
  it('hides the entry from a device that may not act', async () => {
    vi.mocked(api.getUpdateStatus).mockResolvedValue(updateStatus({ allowed: false }))
    render(<App />)
    await screen.findByRole('button', { name: 'Manifest' })
    expect(screen.queryByRole('button', { name: /Update/, hidden: true })).toBeNull()
  })

  it('says that the update went in after the restart', async () => {
    window.localStorage.setItem('tandem.updateFrom', '1.0.0')
    vi.mocked(api.getUpdateStatus).mockResolvedValue(
      updateStatus({ phase: 'up-to-date', latestVersion: '1.1.0' }),
    )
    render(<App />)
    expect(await screen.findByText('Tandem wurde auf Version 1.1.0 aktualisiert.'))
      .toBeInTheDocument()
    expect(window.localStorage.getItem('tandem.updateFrom')).toBeNull()
    window.localStorage.removeItem('tandem.updateOutcome')
  })

  // The restarted exe opens a tab of its own, which settles the marker first;
  // the tab the operator watched reloads a moment later and must say it too.
  it('still says it in a second tab after another one settled the restart', async () => {
    window.localStorage.setItem(
      'tandem.updateOutcome',
      JSON.stringify({ from: '1.0.0', to: '1.1.0', at: Date.now() }),
    )
    vi.mocked(api.getUpdateStatus).mockResolvedValue(
      updateStatus({ phase: 'up-to-date', latestVersion: '1.1.0' }),
    )
    render(<App />)
    expect(await screen.findByText('Tandem wurde auf Version 1.1.0 aktualisiert.'))
      .toBeInTheDocument()

    // Read once, it is done for every tab.
    await userEvent.click(screen.getByRole('button', { name: 'OK' }))
    expect(window.localStorage.getItem('tandem.updateOutcome')).toBeNull()
  })

  it('does not repeat an old outcome', async () => {
    window.localStorage.setItem(
      'tandem.updateOutcome',
      JSON.stringify({ from: '1.0.0', to: '1.1.0', at: Date.now() - 10 * 60 * 1000 }),
    )
    vi.mocked(api.getUpdateStatus).mockResolvedValue(
      updateStatus({ phase: 'up-to-date', latestVersion: '1.1.0' }),
    )
    render(<App />)
    await screen.findByRole('button', { name: 'Update', hidden: true })
    expect(screen.queryByText(/aktualisiert\./)).toBeNull()
    window.localStorage.removeItem('tandem.updateOutcome')
  })

  it('opens the Update screen and explains a rolled-back install', async () => {
    window.localStorage.setItem('tandem.updateFrom', '1.1.0')
    vi.mocked(api.getUpdateStatus).mockResolvedValue(
      updateStatus({ phase: 'install-failed', error: 'EBUSY' }),
    )
    render(<App />)
    expect(await screen.findByText(/ließ sich nicht starten/)).toBeInTheDocument()
    expect(window.localStorage.getItem('tandem.updateFrom')).toBeNull()
    window.localStorage.removeItem('tandem.updateOutcome')
  })

  it('treats a server still saying ready as one not yet restarted', async () => {
    window.localStorage.setItem('tandem.updateFrom', '1.1.0')
    vi.mocked(api.getUpdateStatus).mockResolvedValue(updateStatus({ phase: 'ready' }))
    render(<App />)
    expect(await screen.findByText(/Tandem startet neu/)).toBeInTheDocument()
    expect(window.localStorage.getItem('tandem.updateFrom')).toBe('1.1.0')
    window.localStorage.removeItem('tandem.updateFrom')
  })

  // A page that loads while the old server is still on its way out has no
  // outcome to show yet: it keeps the marker and waits on the restart screen.
  it('keeps the marker and shows the restart screen while still installing', async () => {
    window.localStorage.setItem('tandem.updateFrom', '1.1.0')
    vi.mocked(api.getUpdateStatus).mockResolvedValue(updateStatus({ phase: 'installing' }))
    render(<App />)
    expect(await screen.findByText(/Tandem startet neu/)).toBeInTheDocument()
    expect(window.localStorage.getItem('tandem.updateFrom')).toBe('1.1.0')
    window.localStorage.removeItem('tandem.updateFrom')
  })

  // The entry stays so "am I up to date?" has an answer; only the dot goes.
  it('keeps a quiet entry without the dot while everything is up to date', async () => {
    vi.mocked(api.getUpdateStatus).mockResolvedValue(
      updateStatus({ phase: 'up-to-date', latestVersion: '1.1.0' }),
    )
    render(<App />)
    const tab = await screen.findByRole('button', { name: 'Update', hidden: true })
    expect(tab.querySelector('.update-dot')).toBeNull()
  })

  it('opens the dialog exactly when the server says it is pending', async () => {
    vi.mocked(api.getUpdateStatus).mockResolvedValue(updateStatus({ promptPending: true }))
    render(<App />)
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })

  // The packaged exe opens the browser the moment it listens, but the startup
  // check only runs a second later. The first GET therefore always sees 'idle', and
  // the pushed frame that follows never carries promptPending — so App has to
  // ask again when a release turns up, or the dialog can never open.
  it('opens the dialog when the startup check finds a release after the page loaded', async () => {
    vi.mocked(api.getUpdateStatus).mockResolvedValueOnce(
      updateStatus({ phase: 'idle', latestVersion: null }),
    )
    render(<App />)
    await screen.findByRole('heading', { name: 'Übersicht' })
    // The first GET has landed and the update channel is open next to the
    // Übersicht's own one.
    await vi.waitFor(() => expect(eventSourceOpenCount()).toBe(2))
    expect(screen.queryByRole('dialog')).toBeNull()

    vi.mocked(api.getUpdateStatus).mockResolvedValue(updateStatus({ promptPending: true }))
    fireUpdateEvent(updateStatus({ phase: 'available' }))

    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })

  // A download started from the update screen instead of the dialog leaves
  // promptPending set on the server. Asking "download now?" about a download
  // already under way would be nonsense.
  it('does not offer the dialog once the download is past "available"', async () => {
    vi.mocked(api.getUpdateStatus).mockResolvedValue(
      updateStatus({ phase: 'downloading', promptPending: true, downloadedBytes: 5, totalBytes: 10 }),
    )
    render(<App />)
    await screen.findByRole('button', { name: /Update/, hidden: true })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('starts the download and opens the screen on yes', async () => {
    vi.mocked(api.getUpdateStatus).mockResolvedValue(updateStatus({ promptPending: true }))
    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: 'Herunterladen' }))
    expect(api.markUpdatePromptSeen).toHaveBeenCalledTimes(1)
    expect(api.startUpdateDownload).toHaveBeenCalledTimes(1)
    expect(await screen.findByRole('heading', { name: 'Update' })).toBeInTheDocument()
  })

  it('only marks the dialog seen on later', async () => {
    vi.mocked(api.getUpdateStatus).mockResolvedValue(updateStatus({ promptPending: true }))
    render(<App />)
    await userEvent.click(await screen.findByRole('button', { name: 'Später' }))
    expect(api.markUpdatePromptSeen).toHaveBeenCalledTimes(1)
    expect(api.startUpdateDownload).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  // Progress must not cost one request per percent.
  it('redraws from the pushed status', async () => {
    render(<App />)
    await screen.findByRole('button', { name: /Update/, hidden: true })
    fireUpdateEvent({ ...updateStatus({ phase: 'downloading', downloadedBytes: 5, totalBytes: 10 }) })
    await userEvent.click(screen.getByRole('button', { name: 'Verwaltung' }))
    await userEvent.click(screen.getByRole('button', { name: /Update/ }))
    expect(await screen.findByRole('progressbar')).toBeInTheDocument()
  })

  // The real broadcast never carries `allowed`, `promptPending` or `openToday`
  // (see src/server/update/state.ts and src/server/routes/update.ts) — but
  // App must not rely on that by accident. These three pin the merge itself
  // against a frame that claims otherwise.
  describe('gegen eine feindliche SSE-Nachricht', () => {
    // A client whose GET said `allowed: false` never opens the SSE connection
    // at all (`useUpdateEvents(update?.allowed === true, ...)`), so a frame
    // cannot reach the merge to upgrade it from there — that direction is
    // already unreachable code, not something this test could exercise. The
    // reachable, and therefore meaningful, direction is the opposite: a
    // client that legitimately fetched `allowed: true` (and so is listening)
    // must not be downgraded by a frame that claims otherwise.
    it('lässt den Sidebar-Eintrag stehen, auch wenn die Nachricht allowed: false behauptet', async () => {
      render(<App />)
      expect(await screen.findByRole('button', { name: /Update/, hidden: true })).toBeInTheDocument()

      fireUpdateEvent(updateStatus({ allowed: false }))
      // Flush the state update the frame triggers (via act, through
      // userEvent) before asserting on it — an unflushed synchronous check
      // could pass for the wrong reason, by racing the re-render instead of
      // surviving it.
      await userEvent.click(screen.getByRole('button', { name: 'Manifest' }))

      expect(screen.getByRole('button', { name: /Update/, hidden: true })).toBeInTheDocument()
    })

    it('öffnet den Dialog nicht erneut, auch wenn die Nachricht promptPending: true behauptet', async () => {
      vi.mocked(api.getUpdateStatus).mockResolvedValue(updateStatus({ promptPending: true }))
      render(<App />)
      await userEvent.click(await screen.findByRole('button', { name: 'Später' }))
      expect(screen.queryByRole('dialog')).toBeNull()

      fireUpdateEvent(updateStatus({ promptPending: true }))

      expect(screen.queryByRole('dialog')).toBeNull()
    })

    // Control: an ordinary frame (only the state fields change) must still
    // reach the screen, so the two tests above cannot pass simply because
    // frames are being ignored outright.
    it('übernimmt trotzdem eine gewöhnliche Nachricht ohne die drei clientspezifischen Felder', async () => {
      render(<App />)
      await screen.findByRole('button', { name: /Update/, hidden: true })

      fireUpdateEvent(updateStatus({ phase: 'downloading', downloadedBytes: 5, totalBytes: 10 }))
      await userEvent.click(screen.getByRole('button', { name: 'Verwaltung' }))
      await userEvent.click(screen.getByRole('button', { name: /Update/ }))

      expect(await screen.findByRole('progressbar')).toBeInTheDocument()
    })
  })
})
