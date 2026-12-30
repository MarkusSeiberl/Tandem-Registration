import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import ServiceChips from './ServiceChips'
import type { ServiceLevel } from './ServiceChips'
import type { Prices } from './api'

const PRICES = { jump: 270, video: 100, video_photo: 130 } as Prices

// Keeps the level the way a card or the dialog does, so a test can click on.
function Harness({ start, onChange }: { start: ServiceLevel; onChange?: (l: ServiceLevel) => void }) {
  const [level, setLevel] = useState<ServiceLevel>(start)
  return (
    <ServiceChips
      label="Zusatzleistung"
      level={level}
      prices={PRICES}
      onChange={(l) => { setLevel(l); onChange?.(l) }}
    />
  )
}

const video = () => screen.getByRole('checkbox', { name: /Video/ })
const photo = () => screen.getByRole('checkbox', { name: /Foto/ })
// The line under the chips, read out when it changes.
const note = () => document.querySelector('.service-chips-note[aria-live="polite"]')

describe('ServiceChips', () => {
  it('is a group named by its label, with the chips\' prices', () => {
    render(<Harness start={0} />)
    expect(screen.getByRole('group', { name: 'Zusatzleistung' })).toBeInTheDocument()
    expect(video()).toHaveAccessibleName('Video +100 €')
    expect(photo()).toHaveAccessibleName('Foto +30 €')
  })

  it('shows the level as checked chips', () => {
    render(<Harness start={2} />)
    expect(video()).toBeChecked()
    expect(photo()).toBeChecked()
  })

  // The table of the design board "Was ein Klick bewirkt".
  it.each([
    [0, 'Video', 1, ''],
    [0, 'Foto', 2, 'Video ist mitgebucht, Foto geht nur mit Video.'],
    [1, 'Video', 0, ''],
    [1, 'Foto', 2, ''],
    [2, 'Video', 0, 'Foto ist auch abgewählt, es geht nur mit Video.'],
    [2, 'Foto', 1, ''],
  ] as const)('from %i, a click on %s gives %i', async (start, chip, level, message) => {
    const onChange = vi.fn()
    render(<Harness start={start} onChange={onChange} />)
    await userEvent.click(chip === 'Video' ? video() : photo())
    expect(onChange).toHaveBeenCalledWith(level)
    expect(note()).toHaveTextContent(message)
  })

  it('drops the message on the next click', async () => {
    render(<Harness start={2} />)
    await userEvent.click(video())
    await userEvent.click(video())
    expect(note()).toHaveTextContent('')
  })

  it('shows no prices before the day\'s table is in', () => {
    render(<ServiceChips label="Zusatzleistung" level={0} prices={null} onChange={() => {}} />)
    expect(video()).toHaveAccessibleName('Video')
    expect(photo()).toHaveAccessibleName('Foto')
  })

  it('disables both chips', () => {
    render(<ServiceChips label="Zusatzleistung" level={1} prices={PRICES} disabled onChange={() => {}} />)
    expect(video()).toBeDisabled()
    expect(photo()).toBeDisabled()
  })
})
