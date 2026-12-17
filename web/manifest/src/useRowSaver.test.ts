import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useRowSaver } from './useRowSaver'
import * as api from './api'
import type { Registration } from './api'

vi.mock('./api', () => ({ patch: vi.fn() }))

const patch = vi.mocked(api.patch)

interface Deferred {
  resolve: (row: Registration) => void
  reject: (e: unknown) => void
}

// Every patch call returns a promise the test settles by hand.
let pendingCalls: Deferred[]

function row(id: number, tag: string): Registration {
  return { id, tag } as unknown as Registration
}

beforeEach(() => {
  pendingCalls = []
  patch.mockReset()
  patch.mockImplementation(() => new Promise<Registration>((resolve, reject) => {
    pendingCalls.push({ resolve, reject })
  }))
})

describe('useRowSaver', () => {
  it("runs one row's saves in order", async () => {
    const onSaved = vi.fn()
    const { result } = renderHook(() => useRowSaver(onSaved))

    let a!: Promise<Registration | null>
    let b!: Promise<Registration | null>
    act(() => {
      a = result.current.save(1, { extra_booking: 'video' })
      b = result.current.save(1, { camera_flyer_id: 5 })
    })
    expect(patch).toHaveBeenCalledTimes(1)
    expect(patch).toHaveBeenLastCalledWith(1, { extra_booking: 'video' })

    await act(async () => { pendingCalls[0].resolve(row(1, 'A')); await a })
    expect(patch).toHaveBeenCalledTimes(2)
    expect(patch).toHaveBeenLastCalledWith(1, { camera_flyer_id: 5 })

    await act(async () => { pendingCalls[1].resolve(row(1, 'B')); await b })
    expect(onSaved.mock.calls.map(c => (c[0] as unknown as { tag: string }).tag)).toEqual(['A', 'B'])
  })

  it('does not hold other rows back', async () => {
    const { result } = renderHook(() => useRowSaver(vi.fn()))
    act(() => {
      void result.current.save(1, { extra_booking: 'video' })
      void result.current.save(2, { extra_booking: 'video_photo' })
    })
    expect(patch).toHaveBeenCalledTimes(2)
    expect(patch).toHaveBeenLastCalledWith(2, { extra_booking: 'video_photo' })
    await act(async () => {
      pendingCalls.forEach(c => c.resolve(row(0, 'x')))
    })
  })

  it('reports pending until the chain is empty', async () => {
    const { result } = renderHook(() => useRowSaver(vi.fn()))
    expect(result.current.pending(1)).toBe(false)

    let a!: Promise<Registration | null>
    let b!: Promise<Registration | null>
    act(() => {
      a = result.current.save(1, { extra_booking: 'video' })
      b = result.current.save(1, { camera_flyer_id: 5 })
    })
    expect(result.current.pending(1)).toBe(true)
    expect(result.current.pending(2)).toBe(false)

    await act(async () => { pendingCalls[0].resolve(row(1, 'A')); await a })
    expect(result.current.pending(1)).toBe(true)

    await act(async () => { pendingCalls[1].resolve(row(1, 'B')); await b })
    expect(result.current.pending(1)).toBe(false)
  })

  it('keeps a failure on its row and goes on with the next save', async () => {
    const onSaved = vi.fn()
    const { result } = renderHook(() => useRowSaver(onSaved))

    let a!: Promise<Registration | null>
    let b!: Promise<Registration | null>
    act(() => {
      a = result.current.save(1, { load_number: -1 })
      b = result.current.save(1, { camera_flyer_id: 5 })
    })
    await act(async () => { pendingCalls[0].reject(new Error('Load-Nr. ungültig')); await a })
    expect(await a).toBeNull()
    expect(result.current.error(1)).toBe('Load-Nr. ungültig')
    expect(result.current.error(2)).toBeNull()
    expect(patch).toHaveBeenCalledTimes(2)

    await act(async () => { pendingCalls[1].resolve(row(1, 'B')); await b })
    expect(result.current.error(1)).toBeNull()
    expect(onSaved).toHaveBeenCalledTimes(1)
  })

  it('falls back to the app-wide wording when a non-Error is thrown', async () => {
    const { result } = renderHook(() => useRowSaver(vi.fn()))
    let a!: Promise<Registration | null>
    act(() => { a = result.current.save(1, { extra_booking: 'video' }) })
    await act(async () => { pendingCalls[0].reject('boom'); await a })
    expect(result.current.error(1)).toBe('Speichern fehlgeschlagen')
  })

  it('does not send an empty change', async () => {
    const { result } = renderHook(() => useRowSaver(vi.fn()))
    let out: Registration | null | undefined
    await act(async () => { out = await result.current.save(1, {}) })
    expect(out).toBeNull()
    expect(patch).not.toHaveBeenCalled()
    expect(result.current.error(1)).toBeNull()
    expect(result.current.pending(1)).toBe(false)
  })
})
