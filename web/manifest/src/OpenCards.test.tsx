import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import OpenCards from './OpenCards'
import type { OpenCardsProps } from './OpenCards'
import * as api from './api'
import type { Registration } from './api'
import { useRowSaver } from './useRowSaver'

vi.mock('./api', () => ({
  list: vi.fn(),
  masters: vi.fn(),
  flyers: vi.fn(),
  getSettings: vi.fn(),
  patch: vi.fn(),
  getApiBase: vi.fn(() => ''),
}))

const patch = vi.mocked(api.patch)

const PRICES = {
  jump: 270, video: 100, video_photo: 120, weight_over_90: 40, weight_over_100: 60,
}
const MASTERS = [{ id: 1, name: 'Huber' }, { id: 2, name: 'Gruber' }]
const FLYERS = [{ id: 3, name: 'Maier' }, { id: 4, name: 'Lang' }]

function makeRow(overrides: Partial<Registration> = {}): Registration {
  return {
    id: 1,
    first_name: 'Anna',
    last_name: 'Muster',
    gender: 'female',
    age: 30,
    height_cm: 170,
    weight_kg: 70,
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
    payment_method: 'cash',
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

// List owns the saver and hands it down; the test stands in for List.
type CardsTestProps = Omit<OpenCardsProps, 'saver'> & { onSaved: (r: Registration) => void }

function CardsWithSaver({ onSaved, ...props }: CardsTestProps) {
  const saver = useRowSaver(onSaved)
  return <OpenCards {...props} saver={saver} />
}

function renderCards(rows: Registration[], overrides: Partial<CardsTestProps> = {}) {
  const props: CardsTestProps = {
    rows,
    allRows: rows,
    date: '2026-07-09',
    prices: PRICES,
    masters: MASTERS,
    flyers: FLYERS,
    checkedIds: new Set(),
    onToggleChecked: vi.fn(),
    onSelect: vi.fn(),
    onCollect: vi.fn(),
    onSaved: vi.fn(),
    onOpenVoucher: vi.fn(),
    busy: false,
    ...overrides,
  }
  const utils = render(<CardsWithSaver {...props} />)
  return {
    ...utils,
    props,
    rerenderWith: (next: Partial<CardsTestProps>) => utils.rerender(<CardsWithSaver {...props} {...next} />),
  }
}

const card = (name = 'Anna Muster') => screen.getByRole('article', { name })
const field = (label: string) => within(card()).getByLabelText(label)
// A card's chip (Tandemmaster, Kamera, Zuschlag), named "<label>: <shown text>".
const chip = (label: string, name = 'Anna Muster') =>
  within(card(name)).getByRole('button', { name: new RegExp(`^${label}:`) })
// Opens a chip's menu and picks an entry, the way a click-click pick goes.
async function choose(user: ReturnType<typeof userEvent.setup>, label: string, option: string) {
  await user.click(chip(label))
  await user.click(within(screen.getByRole('listbox', { name: label })).getAllByRole('option', { name: option })[0])
}
// One choice of a card's icon slider (Leistung, Zahlung).
const pick = (group: string, option: string, name = 'Anna Muster') =>
  within(within(card(name)).getByRole('radiogroup', { name: group })).getByRole('radio', { name: option })
// Named for the guest and for what it books ("Anna Muster: Bar kassieren").
const collectButton = () => within(card()).getByRole('button', { name: /^Anna Muster: / })

interface Deferred {
  resolve: (row: Registration) => void
  reject: (e: unknown) => void
}

// Leaves every patch call open until the test settles it by hand.
function deferPatches(): Deferred[] {
  const calls: Deferred[] = []
  patch.mockImplementation(() => new Promise<Registration>((resolve, reject) => {
    calls.push({ resolve, reject })
  }))
  return calls
}

beforeEach(() => {
  vi.restoreAllMocks()
  patch.mockReset()
  patch.mockImplementation(async (id, fields) => makeRow({ id, ...(fields as Partial<Registration>) }))
})

describe('OpenCards', () => {
  it('saves a picked tandem master at once', async () => {
    const user = userEvent.setup()
    renderCards([makeRow()])

    await choose(user, 'Tandemmaster', 'Gruber')

    expect(patch).toHaveBeenCalledWith(1, { tandem_master_id: 2 })
    await waitFor(() => expect(collectButton()).toBeEnabled())
  })

  it('lowering the booking sends the flyer with it', async () => {
    const user = userEvent.setup()
    renderCards([makeRow({ extra_booking: 'video', camera_flyer_id: 3 })])

    await user.click(pick('Leistung', 'Sprung'))

    expect(patch).toHaveBeenCalledWith(1, { extra_booking: 'none', camera_flyer_id: null })
    await waitFor(() => expect(collectButton()).toBeEnabled())
  })

  it('a voucher service raises the booking in the same save', async () => {
    const user = userEvent.setup()
    renderCards([makeRow({
      payment_method: 'voucher', voucher_number: '12345', voucher_service: 'jump', price: 0,
    })])

    await user.click(pick('Gutschein-Leistung', 'Sprung+Video'))

    expect(patch).toHaveBeenCalledWith(1, { voucher_service: 'jump_video', extra_booking: 'video' })
    await waitFor(() => expect(collectButton()).toBeEnabled())
  })

  it('booking then flyer arrive in that order', async () => {
    const user = userEvent.setup()
    const calls = deferPatches()
    const row = makeRow()
    renderCards([row])

    await user.click(pick('Leistung', 'Sprung+Video'))
    await choose(user, 'Kamera', 'Maier')

    expect(patch).toHaveBeenCalledTimes(1)
    expect(patch).toHaveBeenLastCalledWith(1, { extra_booking: 'video' })

    await act(async () => { calls[0].resolve({ ...row, extra_booking: 'video' }) })
    expect(patch).toHaveBeenCalledTimes(2)
    expect(patch).toHaveBeenLastCalledWith(1, { camera_flyer_id: 3 })

    await act(async () => { calls[1].resolve({ ...row, extra_booking: 'video', camera_flyer_id: 3 }) })
  })

  it('asks before dropping a voucher, and its till becomes the payment', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    renderCards([makeRow({
      payment_method: 'voucher', voucher_number: '12345', voucher_service: 'jump',
      extra_booking: 'video', voucher_topup: 1, voucher_amount: 250, voucher_accepted: 1,
      voucher_payment_method: 'cash', price: 120,
    })])

    await user.click(within(card()).getByRole('button', { name: 'Gutschein entfernen' }))

    expect(confirm).toHaveBeenCalledWith('Gutschein 12345 von Anna Muster entfernen und auf Bar umstellen?')
    expect(patch).not.toHaveBeenCalled()
    expect(within(card()).getByRole('button', { name: 'Gutschein 12345' })).toBeInTheDocument()

    confirm.mockReturnValue(true)
    await user.click(within(card()).getByRole('button', { name: 'Gutschein entfernen' }))

    expect(patch).toHaveBeenCalledWith(1, {
      payment_method: 'cash',
      voucher_number: null,
      voucher_service: null,
      voucher_topup: 0,
      voucher_amount: null,
      voucher_accepted: 0,
      voucher_payment_method: null,
    })
    await waitFor(() => expect(collectButton()).toBeEnabled())
  })

  it('a voucher with no till yet goes back to no payment, as before it was added', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const calls = deferPatches()
    const row = makeRow({
      payment_method: 'voucher', voucher_number: '12345', voucher_service: 'jump', price: 0,
    })
    renderCards([row])

    // Fully covered: nothing to pay, so no Bar/Karte while the voucher stands.
    expect(within(card()).queryByRole('radiogroup', { name: 'Zahlung' })).not.toBeInTheDocument()
    await user.click(within(card()).getByRole('button', { name: 'Gutschein entfernen' }))

    expect(confirm).toHaveBeenCalledWith('Gutschein 12345 von Anna Muster entfernen?')
    expect(patch).toHaveBeenCalledWith(1, {
      payment_method: null,
      voucher_number: null,
      voucher_service: null,
    })
    // Straight back to the plain card: + Gutschein, and Bar/Karte with neither picked.
    expect(within(card()).getByRole('button', { name: '+ Gutschein' })).toBeInTheDocument()
    for (const option of ['Bar', 'Karte']) expect(pick('Zahlung', option)).not.toBeChecked()

    await act(async () => { calls[0].resolve({ ...row, payment_method: null, voucher_number: null, voucher_service: null }) })
    await waitFor(() => expect(collectButton()).toBeEnabled())
  })

  it('a voucher with no till stays when the question is answered with no', async () => {
    const user = userEvent.setup()
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    renderCards([makeRow({
      payment_method: 'voucher', voucher_number: '12345', voucher_service: 'jump', price: 0,
    })])

    await user.click(within(card()).getByRole('button', { name: 'Gutschein entfernen' }))

    expect(patch).not.toHaveBeenCalled()
    expect(within(card()).getByRole('button', { name: 'Gutschein 12345' })).toBeInTheDocument()
  })

  it('no question without a number', async () => {
    const user = userEvent.setup()
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    renderCards([makeRow({ payment_method: 'voucher', voucher_payment_method: 'card' })])

    await user.click(within(card()).getByRole('button', { name: 'Gutschein entfernen' }))

    expect(confirm).not.toHaveBeenCalled()
    expect(patch).toHaveBeenCalledWith(1, expect.objectContaining({ payment_method: 'card' }))
    await waitFor(() => expect(collectButton()).toBeEnabled())
  })

  it('+ Gutschein only opens the dialog: nothing changes before a number is entered', async () => {
    const user = userEvent.setup()
    const row = makeRow({ payment_method: 'cash' })
    const { props } = renderCards([row])

    await user.click(within(card()).getByRole('button', { name: '+ Gutschein' }))

    expect(props.onOpenVoucher).toHaveBeenCalledWith(row)
    expect(patch).not.toHaveBeenCalled()
    expect(pick('Zahlung', 'Bar')).toBeChecked()
  })

  it('+ Gutschein on a row that still holds a number makes it a voucher at once, keeping Bar', async () => {
    const user = userEvent.setup()
    const row = makeRow({ payment_method: 'cash', voucher_number: '26-001' })
    const { props } = renderCards([row])

    await user.click(within(card()).getByRole('button', { name: '+ Gutschein' }))

    expect(patch).toHaveBeenCalledWith(1, expect.objectContaining({
      payment_method: 'voucher', voucher_payment_method: 'cash', voucher_number: '26-001',
    }))
    expect(props.onOpenVoucher).not.toHaveBeenCalled()
    await waitFor(() => expect(collectButton()).toBeEnabled())
  })

  it('with a voucher, Bar or Karte is the till for the rest', async () => {
    const user = userEvent.setup()
    renderCards([makeRow({
      payment_method: 'voucher', voucher_number: '12345', voucher_service: 'jump',
      extra_booking: 'video', price: 100,
    })])

    const payment = within(card()).getByRole('radiogroup', { name: 'Zahlung' })
    expect(within(payment).getAllByRole('radio').map((r) => r.getAttribute('value'))).toEqual(['cash', 'card'])
    await user.click(pick('Zahlung', 'Karte'))

    expect(patch).toHaveBeenCalledWith(1, { voucher_payment_method: 'card' })
    await waitFor(() => expect(collectButton()).toBeEnabled())
  })

  it('the chip shows the number and opens the dialog', async () => {
    const user = userEvent.setup()
    const row = makeRow({ payment_method: 'voucher', voucher_number: '12345', voucher_service: 'jump' })
    const { props } = renderCards([row])

    const chip = within(card()).getByRole('button', { name: 'Gutschein 12345' })
    expect(chip).toHaveTextContent('12345')
    await user.click(chip)

    expect(props.onOpenVoucher).toHaveBeenCalledWith(row)
    expect(patch).not.toHaveBeenCalled()
  })

  it('load saves on Enter, not per keystroke', async () => {
    const user = userEvent.setup()
    renderCards([makeRow()])

    await user.type(field('Load'), '12')
    expect(patch).not.toHaveBeenCalled()

    await user.keyboard('{Enter}')
    expect(patch).toHaveBeenCalledWith(1, { load_number: 12 })
    expect(patch).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(collectButton()).toBeEnabled())
  })

  it('a live refresh keeps a load being typed', async () => {
    const user = userEvent.setup()
    const row = makeRow()
    const { rerenderWith } = renderCards([row])

    await user.click(field('Load'))
    await user.keyboard('1')
    const refreshed = [{ ...row, load_number: 4 }]
    rerenderWith({ rows: refreshed, allRows: refreshed })

    expect(field('Load')).toHaveValue(1)
    expect(patch).not.toHaveBeenCalled()
  })

  it('clearing the load sends null', async () => {
    const user = userEvent.setup()
    renderCards([makeRow({ load_number: 7 })])

    await user.clear(field('Load'))
    await user.tab()

    expect(patch).toHaveBeenCalledWith(1, { load_number: null })
    await waitFor(() => expect(collectButton()).toBeEnabled())
  })

  it('a failed save shows its message and the stored value', async () => {
    const user = userEvent.setup()
    patch.mockRejectedValue(new Error('Load-Nr. ungültig'))
    renderCards([makeRow({ load_number: 4 })])

    await user.clear(field('Load'))
    await user.type(field('Load'), '-1')
    await user.tab()

    expect(patch).toHaveBeenCalledWith(1, { load_number: -1 })
    expect(await within(card()).findByRole('alert')).toHaveTextContent('Load-Nr. ungültig')
    expect(field('Load')).toHaveValue(4)
  })

  it("Kassieren waits for the row's save", async () => {
    const user = userEvent.setup()
    const calls = deferPatches()
    const row = makeRow()
    renderCards([row])

    await choose(user, 'Tandemmaster', 'Gruber')
    expect(collectButton()).toBeDisabled()

    await act(async () => { calls[0].resolve({ ...row, tandem_master_id: 2 }) })
    expect(collectButton()).toBeEnabled()
  })

  it('the name opens the detail screen, the controls do not', async () => {
    const user = userEvent.setup()
    const row = makeRow()
    const { props } = renderCards([row])

    await user.click(within(card()).getByRole('checkbox', { name: 'Anna Muster auswählen' }))
    await choose(user, 'Tandemmaster', 'Gruber')
    await waitFor(() => expect(collectButton()).toBeEnabled())
    await user.click(collectButton())
    await user.click(field('Load'))
    expect(props.onSelect).not.toHaveBeenCalled()
    expect(props.onToggleChecked).toHaveBeenCalledWith(1)
    expect(props.onCollect).toHaveBeenCalledWith(row)

    await user.click(within(card()).getByRole('button', { name: 'Anna Muster' }))
    expect(props.onSelect).toHaveBeenCalledWith(row)
  })

  it('Kamera is hidden without video', () => {
    renderCards([
      makeRow({ id: 1, extra_booking: 'none' }),
      makeRow({ id: 2, first_name: 'Ben', extra_booking: 'video' }),
    ])

    expect(within(card()).queryByRole('button', { name: /^Kamera:/ })).not.toBeInTheDocument()
    expect(chip('Kamera', 'Ben Muster')).toBeEnabled()
  })

  it('Gutschein is hidden unless paying by voucher', () => {
    renderCards([
      makeRow({ id: 1, payment_method: 'cash' }),
      makeRow({ id: 2, first_name: 'Ben', payment_method: 'voucher' }),
    ])

    expect(within(card()).queryByRole('radiogroup', { name: 'Gutschein-Leistung' })).not.toBeInTheDocument()
    expect(within(card()).queryByRole('button', { name: 'Gutschein…' })).not.toBeInTheDocument()
    expect(within(card()).getByRole('button', { name: '+ Gutschein' })).toBeEnabled()
    const ben = card('Ben Muster')
    expect(pick('Gutschein-Leistung', 'Sprung', 'Ben Muster')).toBeEnabled()
    expect(within(ben).getByRole('button', { name: 'Gutschein…' })).toBeEnabled()
  })

  it('an empty field shows its label as its empty text', () => {
    renderCards([makeRow({
      tandem_master_id: null, extra_booking: 'video', camera_flyer_id: null,
      payment_method: null,
    })])

    expect(chip('Tandemmaster')).toHaveAccessibleName('Tandemmaster: Tandemmaster wählen')
    expect(chip('Kamera')).toHaveAccessibleName('Kamera: Kameraflieger wählen')
    for (const option of ['Bar', 'Karte']) {
      expect(pick('Zahlung', option)).not.toBeChecked()
    }
    expect(field('Load')).toHaveAttribute('placeholder', '–')
    for (const label of ['Tandemmaster', 'Kamera']) {
      expect(chip(label)).toHaveClass('is-empty')
    }
    expect(chip('Zuschlag')).not.toHaveClass('is-empty')
  })

  it('an empty voucher service has nothing picked', () => {
    renderCards([makeRow({ payment_method: 'voucher', voucher_service: null })])

    for (const option of ['Sprung', 'Sprung+Video', 'Sprung+Video+Foto']) {
      expect(pick('Gutschein-Leistung', option)).not.toBeChecked()
    }
  })

  it('clicking the picked voucher service again clears it, like the old empty option', async () => {
    const user = userEvent.setup()
    renderCards([makeRow({
      payment_method: 'voucher', voucher_number: '12345', voucher_service: 'jump', price: 0,
    })])

    await user.click(pick('Gutschein-Leistung', 'Sprung'))

    expect(patch).toHaveBeenCalledTimes(1)
    expect(patch).toHaveBeenCalledWith(1, expect.objectContaining({ voucher_service: null }))
    await waitFor(() => expect(collectButton()).toBeEnabled())
  })

  it('the crew menu has the day crew first and a way to clear the pick', async () => {
    const user = userEvent.setup()
    renderCards([
      makeRow({ id: 1, tandem_master_id: 1 }),
      makeRow({ id: 2, first_name: 'Ben', tandem_master_id: 1 }),
    ])

    await user.click(chip('Tandemmaster'))
    const menu = screen.getByRole('listbox', { name: 'Tandemmaster' })
    // The test day is not today, so the group reads "An diesem Tag".
    const day = within(menu).getByRole('group', { name: 'An diesem Tag' })
    expect(within(day).getAllByRole('option')).toHaveLength(1)
    expect(within(day).getByRole('option', { name: 'Huber' })).toBeInTheDocument()
    await user.click(within(menu).getByRole('option', { name: 'Kein Tandemmaster' }))

    expect(patch).toHaveBeenCalledWith(1, { tandem_master_id: null })
    await waitFor(() => expect(collectButton()).toBeEnabled())
  })

  it('a crew chip shows the initials of who is picked', () => {
    renderCards([makeRow({ tandem_master_id: 2, extra_booking: 'video', camera_flyer_id: null })])

    expect(chip('Tandemmaster')).toHaveAccessibleName('Tandemmaster: Gruber')
    expect(within(chip('Tandemmaster')).getByText('G')).toHaveClass('avatar')
    expect(chip('Kamera').querySelector('.avatar.empty')).not.toBeNull()
  })

  it('age and weight stand apart from the name', () => {
    renderCards([makeRow()])

    expect(within(card()).getByText('30 J. · 70 kg')).toHaveClass('open-card-facts')
  })

  it('every field has its small label drawn over it', () => {
    renderCards([makeRow({ extra_booking: 'video', payment_method: 'voucher' })])

    const labels = [...card().querySelectorAll('.open-card-label')].map((l) => l.textContent)
    expect(labels).toEqual([
      'Load', 'Tandemmaster', 'Kamera', 'Zuschlag', 'Gutschein', 'Leistung', 'Gutschein-Leistung',
      'Zu zahlen', 'Zahlung',
    ])
    // Drawn only: the chips and sliders carry the label as their name already.
    expect(within(card()).getByText('Tandemmaster', { selector: '.open-card-label' }))
      .toHaveAttribute('aria-hidden', 'true')
  })

  it('Leistung and Gutschein-Leistung are icon sliders with the text as a tooltip, Zahlung is in words', () => {
    renderCards([makeRow({
      extra_booking: 'video', payment_method: 'voucher', voucher_service: 'jump',
      voucher_payment_method: 'cash', price: 100,
    })])

    const booking = within(card()).getByRole('radiogroup', { name: 'Leistung' })
    expect(within(booking).getAllByRole('radio').map((r) => r.getAttribute('value')))
      .toEqual(['none', 'video', 'video_photo'])
    const payment = within(card()).getByRole('radiogroup', { name: 'Zahlung' })
    expect(within(payment).getAllByRole('radio').map((r) => r.getAttribute('value')))
      .toEqual(['cash', 'card'])
    const service = within(card()).getByRole('radiogroup', { name: 'Gutschein-Leistung' })
    expect(within(service).getAllByRole('radio').map((r) => r.getAttribute('value')))
      .toEqual(['jump', 'jump_video', 'jump_video_photo'])

    expect(pick('Leistung', 'Sprung+Video')).toBeChecked()
    expect(pick('Leistung', 'Sprung')).not.toBeChecked()
    expect(pick('Zahlung', 'Bar')).toBeChecked()
    expect(pick('Gutschein-Leistung', 'Sprung')).toBeChecked()
    // Leistung is worded as Gutschein-Leistung beside it.
    for (const group of [booking, service]) {
      for (const text of ['Sprung', 'Sprung+Video', 'Sprung+Video+Foto']) {
        const tip = within(group).getByText(text, { selector: '.segmented-tip' })
        expect(tip).toHaveAttribute('aria-hidden', 'true')
        expect(tip.closest('label')?.querySelector('svg')).not.toBeNull()
      }
    }
    // The pick in words beside the pills, the same words in both rows.
    const words = [...card().querySelectorAll('.open-card-current')].map((w) => w.textContent)
    expect(words).toEqual(['Sprung+Video', 'Sprung'])
    for (const text of ['Bar', 'Karte']) {
      const word = within(payment).getByText(text, { selector: '.segmented-text' })
      expect(word.closest('label')?.querySelector('svg')).toBeNull()
    }
    expect(payment.querySelector('.segmented-tip')).toBeNull()
  })

  it('clicking the picked choice again sends nothing', async () => {
    const user = userEvent.setup()
    renderCards([makeRow({ extra_booking: 'none', payment_method: 'cash' })])

    await user.click(pick('Zahlung', 'Bar'))
    await user.click(pick('Leistung', 'Sprung'))

    expect(patch).not.toHaveBeenCalled()
  })

  it('locks the fields until the prices are in, and says so once', () => {
    renderCards([
      makeRow({ id: 1, extra_booking: 'video', payment_method: 'voucher' }),
      makeRow({ id: 2, first_name: 'Bruno', payment_method: 'cash' }),
    ], { prices: null })

    expect(screen.getByRole('status')).toHaveTextContent(
      'Die Preise für diesen Tag werden geladen. Bis dahin sind die Felder gesperrt.')
    expect(field('Load')).toBeDisabled()
    for (const label of ['Tandemmaster', 'Kamera', 'Zuschlag']) {
      expect(chip(label)).toBeDisabled()
    }
    for (const group of ['Leistung', 'Gutschein-Leistung']) {
      for (const radio of within(within(card()).getByRole('radiogroup', { name: group })).getAllByRole('radio')) {
        expect(radio).toBeDisabled()
      }
    }
    // A voucher's till waits for the prices: whether anything is left to pay
    // is not known yet, and it must not show only to vanish again.
    expect(within(card()).queryByRole('radiogroup', { name: 'Zahlung' })).not.toBeInTheDocument()
    expect(pick('Zahlung', 'Bar', 'Bruno Muster')).toBeDisabled()
    expect(within(card()).getByRole('button', { name: 'Gutschein…' })).toBeDisabled()
  })

  it('says when the prices could not be loaded', () => {
    renderCards([makeRow()], { prices: null, pricesFailed: true })

    expect(screen.getByRole('status')).toHaveTextContent(
      'Die Preise für diesen Tag konnten nicht geladen werden.')
  })

  it('says "Speichert…" while a pick is on its way and "Gespeichert" once it is in', async () => {
    const user = userEvent.setup()
    const calls = deferPatches()
    const row = makeRow()
    renderCards([row])

    await user.click(pick('Leistung', 'Sprung+Video'))
    const status = card().querySelector('.open-card-status')
    expect(status).toHaveAttribute('aria-live', 'polite')
    expect(status).toHaveTextContent('Speichert…')

    await act(async () => { calls[0].resolve({ ...row, extra_booking: 'video' }) })
    expect(status).toHaveTextContent('Gespeichert')
    await waitFor(() => expect(status).toHaveTextContent(/^$/), { timeout: 3000 })
  })

  it('a failed save marks its field and says the old value is back', async () => {
    const user = userEvent.setup()
    const calls = deferPatches()
    renderCards([makeRow({ payment_method: null })])

    await user.click(pick('Zahlung', 'Karte'))
    await act(async () => { calls[0].reject(new Error('Zahlungsart ungültig')) })

    expect(within(card()).getByRole('alert')).toHaveTextContent(
      'Zahlung nicht gespeichert: Zahlungsart ungültig. Der vorige Wert steht wieder da.')
    expect(within(card()).getByRole('radiogroup', { name: 'Zahlung' }).closest('.open-card-cell')).toHaveClass('failed')
    expect(within(card()).getByRole('radiogroup', { name: 'Leistung' }).closest('.open-card-cell')).not.toHaveClass('failed')
    expect(card().querySelector('.open-card-status')).toHaveTextContent(/^$/)
  })

  it('Tab reaches Kassieren after the payment and the voucher', () => {
    renderCards([makeRow()])

    const buttons = within(card()).getAllByRole('button')
    expect(buttons[buttons.length - 1]).toBe(collectButton())
  })

  it('reads out the reasons that are shown on hover or in orange', () => {
    renderCards([
      makeRow({ id: 1, extra_booking: 'video', weight_kg: 95, weight_surcharge: 'none', price_override: 1 }),
      makeRow({ id: 2, first_name: 'Bruno', payment_method: 'voucher', voucher_number: '26-001', voucher_check_status: 'not_found' }),
    ])

    expect(chip('Kamera')).toHaveAccessibleDescription('Video gebucht — noch kein Kameraflieger.')
    expect(chip('Zuschlag')).toHaveAccessibleDescription('95 kg — Zuschlag ab 90 kg wäre fällig.')
    expect(within(card()).getByText('(abweichender Preis)', { exact: false })).toHaveClass('visually-hidden')
    const bruno = card('Bruno Muster')
    expect(within(bruno).getByRole('button', { name: 'Bruno Muster' }))
      .toHaveAccessibleDescription('Nummer nicht in der Gutscheinliste.')
    expect(within(bruno).getByRole('button', { name: /^Bruno Muster: / }))
      .toHaveAccessibleDescription('Nummer nicht in der Gutscheinliste.')
  })

  it('Delete takes back the voucher service, as a second click does', async () => {
    const user = userEvent.setup()
    renderCards([makeRow({ payment_method: 'voucher', voucher_service: 'jump', price: 0 })])

    pick('Gutschein-Leistung', 'Sprung').focus()
    await user.keyboard('{Delete}')

    expect(patch).toHaveBeenCalledWith(1, expect.objectContaining({ voucher_service: null }))
  })

  it('flags a service that differs from the club list', () => {
    renderCards([makeRow({
      payment_method: 'voucher', voucher_number: '26-001',
      voucher_service: 'jump', voucher_list_service: 'jump_video',
    })])

    // The reason in words under the name, beside a drawn warning sign (not
    // the ⚠ character) that screen readers skip, as the words say it.
    expect(within(card()).getByText('Laut Liste: Sprung+Video', { selector: '.open-card-flag-text' }))
      .toBeInTheDocument()
    const sign = card().querySelector('.voucher-flag')
    expect(sign?.querySelector('svg')).not.toBeNull()
    expect(sign).not.toHaveTextContent('⚠')
    expect(sign).toHaveAttribute('aria-hidden', 'true')
    expect(card()).toHaveClass('voucher-flagged')
  })

  it('no flag for a matching service', () => {
    renderCards([makeRow({
      payment_method: 'voucher', voucher_number: '26-001',
      voucher_service: 'jump_video', voucher_list_service: 'jump_video', extra_booking: 'video',
    })])

    expect(card().querySelector('.voucher-flag')).toBeNull()
    expect(card()).not.toHaveClass('voucher-flagged')
  })

  it('"kein Zuschlag" reads as the quiet default, unless the weight calls for one', () => {
    renderCards([
      makeRow({ id: 1, weight_kg: 70, weight_surcharge: 'none' }),
      makeRow({ id: 2, first_name: 'Bruno', weight_kg: 95, weight_surcharge: 'none' }),
      makeRow({ id: 3, first_name: 'Carla', weight_kg: 95, weight_surcharge: 'over_90' }),
    ])
    const surcharge = (name: string) =>
      within(screen.getByRole('article', { name })).getByRole('button', { name: /^Zuschlag:/ }).closest('.chip-select')

    expect(surcharge('Anna Muster')).toHaveClass('is-default')
    expect(surcharge('Bruno Muster')).toHaveClass('warn')
    expect(surcharge('Bruno Muster')).not.toHaveClass('is-default')
    expect(surcharge('Carla Muster')).not.toHaveClass('is-default')
  })

  it('Kassieren is a plain button that says what it books', () => {
    renderCards([
      makeRow({ id: 1, first_name: 'Bar', payment_method: 'cash', price: 270 }),
      makeRow({ id: 2, first_name: 'Karte', payment_method: 'card', price: 270 }),
      makeRow({ id: 3, first_name: 'Offen', payment_method: null, price: 270 }),
      makeRow({ id: 4, first_name: 'Rest', payment_method: 'voucher', voucher_payment_method: 'card', price: 100 }),
      makeRow({ id: 5, first_name: 'Frei', payment_method: 'voucher', voucher_number: '26-001', price: 0 }),
      makeRow({ id: 6, first_name: 'Ohne', payment_method: 'voucher', price: 100 }),
    ])
    const action = (first: string) =>
      within(screen.getByRole('article', { name: `${first} Muster` })).getByRole('button', { name: /^\S+ Muster: / })

    expect(action('Bar')).toHaveTextContent(/^Bar kassieren$/)
    expect(action('Bar')).toHaveAccessibleName('Bar Muster: Bar kassieren')
    expect(action('Karte')).toHaveTextContent(/^Karte kassieren$/)
    // No till yet: the dialog will ask, so the word ends in dots.
    expect(action('Offen')).toHaveTextContent(/^Kassieren…$/)
    // A voucher's rest goes into its own till.
    expect(action('Rest')).toHaveTextContent(/^Karte kassieren$/)
    // Nothing owed: the voucher is redeemed at once.
    expect(action('Frei')).toHaveTextContent(/^Einlösen$/)
    expect(action('Ohne')).toHaveTextContent(/^Kassieren…$/)
    expect(action('Bar').querySelector('svg')).toBeNull()
  })

  it('marks a missing flyer and a surcharge that disagrees with the weight', () => {
    renderCards([makeRow({ extra_booking: 'video', weight_kg: 95, weight_surcharge: 'none' })])

    expect(chip('Kamera').closest('.warn')).toHaveAttribute('title', 'Video gebucht — noch kein Kameraflieger.')
    expect(chip('Zuschlag').closest('.warn')).toHaveAttribute('title', '95 kg — Zuschlag ab 90 kg wäre fällig.')
  })
})
