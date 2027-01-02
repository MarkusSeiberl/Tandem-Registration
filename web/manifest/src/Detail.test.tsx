import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import Detail from './Detail'
import * as api from './api'
import type { Registration } from './api'
import { today } from './date'
import { fireChangedEvent } from './setupTests'

vi.mock('./api', () => ({
  patch: vi.fn(),
  remove: vi.fn(),
  masters: vi.fn(),
  flyers: vi.fn(),
  getSettings: vi.fn(),
  contractPdfUrl: vi.fn(() => '/api/registrations/1/contract.pdf'),
  urkundePdfUrl: vi.fn(() => '/api/registrations/1/urkunde.pdf'),
  getApiBase: vi.fn(() => ''),
  checkVoucher: vi.fn(),
  dayTables: vi.fn(),
  photoUrl: vi.fn((id: number, version: string) => `/api/registrations/${id}/photo.jpg?v=${version}`),
  list: vi.fn(),
  removePhoto: vi.fn(),
}))

const PRICES = {
  jump: 270, video: 100, video_photo: 120, weight_over_90: 40, weight_over_100: 60,
}

const PAYOUTS = {
  tandem_master: 45, video: 60, video_photo: 80, weight_over_90: 15, weight_over_100: 25,
}

function makeRegistration(overrides: Partial<Registration> = {}): Registration {
  return {
    id: 1,
    first_name: 'Anna',
    last_name: 'Muster',
    gender: 'female',
    age: 30,
    height_cm: 170,
    // Below the first threshold, so the default row's 'none' is what the weight
    // calls for — the deviation hint is exercised by its own tests below.
    weight_kg: 80,
    street: 'Hauptstraße 1',
    postal_code: '5020',
    city: 'Salzburg',
    email: 'anna@example.com',
    phone: '0664 1234567',
    contract_pdf_filename: null,
    photo_filename: null,
    accepted_terms: 1,
    tandem_master_id: null,
    load_number: null,
    price: 270,
    payment_method: null,
    voucher_payment_method: null,
    voucher_number: null,
    voucher_service: null,
    voucher_topup: 0,
    voucher_amount: null,
    extra_booking: 'none',
    weight_surcharge: 'none',
    price_override: 0,
    camera_flyer_id: null,
    created_at: '2026-07-09T10:00:00.000Z',
    jump_date: '2026-07-09',
    paid_at: null,
    notes: null,
    privacy_ack_at: '2026-07-09T09:59:00.000Z',
    voucher_redeemed_at: null,
    voucher_redeem_synced_at: null,
    voucher_check_status: null,
    voucher_list_service: null, voucher_dated_on: null, voucher_topup_exempt: null,
    voucher_check_detail: null,
    voucher_accepted: 0,
    ...overrides,
  }
}

// The breakdown repeats the same amount as the total whenever there is only one
// line, so the total is read from its own row rather than by text alone.
function total(): string {
  return document.querySelector('.price-total .numeral')?.textContent ?? ''
}

function renderDetail(registration = makeRegistration()) {
  const onSaved = vi.fn()
  const onBack = vi.fn()
  render(<Detail registration={registration} onBack={onBack} onSaved={onSaved} />)
  return { onSaved, onBack }
}

// The voucher fields live in one labelled group, so a test can assert on the
// block as a whole rather than on three fields that happen to be near each other.
const voucherGroup = () => screen.getByRole('group', { name: 'Gutschein' })
// The hint under the till says why it is asked for, why it is locked, or that
// it is still missing.
const tillHint = () => screen.getByLabelText(/Zuzahlung bezahlt mit/).nextElementSibling
const kassa = () => screen.getByRole('region', { name: 'Kassa' })

describe('Detail', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(api.masters).mockResolvedValue([])
    vi.mocked(api.list).mockResolvedValue([])
    vi.mocked(api.flyers).mockResolvedValue([{ id: 7, name: 'Peter' }])
    // The screen prices from the day the jump belongs to, not from the settings.
    vi.mocked(api.dayTables).mockResolvedValue({
      prices: PRICES, payouts: PAYOUTS, frozen: true, voucherTopupFree: 'never' as const,
      current: { prices: PRICES, payouts: PAYOUTS },
    })
    vi.mocked(api.patch).mockImplementation(async (_id, fields) =>
      makeRegistration(fields as Partial<Registration>))
  })

  it('shows the jump price for a guest with nothing selected', async () => {
    renderDetail()
    expect(await screen.findByText('Zu kassieren')).toBeInTheDocument()
    expect(total()).toBe('270 €')
  })

  it('reads the guest as one strip of facts above the manifest', async () => {
    renderDetail()
    await screen.findByText('Zu kassieren')

    // Nothing here is editable and nothing here changes on this screen, so it
    // reads as one line across the top rather than as a column competing for
    // width with the fields that do change.
    const guest = screen.getByRole('region', { name: 'Gastdaten' })
    expect(within(guest).getByText('Anna Muster')).toBeInTheDocument()
    expect(within(guest).getByText('weiblich')).toBeInTheDocument()
    expect(within(guest).getByText('30')).toBeInTheDocument()
    expect(within(guest).getByText('170 cm')).toBeInTheDocument()
    expect(within(guest).getByText('80 kg')).toBeInTheDocument()
    expect(within(guest).getByText('09.07.2026')).toBeInTheDocument()
    expect(within(guest).getByText('Hauptstraße 1, 5020 Salzburg')).toBeInTheDocument()
    expect(within(guest).getByText('anna@example.com')).toBeInTheDocument()
    expect(within(guest).getByText('0664 1234567')).toBeInTheDocument()

    // The strip states facts; it never asks for one.
    expect(within(guest).queryByRole('textbox')).not.toBeInTheDocument()
    expect(within(guest).queryByRole('combobox')).not.toBeInTheDocument()
  })

  it('adds the extra and the weight surcharge to the total', async () => {
    const user = userEvent.setup()
    renderDetail()
    await screen.findByText('Zu kassieren')

    await user.selectOptions(screen.getByLabelText(/Gebuchte Leistung/), 'video')
    await user.selectOptions(screen.getByLabelText(/Gewichtszuschlag/), 'over_90')

    expect(total()).toBe('410 €')
  })

  it('charges a voucher guest the difference to what the voucher covers', async () => {
    const user = userEvent.setup()
    renderDetail()
    await screen.findByText('Zu kassieren')

    await user.selectOptions(screen.getByLabelText('Zahlungsart'), 'voucher')
    await user.selectOptions(screen.getByLabelText(/Gutschein-Leistung/), 'jump')
    await user.selectOptions(screen.getByLabelText(/Gebuchte Leistung/), 'video')

    expect(total()).toBe('100 €')
  })

  it('charges only the upgrade when a jump+video voucher becomes video+photo', async () => {
    const user = userEvent.setup()
    renderDetail()
    await screen.findByText('Zu kassieren')

    await user.selectOptions(screen.getByLabelText('Zahlungsart'), 'voucher')
    await user.selectOptions(screen.getByLabelText(/Gutschein-Leistung/), 'jump_video')
    await user.selectOptions(screen.getByLabelText(/Gebuchte Leistung/), 'video_photo')

    expect(total()).toBe('20 €')
  })

  it('costs nothing when the voucher is used exactly as issued', async () => {
    const user = userEvent.setup()
    renderDetail()
    await screen.findByText('Zu kassieren')

    await user.selectOptions(screen.getByLabelText('Zahlungsart'), 'voucher')
    // Picking the voucher raises the booking to what it covers, so the guest
    // is not charged for a jump the voucher already paid for.
    await user.selectOptions(screen.getByLabelText(/Gutschein-Leistung/), 'jump_video')

    expect((screen.getByLabelText(/Gebuchte Leistung/) as HTMLSelectElement).value).toBe('video')
    expect(total()).toBe('0 €')
  })

  it('charges a voucher guest the weight surcharge, which no voucher covers', async () => {
    const user = userEvent.setup()
    renderDetail()
    await screen.findByText('Zu kassieren')

    await user.selectOptions(screen.getByLabelText('Zahlungsart'), 'voucher')
    await user.selectOptions(screen.getByLabelText(/Gutschein-Leistung/), 'jump')
    await user.selectOptions(screen.getByLabelText(/Gewichtszuschlag/), 'over_100')

    expect(total()).toBe('60 €')
  })

  it('shows the voucher as a deduction line in the breakdown', async () => {
    const user = userEvent.setup()
    renderDetail()
    await screen.findByText('Zu kassieren')

    await user.selectOptions(screen.getByLabelText('Zahlungsart'), 'voucher')
    await user.selectOptions(screen.getByLabelText(/Gutschein-Leistung/), 'jump_video')
    await user.selectOptions(screen.getByLabelText(/Gebuchte Leistung/), 'video_photo')

    // Scoped to the breakdown: 'Gutschein' is also a Zahlungsart option label.
    const breakdown = document.querySelector('.price-breakdown')!
    expect(breakdown.textContent).toContain('Gutschein')
    expect(breakdown.textContent).toContain('-370 €')
  })

  it('asks how a voucher top-up was paid, and sends it', async () => {
    const user = userEvent.setup()
    renderDetail()
    await screen.findByText('Zu kassieren')

    expect(screen.queryByLabelText(/Zuzahlung bezahlt mit/)).not.toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Zahlungsart'), 'voucher')
    await user.selectOptions(screen.getByLabelText(/Gutschein-Leistung/), 'jump')
    await user.selectOptions(screen.getByLabelText(/Gebuchte Leistung/), 'video')

    // 100 € owed on top of the voucher, so the till matters now.
    await user.selectOptions(screen.getByLabelText(/Zuzahlung bezahlt mit/), 'cash')
    await user.click(screen.getByRole('button', { name: 'Speichern' }))

    expect(vi.mocked(api.patch).mock.calls[0][1]).toMatchObject({
      payment_method: 'voucher',
      voucher_payment_method: 'cash',
    })
  })

  it('locks the till, saying why, when the voucher covers everything', async () => {
    const user = userEvent.setup()
    renderDetail()
    await screen.findByText('Zu kassieren')

    await user.selectOptions(screen.getByLabelText('Zahlungsart'), 'voucher')
    await user.selectOptions(screen.getByLabelText(/Gutschein-Leistung/), 'jump_video')

    // Nothing to collect — no money changes hands, so there is no till to record.
    // The field stays in place and says so instead of vanishing.
    expect(total()).toBe('0 €')
    expect(screen.getByLabelText(/Zuzahlung bezahlt mit/)).toBeDisabled()
    expect(tillHint()).toHaveTextContent('Gutschein deckt alles ab — keine Zuzahlung.')
  })

  it('keeps what the voucher is together, and what it costs in the Kassa', async () => {
    const user = userEvent.setup()
    renderDetail()
    await screen.findByText('Zu kassieren')

    expect(screen.queryByRole('group', { name: 'Gutschein' })).not.toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Zahlungsart'), 'voucher')

    const group = voucherGroup()
    expect(within(group).getByLabelText('Gutschein-Nr.')).toBeInTheDocument()
    const selects = within(group).getAllByRole('combobox').map((s) => s.getAttribute('name'))
    expect(selects).toEqual(['voucher_service'])
    // The till is a money decision, so it sits beside the total it is about.
    expect(within(kassa()).getByLabelText(/Zuzahlung bezahlt mit/)).toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('Zahlungsart'), 'cash')
    expect(screen.queryByRole('group', { name: 'Gutschein' })).not.toBeInTheDocument()
  })

  it('names the open amount as the reason the till is asked for', async () => {
    const user = userEvent.setup()
    renderDetail()
    await screen.findByText('Zu kassieren')

    await user.selectOptions(screen.getByLabelText('Zahlungsart'), 'voucher')
    await user.selectOptions(screen.getByLabelText(/Gutschein-Leistung/), 'jump_video')
    await user.selectOptions(screen.getByLabelText(/Gebuchte Leistung/), 'video_photo')

    expect(tillHint()).toHaveTextContent('20 € Zuzahlung — Bar oder Karte wählen.')
    expect(screen.getByLabelText(/Zuzahlung bezahlt mit/)).toBeEnabled()
  })

  it('warns while an open top-up has no till, without blocking the save', async () => {
    const user = userEvent.setup()
    renderDetail()
    await screen.findByText('Zu kassieren')

    await user.selectOptions(screen.getByLabelText('Zahlungsart'), 'voucher')
    await user.selectOptions(screen.getByLabelText(/Gutschein-Leistung/), 'jump')
    await user.selectOptions(screen.getByLabelText(/Gebuchte Leistung/), 'video')

    // Money is owed and nobody said where it went — that till will not add up.
    expect(tillHint()).toHaveClass('warn')

    // A half-finished row still has to be storable.
    await user.click(screen.getByRole('button', { name: 'Speichern' }))
    expect(api.patch).toHaveBeenCalled()

    await user.selectOptions(screen.getByLabelText(/Zuzahlung bezahlt mit/), 'cash')
    expect(tillHint()).not.toHaveClass('warn')
  })

  it('clears a stale till when the top-up disappears', async () => {
    const user = userEvent.setup()
    renderDetail(makeRegistration({
      payment_method: 'voucher', voucher_service: 'jump', extra_booking: 'video',
      voucher_payment_method: 'cash',
    }))
    await screen.findByText('Zu kassieren')

    // Correcting the voucher to cover the video leaves nothing to collect.
    await user.selectOptions(screen.getByLabelText(/Gutschein-Leistung/), 'jump_video')
    await user.click(screen.getByRole('button', { name: 'Speichern' }))

    expect(vi.mocked(api.patch).mock.calls[0][1]).toMatchObject({
      voucher_payment_method: null,
    })
  })

  it('offers the voucher service only when paying by voucher', async () => {
    const user = userEvent.setup()
    renderDetail()
    await screen.findByText('Zu kassieren')

    expect(screen.queryByLabelText(/Gutschein-Leistung/)).not.toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Zahlungsart'), 'voucher')
    expect(screen.getByLabelText(/Gutschein-Leistung/)).toBeInTheDocument()
  })

  it('offers no empty voucher service: a voucher covers the jump at least', async () => {
    const user = userEvent.setup()
    renderDetail()
    await screen.findByText('Zu kassieren')

    await user.selectOptions(screen.getByLabelText('Zahlungsart'), 'voucher')
    const service = screen.getByLabelText(/Gutschein-Leistung/) as HTMLSelectElement
    expect([...service.options].map((o) => o.value)).toEqual(['jump', 'jump_video', 'jump_video_photo'])
    expect(service).toHaveDisplayValue('Sprung')
  })

  it('asks for a Kameraflieger when only the voucher covers the video', async () => {
    const user = userEvent.setup()
    renderDetail()
    await screen.findByText('Zu kassieren')

    await user.selectOptions(screen.getByLabelText('Zahlungsart'), 'voucher')
    // Nothing booked on top — the video still gets filmed, so a flyer is needed.
    await user.selectOptions(screen.getByLabelText(/Gutschein-Leistung/), 'jump_video')

    expect(await screen.findByLabelText(/Kameraflieger/)).toBeEnabled()
  })

  it('drops the Kameraflieger when a video voucher guest is lowered to nur Sprung', async () => {
    const user = userEvent.setup()
    renderDetail(makeRegistration({
      payment_method: 'voucher', voucher_service: 'jump_video', extra_booking: 'video',
      camera_flyer_id: 7,
    }))
    await screen.findByText('Zu kassieren')
    expect(await screen.findByLabelText(/Kameraflieger/)).toBeEnabled()

    await user.selectOptions(screen.getByLabelText(/Gebuchte Leistung/), 'none')
    expect(screen.getByLabelText(/Kameraflieger/)).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Speichern' }))
    expect(vi.mocked(api.patch).mock.calls[0][1]).toMatchObject({ camera_flyer_id: null })
  })

  it('locks the Kameraflieger, saying why, when no video is involved at all', async () => {
    renderDetail()
    await screen.findByText('Zu kassieren')

    // Kept in place so the form does not reflow when a video is added later.
    expect(screen.getByLabelText(/Kameraflieger/)).toBeDisabled()
    expect(screen.getByText('Kein Video gebucht.')).toBeInTheDocument()
  })

  it('shows the plain weight hint while the surcharge matches the weight', async () => {
    renderDetail(makeRegistration({ weight_kg: 104, weight_surcharge: 'over_100' }))
    await screen.findByText('Zu kassieren')

    expect(screen.getByText('Eingetragenes Gewicht: 104 kg')).toBeInTheDocument()
  })

  it('points out a surcharge that no longer matches the weight, without changing it', async () => {
    // Waived by the manifest: the screen says so, and leaves the choice alone.
    renderDetail(makeRegistration({ weight_kg: 104, weight_surcharge: 'none' }))
    await screen.findByText('Zu kassieren')

    expect(screen.getByText('104 kg — Zuschlag ab 100 kg wäre fällig.')).toBeInTheDocument()
    expect((screen.getByLabelText(/Gewichtszuschlag/) as HTMLSelectElement).value).toBe('none')
  })

  it('points out a surcharge charged to a guest light enough to be free of it', async () => {
    renderDetail(makeRegistration({ weight_kg: 72, weight_surcharge: 'over_90' }))
    await screen.findByText('Zu kassieren')

    expect(screen.getByText('72 kg — kein Zuschlag fällig.')).toBeInTheDocument()
  })

  it('loads an existing note and saves an edited one', async () => {
    const user = userEvent.setup()
    const registration = makeRegistration({ notes: 'Zahlt Rest nächste Woche' })
    vi.mocked(api.patch).mockResolvedValue({ ...registration, notes: 'Rest am Sonntag' })
    renderDetail(registration)
    await screen.findByText('Zu kassieren')

    const field = screen.getByLabelText(/Anmerkungen/) as HTMLTextAreaElement
    expect(field.value).toBe('Zahlt Rest nächste Woche')

    await user.clear(field)
    await user.type(field, '  Rest am Sonntag  ')
    await user.click(screen.getByRole('button', { name: 'Speichern' }))

    expect(vi.mocked(api.patch).mock.calls[0][1]).toMatchObject({ notes: 'Rest am Sonntag' })
  })

  it('sends an emptied note as null so the export cell goes blank', async () => {
    const user = userEvent.setup()
    const registration = makeRegistration({ notes: 'Alte Notiz' })
    vi.mocked(api.patch).mockResolvedValue({ ...registration, notes: null })
    renderDetail(registration)
    await screen.findByText('Zu kassieren')

    await user.clear(screen.getByLabelText(/Anmerkungen/))
    await user.click(screen.getByRole('button', { name: 'Speichern' }))

    expect(vi.mocked(api.patch).mock.calls[0][1]).toMatchObject({ notes: null })
  })

  it('lets the manifest type an exception price', async () => {
    const user = userEvent.setup()
    renderDetail()
    await screen.findByText('Zu kassieren')

    await user.click(screen.getByLabelText('abweichender Preis'))
    const input = screen.getByLabelText('Preis (EUR)') as HTMLInputElement
    // Prefilled from the computed amount so a small correction is a small edit.
    expect(input.value).toBe('270')

    await user.clear(input)
    await user.type(input, '250')
    expect(total()).toBe('250 €')
  })

  it('sends the typed price, and otherwise leaves the price to the server', async () => {
    const user = userEvent.setup()
    renderDetail()
    await screen.findByText('Zu kassieren')

    await user.selectOptions(screen.getByLabelText(/Gewichtszuschlag/), 'over_90')
    await user.click(screen.getByRole('button', { name: 'Speichern' }))

    expect(vi.mocked(api.patch).mock.calls[0][1]).toMatchObject({
      weight_surcharge: 'over_90',
      price_override: 0,
    })
    expect(vi.mocked(api.patch).mock.calls[0][1]).not.toHaveProperty('price')

    await user.click(screen.getByLabelText('abweichender Preis'))
    await user.click(screen.getByRole('button', { name: 'Speichern' }))

    expect(vi.mocked(api.patch).mock.calls[1][1]).toMatchObject({ price: 310 })
  })

  it('deletes the registration after asking, and returns to the list', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.mocked(api.remove).mockResolvedValue(undefined)
    const { onBack } = renderDetail()
    await screen.findByText('Zu kassieren')

    await user.click(screen.getByRole('button', { name: 'Registrierung löschen' }))

    expect(confirm).toHaveBeenCalledWith('Registrierung von Anna Muster löschen?')
    expect(api.remove).toHaveBeenCalledWith(1)
    expect(onBack).toHaveBeenCalled()
    confirm.mockRestore()
  })

  it('deletes nothing when the question is answered with no', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    const { onBack } = renderDetail()
    await screen.findByText('Zu kassieren')

    await user.click(screen.getByRole('button', { name: 'Registrierung löschen' }))

    expect(api.remove).not.toHaveBeenCalled()
    expect(onBack).not.toHaveBeenCalled()
    confirm.mockRestore()
  })

  it('stays on the screen and reports a failed delete', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.mocked(api.remove).mockRejectedValue(new Error('Löschen fehlgeschlagen'))
    const { onBack } = renderDetail()
    await screen.findByText('Zu kassieren')

    await user.click(screen.getByRole('button', { name: 'Registrierung löschen' }))

    // Queried through the bar, not the document: the button that failed is
    // pinned to the viewport, so a message anywhere else can be off-screen.
    const bar = within(document.querySelector('.save-bar') as HTMLElement)
    expect(await bar.findByText('Löschen fehlgeschlagen')).toBeInTheDocument()
    expect(onBack).not.toHaveBeenCalled()
    confirm.mockRestore()
  })

  it('shows a placeholder person when the guest has no photo', async () => {
    renderDetail()
    await screen.findByText('Zu kassieren')

    expect(screen.getByRole('img', { name: 'Kein Foto' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Foto entfernen' })).not.toBeInTheDocument()
  })

  it.each([
    ['male', 'male'],
    ['female', 'female'],
    ['diverse', 'diverse'],
    [null, 'diverse'],
  ] as const)('a guest of gender %s gets the %s placeholder', async (gender, silhouette) => {
    renderDetail(makeRegistration({ gender }))
    await screen.findByText('Zu kassieren')

    expect(screen.getByRole('img', { name: 'Kein Foto' })).toHaveAttribute('data-silhouette', silhouette)
  })

  it('shows the photo when there is one', async () => {
    renderDetail(makeRegistration({ photo_filename: 'p1.jpg' }))
    await screen.findByText('Zu kassieren')

    const img = screen.getByRole('img', { name: 'Foto von Anna Muster' })
    expect(img.getAttribute('src')).toBe('/api/registrations/1/photo.jpg?v=p1.jpg')
    expect(screen.queryByRole('img', { name: 'Kein Foto' })).not.toBeInTheDocument()
  })

  it('follows a row whose photo changed', async () => {
    const { rerender } = render(
      <Detail registration={makeRegistration({ photo_filename: 'p1.jpg' })} onBack={vi.fn()} onSaved={vi.fn()} />)
    await screen.findByText('Zu kassieren')

    rerender(
      <Detail registration={makeRegistration({ photo_filename: 'p2.jpg' })} onBack={vi.fn()} onSaved={vi.fn()} />)

    expect(screen.getByRole('img', { name: 'Foto von Anna Muster' }).getAttribute('src'))
      .toBe('/api/registrations/1/photo.jpg?v=p2.jpg')
  })

  it('shows a photo taken meanwhile and keeps unsaved edits', async () => {
    const user = userEvent.setup()
    renderDetail(makeRegistration({ photo_filename: 'p1.jpg' }))
    await screen.findByText('Zu kassieren')
    await user.selectOptions(screen.getByLabelText('Zahlungsart'), 'cash')
    vi.mocked(api.list).mockResolvedValue([
      makeRegistration({ id: 2, photo_filename: 'other.jpg' }),
      makeRegistration({ photo_filename: 'p2.jpg' }),
    ])

    act(() => fireChangedEvent())

    await waitFor(() =>
      expect(screen.getByRole('img', { name: 'Foto von Anna Muster' }).getAttribute('src'))
        .toBe('/api/registrations/1/photo.jpg?v=p2.jpg'))
    expect(api.list).toHaveBeenCalledWith('2026-07-09')
    expect(screen.getByLabelText('Zahlungsart')).toHaveValue('cash')
  })

  it('offers the day crew first', async () => {
    vi.mocked(api.masters).mockResolvedValue([
      { id: 1, name: 'Bauer' }, { id: 2, name: 'Gruber' },
    ])
    vi.mocked(api.list).mockResolvedValue([
      makeRegistration({ id: 2, jump_date: today(), tandem_master_id: 2 }),
    ])
    renderDetail(makeRegistration({ jump_date: today() }))
    await screen.findByText('Zu kassieren')

    const heute = await screen.findByRole('group', { name: 'Heute' })
    expect(within(heute).getByRole('option', { name: 'Gruber' })).toBeInTheDocument()
    expect(within(screen.getByRole('group', { name: 'Alle' })).getAllByRole('option'))
      .toHaveLength(2)
  })

  it('shows Kein Foto when the photo was removed meanwhile', async () => {
    renderDetail(makeRegistration({ photo_filename: 'p1.jpg' }))
    await screen.findByText('Zu kassieren')
    vi.mocked(api.list).mockResolvedValue([makeRegistration({ photo_filename: null })])

    act(() => fireChangedEvent())

    expect(await screen.findByRole('img', { name: 'Kein Foto' })).toBeInTheDocument()
  })

  it('removes the photo after confirmation', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.mocked(api.removePhoto).mockResolvedValue(undefined)
    renderDetail(makeRegistration({ photo_filename: 'p1.jpg' }))
    await screen.findByText('Zu kassieren')

    await user.click(screen.getByRole('button', { name: 'Foto entfernen' }))

    expect(confirm).toHaveBeenCalledWith('Foto von Anna Muster entfernen?')
    expect(api.removePhoto).toHaveBeenCalledWith(1)
    expect(await screen.findByRole('img', { name: 'Kein Foto' })).toBeInTheDocument()
    expect(screen.queryByRole('img', { name: 'Foto von Anna Muster' })).not.toBeInTheDocument()
    confirm.mockRestore()
  })

  it('keeps the photo when removal is not confirmed', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    renderDetail(makeRegistration({ photo_filename: 'p1.jpg' }))
    await screen.findByText('Zu kassieren')

    await user.click(screen.getByRole('button', { name: 'Foto entfernen' }))

    expect(api.removePhoto).not.toHaveBeenCalled()
    expect(screen.getByRole('img', { name: 'Foto von Anna Muster' })).toBeInTheDocument()
    confirm.mockRestore()
  })

  it('keeps the photo and reports a failed removal', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    vi.mocked(api.removePhoto).mockRejectedValue(new Error('Foto entfernen fehlgeschlagen'))
    renderDetail(makeRegistration({ photo_filename: 'p1.jpg' }))
    await screen.findByText('Zu kassieren')

    await user.click(screen.getByRole('button', { name: 'Foto entfernen' }))

    const bar = within(document.querySelector('.save-bar') as HTMLElement)
    expect(await bar.findByText('Foto entfernen fehlgeschlagen')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'Foto von Anna Muster' })).toBeInTheDocument()
    confirm.mockRestore()
  })

  it('clears the voucher service when the guest no longer pays by voucher', async () => {
    const user = userEvent.setup()
    renderDetail(makeRegistration({ payment_method: 'voucher', voucher_service: 'jump' }))
    await screen.findByText('Zu kassieren')

    await user.selectOptions(screen.getByLabelText('Zahlungsart'), 'cash')
    await user.click(screen.getByRole('button', { name: 'Speichern' }))

    expect(vi.mocked(api.patch).mock.calls[0][1]).toMatchObject({
      payment_method: 'cash',
      voucher_service: null,
      voucher_number: null,
    })
  })

  const OK_CHECK = {
    configured: true, readable: true, status: 'ok' as const, number: '26-001',
    paidAt: '2026-01-14', paidText: null, amount: 355, art: 'Tandem + Video',
    service: 'jump_video' as const, isAddOn: false, redeemedAt: null, datedOn: null, error: null,
  }

  async function typeVoucherNumber(user: ReturnType<typeof userEvent.setup>, number: string) {
    await user.selectOptions(screen.getByLabelText('Zahlungsart'), 'voucher')
    await user.type(screen.getByLabelText('Gutschein-Nr.'), number)
  }

  it('says a voucher is paid and still unused', async () => {
    const user = userEvent.setup()
    vi.mocked(api.checkVoucher).mockResolvedValue(OK_CHECK)
    renderDetail()
    await screen.findByText('Zu kassieren')

    await typeVoucherNumber(user, '26-001')

    expect(await screen.findByText(/Bezahlt am 14\.01\.2026/)).toBeInTheDocument()
  })

  it('warns about an unpaid voucher without locking anything', async () => {
    const user = userEvent.setup()
    vi.mocked(api.checkVoucher).mockResolvedValue({ ...OK_CHECK, status: 'unpaid', paidAt: null })
    renderDetail()
    await screen.findByText('Zu kassieren')

    await typeVoucherNumber(user, '26-007')

    expect(await screen.findByText(/Nicht bezahlt/)).toBeInTheDocument()
    // The operator is standing in front of the guest; the software does not decide.
    expect(screen.getByRole('button', { name: 'Speichern' })).toBeEnabled()
  })

  it('quotes whatever text stands in EinzahlDat', async () => {
    const user = userEvent.setup()
    vi.mocked(api.checkVoucher).mockResolvedValue({
      ...OK_CHECK, status: 'cancelled', paidAt: null, paidText: 'STORNO',
    })
    renderDetail()
    await screen.findByText('Zu kassieren')

    await typeVoucherNumber(user, '26-009')

    expect(await screen.findByText(/STORNO/)).toBeInTheDocument()
  })

  it('says when a voucher was already redeemed', async () => {
    const user = userEvent.setup()
    vi.mocked(api.checkVoucher).mockResolvedValue({
      ...OK_CHECK, status: 'redeemed', redeemedAt: '2026-07-12',
    })
    renderDetail()
    await screen.findByText('Zu kassieren')

    await typeVoucherNumber(user, '26-002')

    expect(await screen.findByText(/Bereits eingelöst am 12\.07\.2026/)).toBeInTheDocument()
  })

  it('points out an Art that does not match the chosen Leistung', async () => {
    const user = userEvent.setup()
    vi.mocked(api.checkVoucher).mockResolvedValue(OK_CHECK)
    renderDetail()
    await screen.findByText('Zu kassieren')

    await typeVoucherNumber(user, '26-001')
    await screen.findByText(/Bezahlt am/)
    await user.selectOptions(screen.getByLabelText(/Gutschein-Leistung/), 'jump')

    expect(await screen.findByText(/Laut Liste: Tandem \+ Video/)).toBeInTheDocument()
  })

  it('names the Art even when it matches the chosen Leistung', async () => {
    const user = userEvent.setup()
    vi.mocked(api.checkVoucher).mockResolvedValue(OK_CHECK)
    renderDetail()
    await screen.findByText('Zu kassieren')

    await typeVoucherNumber(user, '26-001')
    await screen.findByText(/Bezahlt am/)
    await user.selectOptions(screen.getByLabelText(/Gutschein-Leistung/), 'jump_video')

    // Agreement is worth saying out loud: the Art is what the list was paid
    // for, and reading it off the screen beats opening the list to check.
    const line = await screen.findByText(/Laut Liste: Tandem \+ Video/)
    expect(line.className).not.toContain('warn')
  })

  it('names the Art when no Leistung is chosen yet', async () => {
    const user = userEvent.setup()
    vi.mocked(api.checkVoucher).mockResolvedValue(OK_CHECK)
    renderDetail()
    await screen.findByText('Zu kassieren')

    await typeVoucherNumber(user, '26-001')

    expect(await screen.findByText(/Laut Liste: Tandem \+ Video/)).toBeInTheDocument()
  })

  it('shows the amount then and now, without calling the gap a problem', async () => {
    const user = userEvent.setup()
    vi.mocked(api.checkVoucher).mockResolvedValue(OK_CHECK)
    renderDetail()
    await screen.findByText('Zu kassieren')

    await typeVoucherNumber(user, '26-001')

    // 355 € paid then, 270 + 100 at today's table. Every older voucher is below
    // today's price; that is the club's arrangement, so it is stated, not flagged.
    const line = await screen.findByText(/355 € damals/)
    expect(line.textContent).toContain('370 € heute')
    expect(line.className).not.toContain('warn')
  })

  // The club charges no top-up for vouchers from this year: no block, nothing
  // to tick, and the plain line says why there is no difference to decide.
  it('shows no difference for a voucher from an exempt year, and says so', async () => {
    const user = userEvent.setup()
    vi.mocked(api.dayTables).mockResolvedValue({
      prices: PRICES, payouts: PAYOUTS, frozen: true, voucherTopupFree: 'this_year',
      current: { prices: PRICES, payouts: PAYOUTS },
    })
    vi.mocked(api.checkVoucher).mockResolvedValue({ ...OK_CHECK, datedOn: '2026-01-10' })
    renderDetail()
    await screen.findByText('Zu kassieren')

    await typeVoucherNumber(user, '26-001')
    await screen.findByText(/Bezahlt am/)
    await user.selectOptions(screen.getByLabelText(/Gutschein-Leistung/), 'jump_video')

    expect(document.querySelector('.voucher-difference')).toBeNull()
    expect(screen.queryByLabelText(/Differenz dazurechnen/)).not.toBeInTheDocument()
    expect(await screen.findByText('355 € damals · 370 € heute · kein Aufpreis (Gutschein aus 2026)'))
      .toBeInTheDocument()
  })

  it('keeps the difference for a voucher from before the exempt years', async () => {
    const user = userEvent.setup()
    vi.mocked(api.dayTables).mockResolvedValue({
      prices: PRICES, payouts: PAYOUTS, frozen: true, voucherTopupFree: 'this_year',
      current: { prices: PRICES, payouts: PAYOUTS },
    })
    vi.mocked(api.checkVoucher).mockResolvedValue({ ...OK_CHECK, datedOn: '2025-11-10' })
    renderDetail()
    await screen.findByText('Zu kassieren')

    await typeVoucherNumber(user, '26-001')
    await screen.findByText(/Bezahlt am/)
    await user.selectOptions(screen.getByLabelText(/Gutschein-Leistung/), 'jump_video')

    expect(document.querySelector('.voucher-difference')).not.toBeNull()
    expect(screen.getByLabelText(/Differenz dazurechnen/)).toBeInTheDocument()
  })

  it('sets the difference apart from the plain damals-heute line', async () => {
    const user = userEvent.setup()
    vi.mocked(api.checkVoucher).mockResolvedValue(OK_CHECK)
    renderDetail()
    await screen.findByText('Zu kassieren')

    await typeVoucherNumber(user, '26-001')
    await screen.findByText(/Bezahlt am/)
    // 355 € paid then; the voucher covers Sprung + Video, which is 370 today.
    await user.selectOptions(screen.getByLabelText(/Gutschein-Leistung/), 'jump_video')

    const block = document.querySelector('.voucher-difference')
    expect(block).not.toBeNull()
    expect(block!.textContent).toContain('355 €')
    expect(block!.textContent).toContain('370 €')
    expect(block!.textContent).toContain('15 €')
  })

  it('leaves the total alone until the difference is actually charged', async () => {
    const user = userEvent.setup()
    vi.mocked(api.checkVoucher).mockResolvedValue(OK_CHECK)
    renderDetail()
    await screen.findByText('Zu kassieren')

    await typeVoucherNumber(user, '26-001')
    await screen.findByText(/Bezahlt am/)
    await user.selectOptions(screen.getByLabelText(/Gutschein-Leistung/), 'jump_video')

    // Honouring an old voucher at today's price is the club's default.
    expect(total()).toBe('0 €')

    await user.click(screen.getByLabelText(/Differenz dazurechnen/))

    expect(total()).toBe('15 €')
    expect(document.querySelector('.price-breakdown')!.textContent)
      .toContain('Gutschein-Differenz')
  })

  it('sends the difference decision and the amount it was read from', async () => {
    const user = userEvent.setup()
    vi.mocked(api.checkVoucher).mockResolvedValue(OK_CHECK)
    renderDetail()
    await screen.findByText('Zu kassieren')

    await typeVoucherNumber(user, '26-001')
    await screen.findByText(/Bezahlt am/)
    await user.selectOptions(screen.getByLabelText(/Gutschein-Leistung/), 'jump_video')
    await user.click(screen.getByLabelText(/Differenz dazurechnen/))
    await user.click(screen.getByRole('button', { name: 'Speichern' }))

    expect(vi.mocked(api.patch).mock.calls[0][1]).toMatchObject({
      voucher_topup: 1,
      voucher_amount: 355,
    })
  })

  it('says nothing about a difference when the voucher covers today’s price', async () => {
    const user = userEvent.setup()
    // Bought at 370, which is exactly what Sprung + Video costs today.
    vi.mocked(api.checkVoucher).mockResolvedValue({ ...OK_CHECK, amount: 370 })
    renderDetail()
    await screen.findByText('Zu kassieren')

    await typeVoucherNumber(user, '26-001')
    await screen.findByText(/Bezahlt am/)
    await user.selectOptions(screen.getByLabelText(/Gutschein-Leistung/), 'jump_video')

    expect(document.querySelector('.voucher-difference')).toBeNull()
    expect(screen.queryByLabelText(/Differenz dazurechnen/)).not.toBeInTheDocument()
  })

  it('drops the difference from the bill when the voucher is dropped', async () => {
    const user = userEvent.setup()
    vi.mocked(api.checkVoucher).mockResolvedValue(OK_CHECK)
    renderDetail()
    await screen.findByText('Zu kassieren')

    await typeVoucherNumber(user, '26-001')
    await screen.findByText(/Bezahlt am/)
    await user.selectOptions(screen.getByLabelText(/Gutschein-Leistung/), 'jump_video')
    await user.click(screen.getByLabelText(/Differenz dazurechnen/))
    await user.selectOptions(screen.getByLabelText('Zahlungsart'), 'cash')

    // The guest pays the full price like anyone else; a difference to a voucher
    // that is no longer in play would be money charged twice.
    expect(total()).toBe('370 €')
    await user.click(screen.getByRole('button', { name: 'Speichern' }))
    expect(vi.mocked(api.patch).mock.calls[0][1]).toMatchObject({
      voucher_topup: 0,
      voucher_amount: null,
    })
  })

  it('says nothing at all when no list is configured', async () => {
    const user = userEvent.setup()
    // Everything an answer could be built from is present and only `configured`
    // is false, so each of the three lines below is held back by that flag alone
    // — the one thing an empty voucherListPath is supposed to switch off.
    vi.mocked(api.checkVoucher).mockResolvedValue({ ...OK_CHECK, configured: false })
    renderDetail()
    await screen.findByText('Zu kassieren')

    await typeVoucherNumber(user, '26-001')
    // A Leistung that disagrees with the list's Art, so the Art line has
    // something it *could* say — without this the assertion below would hold
    // even if the line stopped checking whether a list is configured at all.
    await user.selectOptions(screen.getByLabelText(/Gutschein-Leistung/), 'jump')
    await waitFor(() => expect(api.checkVoucher).toHaveBeenCalledWith('26-001'))
    // Let the resolved check reach the screen, so this tests silence and not
    // merely a check that has not come back yet.
    await act(async () => {})

    expect(screen.queryByText(/Gutscheinliste/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Bezahlt am/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Laut Liste/)).not.toBeInTheDocument()
    expect(screen.queryByText(/damals/)).not.toBeInTheDocument()
  })

  it('drops the previous number’s answer as soon as the number changes', async () => {
    const user = userEvent.setup()
    vi.mocked(api.checkVoucher).mockResolvedValue(OK_CHECK)
    renderDetail()
    await screen.findByText('Zu kassieren')

    await typeVoucherNumber(user, '26-001')
    expect(await screen.findByText(/Bezahlt am 14\.01\.2026/)).toBeInTheDocument()

    // One more keystroke and the line on screen is a statement about the club's
    // money for a number that is no longer in the field. Found by regex: the
    // status lines live inside the label, so its accessible name grows as soon
    // as an answer is on screen.
    await user.type(screen.getByLabelText(/Gutschein-Nr\./), '2')
    expect(screen.queryByText(/Bezahlt am 14\.01\.2026/)).not.toBeInTheDocument()
  })

  it('says a redemption reached the club list and stays there', async () => {
    // Put back to open, but the date is already in the club's file. The file
    // keeps it, so the screen has to say so.
    renderDetail(makeRegistration({
      payment_method: 'voucher', voucher_number: '26-001', voucher_service: 'jump',
      paid_at: null,
      voucher_redeemed_at: '2026-07-09T10:00:00.000Z',
      voucher_redeem_synced_at: '2026-07-09T10:00:00.000Z',
    }))
    await screen.findByText('Zu kassieren')

    const line = screen.getByText(/Einlösung am 09\.07\.2026 in die Gutscheinliste eingetragen/)
    expect(line.textContent).toContain('Das Datum bleibt dort stehen.')
    // A statement, not something to fix.
    expect(line.className).not.toContain('warn')
  })

  it('says a redemption is recorded but still owed to the club list', async () => {
    renderDetail(makeRegistration({
      payment_method: 'voucher', voucher_number: '26-001', voucher_service: 'jump',
      paid_at: '2026-07-09T10:00:00.000Z',
      voucher_redeemed_at: '2026-07-09T10:00:00.000Z',
      voucher_redeem_synced_at: null,
      voucher_check_status: null,
      voucher_check_detail: null,
      voucher_accepted: 0,
    }))
    await screen.findByText('Kassiert')

    const line = screen.getByText(/noch nicht in die Gutscheinliste geschrieben/)
    expect(line.textContent).toContain('Einlösung vermerkt')
    expect(line.className).not.toContain('warn')
  })

  it('says nothing about a redemption on a row that has none', async () => {
    renderDetail(makeRegistration({ payment_method: 'voucher', voucher_number: '26-001' }))
    await screen.findByText('Zu kassieren')

    expect(screen.queryByText(/Einlösung/)).not.toBeInTheDocument()
  })

  it('splits the manifest into who flies them, what they get and what they pay', async () => {
    const user = userEvent.setup()
    renderDetail()
    await screen.findByText('Zu kassieren')

    // Who flies them, and on whose money.
    const zuteilung = screen.getByRole('region', { name: 'Zuteilung' })
    expect(within(zuteilung).getByLabelText('Tandemmaster')).toBeInTheDocument()
    expect(within(zuteilung).getByLabelText('Load-Nr.')).toBeInTheDocument()
    expect(within(zuteilung).getByLabelText('Zahlungsart')).toBeInTheDocument()

    // What they get.
    const leistung = screen.getByRole('region', { name: 'Leistung' })
    expect(within(leistung).getByLabelText(/Gebuchte Leistung/)).toBeInTheDocument()
    expect(within(leistung).getByLabelText(/Gewichtszuschlag/)).toBeInTheDocument()
    expect(within(leistung).getByLabelText(/Kameraflieger/)).toBeInTheDocument()
    expect(within(leistung).getByLabelText(/Anmerkungen/)).toBeInTheDocument()

    // What they pay.
    const kassa = screen.getByRole('region', { name: 'Kassa' })
    expect(within(kassa).getByText('Zu kassieren')).toBeInTheDocument()
    expect(within(kassa).getByLabelText('abweichender Preis')).toBeInTheDocument()

    // The voucher block still hangs off the Zahlungsart that summons it, in the
    // same panel — a block that opened in a different column would open where
    // nobody is looking.
    await user.selectOptions(within(zuteilung).getByLabelText('Zahlungsart'), 'voucher')
    expect(within(zuteilung).getByRole('group', { name: 'Gutschein' })).toBeInTheDocument()

    // A field left behind in two panels during the move would satisfy every
    // assertion above: each region would still find its own copy.
    expect(screen.getAllByLabelText('Tandemmaster')).toHaveLength(1)
    expect(screen.getAllByLabelText(/Gebuchte Leistung/)).toHaveLength(1)
    expect(screen.getAllByLabelText(/Anmerkungen/)).toHaveLength(1)
  })

  it('keeps every action that leaves this row in one bar', async () => {
    const user = userEvent.setup()
    renderDetail()
    await screen.findByText('Zu kassieren')

    const bar = document.querySelector('.save-bar')
    expect(bar).not.toBeNull()

    const actions = within(bar as HTMLElement)
    expect(actions.getByRole('link', { name: 'Vertrag öffnen' })).toBeInTheDocument()
    expect(actions.getByRole('link', { name: 'Urkunde drucken' }))
      .toHaveAttribute('href', '/api/registrations/1/urkunde.pdf')
    expect(actions.getByRole('button', { name: 'Speichern' })).toBeInTheDocument()
    // Set apart from the rest so it is never the button next to Speichern.
    expect(actions.getByRole('button', { name: /Registrierung löschen/ }))
      .toHaveClass('detail-delete')

    // The message the button produces has to land in the same pinned strip —
    // below it, on a screen that scrolls, an operator working at the top would
    // never see it.
    await user.click(actions.getByRole('button', { name: 'Speichern' }))
    expect(await actions.findByText('Gespeichert.')).toBeInTheDocument()
  })

  describe('a jump day older than the price list', () => {
    beforeEach(() => {
      vi.mocked(api.dayTables).mockResolvedValue({
        prices: { ...PRICES, jump: 250, video: 80 },
        payouts: PAYOUTS,
        frozen: true, voucherTopupFree: 'never' as const,
        current: { prices: PRICES, payouts: PAYOUTS },
      })
    })

    it('prices the row from the day, not from the settings', async () => {
      renderDetail()
      await screen.findByText('Zu kassieren')

      expect(total()).toBe('250 €')
    })

    it('prices an added video from that same day list', async () => {
      renderDetail()
      await screen.findByText('Zu kassieren')

      await userEvent.selectOptions(screen.getByLabelText(/Gebuchte Leistung/), 'video')

      // 250 + 80 from the day, not 270 + 100 from the settings.
      expect(total()).toBe('330 €')
    })

    it('says which list a day that is over ran on, and that it stays', async () => {
      renderDetail()
      await screen.findByText('Zu kassieren')

      expect(screen.getByText(/Preisliste vom Tagesbeginn/)).toBeInTheDocument()
      expect(screen.getByText(/Abgeschlossene Tage bleiben/)).toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: /Preise für diesen Tag/ })
      ).not.toBeInTheDocument()
    })

    it('points at the manifest button while the day is still running', async () => {
      renderDetail(makeRegistration({ jump_date: today() }))
      await screen.findByText('Zu kassieren')

      // The action belongs to the whole day, so it lives in the list, not here.
      expect(screen.getByText(/lässt sich der ganze Tag/)).toBeInTheDocument()
      expect(
        screen.queryByRole('button', { name: /Preise für diesen Tag/ })
      ).not.toBeInTheDocument()
    })
  })
})

describe('Detail — money state and safeguards', () => {
  const CANCELLED_CHECK = {
    configured: true, readable: true, status: 'cancelled' as const, number: '26-004',
    paidAt: null, paidText: 'STORNO', amount: 270, art: 'Tandem',
    service: 'jump' as const, isAddOn: false, redeemedAt: null, datedOn: null, error: null,
  }

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(api.masters).mockResolvedValue([])
    vi.mocked(api.flyers).mockResolvedValue([{ id: 7, name: 'Peter' }])
    vi.mocked(api.dayTables).mockResolvedValue({
      prices: PRICES, payouts: PAYOUTS, frozen: true, voucherTopupFree: 'never' as const,
      current: { prices: PRICES, payouts: PAYOUTS },
    })
    vi.mocked(api.patch).mockImplementation(async (_id, fields) =>
      makeRegistration(fields as Partial<Registration>))
  })

  // A cancelled voucher used to take the whole jump off the bill, with only a
  // line of small print to say the guest was flying free.
  it('charges the full price for a voucher the club list rejects', async () => {
    const user = userEvent.setup()
    vi.mocked(api.checkVoucher).mockResolvedValue(CANCELLED_CHECK)
    renderDetail(makeRegistration({ payment_method: 'voucher', voucher_service: 'jump' }))
    await screen.findByText('Zu kassieren')

    await user.type(screen.getByLabelText('Gutschein-Nr.'), '26-004')

    expect(await within(kassa()).findByRole('alert')).toHaveTextContent(
      'Gutschein laut Liste ungültig — volle Summe kassieren.')
    expect(total()).toBe('270 €')
    expect(within(kassa()).getByText('Gutschein ungültig')).toBeInTheDocument()
  })

  it('takes a rejected voucher off only once someone honours it', async () => {
    const user = userEvent.setup()
    vi.mocked(api.checkVoucher).mockResolvedValue(CANCELLED_CHECK)
    renderDetail(makeRegistration({ payment_method: 'voucher', voucher_service: 'jump' }))
    await screen.findByText('Zu kassieren')
    await user.type(screen.getByLabelText('Gutschein-Nr.'), '26-004')
    await within(kassa()).findByRole('alert')

    await user.click(screen.getByLabelText('trotzdem anerkennen'))

    expect(total()).toBe('0 €')
    expect(within(kassa()).getByRole('alert')).toHaveTextContent('wird trotzdem abgezogen')
    await user.click(screen.getByRole('button', { name: 'Speichern' }))
    expect(vi.mocked(api.patch).mock.calls[0][1]).toMatchObject({ voucher_accepted: 1 })
  })

  it('prices a saved row with the verdict stored on it until the check is back', async () => {
    vi.mocked(api.checkVoucher).mockReturnValue(new Promise(() => {}))
    renderDetail(makeRegistration({
      payment_method: 'voucher', voucher_service: 'jump', voucher_number: '26-002',
      voucher_check_status: 'unpaid',
    }))
    await screen.findByText('Zu kassieren')

    expect(total()).toBe('270 €')
  })

  it('says an open row is open and offers to collect it here', async () => {
    renderDetail()
    await screen.findByText('Zu kassieren')

    expect(within(kassa()).getByText('Offen')).toBeInTheDocument()
    expect(within(kassa()).getByRole('button', { name: '270 € kassieren' })).toBeEnabled()
  })

  // An operator back from an interruption has to see whether the money is in.
  it('says when and into which till a collected row was paid', async () => {
    const paidAt = '2026-07-09T13:54:00.000Z'
    renderDetail(makeRegistration({ payment_method: 'cash', price: 270, paid_at: paidAt }))
    await screen.findByText('Kassiert')

    const time = new Date(paidAt).toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' })
    expect(within(kassa()).getByText(`Kassiert ${time} · Bar`)).toBeInTheDocument()
    expect(within(kassa()).queryByRole('button', { name: /kassieren/ })).not.toBeInTheDocument()
  })

  it('says what saving a collected row would change in the till', async () => {
    const user = userEvent.setup()
    renderDetail(makeRegistration({
      payment_method: 'cash', price: 270, paid_at: '2026-07-09T13:54:00.000Z',
    }))
    await screen.findByText('Kassiert')
    expect(screen.queryByText(/Bereits kassiert/)).not.toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText(/Gebuchte Leistung/), 'video')
    await user.selectOptions(screen.getByLabelText('Zahlungsart'), 'card')

    expect(screen.getByText(/Bereits kassiert/)).toHaveTextContent(
      'Bereits kassiert — Speichern ändert die Kassa: 270 € → 370 €, Bar → Karte.')
  })

  it('collects a row whose till is known without asking, saving the screen with it', async () => {
    const user = userEvent.setup()
    const { onSaved } = renderDetail(makeRegistration({ payment_method: 'cash' }))
    await screen.findByText('Zu kassieren')

    await user.type(screen.getByLabelText('Load-Nr.'), '4')
    await user.click(within(kassa()).getByRole('button', { name: '270 € kassieren' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(vi.mocked(api.patch).mock.calls[0][1]).toMatchObject({
      paid: true, payment_method: 'cash', load_number: 4,
    })
    expect(onSaved).toHaveBeenCalled()
  })

  it('asks for the till when the row has none', async () => {
    const user = userEvent.setup()
    renderDetail()
    await screen.findByText('Zu kassieren')

    await user.click(within(kassa()).getByRole('button', { name: '270 € kassieren' }))
    const dialog = screen.getByRole('dialog')
    await user.selectOptions(within(dialog).getByLabelText('Zahlungsart'), 'Karte')
    await user.click(within(dialog).getByRole('button', { name: 'Kassieren' }))

    expect(vi.mocked(api.patch).mock.calls[0][1]).toMatchObject({ paid: true, payment_method: 'card' })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('reports unsaved edits, and stops claiming "Gespeichert." after the next one', async () => {
    const user = userEvent.setup()
    const onDirtyChange = vi.fn()
    render(
      <Detail
        registration={makeRegistration()}
        onBack={() => {}}
        onSaved={() => {}}
        onDirtyChange={onDirtyChange}
      />
    )
    await screen.findByText('Zu kassieren')
    expect(onDirtyChange).toHaveBeenLastCalledWith(false)

    await user.type(screen.getByLabelText('Load-Nr.'), '3')
    expect(onDirtyChange).toHaveBeenLastCalledWith(true)
    expect(screen.getByText('Ungespeicherte Änderungen')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Speichern' }))
    expect(await screen.findByText('Gespeichert.')).toBeInTheDocument()
    expect(onDirtyChange).toHaveBeenLastCalledWith(false)

    await user.type(screen.getByLabelText('Load-Nr.'), '1')
    expect(screen.queryByText('Gespeichert.')).not.toBeInTheDocument()
    expect(screen.getByText('Ungespeicherte Änderungen')).toBeInTheDocument()
  })

  it('does not count the voucher amount the list fills in as an edit', async () => {
    const onDirtyChange = vi.fn()
    vi.mocked(api.checkVoucher).mockResolvedValue({ ...CANCELLED_CHECK, status: 'ok', paidText: null })
    render(
      <Detail
        registration={makeRegistration({ payment_method: 'voucher', voucher_number: '26-001' })}
        onBack={() => {}}
        onSaved={() => {}}
        onDirtyChange={onDirtyChange}
      />
    )
    await waitFor(() => expect(api.checkVoucher).toHaveBeenCalled())
    expect(onDirtyChange).not.toHaveBeenCalledWith(true)
  })

  it('keeps the voucher amount when the list cannot be read', async () => {
    const user = userEvent.setup()
    vi.mocked(api.list).mockResolvedValue([])
    vi.mocked(api.checkVoucher).mockResolvedValue({
      ...CANCELLED_CHECK, number: '26-001', readable: false, status: null, paidText: null,
      amount: null, art: null, service: null, error: 'Gutscheinliste nicht lesbar',
    })
    renderDetail(makeRegistration({
      payment_method: 'voucher', voucher_number: '26-001', voucher_service: 'jump',
      voucher_amount: 200, voucher_topup: 1, price: 70,
    }))
    await screen.findByText('Zu kassieren')
    await waitFor(() => expect(api.checkVoucher).toHaveBeenCalledWith('26-001'))
    // Let the resolved check reach the screen before anything is saved.
    await act(async () => {})

    await user.type(screen.getByLabelText('Load-Nr.'), '3')
    await user.click(screen.getByRole('button', { name: 'Speichern' }))

    expect(vi.mocked(api.patch).mock.calls[0][1]).toMatchObject({ voucher_amount: 200 })
  })

  it('clears the voucher amount for a number the list does not know', async () => {
    const user = userEvent.setup()
    vi.mocked(api.list).mockResolvedValue([])
    vi.mocked(api.checkVoucher).mockResolvedValue({
      ...CANCELLED_CHECK, number: '26-001', status: 'not_found', paidText: null,
      amount: null, art: null, service: null,
    })
    renderDetail(makeRegistration({
      payment_method: 'voucher', voucher_number: '26-001', voucher_service: 'jump',
      voucher_amount: 200,
    }))
    await screen.findByText('Zu kassieren')
    await waitFor(() => expect(api.checkVoucher).toHaveBeenCalledWith('26-001'))
    // Let the resolved check reach the screen before anything is saved.
    await act(async () => {})

    await user.type(screen.getByLabelText('Load-Nr.'), '3')
    await user.click(screen.getByRole('button', { name: 'Speichern' }))

    expect(vi.mocked(api.patch).mock.calls[0][1]).toMatchObject({ voucher_amount: null })
  })

  it('shows the voucher service the server filled in after saving', async () => {
    const user = userEvent.setup()
    // No answer from the list here, so whatever the screen shows afterwards
    // came from the saved row and not from a live check.
    vi.mocked(api.checkVoucher).mockRejectedValue(new Error('offline'))
    // The server reads the service off the club's list when the number is
    // saved, raises the booking to match and keeps the amount it was paid.
    vi.mocked(api.patch).mockImplementation(async (_id, fields) => makeRegistration({
      ...(fields as Partial<Registration>),
      voucher_service: 'jump_video', extra_booking: 'video', voucher_amount: 200,
    }))
    renderDetail(makeRegistration({ payment_method: 'voucher' }))
    await screen.findByText('Zu kassieren')

    await user.type(screen.getByLabelText('Gutschein-Nr.'), '26-001')
    await user.click(screen.getByRole('button', { name: 'Speichern' }))

    expect(await screen.findByText('Gespeichert.')).toBeInTheDocument()
    expect(screen.getByLabelText(/Gutschein-Leistung/)).toHaveDisplayValue('Sprung+Video')
    expect(screen.getByLabelText(/Gebuchte Leistung/)).toHaveDisplayValue('Video')
    expect(screen.queryByText('Ungespeicherte Änderungen')).not.toBeInTheDocument()
  })

  it('says when the prices could not be loaded and loads them again on request', async () => {
    const user = userEvent.setup()
    vi.mocked(api.dayTables).mockRejectedValueOnce(new Error('offline'))
    renderDetail()

    expect(await screen.findByText('Preise konnten nicht geladen werden.')).toBeInTheDocument()
    expect(screen.queryByText('Preise werden geladen…')).not.toBeInTheDocument()
    // Before the table arrives the computed amount is 0 — overriding from it
    // would store the jump as free.
    expect(screen.getByLabelText('abweichender Preis')).toBeDisabled()

    await user.click(within(kassa()).getByRole('button', { name: 'Erneut versuchen' }))
    expect(await screen.findByText('Zu kassieren')).toBeInTheDocument()
    expect(total()).toBe('270 €')
  })

  it('says when the crew lists could not be loaded', async () => {
    vi.mocked(api.masters).mockRejectedValueOnce(new Error('offline'))
    renderDetail()

    expect(await screen.findByText('Tandemmaster und Kameraflieger konnten nicht geladen werden.'))
      .toBeInTheDocument()
  })

  it('points out a booked video that nobody films yet', async () => {
    const user = userEvent.setup()
    renderDetail()
    await screen.findByText('Zu kassieren')

    await user.selectOptions(screen.getByLabelText(/Gebuchte Leistung/), 'video')
    expect(screen.getByText('Video gebucht — noch kein Kameraflieger.')).toHaveClass('warn')

    await user.selectOptions(screen.getByLabelText('Kameraflieger'), 'Peter')
    expect(screen.queryByText(/noch kein Kameraflieger/)).not.toBeInTheDocument()
  })
})
