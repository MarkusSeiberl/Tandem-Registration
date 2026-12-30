import { useState } from 'react'
import type { ExtraBooking, Prices, VoucherService } from './api'
import { PhotoIcon, VideoIcon } from './ChoiceIcons'
import { formatEuro } from './pricing'

// What comes on top of the jump: nothing, Video, or Video and Foto. Foto is
// only ever flown with Video, so there is no level for Foto alone.
export type ServiceLevel = 0 | 1 | 2

export const BOOKING_OF_LEVEL: readonly ExtraBooking[] = ['none', 'video', 'video_photo']
export const VOUCHER_OF_LEVEL: readonly VoucherService[] = ['jump', 'jump_video', 'jump_video_photo']

export function levelOfBooking(b: ExtraBooking): ServiceLevel {
  return BOOKING_OF_LEVEL.indexOf(b) as ServiceLevel
}

// No service yet reads as the jump alone, the least a voucher covers.
export function levelOfVoucher(s: VoucherService | ''): ServiceLevel {
  return s === '' ? 0 : VOUCHER_OF_LEVEL.indexOf(s) as ServiceLevel
}

export interface ServiceChipsProps {
  label: string // names the group
  level: ServiceLevel
  prices: Prices | null // the chips' prices; none until the day's table is in
  disabled?: boolean
  // Where the surrounding layout already draws the label, the legend is kept
  // for screen readers only.
  hideLegend?: boolean
  onChange: (level: ServiceLevel) => void
}

const VIDEO_TAKES_PHOTO = 'Foto ist auch abgewählt, es geht nur mit Video.'
const PHOTO_TAKES_VIDEO = 'Video ist mitgebucht, Foto geht nur mit Video.'

// Video and Foto as two chips, joined by a bar that thickens when Foto rides on
// Video. A click never leaves Foto without Video: Foto brings Video along, and
// Video takes Foto with it, and the line under the chips says so when a click
// changed the other chip too.
export default function ServiceChips({
  label, level, prices, disabled, hideLegend, onChange,
}: ServiceChipsProps) {
  const [message, setMessage] = useState('')
  const video = level >= 1
  const photo = level === 2

  function pick(next: ServiceLevel, note: string) {
    setMessage(note)
    onChange(next)
  }

  const price = (amount: number | undefined) =>
    prices && amount !== undefined ? <>{' '}<small>+{formatEuro(amount)}</small></> : null

  return (
    <fieldset className="service-chips" disabled={disabled}>
      <legend className={hideLegend ? 'visually-hidden' : 'service-chips-legend'}>{label}</legend>
      <div className="service-chips-row">
        <label className={video ? 'service-chip on' : 'service-chip'}>
          <input
            type="checkbox"
            checked={video}
            onChange={() => pick(video ? 0 : 1, photo ? VIDEO_TAKES_PHOTO : '')}
          />
          <VideoIcon />
          <span className="service-chip-name">Video</span>
          {price(prices?.video)}
        </label>
        <span className={photo ? 'service-chips-link on' : 'service-chips-link'} aria-hidden="true" />
        <label className={photo ? 'service-chip on' : 'service-chip'}>
          <input
            type="checkbox"
            checked={photo}
            onChange={() => pick(photo ? 1 : 2, photo || video ? '' : PHOTO_TAKES_VIDEO)}
          />
          <PhotoIcon />
          <span className="service-chip-name">Foto</span>
          {price(prices ? prices.video_photo - prices.video : undefined)}
        </label>
      </div>
      <p aria-live="polite" className="service-chips-note">{message}</p>
    </fieldset>
  )
}
