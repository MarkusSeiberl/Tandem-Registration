import { describe, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import CrewSelect, { crewOfDay } from './CrewSelect'
import type { Registration } from './api'

const ITEMS = [
  { id: 1, name: 'Bauer' },
  { id: 2, name: 'Gruber' },
  { id: 3, name: 'Huber' },
]

function renderSelect(dayIds: Set<number>) {
  render(
    <CrewSelect
      aria-label="Crew"
      value=""
      items={ITEMS}
      dayIds={dayIds}
      dayLabel="Heute"
      onChange={() => {}}
    />,
  )
  return screen.getByLabelText('Crew')
}

const names = (el: HTMLElement) => within(el).getAllByRole('option').map((o) => o.textContent)

describe('CrewSelect', () => {
  it('puts the day crew first', () => {
    renderSelect(new Set([2]))
    expect(names(screen.getByRole('group', { name: 'Heute' }))).toEqual(['Gruber'])
    expect(names(screen.getByRole('group', { name: 'Alle' }))).toEqual(['Bauer', 'Gruber', 'Huber'])
  })

  it('is a plain list without day crew', () => {
    const select = renderSelect(new Set())
    expect(select.querySelectorAll('optgroup')).toHaveLength(0)
    expect(names(select)).toEqual(['— auswählen —', 'Bauer', 'Gruber', 'Huber'])
  })

  it('ignores day ids no longer in the crew list', () => {
    const select = renderSelect(new Set([9]))
    expect(select.querySelectorAll('optgroup')).toHaveLength(0)
  })

  it('crewOfDay collects set ids only', () => {
    const rows = [2, null, 2, 3].map((id) => ({ tandem_master_id: id }) as Registration)
    expect(crewOfDay(rows, 'tandem_master_id')).toEqual(new Set([2, 3]))
  })
})
