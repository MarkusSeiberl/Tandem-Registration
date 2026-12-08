import { useEffect, useRef } from 'react'

/** Calls onChanged whenever the server reports a registration or photo change. */
export function useChanged(onChanged: () => void): void {
  const ref = useRef(onChanged)
  useEffect(() => {
    ref.current = onChanged
  })

  useEffect(() => {
    const source = new EventSource('/api/events')
    const handle = () => ref.current()
    source.addEventListener('changed', handle)
    return () => {
      source.removeEventListener('changed', handle)
      source.close()
    }
  }, [])
}
