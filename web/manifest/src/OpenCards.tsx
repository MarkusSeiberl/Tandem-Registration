import { useMemo } from 'react'
import type { Prices, Registration, StammdatenItem } from './api'
import CollectReceipt from './CollectReceipt'
import { crewOfDay } from './CrewSelect'
import { today } from './date'
import OpenCard from './OpenCard'
import type { RowSaver } from './useRowSaver'

export interface OpenCardsProps {
  // Open rows, already sorted as today; a row collected a moment ago from
  // its card stays in its place as a receipt (see receiptIds).
  rows: Registration[]
  receiptIds?: Set<number>          // collected rows still shown as a receipt
  onUndo?: (r: Registration) => void          // the receipt's Rückgängig
  onReceiptDone?: (id: number) => void        // the receipt's time is up
  undoBusy?: boolean
  pricesFailed?: boolean           // the day's prices could not be loaded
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
  onCollect, onOpenVoucher, saver, busy, receiptIds, onUndo, onReceiptDone, undoBusy = false,
  pricesFailed = false,
}: OpenCardsProps) {
  const masterDayIds = useMemo(() => crewOfDay(allRows, 'tandem_master_id'), [allRows])
  const flyerDayIds = useMemo(() => crewOfDay(allRows, 'camera_flyer_id'), [allRows])
  const dayLabel = date === today() ? 'Heute' : 'An diesem Tag'
  const openCount = rows.filter((r) => r.paid_at == null).length

  return (
    <section className="open-cards">
      <h2 className="open-cards-caption">
        Offen <span className="open-cards-count">{openCount}</span>
      </h2>
      {/* Every field waits for the day's prices (what is owed decides what a
          pick saves), so the reason they are greyed out is said once here. */}
      {prices === null && openCount > 0 && (
        <p className="open-cards-locked" role="status">
          {pricesFailed
            ? 'Die Preise für diesen Tag konnten nicht geladen werden. Bis sie da sind, sind die Felder gesperrt. Ein neuer Versuch folgt mit der nächsten Änderung in der Liste oder beim Neuladen der Seite.'
            : 'Die Preise für diesen Tag werden geladen. Bis dahin sind die Felder gesperrt.'}
        </p>
      )}
      {openCount === 0 && <p className="open-cards-empty">Keine offenen Einträge.</p>}
      {rows.map((row) => row.paid_at != null ? (
        receiptIds?.has(row.id) && onUndo && onReceiptDone ? (
          <CollectReceipt
            key={row.id}
            row={row}
            busy={undoBusy}
            onUndo={onUndo}
            onDone={onReceiptDone}
          />
        ) : null
      ) : (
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
      ))}
    </section>
  )
}
