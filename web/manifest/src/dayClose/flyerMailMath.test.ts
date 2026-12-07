import { describe, expect, it } from 'vitest'
import { flyerMailDefault } from './flyerMailMath'
import type { FlyerMailState } from '../api'

const flyer = (over: Partial<FlyerMailState> = {}): FlyerMailState => ({
  id: 1, name: 'Anna', email: 'anna@x.at', guests: [{ name: 'A' }, { name: 'B' }, { name: 'C' }],
  sentAt: null, sentGuestCount: null, error: null, ...over,
})

describe('flyerMailDefault', () => {
  it('no email → not tickable', () => {
    expect(flyerMailDefault(flyer({ email: null }))).toEqual({ tickable: false, ticked: false })
  })
  it('never sent → ticked', () => {
    expect(flyerMailDefault(flyer())).toEqual({ tickable: true, ticked: true })
  })
  it('a failed first attempt is still never sent → ticked', () => {
    expect(flyerMailDefault(flyer({ error: 'Adresse abgelehnt' }))).toEqual({ tickable: true, ticked: true })
  })
  it('sent, same count → unticked', () => {
    expect(flyerMailDefault(flyer({ sentAt: '2026-11-08T17:42:00Z', sentGuestCount: 3 })))
      .toEqual({ tickable: true, ticked: false })
  })
  it('sent, more guests now → ticked', () => {
    expect(flyerMailDefault(flyer({ sentAt: '2026-11-08T17:42:00Z', sentGuestCount: 2 })))
      .toEqual({ tickable: true, ticked: true })
  })
})
