import { useState } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import VoucherDialog from './VoucherDialog'
import * as api from './api'
import type { Prices, Registration, VoucherCheck } from './api'
import { useRowSaver } from './useRowSaver'
import type { TopupFree } from './pricing'

vi.mock('./api', () => ({
  patch: vi.fn(),
  checkVoucher: vi.fn(),
  getApiBase: vi.fn(() => ''),
}))

const patch = vi.mocked(api.patch)
const checkVoucher = vi.mocked(api.checkVoucher)

const PRICES: Prices = {
  jump: 259, video: 100, video_photo: 120, weight_over_90: 40, weight_over_100: 60,
}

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
    price: 0,
    payment_method: 'voucher',
    voucher_payment_method: null,
    voucher_number: '26-001',
    voucher_service: 'jump',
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

function makeCheck(overrides: Partial<VoucherCheck> = {}): VoucherCheck {
  return {
    configured: true,
    readable: true,
    status: 'ok',
    number: '26-001',
    paidAt: '2026-03-01',
    paidText: null,
    amount: 259,
    art: 'Tandemsprung',
    service: 'jump',
    isAddOn: false,
    redeemedAt: null,
    datedOn: null, error: null,
    ...overrides,
  }
}

// The dialog as List holds it: the live row, saved through the row's saver,
// with every answer folded back into the row.
function Harness({ initial, onClose, topupFree = 'never' }: {
  initial: Registration; onClose: () => void; topupFree?: TopupFree
}) {
  const [row, setRow] = useState(initial)
  const saver = useRowSaver(setRow)
  return (
    <VoucherDialog
      row={row}
      prices={PRICES}
      topupFree={topupFree}
      save={(fields) => saver.save(row.id, fields)}
      onClose={onClose}
    />
  )
}

function renderDialog(row: Registration, topupFree: TopupFree = 'never') {
  let stored = row
  patch.mockImplementation(async (_id, fields) => {
    stored = { ...stored, ...(fields as Partial<Registration>) }
    return stored
  })
  const onClose = vi.fn()
  render(<Harness initial={row} onClose={onClose} topupFree={topupFree} />)
  return { onClose }
}

beforeEach(() => {
  patch.mockReset()
  checkVoucher.mockReset()
  checkVoucher.mockResolvedValue(makeCheck())
})

describe('VoucherDialog', () => {
  it("saves a new number on Enter and shows the club list's verdict", async () => {
    const user = userEvent.setup()
    checkVoucher.mockImplementation(async (number) =>
      number === '26-002'
        ? makeCheck({ number, amount: 259 })
        : makeCheck({ number, status: 'unpaid', amount: 259 }))
    renderDialog(makeRow({
      voucher_check_status: 'unpaid', voucher_accepted: 1, voucher_amount: 259,
    }))
    await screen.findByText('Nicht bezahlt — Gutschein ist nicht gültig.')

    const number = screen.getByLabelText('Gutschein-Nr.')
    await user.clear(number)
    await user.type(number, '26-002')
    expect(patch).not.toHaveBeenCalled()
    await user.keyboard('{Enter}')

    expect(patch).toHaveBeenCalledTimes(1)
    expect(patch).toHaveBeenCalledWith(1, { voucher_number: '26-002', voucher_accepted: 0 })
    expect(await screen.findByText('Bezahlt am 01.03.2026, noch nicht eingelöst.')).toBeInTheDocument()
    expect(screen.getByLabelText('Gutschein-Nr.')).toHaveValue('26-002')
  })

  it('honouring a rejected voucher saves at once', async () => {
    const user = userEvent.setup()
    checkVoucher.mockResolvedValue(makeCheck({ status: 'unpaid', amount: 259 }))
    renderDialog(makeRow({ voucher_check_status: 'unpaid', voucher_amount: 259, price: 259 }))
    await screen.findByText('Nicht bezahlt — Gutschein ist nicht gültig.')

    expect(screen.getByRole('alert')).toHaveTextContent('Gutschein laut Liste ungültig — volle Summe kassieren.')
    await user.click(screen.getByLabelText('trotzdem anerkennen'))

    expect(patch).toHaveBeenCalledWith(1, { voucher_accepted: 1 })
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('Gutschein laut Liste ungültig — wird trotzdem abgezogen.'))
  })

  it('shows no difference for a voucher from an exempt year, and says so', async () => {
    checkVoucher.mockResolvedValue(makeCheck({ amount: 200, datedOn: '2026-01-10' }))
    renderDialog(makeRow(), 'this_year')

    expect(await screen.findByText('200 € damals · 259 € heute · kein Aufpreis (Gutschein aus 2026)'))
      .toBeInTheDocument()
    expect(screen.queryByLabelText('Differenz dazurechnen')).not.toBeInTheDocument()
  })

  it('keeps the difference for a voucher from before the exempt years', async () => {
    checkVoucher.mockResolvedValue(makeCheck({ amount: 200, datedOn: '2025-11-10' }))
    renderDialog(makeRow(), 'this_year')

    expect(await screen.findByLabelText('Differenz dazurechnen')).toBeInTheDocument()
  })

  it('says "kein Aufpreis" without a year when every voucher is exempt and this one has no date', async () => {
    checkVoucher.mockResolvedValue(makeCheck({ amount: 200, datedOn: null }))
    renderDialog(makeRow(), 'always')

    expect(await screen.findByText('200 € damals · 259 € heute · kein Aufpreis')).toBeInTheDocument()
  })

  it('charging the difference saves at once', async () => {
    const user = userEvent.setup()
    checkVoucher.mockResolvedValue(makeCheck({ amount: 200 }))
    renderDialog(makeRow())

    expect(await screen.findByText(/Gutschein damals 200 €/)).toHaveTextContent(
      'Gutschein damals 200 €, die gedeckte Leistung kostet heute 259 € — Differenz 59 €.')
    await user.click(screen.getByLabelText('Differenz dazurechnen'))

    expect(patch).toHaveBeenCalledWith(1, { voucher_topup: 1, voucher_amount: 200 })
    await waitFor(() => expect(screen.getByLabelText('Differenz dazurechnen')).toBeChecked())
  })

  it("stores the new voucher's amount when the top-up is charged", async () => {
    const user = userEvent.setup()
    // The first check (number A) answers at once; the second one (number B)
    // waits until the test lets it go.
    let answerB: (check: VoucherCheck) => void = () => {}
    checkVoucher.mockImplementation((number) =>
      number === '26-002'
        ? new Promise<VoucherCheck>((resolve) => { answerB = resolve })
        : Promise.resolve(makeCheck({ number, amount: 200 })))
    renderDialog(makeRow({ voucher_topup: 1, voucher_amount: 200, price: 59 }))
    await screen.findByText(/Gutschein damals 200 €/)

    const number = screen.getByLabelText('Gutschein-Nr.')
    await user.clear(number)
    await user.type(number, '26-002{Enter}')

    expect(patch).toHaveBeenCalledTimes(1)
    expect(patch).toHaveBeenLastCalledWith(1, { voucher_number: '26-002' })

    await waitFor(() => expect(checkVoucher).toHaveBeenCalledWith('26-002'))
    await act(async () => { answerB(makeCheck({ number: '26-002', amount: 259 })) })

    await waitFor(() => expect(patch).toHaveBeenCalledTimes(2))
    expect(patch).toHaveBeenLastCalledWith(1, { voucher_amount: 259 })
    expect(screen.queryByText(/Gutschein damals/)).not.toBeInTheDocument()
  })

  it('keeps the top-up when the voucher list cannot be read', async () => {
    checkVoucher.mockResolvedValue(makeCheck({
      readable: false, status: null, paidAt: null, amount: null, art: null, service: null,
      error: 'Gutscheinliste nicht lesbar',
    }))
    renderDialog(makeRow({ voucher_topup: 1, voucher_amount: 200, price: 59 }))
    await waitFor(() => expect(checkVoucher).toHaveBeenCalledWith('26-001'))
    // Let the resolved check reach the dialog, so this tests that nothing is
    // sent and not merely a check that has not come back yet.
    await act(async () => {})

    expect(patch).not.toHaveBeenCalled()
  })

  it('picks what the voucher covers with the Video and Foto chips', async () => {
    const user = userEvent.setup()
    checkVoucher.mockResolvedValue(makeCheck())
    renderDialog(makeRow())

    const chips = screen.getByRole('group', { name: 'Gutschein-Zusatzleistung' })
    expect(within(chips).getByRole('checkbox', { name: /^Video/ })).not.toBeChecked()
    await user.click(within(chips).getByRole('checkbox', { name: /^Foto/ }))

    expect(patch).toHaveBeenCalledWith(1, expect.objectContaining({ voucher_service: 'jump_video_photo' }))
  })

  it('closes without saving anything pending', async () => {
    const user = userEvent.setup()
    checkVoucher.mockResolvedValue(makeCheck({ amount: 200 }))
    const { onClose } = renderDialog(makeRow())
    // The amount the check brought is held for the next save, not sent itself.
    await screen.findByText(/Gutschein damals 200 €/)

    await user.click(screen.getByRole('button', { name: 'Schließen' }))

    expect(onClose).toHaveBeenCalledTimes(1)
    expect(patch).not.toHaveBeenCalled()
  })

  describe('opened from + Gutschein on a row that pays Bar', () => {
    const cashRow = () => makeRow({
      payment_method: 'cash', voucher_number: null, voucher_service: null, price: 259,
    })

    it('closed without a number, nothing is stored: no voucher', async () => {
      const user = userEvent.setup()
      const { onClose } = renderDialog(cashRow())

      await user.click(screen.getByRole('checkbox', { name: /^Video/ }))
      await user.click(screen.getByRole('button', { name: 'Schließen' }))

      expect(onClose).toHaveBeenCalledTimes(1)
      expect(patch).not.toHaveBeenCalled()
    })

    it('Escape without a number stores nothing either', async () => {
      const { onClose } = renderDialog(cashRow())

      // jsdom has no Escape handling for <dialog>: the browser's 'cancel'
      // event is fired directly.
      act(() => { document.querySelector('dialog')!.dispatchEvent(new Event('cancel', { cancelable: true })) })

      expect(onClose).toHaveBeenCalledTimes(1)
      expect(patch).not.toHaveBeenCalled()
    })

    it('the number makes it a voucher, keeping Bar for the rest', async () => {
      const user = userEvent.setup()
      // With a video booked, the voucher (Sprung until the list says more)
      // leaves something to pay, and Bar stays for it.
      renderDialog({ ...cashRow(), extra_booking: 'video', price: 359 })

      await user.type(screen.getByLabelText('Gutschein-Nr.'), '26-001{Enter}')

      expect(patch).toHaveBeenCalledTimes(1)
      expect(patch).toHaveBeenCalledWith(1, expect.objectContaining({
        payment_method: 'voucher', voucher_payment_method: 'cash', voucher_number: '26-001',
      }))
    })

    it('a service picked before the number is held and goes with it', async () => {
      const user = userEvent.setup()
      renderDialog(cashRow())

      await user.click(screen.getByRole('checkbox', { name: /^Video/ }))
      expect(patch).not.toHaveBeenCalled()
      await user.type(screen.getByLabelText('Gutschein-Nr.'), '26-001{Enter}')

      expect(patch).toHaveBeenCalledTimes(1)
      expect(patch).toHaveBeenCalledWith(1, expect.objectContaining({
        payment_method: 'voucher', voucher_number: '26-001', voucher_service: 'jump_video',
      }))
    })

    it('a number stored and then cleared before closing is taken back', async () => {
      const user = userEvent.setup()
      const { onClose } = renderDialog(cashRow())

      const number = screen.getByLabelText('Gutschein-Nr.')
      await user.type(number, '26-001{Enter}')
      await waitFor(() => expect(patch).toHaveBeenCalledTimes(1))
      await user.clear(number)
      await user.click(screen.getByRole('button', { name: 'Schließen' }))

      expect(onClose).toHaveBeenCalledTimes(1)
      await waitFor(() => expect(patch).toHaveBeenLastCalledWith(1, expect.objectContaining({ payment_method: 'cash' })))
    })
  })
})
