import { useEffect, useState } from 'react'
import type { Registration } from './api'
import { paymentLabel } from './labels'
import { formatEuro } from './pricing'

// How long the receipt stands where the card was. Paused while the pointer or
// the focus is on it, so "Rückgängig" never slips away under the hand.
// oxlint-disable-next-line react/only-export-components
export const RECEIPT_MS = 8000

export interface CollectReceiptProps {
  row: Registration
  busy: boolean
  onUndo: (row: Registration) => void
  onDone: (id: number) => void
}

// What one collect booked, in the words of the till: paid with what, and how
// much. Voucher first, then the till that took the rest.
// oxlint-disable-next-line react/only-export-components
export function receiptText(row: Registration): string {
  const parts = [`${row.first_name} ${row.last_name} kassiert`, formatEuro(row.price ?? 0)]
  if (row.payment_method === 'voucher') {
    const voucher = row.voucher_number ? `Gutschein ${row.voucher_number}` : 'Gutschein'
    const rest = (row.price ?? 0) > 0 && row.voucher_payment_method
      ? ` + ${paymentLabel(row.voucher_payment_method)}`
      : ''
    parts.push(voucher + rest)
  } else if (row.payment_method === 'cash' || row.payment_method === 'card') {
    parts.push(paymentLabel(row.payment_method))
  }
  return parts.join(' · ')
}

// A card collected without the dialog leaves this line in its place for a
// moment: what was booked, and the way back without scrolling to Kassiert.
export default function CollectReceipt({ row, busy, onUndo, onDone }: CollectReceiptProps) {
  const [held, setHeld] = useState(false)

  useEffect(() => {
    if (held) return
    const timer = window.setTimeout(() => onDone(row.id), RECEIPT_MS)
    return () => window.clearTimeout(timer)
  }, [held, onDone, row.id])

  return (
    <div
      className="collect-receipt"
      role="status"
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <span className="collect-receipt-text">{receiptText(row)}</span>
      <button
        type="button"
        className="collect-receipt-undo"
        disabled={busy}
        onClick={() => onUndo(row)}
      >
        Rückgängig
      </button>
    </div>
  )
}
