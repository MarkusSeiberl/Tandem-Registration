import type { CSSProperties } from 'react'

// A few calm hues, far enough apart that two people on one day rarely share one.
const HUES = [212, 152, 28, 268, 340, 188, 44, 118]

// First letters of the first and the last word: "Gabriel Danninger" is GD.
function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return ''
  const first = words[0][0]
  const last = words.length > 1 ? words[words.length - 1][0] : ''
  return (first + last).toUpperCase()
}

// The same name always lands on the same hue, so a person keeps one colour.
function hueOf(name: string): number {
  let sum = 0
  for (const ch of name) sum = (sum * 31 + ch.charCodeAt(0)) % 9973
  return HUES[sum % HUES.length]
}

export interface AvatarProps {
  name: string // '' draws the empty, dashed circle: nobody picked
  size?: 'small' | 'large' // small in a chip, large beside the guest's name
}

// Initials in a circle: for the guest, a crew chip and its menu.
export default function Avatar({ name, size = 'small' }: AvatarProps) {
  const className = size === 'large' ? 'avatar large' : 'avatar'
  if (!name) return <span className={`${className} empty`} aria-hidden="true" />
  const style = { '--avatar-hue': hueOf(name) } as CSSProperties
  return (
    <span className={className} aria-hidden="true" style={style}>
      {initialsOf(name)}
    </span>
  )
}
