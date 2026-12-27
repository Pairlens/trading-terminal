// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import {
  afterAll,
  beforeEach,
  describe,
  expect,
  it,
  setSystemTime,
} from 'bun:test'
import { createRiskConfigStore } from '../risk-config-store'
import type { RiskState } from '@/lib/risk/risk-state'
import { installBrowserGlobals } from '@/lib/security/vault/__tests__/test-globals'

installBrowserGlobals()

const KEY = 'pairlens:risk-config'
const HOUR = 60 * 60 * 1000
const START = Date.UTC(2026, 11, 27, 9)

const wait = (ms: number) => setSystemTime(new Date(Date.now() + ms))

/** Open windows of one app: one storage, and messages that take a moment. */
function openWindows(count: number) {
  const onTheWay: Array<() => void> = []
  const windows = Array.from({ length: count }, (_, me) =>
    createRiskConfigStore((state) => {
      // Messages to another window are copied, and a function cannot be.
      const copy = structuredClone(state)
      windows.forEach((other, i) => {
        if (i !== me) onTheWay.push(() => other.getState().hear(copy))
      })
    }),
  )
  return {
    windows,
    /** Every message arrives, and those it leads to. */
    settle: () => {
      for (let i = 0; onTheWay.length > 0; i++) {
        if (i > 50) throw new Error('the windows never stop telling')
        onTheWay.shift()!()
      }
    },
  }
}

const one = () => openWindows(1).windows[0]
const saved = () => JSON.parse(localStorage.getItem(KEY)!) as RiskState

let trades = 0
type Store = ReturnType<typeof one>
/** A trade that closed, for a gain or a loss in percent. */
const closed = (store: Store, percent: number, mode: 'live' | 'paper') =>
  store.getState().addPnl(percent, mode, `trade-${++trades}`)

beforeEach(() => {
  setSystemTime(new Date(START))
  localStorage.removeItem(KEY)
})
afterAll(() => void setSystemTime())

describe('the daily loss limit', () => {
  it('locks all orders once a net loss reaches it', () => {
    const store = one()
    store
      .getState()
      .updateConfig({ maxDailyLoss: 100, dailyLossAction: 'block_all' })
    closed(store, -50, 'live')
    store.getState().checkAndLock()
    expect(store.getState().ordersLocked).toBe(false)
    closed(store, -60, 'live')
    store.getState().checkAndLock()
    expect(store.getState().ordersLocked).toBe(true)
  })

  it('does not lock after a large profit', () => {
    const store = one()
    store
      .getState()
      .updateConfig({ maxDailyLoss: 100, dailyLossAction: 'block_all' })
    closed(store, +500, 'live')
    store.getState().checkAndLock()
    expect(store.getState().ordersLocked).toBe(false)
  })

  it('locks only buys when asked to', () => {
    const store = one()
    store
      .getState()
      .updateConfig({ maxDailyLoss: 100, dailyLossAction: 'block_buys' })
    closed(store, -150, 'live')
    store.getState().checkAndLock()
    expect(store.getState()).toMatchObject({
      buyOrdersLocked: true,
      ordersLocked: false,
    })
  })

  it('only warns when asked to', () => {
    const store = one()
    store.getState().updateConfig({ maxDailyTrades: 1 })
    store.getState().incrementTradeCount()
    expect(store.getState().checkAndLock()).toEqual([])
    store.getState().updateConfig({ dailyTradesAction: 'warn' })
    expect(store.getState().checkAndLock()).toHaveLength(1)
    expect(store.getState().ordersLocked).toBe(false)
  })

  it('does not let a good day on paper cover for a bad one with money', () => {
    const store = one()
    store
      .getState()
      .updateConfig({ maxDailyLoss: 3, dailyLossAction: 'block_all' })
    closed(store, +40, 'paper')
    expect(store.getState().dailyPnl).toBe(40)
    closed(store, -3, 'live')
    store.getState().checkAndLock()
    expect(store.getState()).toMatchObject({ dailyPnl: -3, ordersLocked: true })
  })

  it('still nets the gains and losses of the same accounts', () => {
    const store = one()
    closed(store, +2, 'live')
    closed(store, -4, 'live')
    expect(store.getState().dailyPnl).toBe(-2)
  })

  it('adds up more trades than are kept one by one', () => {
    const store = one()
    for (let i = 0; i < 2500; i++) {
      wait(1)
      closed(store, i % 2 === 0 ? -0.5 : 0.25, 'live')
    }
    expect(store.getState().dailyPnl).toBeCloseTo(-312.5, 6)
    expect(Object.keys(saved().closedTrades).length).toBeLessThanOrEqual(1000)
  })
})

describe('the window', () => {
  it('starts again with nothing counted and nothing locked', () => {
    const store = one()
    store
      .getState()
      .updateConfig({ maxDailyTrades: 1, dailyTradesAction: 'block_all' })
    store.getState().incrementTradeCount()
    store.getState().checkAndLock()
    wait(23 * HOUR)
    store.getState().catchUp()
    expect(store.getState().ordersLocked).toBe(true)
    wait(1 * HOUR)
    store.getState().catchUp()
    expect(store.getState()).toMatchObject({
      ordersLocked: false,
      dailyTradeCount: 0,
      maxDailyTrades: 1,
      windowStart: START + 24 * HOUR,
    })
  })

  // Pressed with the app open since yesterday, it went into yesterday's window
  // and was gone with it at the second order.
  it('keeps the kill switch that was pressed after it ran out', () => {
    const store = one()
    wait(25 * HOUR)
    store.getState().lock()
    store.getState().catchUp()
    store.getState().catchUp()
    expect(store.getState().ordersLocked).toBe(true)
  })

  it('keeps a loss that closed after it ran out', () => {
    const store = one()
    wait(25 * HOUR)
    closed(store, -5, 'live')
    store.getState().catchUp()
    expect(store.getState().dailyPnl).toBe(-5)
  })
})

// The desktop app and the browser can both have several windows open, and all
// of them hear of the same fills in the same instant.
describe('with a second window open', () => {
  it('has the same limits, count and locks in both', () => {
    const { windows, settle } = openWindows(2)
    const [a, b] = windows
    a.getState().updateConfig({ maxDailyLoss: 3, dailyLossAction: 'block_all' })
    settle()
    expect(b.getState().maxDailyLoss).toBe(3)
    closed(b, -4, 'live')
    b.getState().incrementTradeCount()
    b.getState().checkAndLock()
    settle()
    expect(a.getState()).toMatchObject({
      dailyPnl: -4,
      dailyTradeCount: 1,
      ordersLocked: true,
    })
    a.getState().unlock()
    settle()
    expect(b.getState().ordersLocked).toBe(false)
  })

  it('counts two losses that crossed', () => {
    const { windows, settle } = openWindows(2)
    closed(windows[0], -2, 'live')
    closed(windows[1], -3, 'live')
    settle()
    for (const store of windows) expect(store.getState().dailyPnl).toBe(-5)
    expect(saved().dailyPnl).toBe(-5)
  })

  it('counts a trade once that both heard of, the worse way', () => {
    const { windows, settle } = openWindows(2)
    windows[0].getState().addPnl(-2, 'live', 'okx:order-1:0.5')
    windows[1].getState().addPnl(-2.1, 'live', 'okx:order-1:0.5')
    settle()
    for (const store of windows) expect(store.getState().dailyPnl).toBe(-2.1)
  })

  it('counts two orders that went out at once', () => {
    const { windows, settle } = openWindows(2)
    for (const store of windows) store.getState().incrementTradeCount()
    settle()
    for (const store of windows) {
      expect(store.getState().dailyTradeCount).toBe(2)
    }
  })

  it('keeps the kill switch while the other one counts an order', () => {
    const { windows, settle } = openWindows(2)
    windows[0].getState().lock()
    windows[1].getState().incrementTradeCount()
    settle()
    for (const store of windows) {
      expect(store.getState()).toMatchObject({
        ordersLocked: true,
        dailyTradeCount: 1,
      })
    }
  })

  it('keeps a limit while the other one changes another', () => {
    const { windows, settle } = openWindows(2)
    windows[0].getState().updateConfig({ maxDailyLoss: 3 })
    windows[1].getState().updateConfig({ maxPositionSize: 10 })
    settle()
    for (const store of windows) {
      expect(store.getState()).toMatchObject({
        maxDailyLoss: 3,
        maxPositionSize: 10,
      })
    }
  })

  it('takes the last word when both change the same limit', () => {
    const { windows, settle } = openWindows(2)
    windows[0].getState().updateConfig({ maxDailyLoss: 3 })
    wait(1)
    windows[1].getState().updateConfig({ maxDailyLoss: 0 })
    settle()
    for (const store of windows) expect(store.getState().maxDailyLoss).toBe(0)
  })

  it('starts a new window once when both see it run out', () => {
    const { windows, settle } = openWindows(2)
    closed(windows[0], -2, 'live')
    settle()
    wait(25 * HOUR)
    windows[0].getState().catchUp()
    closed(windows[0], -1, 'live')
    wait(5)
    windows[1].getState().catchUp()
    settle()
    for (const store of windows) expect(store.getState().dailyPnl).toBe(-1)
  })

  it('reads what was saved before an order, should no message arrive', () => {
    const { windows } = openWindows(2)
    windows[0].getState().lock()
    windows[1].getState().catchUp()
    expect(windows[1].getState().ordersLocked).toBe(true)
  })
})

describe('what an older version left behind', () => {
  const older = {
    maxDailyLoss: 3,
    dailyLossAction: 'block_all',
    dailyTradeCount: 4,
    windowStart: START - HOUR,
  }
  const leave = (rest: object) =>
    localStorage.setItem(KEY, JSON.stringify({ ...older, ...rest }))

  it('keeps the limits, the count and the lock', () => {
    leave({ pnlByMode: { live: -4, paper: 1 }, ordersLocked: true })
    const store = one()
    expect(store.getState()).toMatchObject({
      ...older,
      dailyPnl: -4,
      ordersLocked: true,
      buyOrdersLocked: false,
    })
    store.getState().incrementTradeCount()
    store.getState().unlock()
    expect(store.getState()).toMatchObject({
      dailyTradeCount: 5,
      ordersLocked: false,
    })
  })

  it('keeps a loss that it counted in money until the window ends', () => {
    leave({ dailyPnl: -12 })
    const store = one()
    closed(store, -1, 'live')
    expect(store.getState().dailyPnl).toBe(-13)
  })

  it('drops a gain, which was money and would hide the next loss', () => {
    leave({ dailyPnl: 500 })
    expect(one().getState().dailyPnl).toBe(0)
  })

  it('saves what it can still read', () => {
    const store = one()
    store.getState().updateConfig({ maxDailyTrades: 7 })
    store.getState().lock()
    expect(saved()).toMatchObject({
      maxDailyTrades: 7,
      ordersLocked: true,
      dailyPnl: 0,
      dailyTradeCount: 0,
      windowStart: START,
    })
  })

  it('takes a lock from a tab that still runs it, and nothing else', () => {
    const store = one()
    store.getState().updateConfig({ maxDailyLoss: 5 })
    store.getState().hear({ ...older, dailyPnl: -1, ordersLocked: true })
    expect(store.getState()).toMatchObject({
      maxDailyLoss: 5,
      dailyPnl: 0,
      ordersLocked: true,
    })
  })
})
