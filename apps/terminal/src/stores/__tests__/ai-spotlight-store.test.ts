// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
  spyOn,
} from 'bun:test'

import {
  SPOTLIGHT_DURATION_MS,
  WORD_WAIT_MS,
  listSpotlightTargets,
  requestPendingSpotlight,
  useAiSpotlightStore,
} from '../ai-spotlight-store'

const store = () => useAiSpotlightStore.getState()

const target = (id: string) => ({
  id,
  label: id,
  description: `The ${id}.`,
})

const isLit = (id: string) => store().request?.targetId === id

// Fake timers for every test. The expiry is a real `setTimeout`, and
// sleeping past it on a loaded CI runner is a race; advancing a fake
// clock is not. Bun's fake clock drives `Date.now()` too, so the
// `expiresAt` the store stamps and the timer that retires it move
// together.
beforeEach(() => {
  jest.useFakeTimers()
  useAiSpotlightStore.setState({ targets: {}, request: null, waiting: null })
})

afterEach(() => {
  // Clear while the fake clock is still installed, so the pending fake
  // timer is the one cancelled; then hand the real clock back to the
  // rest of the suite.
  store().clear()
  jest.useRealTimers()
})

describe('targets', () => {
  it('lists what is mounted and drops it on unmount', () => {
    const withdraw = store().registerTarget('a', target('pane:chart'))
    expect(listSpotlightTargets().map((t) => t.id)).toEqual(['pane:chart'])
    withdraw()
    expect(listSpotlightTargets()).toEqual([])
  })

  it('keeps a shared id listed until the LAST instance unmounts', () => {
    // Two chart panes publish the same model-facing id. Keying the
    // registry by that id made the second pane's unmount withdraw the
    // first pane's entry, leaving a mounted pane unlistable.
    const withdrawFirst = store().registerTarget('a', target('pane:chart'))
    const withdrawSecond = store().registerTarget('b', target('pane:chart'))

    withdrawSecond()
    expect(listSpotlightTargets().map((t) => t.id)).toEqual(['pane:chart'])
    expect(store().highlight('pane:chart')).toBe(true)

    withdrawFirst()
    expect(listSpotlightTargets()).toEqual([])
  })

  it('offers a shared id once, not once per instance', () => {
    store().registerTarget('a', target('pane:chart'))
    store().registerTarget('b', target('pane:chart'))
    expect(listSpotlightTargets()).toHaveLength(1)
  })
})

describe('highlight', () => {
  it('refuses an id nobody publishes, and lights one that is mounted', () => {
    expect(store().highlight('pane:nowhere')).toBe(false)
    expect(store().request).toBeNull()

    store().registerTarget('a', target('pane:chart'))
    expect(store().highlight('pane:chart')).toBe(true)
    expect(isLit('pane:chart')).toBe(true)
  })

  it('points at one thing at a time', () => {
    store().registerTarget('a', target('pane:chart'))
    store().registerTarget('b', target('pane:orderbook'))

    store().highlight('pane:chart')
    store().highlight('pane:orderbook')

    expect(isLit('pane:orderbook')).toBe(true)
    expect(isLit('pane:chart')).toBe(false)
  })

  it('moves the expiry when the same target is re-lit', () => {
    store().registerTarget('a', target('pane:chart'))
    store().highlight('pane:chart', { durationMs: 1000 })
    const first = store().request?.expiresAt ?? 0

    store().highlight('pane:chart', { durationMs: 5000 })
    expect(store().request?.expiresAt ?? 0).toBeGreaterThan(first)
  })

  it('retires itself once the window has passed', () => {
    store().registerTarget('a', target('pane:chart'))
    store().highlight('pane:chart', { durationMs: 30 })

    jest.advanceTimersByTime(29)
    expect(isLit('pane:chart')).toBe(true)

    jest.advanceTimersByTime(1)
    expect(store().request).toBeNull()
  })

  it('retires on its own timer even when the wall clock reads short of it', () => {
    // What actually turned main red on 2026-12-15. The test had slept
    // 82ms, so the 30ms timer had fired, yet the request was still up:
    // the store only retired it once `Date.now()` had reached
    // `expiresAt`, and the runner's wall clock read a moment short.
    // Timers run on a monotonic clock and `Date.now()` on the wall
    // clock, which NTP steps. A miss there was never retried, so the
    // light stayed up for good.
    store().registerTarget('a', target('pane:chart'))
    store().highlight('pane:chart', { durationMs: 30 })
    const expiresAt = store().request?.expiresAt ?? 0

    const wallClock = spyOn(Date, 'now').mockReturnValue(expiresAt - 1)
    try {
      jest.advanceTimersByTime(30)
    } finally {
      wallClock.mockRestore()
    }

    expect(store().request).toBeNull()
  })

  it('does not let a lapsing timer retire the request that replaced it', () => {
    store().registerTarget('a', target('pane:chart'))
    store().registerTarget('b', target('pane:orderbook'))

    store().highlight('pane:chart', { durationMs: 30 })
    store().highlight('pane:orderbook', { durationMs: 400 })

    // Past the first request's window, well inside the second's.
    jest.advanceTimersByTime(80)
    expect(isLit('pane:orderbook')).toBe(true)

    // And the replacement still retires on its own schedule.
    jest.advanceTimersByTime(320)
    expect(store().request).toBeNull()
  })
})

describe('pending requests', () => {
  it('lands on a target that only mounts after the navigation', () => {
    // The whole reason requests are stored and pulled rather than
    // dispatched: `navigate_to` lights the shell before the page it is
    // opening has rendered anything.
    requestPendingSpotlight('shell')
    expect(isLit('shell')).toBe(true)

    store().registerTarget('a', target('shell'))
    expect(isLit('shell')).toBe(true)
  })

  it('lapses rather than waiting forever for a target that never arrives', () => {
    requestPendingSpotlight('pane:never-mounts', 30)

    jest.advanceTimersByTime(29)
    expect(isLit('pane:never-mounts')).toBe(true)

    jest.advanceTimersByTime(1)
    expect(store().request).toBeNull()
  })
})

describe('duration', () => {
  it('is long enough to notice and short enough to not become decoration', () => {
    expect(SPOTLIGHT_DURATION_MS).toBe(6000)
  })
})

describe('point, the tool the model calls', () => {
  it('holds until the answer names the place', () => {
    store().registerTarget('a', target('pane:chart'))
    expect(store().point('pane:chart')).toBe(true)
    expect(store().waiting).toBe('pane:chart')
    expect(store().request).toBeNull()

    // What the word does once it is on screen.
    store().highlight('pane:chart', { from: { x: 10, y: 20 } })
    expect(store().waiting).toBeNull()
    expect(store().request?.from).toEqual({ x: 10, y: 20 })
    jest.advanceTimersByTime(WORD_WAIT_MS)
    // The wait does not light it a second time.
    expect(store().request?.from).toEqual({ x: 10, y: 20 })
  })

  it('lights it anyway when the answer never does', () => {
    store().registerTarget('a', target('pane:chart'))
    store().point('pane:chart')
    jest.advanceTimersByTime(WORD_WAIT_MS)
    expect(isLit('pane:chart')).toBe(true)
    expect(store().request?.from).toBeNull()
    expect(store().waiting).toBeNull()
  })

  it('refuses right away what is not on screen', () => {
    expect(store().point('pane:nowhere')).toBe(false)
    expect(store().waiting).toBeNull()
  })
})

describe('a pane behind another tab', () => {
  it('comes to the front when it is pointed at', () => {
    let opened = 0
    store().registerTarget('tab', {
      ...target('pane:orders'),
      reveal: () => (opened += 1),
    })
    expect(store().highlight('pane:orders')).toBe(true)
    expect(opened).toBe(1)
    expect(isLit('pane:orders')).toBe(true)
  })

  it('stays where it is while the same pane is in view elsewhere', () => {
    let opened = 0
    store().registerTarget('tab', {
      ...target('pane:orders'),
      reveal: () => (opened += 1),
    })
    store().registerTarget('b', target('pane:orders'))
    store().highlight('pane:orders')
    expect(opened).toBe(0)
    expect(listSpotlightTargets()[0].reveal).toBeUndefined()
  })
})
