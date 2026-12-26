// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterEach, describe, expect, it } from 'bun:test'
import { useRiskConfigStore } from '../risk-config-store'
import { emitHydrate } from '@/lib/sync/sync-channel'

// The store is a module singleton; reset to a known state before each assertion.
function reset() {
  useRiskConfigStore.getState().updateConfig({
    maxDailyLoss: 0,
    maxDailyTrades: 0,
    dailyLossAction: 'off',
    dailyTradesAction: 'off',
    dailyPnl: 0,
    pnlByMode: { live: 0, paper: 0 },
    dailyTradeCount: 0,
    ordersLocked: false,
    buyOrdersLocked: false,
    windowStart: 1_700_000_000_000,
    resetInterval: 'daily',
  })
}

afterEach(reset)

describe('daily-loss guard — now driven by realized PnL', () => {
  it('locks all orders once a net loss reaches the limit', () => {
    reset()
    useRiskConfigStore
      .getState()
      .updateConfig({ maxDailyLoss: 100, dailyLossAction: 'block_all' })

    // A loss below the limit does not lock.
    useRiskConfigStore.getState().addPnl(-50, 'live')
    useRiskConfigStore.getState().checkAndLock()
    expect(useRiskConfigStore.getState().ordersLocked).toBe(false)

    // Crossing the limit locks.
    useRiskConfigStore.getState().addPnl(-60, 'live') // dailyPnl now -110
    useRiskConfigStore.getState().checkAndLock()
    expect(useRiskConfigStore.getState().ordersLocked).toBe(true)
  })

  it('does NOT lock after a large profit (the old Math.abs bug)', () => {
    reset()
    useRiskConfigStore
      .getState()
      .updateConfig({ maxDailyLoss: 100, dailyLossAction: 'block_all' })

    useRiskConfigStore.getState().addPnl(+500, 'live') // big gain
    useRiskConfigStore.getState().checkAndLock()
    expect(useRiskConfigStore.getState().ordersLocked).toBe(false)
  })

  it('block_buys locks only buys', () => {
    reset()
    useRiskConfigStore
      .getState()
      .updateConfig({ maxDailyLoss: 100, dailyLossAction: 'block_buys' })
    useRiskConfigStore.getState().addPnl(-150, 'live')
    useRiskConfigStore.getState().checkAndLock()
    expect(useRiskConfigStore.getState().buyOrdersLocked).toBe(true)
    expect(useRiskConfigStore.getState().ordersLocked).toBe(false)
  })

  it('does not let a good day on paper cover for a bad one with money', () => {
    reset()
    const store = useRiskConfigStore.getState()
    store.updateConfig({ maxDailyLoss: 3, dailyLossAction: 'block_all' })
    store.addPnl(+40, 'paper')
    expect(useRiskConfigStore.getState().dailyPnl).toBe(40)
    store.addPnl(-3, 'live')
    store.checkAndLock()
    expect(useRiskConfigStore.getState().dailyPnl).toBe(-3)
    expect(useRiskConfigStore.getState().ordersLocked).toBe(true)
  })

  it('still nets the gains and losses of the same accounts', () => {
    reset()
    const store = useRiskConfigStore.getState()
    store.updateConfig({ maxDailyLoss: 3, dailyLossAction: 'block_all' })
    store.addPnl(+2, 'live')
    store.addPnl(-4, 'live')
    store.checkAndLock()
    expect(useRiskConfigStore.getState().dailyPnl).toBe(-2)
    expect(useRiskConfigStore.getState().ordersLocked).toBe(false)
  })
})

describe('what an older version left behind', () => {
  const { pnlByMode: _, ...older } = useRiskConfigStore.getState()
  const arrive = (dailyPnl: number) =>
    emitHydrate('risk-config', { ...older, dailyPnl })

  it('keeps the loss it had counted until the window ends', () => {
    arrive(-12)
    expect(useRiskConfigStore.getState().dailyPnl).toBe(-12)
    useRiskConfigStore.getState().addPnl(-1, 'live')
    expect(useRiskConfigStore.getState().dailyPnl).toBe(-13)
  })

  it('drops a gain, which was money and would hide the next loss', () => {
    arrive(500)
    expect(useRiskConfigStore.getState().dailyPnl).toBe(0)
  })
})
