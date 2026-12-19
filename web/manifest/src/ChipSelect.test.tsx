import { describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import ChipSelect from './ChipSelect'
import type { ChipGroup } from './ChipSelect'

const GROUPS: ChipGroup<number>[] = [
  { label: 'Heute', options: [{ value: 2, label: 'Gruber' }] },
  { label: 'Alle', options: [{ value: 1, label: 'Bauer' }, { value: 2, label: 'Gruber' }] },
]

function renderChip(value: number | '' = '', onChange = vi.fn()) {
  render(
    <div>
      <ChipSelect
        label="Tandemmaster"
        value={value}
        groups={GROUPS}
        emptyLabel="Tandemmaster wählen"
        clearLabel="Kein Tandemmaster"
        onChange={onChange}
      />
      <p>outside</p>
    </div>,
  )
  return onChange
}

const chip = () => screen.getByRole('button', { name: /^Tandemmaster:/ })
const menu = () => screen.getByRole('listbox', { name: 'Tandemmaster' })

describe('ChipSelect', () => {
  it('shows the picked name, or the empty text', () => {
    renderChip(1)
    expect(chip()).toHaveAccessibleName('Tandemmaster: Bauer')
    expect(chip()).toHaveTextContent('Bauer')
    expect(chip()).toHaveAttribute('aria-expanded', 'false')
  })

  it('reads its empty text when nothing is picked', () => {
    renderChip('')
    expect(chip()).toHaveAccessibleName('Tandemmaster: Tandemmaster wählen')
  })

  it('opens a menu with the clear entry, then the groups in order', async () => {
    const user = userEvent.setup()
    renderChip(2)

    await user.click(chip())

    expect(chip()).toHaveAttribute('aria-expanded', 'true')
    const names = within(menu()).getAllByRole('option').map((o) => o.textContent)
    expect(names).toEqual(['Kein Tandemmaster', 'Gruber', 'Bauer', 'Gruber'])
    expect(within(within(menu()).getByRole('group', { name: 'Heute' })).getAllByRole('option'))
      .toHaveLength(1)
    // The picked one is marked in every group it stands in.
    const picked = within(menu()).getAllByRole('option', { selected: true }).map((o) => o.textContent)
    expect(picked).toEqual(['Gruber', 'Gruber'])
  })

  it('a click on an entry picks it and closes the menu', async () => {
    const user = userEvent.setup()
    const onChange = renderChip('')

    await user.click(chip())
    await user.click(within(menu()).getByRole('option', { name: 'Bauer' }))

    expect(onChange).toHaveBeenCalledWith(1)
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(chip()).toHaveFocus()
  })

  it('the clear entry hands back nothing picked', async () => {
    const user = userEvent.setup()
    const onChange = renderChip(1)

    await user.click(chip())
    await user.click(within(menu()).getByRole('option', { name: 'Kein Tandemmaster' }))

    expect(onChange).toHaveBeenCalledWith('')
  })

  it('picking what is already picked sends nothing', async () => {
    const user = userEvent.setup()
    const onChange = renderChip(1)

    await user.click(chip())
    await user.click(within(menu()).getByRole('option', { name: 'Bauer' }))

    expect(onChange).not.toHaveBeenCalled()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })

  it('works by keyboard: arrows move, Enter picks', async () => {
    const user = userEvent.setup()
    const onChange = renderChip('')

    chip().focus()
    await user.keyboard('{ArrowDown}')
    expect(menu()).toHaveFocus()
    // Opens on the clear entry (nothing picked); two down is Bauer in Alle.
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}')

    expect(onChange).toHaveBeenCalledWith(1)
    expect(chip()).toHaveFocus()
  })

  it('Home and End jump to the ends', async () => {
    const user = userEvent.setup()
    const onChange = renderChip('')

    await user.click(chip())
    await user.keyboard('{End}{Enter}')
    expect(onChange).toHaveBeenLastCalledWith(2)

    await user.click(chip())
    await user.keyboard('{Home}{ArrowDown}{Enter}')
    expect(onChange).toHaveBeenLastCalledWith(2)
  })

  it('Esc closes without a pick and hands the focus back', async () => {
    const user = userEvent.setup()
    const onChange = renderChip(1)

    await user.click(chip())
    await user.keyboard('{Escape}')

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(chip()).toHaveFocus()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('a click outside closes it', async () => {
    const user = userEvent.setup()
    const onChange = renderChip(1)

    await user.click(chip())
    await user.click(screen.getByText('outside'))

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(onChange).not.toHaveBeenCalled()
  })

  it('a locked chip does not open', async () => {
    const user = userEvent.setup()
    render(
      <ChipSelect label="Zuschlag" value="none" groups={[{ options: [{ value: 'none', label: 'kein Zuschlag' }] }]}
        emptyLabel="" disabled onChange={() => {}} />,
    )

    const zuschlag = screen.getByRole('button', { name: 'Zuschlag: kein Zuschlag' })
    expect(zuschlag).toBeDisabled()
    await user.click(zuschlag)
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
  })
})
