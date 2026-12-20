import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import CollectReceipt, { RECEIPT_MS, receiptText } from './CollectReceipt'
import type { Registration } from './api'

function row(overrides: Partial<Registration> = {}): Registration {
  return {
    id: 7, first_name: 'Iris', last_name: 'Pichler', price: 270, payment_method: 'cash',
    voucher_payment_method: null, voucher_number: null, paid_at: '2026-12-18T12:00:00.000Z',
    ...overrides,
  } as Registration
}

afterEach(() => { vi.useRealTimers() })

describe('receiptText', () => {
  it('names the guest, the amount and the till', () => {
    expect(receiptText(row())).toBe('Iris Pichler kassiert · 270 € · Bar')
    expect(receiptText(row({ payment_method: 'card' }))).toBe('Iris Pichler kassiert · 270 € · Karte')
  })

  it('names the voucher, and the till of its rest when there is one', () => {
    expect(receiptText(row({ payment_method: 'voucher', voucher_number: 'asdf', price: 0 })))
      .toBe('Iris Pichler kassiert · 0 € · Gutschein asdf')
    expect(receiptText(row({
      payment_method: 'voucher', voucher_number: '26-001', voucher_payment_method: 'card', price: 40,
    }))).toBe('Iris Pichler kassiert · 40 € · Gutschein 26-001 + Karte')
  })
})

describe('CollectReceipt', () => {
  it('says what was booked and offers the way back', () => {
    const onUndo = vi.fn()
    const r = row()
    render(<CollectReceipt row={r} busy={false} onUndo={onUndo} onDone={vi.fn()} />)

    expect(screen.getByRole('status')).toHaveTextContent('Iris Pichler kassiert · 270 € · Bar')
    fireEvent.click(screen.getByRole('button', { name: 'Rückgängig' }))
    expect(onUndo).toHaveBeenCalledWith(r)
  })

  it('goes after its time, but not while the pointer or the focus is on it', () => {
    vi.useFakeTimers()
    const onDone = vi.fn()
    render(<CollectReceipt row={row()} busy={false} onUndo={vi.fn()} onDone={onDone} />)

    fireEvent.mouseEnter(screen.getByRole('status'))
    act(() => { vi.advanceTimersByTime(RECEIPT_MS * 2) })
    expect(onDone).not.toHaveBeenCalled()

    fireEvent.mouseLeave(screen.getByRole('status'))
    act(() => { vi.advanceTimersByTime(RECEIPT_MS - 1) })
    expect(onDone).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(1) })
    expect(onDone).toHaveBeenCalledWith(7)
  })

  it('keeps Rückgängig locked while another change is on the way', () => {
    render(<CollectReceipt row={row()} busy onUndo={vi.fn()} onDone={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Rückgängig' })).toBeDisabled()
  })
})
