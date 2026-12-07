import type { FlyerMailState } from '../api'

/**
 * Whether a flyer can be mailed, and whether the step ticks them from the
 * start. Someone who already has this day's mail stays unticked so a day
 * closed again does not mail them twice — unless guests were added since,
 * which they would otherwise never hear about.
 */
export function flyerMailDefault(f: FlyerMailState): { tickable: boolean; ticked: boolean } {
  if (f.email === null || f.email.trim() === '') return { tickable: false, ticked: false }
  if (f.sentAt === null) return { tickable: true, ticked: true }
  return { tickable: true, ticked: f.sentGuestCount !== f.guests.length }
}

/** One flyer's result after the send phase. */
export type MailOutcome =
  | { id: number; name: string; ok: true }
  | { id: number; name: string; ok: false; error: string }
