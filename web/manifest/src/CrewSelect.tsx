import type { Registration, StammdatenItem } from './api'

// Who already flies on the shown day, read off the day's rows (every row, the
// guest being edited included: their own stored crew counts as on the day).
// Lives beside the component that consumes it; a helper this small is not worth a file.
// oxlint-disable-next-line react/only-export-components
export function crewOfDay(
  rows: Registration[],
  key: 'tandem_master_id' | 'camera_flyer_id',
): Set<number> {
  const ids = new Set<number>()
  for (const row of rows) {
    const id = row[key]
    if (id != null) ids.add(id)
  }
  return ids
}

export interface CrewSelectProps {
  id?: string
  value: number | ''
  items: StammdatenItem[]
  dayIds: Set<number>
  dayLabel: string // 'Heute' or 'An diesem Tag'
  disabled?: boolean
  emptyLabel?: string // what the dropdown reads with nobody picked
  'aria-describedby'?: string
  'aria-label'?: string
  onChange: (value: number | '') => void
}

// The crew is a dozen names or so, but only one or two are on duty on a given
// day. Those stand first, so the common pick is the top of the list; the full
// list follows for whoever steps in.
export default function CrewSelect({
  id, value, items, dayIds, dayLabel, disabled, emptyLabel = '— auswählen —', onChange, ...aria
}: CrewSelectProps) {
  // Ids of people no longer in the crew list are ignored: nothing to show.
  const onDay = items.filter((item) => dayIds.has(item.id))
  const option = (item: StammdatenItem) => (
    <option key={item.id} value={item.id}>
      {item.name}
    </option>
  )

  return (
    <select
      id={id}
      value={value}
      disabled={disabled}
      aria-describedby={aria['aria-describedby']}
      aria-label={aria['aria-label']}
      onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))}
    >
      <option value="">{emptyLabel}</option>
      {onDay.length > 0 ? (
        <>
          <optgroup label={dayLabel}>{onDay.map(option)}</optgroup>
          <optgroup label="Alle">{items.map(option)}</optgroup>
        </>
      ) : (
        items.map(option)
      )}
    </select>
  )
}
