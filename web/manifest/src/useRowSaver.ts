import { useCallback, useMemo, useRef, useState } from 'react'
import * as api from './api'
import type { ManifestPatch, Registration } from './api'

export interface RowSaver {
  save(id: number, fields: ManifestPatch): Promise<Registration | null> // null when it failed
  pending(id: number): boolean
  error(id: number): string | null        // last failure for this row; cleared by its next successful save
}

// Saves for one row go to the server strictly one after another: the server
// clears a flyer when no video is booked, so a flyer PATCH that overtook the
// booking PATCH it depends on would be lost. Other rows don't wait.
export function useRowSaver(onSaved: (row: Registration) => void): RowSaver {
  const onSavedRef = useRef(onSaved)
  onSavedRef.current = onSaved
  const tails = useRef(new Map<number, Promise<unknown>>())
  const counts = useRef(new Map<number, number>())
  // State mirrors of the counters, so a change re-renders the card.
  const [pendingIds, setPendingIds] = useState<ReadonlySet<number>>(new Set())
  const [errors, setErrors] = useState<ReadonlyMap<number, string>>(new Map())

  const setError = useCallback((id: number, message: string | null) => {
    setErrors(prev => {
      if ((prev.get(id) ?? null) === message) return prev
      const next = new Map(prev)
      if (message === null) next.delete(id)
      else next.set(id, message)
      return next
    })
  }, [])

  const setPending = useCallback((id: number, on: boolean) => {
    setPendingIds(prev => {
      if (prev.has(id) === on) return prev
      const next = new Set(prev)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })
  }, [])

  const save = useCallback((id: number, fields: ManifestPatch): Promise<Registration | null> => {
    if (Object.keys(fields).length === 0) return Promise.resolve(null)
    counts.current.set(id, (counts.current.get(id) ?? 0) + 1)
    setPending(id, true)

    const run = async (): Promise<Registration | null> => {
      try {
        const row = await api.patch(id, fields)
        setError(id, null)
        onSavedRef.current(row)
        return row
      } catch (e) {
        setError(id, e instanceof Error ? e.message : 'Speichern fehlgeschlagen')
        return null
      } finally {
        const left = (counts.current.get(id) ?? 1) - 1
        if (left <= 0) {
          counts.current.delete(id)
          tails.current.delete(id)
          setPending(id, false)
        } else {
          counts.current.set(id, left)
        }
      }
    }

    // run never rejects, so the chain always moves on to the next save.
    // An idle row sends at once, without a microtask hop.
    const tail = tails.current.get(id)
    const result = tail ? tail.then(run) : run()
    tails.current.set(id, result)
    return result
  }, [setError, setPending])

  return useMemo<RowSaver>(() => ({
    save,
    pending: id => pendingIds.has(id),
    error: id => errors.get(id) ?? null,
  }), [save, pendingIds, errors])
}
