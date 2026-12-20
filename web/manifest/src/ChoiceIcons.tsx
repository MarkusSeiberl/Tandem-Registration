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
