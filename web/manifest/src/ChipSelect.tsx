import { useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import CheckIcon from './CheckIcon'

export interface ChipOption<T> {
  value: T
  label: string
}

export interface ChipGroup<T> {
  label?: string // a heading over its entries; none for a plain list
  options: ChipOption<T>[]
}

export interface ChipSelectProps<T extends string | number> {
  label: string // names the chip and its menu
  value: T | '' // '' when nothing is picked
  groups: ChipGroup<T>[]
  emptyLabel: string // what the chip reads with nothing picked
  clearLabel?: string // a first entry that takes the pick back
  icon?: (value: T | '', text: string) => ReactNode // drawn before the text
  disabled?: boolean
  className?: string
  title?: string
  onChange: (value: T | '') => void
}

interface Entry<T> {
  key: string
  value: T | ''
  label: string
}

// A field as a chip that opens its own small menu, in place of the browser's
// dropdown whose open list cannot be styled. Still one click to open and one
// to pick. The menu is a listbox: ↑/↓, Home/End and Enter pick, Esc and Tab
// close, and so does a click outside.
export default function ChipSelect<T extends string | number>({
  label, value, groups, emptyLabel, clearLabel, icon, disabled, className, title, onChange,
}: ChipSelectProps<T>) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [up, setUp] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const chipRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const id = useId()

  // One flat list for the keyboard: the clear entry first, then every group's
  // entries in order. A person in Heute and in Alle stands there twice.
  const entries: Entry<T>[] = []
  if (clearLabel) entries.push({ key: 'clear', value: '', label: clearLabel })
  groups.forEach((g, gi) => g.options.forEach((o) => {
    entries.push({ key: `${gi}-${o.value}`, value: o.value, label: o.label })
  }))
  const pickedLabel = entries.find((e) => e.value !== '' && e.value === value)?.label
  const text = pickedLabel ?? emptyLabel

  useEffect(() => {
    if (!open) return
    menuRef.current?.focus()
    const close = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  function openMenu() {
    if (disabled) return
    const at = entries.findIndex((e) => e.value === value)
    setActive(at >= 0 ? at : 0)
    // Near the bottom of the window the menu would open off screen: then up.
    const rect = chipRef.current?.getBoundingClientRect()
    const below = rect ? window.innerHeight - rect.bottom : Infinity
    setUp(rect != null && below < 300 && rect.top > below)
    setOpen(true)
  }

  function closeMenu() {
    setOpen(false)
    chipRef.current?.focus()
  }

  function pick(entry: Entry<T>) {
    closeMenu()
    if (entry.value !== value) onChange(entry.value)
  }

  function onChipKey(e: KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      openMenu()
    }
  }

  function onMenuKey(e: KeyboardEvent) {
    const last = entries.length - 1
    const moves: Record<string, number> = {
      ArrowDown: Math.min(active + 1, last), ArrowUp: Math.max(active - 1, 0), Home: 0, End: last,
    }
    if (e.key in moves) {
      e.preventDefault()
      setActive(moves[e.key])
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (entries[active]) pick(entries[active])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      closeMenu()
    } else if (e.key === 'Tab') {
      setOpen(false)
    }
  }

  const optionId = (i: number) => `${id}-${i}`
  const option = (entry: Entry<T>) => {
    const i = entries.indexOf(entry)
    const selected = entry.value === value
    return (
      <div
        key={entry.key}
        id={optionId(i)}
        role="option"
        aria-selected={selected}
        className={i === active ? 'chip-option active' : 'chip-option'}
        onMouseEnter={() => setActive(i)}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => pick(entry)}
      >
        {icon?.(entry.value, entry.label)}
        <span className="chip-option-text">{entry.label}</span>
        {selected && <CheckIcon size={14} />}
      </div>
    )
  }

  let next = clearLabel ? 1 : 0
  return (
    <div ref={rootRef} className={className ? `chip-select ${className}` : 'chip-select'} title={title}>
      {/* The reason a warned chip shows on hover, read out as well. */}
      {title && <span id={`${id}-hint`} className="visually-hidden">{title}</span>}
      <button
        ref={chipRef}
        type="button"
        className={pickedLabel ? 'chip' : 'chip is-empty'}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${text}`}
        aria-describedby={title ? `${id}-hint` : undefined}
        onClick={() => (open ? closeMenu() : openMenu())}
        onKeyDown={onChipKey}
      >
        {icon?.(value, text)}
        <span className="chip-text">{text}</span>
        <svg className="chip-caret" aria-hidden="true" width="14" height="14" viewBox="0 0 24 24"
          fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div
          ref={menuRef}
          role="listbox"
          aria-label={label}
          tabIndex={-1}
          aria-activedescendant={optionId(active)}
          className={up ? 'chip-menu up' : 'chip-menu'}
          onKeyDown={onMenuKey}
        >
          {clearLabel && option(entries[0])}
          {groups.map((g, gi) => {
            const items = entries.slice(next, next + g.options.length)
            next += g.options.length
            return g.label ? (
              <div key={gi} role="group" aria-label={g.label} className="chip-group">
                <div className="chip-group-label" aria-hidden="true">{g.label}</div>
                {items.map(option)}
              </div>
            ) : (
              items.map(option)
            )
          })}
        </div>
      )}
    </div>
  )
}
