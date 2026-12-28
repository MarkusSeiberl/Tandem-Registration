import { useEffect, useState } from 'react'
import { checkVoucher } from './api'
import type { VoucherCheck } from './api'

// What the club's list says about `number`, or null while there is no answer
// for the number currently in the field.
//
// Checked shortly after typing stops, not per keystroke: the club's list may
// live in OneDrive. The server caches it against the file's mtime, so a repeat
// check of the same number costs nothing.
export function useVoucherCheck(number: string, enabled: boolean): VoucherCheck | null {
  const [check, setCheck] = useState<VoucherCheck | null>(null)
  useEffect(() => {
    const trimmed = number.trim()
    if (!enabled || trimmed.length === 0) {
      setCheck(null)
      return
    }
    // The previous number's answer is about the previous number. Left on screen
    // for the debounce window it would state what the club's list says about a
    // voucher that is no longer in the field — a sentence about money that is
    // wrong for what the operator is looking at.
    setCheck(null)
    let cancelled = false
    const timer = setTimeout(() => {
      checkVoucher(trimmed)
        .then((result) => { if (!cancelled) setCheck(result) })
        .catch(() => { if (!cancelled) setCheck(null) })
    }, 350)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [number, enabled])
  return check
}
