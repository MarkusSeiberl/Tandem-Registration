import { useMemo } from 'react'
import type { Prices, Registration, StammdatenItem } from './api'
import { crewOfDay } from './CrewSelect'
import { today } from './date'
import OpenCard from './OpenCard'
import type { RowSaver } from './useRowSaver'

export interface OpenCardsProps {
  rows: Registration[]              // open rows, already sorted as today
  allRows: Registration[]           // the whole day, for crewOfDay
  date: string; prices: Prices | null
  masters: StammdatenItem[]; flyers: StammdatenItem[]
  checkedIds: Set<number>; onToggleChecked: (id: number) => void
  onSelect: (r: Registration) => void
  onCollect: (r: Registration) => void
  // List's one saver: a row's card and voucher dialog saves share its queue.
  saver: RowSaver
  onOpenVoucher: (r: Registration) => void   // the voucher dialog for this row
  busy: boolean
}

// The Offen list as cards the manifest edits in place, in place of the
// read-only table when the layout setting asks for it.
export default function OpenCards({
  rows, allRows, date, prices, masters, flyers, checkedIds, onToggleChecked, onSelect,
  onCollect, onOpenVoucher, saver, busy,
}: OpenCardsProps) {
  const masterDayIds = useMemo(() => crewOfDay(allRows, 'tandem_master_id'), [allRows])
  const flyerDayIds = useMemo(() => crewOfDay(allRows, 'camera_flyer_id'), [allRows])
  const dayLabel = date === today() ? 'Heute' : 'An diesem Tag'

  return (
    <section className="open-cards">
      <h2 className="open-cards-caption">
        Offen <span className="open-cards-count">{rows.length}</span>
      </h2>
      {rows.length === 0 ? (
        <p className="open-cards-empty">Keine offenen Einträge.</p>
      ) : (
        rows.map((row) => (
          <OpenCard
            key={row.id}
            row={row}
            prices={prices}
            masters={masters}
            flyers={flyers}
            masterDayIds={masterDayIds}
            flyerDayIds={flyerDayIds}
            dayLabel={dayLabel}
            checked={checkedIds.has(row.id)}
            onToggleChecked={onToggleChecked}
            onSelect={onSelect}
            onCollect={onCollect}
            onOpenVoucher={onOpenVoucher}
            saver={saver}
            busy={busy}
          />
        ))
      )}
    </section>
  )
}
