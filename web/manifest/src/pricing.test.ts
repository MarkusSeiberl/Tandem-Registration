import { describe, expect, it } from 'vitest'
import { priceLines, topupExempt, voucherTopup } from './pricing'
import type { Prices } from './api'

const p: Prices = { jump: 270, video: 100, video_photo: 120, weight_over_90: 40, weight_over_100: 60 }

// Mirror of tests/pricing.test.ts on the server: the two rules must agree.
describe('topupExempt', () => {
  it('counts whole calendar years back from the jump day', () => {
    expect(topupExempt('2026-03-01', '2026-07-01', 'this_year')).toBe(true)
    expect(topupExempt('2025-12-31', '2026-07-01', 'this_year')).toBe(false)
    expect(topupExempt('2025-01-01', '2026-07-01', 'two_years')).toBe(true)
    expect(topupExempt('2024-12-31', '2026-07-01', 'two_years')).toBe(false)
    expect(topupExempt('2024-01-01', '2026-07-01', 'three_years')).toBe(true)
    expect(topupExempt('2023-12-31', '2026-07-01', 'three_years')).toBe(false)
    expect(topupExempt('2026-03-01', '2026-07-01', 'never')).toBe(false)
  })

  it('exempts a voucher without a date only when every voucher is', () => {
    expect(topupExempt(null, '2026-07-01', 'three_years')).toBe(false)
    expect(topupExempt(undefined, '2026-07-01', 'this_year')).toBe(false)
    expect(topupExempt(null, '2026-07-01', 'always')).toBe(true)
  })
})

describe('voucherTopup', () => {
  it('charges nothing for an exempt voucher even with the box ticked', () => {
    const fields = {
      payment_method: 'voucher' as const, voucher_service: 'jump' as const,
      voucher_topup: 1, voucher_amount: 245,
    }
    expect(voucherTopup({ ...fields, voucher_topup_exempt: 0 }, p)).toBe(p.jump - 245)
    expect(voucherTopup({ ...fields, voucher_topup_exempt: 1 }, p)).toBe(0)
    expect(priceLines({ ...fields, voucher_topup_exempt: 1 }, p).map((l) => l.label))
      .not.toContain('Gutschein-Differenz')
  })
})
