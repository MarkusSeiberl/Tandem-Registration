import { useId } from 'react'
import type { CSSProperties, ReactNode } from 'react'

export interface SegmentOption<T extends string> {
  value: T
  label: string // the tooltip, and the radio's name for screen readers
  // Without an icon the label itself is the segment's face, and no tooltip.
  icon?: ReactNode
}

export interface SegmentedPickerProps<T extends string> {
  label: string // names the group
  value: T | '' // '' when nothing is picked yet
  options: SegmentOption<T>[]
  disabled?: boolean
  className?: string
  onChange: (value: T) => void
  // Where nothing picked is a valid answer: clicking the picked one again, or
  // Delete/Backspace on the group, takes it back. Without it, both do nothing.
  onClear?: () => void
}

// A few choices as one row of icons, or of short words; the picked one sits
// on a thumb that slides over to the next pick. Radios underneath, so Tab and
// the arrow keys work as in any radio group. An icon's text shows only as a
// tooltip, on hover or keyboard focus.
export default function SegmentedPicker<T extends string>({
  label, value, options, disabled, className, onChange, onClear,
}: SegmentedPickerProps<T>) {
  const name = useId()
  const picked = options.findIndex((o) => o.value === value)
  const style = { '--segments': options.length, '--picked': picked } as CSSProperties

  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-disabled={disabled || undefined}
      className={className ? `segmented ${className}` : 'segmented'}
      style={style}
      onKeyDown={(e) => {
        if (onClear && value !== '' && !disabled && (e.key === 'Delete' || e.key === 'Backspace')) {
          e.preventDefault()
          onClear()
        }
      }}
    >
      {picked >= 0 && <span className="segmented-thumb" aria-hidden="true" />}
      {options.map((o) => (
        <label
          key={o.value}
          className={o.value === value ? 'segmented-option picked' : 'segmented-option'}
        >
          <input
            type="radio"
            className="visually-hidden"
            name={name}
            value={o.value}
            checked={o.value === value}
            disabled={disabled}
            aria-label={o.label}
            onChange={() => onChange(o.value)}
            // A click on the checked radio fires no change, only this.
            onClick={onClear && o.value === value ? onClear : undefined}
          />
          {o.icon ? (
            <>
              {o.icon}
              <span className="segmented-tip" aria-hidden="true">{o.label}</span>
            </>
          ) : (
            <span className="segmented-text" aria-hidden="true">{o.label}</span>
          )}
        </label>
      ))}
    </div>
  )
}
