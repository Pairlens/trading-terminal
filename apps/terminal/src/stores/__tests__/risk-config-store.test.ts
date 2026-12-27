// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterAll, afterEach, describe, expect, it } from 'bun:test'
import { useRiskConfigStore } from '../risk-config-store'
import { emitHydrate, onWrite } from '@/lib/sync/sync-channel'

// The store is a module singleton; reset to a known state before each assertion.
function reset() {
  useRiskConfigStore.getState().updateConfig({
    maxDailyLoss: 0,
    maxDailyTrades: 0,
    dailyLossAction: 'off',
    dailyTradesAction: 'off',
    dailyPnl: 0,
    pnlByMode: { live: 0, paper: 0 },
    countedTrades: [],
    dailyTradeCount: 0,
    ordersLocked: false,
    buyOrdersLocked: false,
    windowStart: 1_700_000_000_000,
    resetInterval: 'daily',
  })
}

afterEach(reset)

/** A trade that closed, for a gain or a loss in percent. */
let trades = 0
const closed = (percent: number, mode: 'live' | 'paper') =>
  useRiskConfigStore.getState().addPnl(percent, mode, `trade-${++trades}`)

describe('daily-loss guard — now driven by realized PnL', () => {
  it('locks all orders once a net loss reaches the limit', () => {
    reset()
    useRiskConfigStore
      .getState()
      .updateConfig({ maxDailyLoss: 100, dailyLossAction: 'block_all' })

    // A loss below the limit does not lock.
    closed(-50, 'live')
    useRiskConfigStore.getState().checkAndLock()
    expect(useRiskConfigStore.getState().ordersLocked).toBe(false)

    // Crossing the limit locks.
    closed(-60, 'live') // dailyPnl now -110
    useRiskConfigStore.getState().checkAndLock()
    expect(useRiskConfigStore.getState().ordersLocked).toBe(true)
  })

  it('does NOT lock after a large profit (the old Math.abs bug)', () => {
    reset()
    useRiskConfigStore
      .getState()
      .updateConfig({ maxDailyLoss: 100, dailyLossAction: 'block_all' })

    closed(+500, 'live') // big gain
    useRiskConfigStore.getState().checkAndLock()
    expect(useRiskConfigStore.getState().ordersLocked).toBe(false)
  })

  it('block_buys locks only buys', () => {
    reset()
    useRiskConfigStore
      .getState()
      .updateConfig({ maxDailyLoss: 100, dailyLossAction: 'block_buys' })
    closed(-150, 'live')
    useRiskConfigStore.getState().checkAndLock()
    expect(useRiskConfigStore.getState().buyOrdersLocked).toBe(true)
    expect(useRiskConfigStore.getState().ordersLocked).toBe(false)
  })

  it('does not let a good day on paper cover for a bad one with money', () => {
    reset()
    const store = useRiskConfigStore.getState()
    store.updateConfig({ maxDailyLoss: 3, dailyLossAction: 'block_all' })
    closed(+40, 'paper')
    expect(useRiskConfigStore.getState().dailyPnl).toBe(40)
    closed(-3, 'live')
    store.checkAndLock()
    expect(useRiskConfigStore.getState().dailyPnl).toBe(-3)
    expect(useRiskConfigStore.getState().ordersLocked).toBe(true)
  })

  it('still nets the gains and losses of the same accounts', () => {
    reset()
    const store = useRiskConfigStore.getState()
    store.updateConfig({ maxDailyLoss: 3, dailyLossAction: 'block_all' })
    closed(+2, 'live')
    closed(-4, 'live')
    store.checkAndLock()
    expect(useRiskConfigStore.getState().dailyPnl).toBe(-2)
    expect(useRiskConfigStore.getState().ordersLocked).toBe(false)
  })
})

// The desktop app and the browser can both have several windows open.
describe('with a second window open', () => {
  /** What this window tells the other one. */
  const told: Array<unknown> = []
  const stop = onWrite((key, value) => {
    // Messages to another window are copied, and a function cannot be.
    if (key === 'risk-config') told.push(structuredClone(value))
  })
  afterAll(stop)

  it('tells the other one its limits, count and locks', () => {
    reset()
    const store = useRiskConfigStore.getState()
    store.updateConfig({ maxDailyLoss: 3, dailyLossAction: 'block_all' })
    expect(told.at(-1)).toMatchObject({ maxDailyLoss: 3 })
    closed(-4, 'live')
    store.incrementTradeCount()
    expect(told.at(-1)).toMatchObject({ dailyPnl: -4, dailyTradeCount: 1 })
    store.checkAndLock()
    expect(told.at(-1)).toMatchObject({ ordersLocked: true })
    store.unlock()
    expect(told.at(-1)).toMatchObject({ ordersLocked: false })
  })

  it('counts a trade once that both of them heard of', () => {
    reset()
    const { countedTrades: _, ...config } = useRiskConfigStore.getState()
    emitHydrate('risk-config', {
      ...config,
      pnlByMode: { live: -2, paper: 0 },
      countedTrades: ['okx:order-1:0.5'],
    })
    const store = useRiskConfigStore.getState()
    store.addPnl(-2, 'live', 'okx:order-1:0.5')
    expect(useRiskConfigStore.getState().dailyPnl).toBe(-2)
    store.addPnl(-2, 'live', 'okx:order-1:1')
    expect(useRiskConfigStore.getState().dailyPnl).toBe(-4)
  })
})

describe('what an older version left behind', () => {
  const { pnlByMode: _, ...older } = useRiskConfigStore.getState()
  const arrive = (dailyPnl: number) =>
    emitHydrate('risk-config', { ...older, dailyPnl })

  it('keeps the loss it had counted until the window ends', () => {
    arrive(-12)
    expect(useRiskConfigStore.getState().dailyPnl).toBe(-12)
    closed(-1, 'live')
    expect(useRiskConfigStore.getState().dailyPnl).toBe(-13)
  })

  it('drops a gain, which was money and would hide the next loss', () => {
    arrive(500)
    expect(useRiskConfigStore.getState().dailyPnl).toBe(0)
  })
})
