import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'

afterEach(() => {
  cleanup()
})

// jsdom does not implement EventSource. A test fires the `changed` event the
// way the server's broadcast does, to every open connection.
class FakeEventSource {
  private static instances = new Set<FakeEventSource>()
  private listeners = new Map<string, Set<(event: MessageEvent) => void>>()

  constructor() {
    FakeEventSource.instances.add(this)
  }

  addEventListener(type: string, listener: (event: MessageEvent) => void) {
    const set = this.listeners.get(type) ?? new Set()
    set.add(listener)
    this.listeners.set(type, set)
  }

  removeEventListener(type: string, listener: (event: MessageEvent) => void) {
    this.listeners.get(type)?.delete(listener)
  }

  close() {
    FakeEventSource.instances.delete(this)
  }

  static dispatch(type: string) {
    for (const instance of FakeEventSource.instances) {
      for (const listener of instance.listeners.get(type) ?? []) {
        listener({ data: 'null' } as MessageEvent)
      }
    }
  }
}

if (typeof globalThis.EventSource === 'undefined') {
  // @ts-expect-error - minimal test stub, not a full EventSource implementation
  globalThis.EventSource = FakeEventSource
}

/** Simulates the server broadcasting a `changed` event to every connected client. */
export function fireChangedEvent() {
  FakeEventSource.dispatch('changed')
}
