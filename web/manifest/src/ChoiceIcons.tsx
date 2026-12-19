import type { ReactNode } from 'react'

// Line glyphs for the manifest cards' icon sliders (Leistung, Zahlung), drawn
// in the stroke style of CheckIcon and TrashIcon. All share one height; a wide
// glyph (two cameras) takes a wider viewBox instead of shrinking.
const HEIGHT = 20

function Glyph({ width = 24, children }: { width?: number; children: ReactNode }) {
  return (
    <svg
      width={(HEIGHT * width) / 24}
      height={HEIGHT}
      viewBox={`0 0 ${width} 24`}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

// Bar: a banknote with a small stack of coins.
export function CashIcon() {
  return (
    <Glyph>
      <rect x="1.5" y="3.5" width="14" height="8" rx="1.5" />
      <circle cx="8.5" cy="7.5" r="1.75" />
      <ellipse cx="17.5" cy="15.5" rx="4.5" ry="1.75" />
      <path d="M13 15.5v3c0 .97 2 1.75 4.5 1.75s4.5-.78 4.5-1.75v-3" />
      <path d="M13 17c0 .97 2 1.75 4.5 1.75S22 17.97 22 17" />
    </Glyph>
  )
}

// Karte: a card with its magnetic stripe.
export function CardIcon() {
  return (
    <Glyph>
      <rect x="2.5" y="5" width="19" height="14" rx="2" />
      <path d="M2.5 9.5h19" />
      <path d="M6 15h4" />
    </Glyph>
  )
}

// Gutschein: a gift card with ribbon and bow (the usual "redeem" picture).
export function VoucherIcon() {
  return (
    <Glyph>
      <rect x="3" y="9" width="18" height="11" rx="1.5" />
      <path d="M12 9v11" />
      <path d="M12 9C10.5 6 7.5 5 7 6.8 6.6 8.3 9 9 12 9Z" />
      <path d="M12 9c1.5-3 4.5-4 5-2.2.4 1.5-2 2.2-5 2.2Z" />
    </Glyph>
  )
}

// nur Sprung: a canopy with the jumper hanging below it.
export function JumpIcon() {
  return (
    <Glyph>
      <path d="M3 10C4 5.5 7.8 3 12 3s8 2.5 9 7" />
      <path d="M3 10q2.25-1.4 4.5 0q2.25-1.4 4.5 0q2.25-1.4 4.5 0q2.25-1.4 4.5 0" />
      <path d="M3 10l9 7 9-7" />
      <circle cx="12" cy="19.5" r="1.5" fill="currentColor" />
    </Glyph>
  )
}

// Taking back a step on the card (calling off a voucher's removal).
export function UndoIcon() {
  return (
    <svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </svg>
  )
}

// An arrow to the right: the knob of the Kassieren pill.
export function ArrowIcon() {
  return (
    <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14" />
      <path d="m13 6 6 6-6 6" />
    </svg>
  )
}

// Video: a video camera.
export function VideoIcon() {
  return (
    <Glyph>
      <rect x="2.5" y="7" width="12.5" height="10" rx="2" />
      <path d="M15 11l6.5-3.5v9L15 13Z" />
    </Glyph>
  )
}

// Video + Foto: the video camera and a still camera side by side.
export function VideoPhotoIcon() {
  return (
    <Glyph width={40}>
      <rect x="1.5" y="7" width="12" height="10" rx="2" />
      <path d="M13.5 11 19 8v8l-5.5-3Z" />
      <path d="M24.5 8H27l1.5-2.5h5L35 8h2a1.5 1.5 0 0 1 1.5 1.5v8A1.5 1.5 0 0 1 37 19H24.5A1.5 1.5 0 0 1 23 17.5v-8A1.5 1.5 0 0 1 24.5 8Z" />
      <circle cx="30.75" cy="13.25" r="3" />
    </Glyph>
  )
}
