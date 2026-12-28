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

// The crew in the order both screens offer it: who flies on the day first
// (under dayLabel), then everyone. Without day crew, one plain list. Ids of
// people no longer in the crew list are ignored: nothing to show.
// oxlint-disable-next-line react/only-export-components
export function crewGroups(
  items: StammdatenItem[],
  dayIds: Set<number>,
  dayLabel: string,
): { label?: string; options: { value: number; label: string }[] }[] {
  const all = items.map((item) => ({ value: item.id, label: item.name }))
  const onDay = all.filter((o) => dayIds.has(o.value))
  return onDay.length > 0
    ? [{ label: dayLabel, options: onDay }, { label: 'Alle', options: all }]
    : [{ options: all }]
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
  const groups = crewGroups(items, dayIds, dayLabel)
  const option = (o: { value: number; label: string }) => (
    <option key={o.value} value={o.value}>
      {o.label}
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
      {groups.map((g) => (g.label
        ? <optgroup key={g.label} label={g.label}>{g.options.map(option)}</optgroup>
        : g.options.map(option)))}
    </select>
  )
}
