import type { ReactNode } from 'react'

// Line glyphs for the manifest's chips (Gutschein, Video, Foto), drawn in the
// stroke style of CheckIcon and TrashIcon. All share one size.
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

// Video: a video camera.
export function VideoIcon() {
  return (
    <Glyph>
      <rect x="3" y="7" width="12" height="10" rx="2" />
      <path d="m15 11 6-3.5v9L15 13" />
    </Glyph>
  )
}

// Foto: a still camera.
export function PhotoIcon() {
  return (
    <Glyph>
      <path d="M4 8h3l2-2.5h6L17 8h3v11H4z" />
      <circle cx="12" cy="13.5" r="3" />
    </Glyph>
  )
}
