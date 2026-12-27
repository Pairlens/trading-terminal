// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it, spyOn } from 'bun:test'
import { createLossMeter } from '../loss-meter'
import type { MeteredTrade } from '../loss-meter'
import type { PortfolioReading } from '../portfolio-share'

const loss = (more?: Partial<MeteredTrade>): MeteredTrade => ({
  id: 'order-1:1',
  realized: -10,
  cost: 100,
  leverage: 1,
  market: 'okx',
  pair: 'BTC-USDT',
  mode: 'live',
  credentialId: 'c1',
  scope: 'c1',
  at: 1,
  ...more,
})

function meter(
  read: (trade: MeteredTrade) => Promise<PortfolioReading> = () =>
    Promise.resolve({ unitUsd: 1, portfolioUsd: 1000 }),
) {
  const counted: Array<[number, string]> = []
  const asked: Array<string> = []
  return {
    counted,
    asked,
    ...createLossMeter({
      read: (trade) => {
        asked.push(`${trade.scope} ${trade.pair}`)
        return read(trade)
      },
      count: (percent, { mode }) =>
        counted.push([Math.round(percent * 100) / 100, mode]),
      gatherMs: 1,
      readLimitMs: 20,
    }),
  }
}

describe('createLossMeter', () => {
  it('has nothing to wait for until a trade closes', async () => {
    const { settled, counted } = meter()
    await settled()
    expect(counted).toEqual([])
  })

  it('has counted every trade once it says so', async () => {
    const { add, settled, counted } = meter()
    add(loss())
    expect(counted).toEqual([])
    await settled()
    expect(counted).toEqual([[-1, 'live']])
  })

  it('asks once for an order that fills in pieces', async () => {
    const { add, settled, counted, asked } = meter()
    add(loss())
    add(loss({ realized: -20 }))
    add(loss({ scope: 'c2', mode: 'paper' }))
    await settled()
    expect(asked).toEqual(['c1 BTC-USDT', 'c2 BTC-USDT'])
    expect(counted).toEqual([
      [-1, 'live'],
      [-2, 'live'],
      [-1, 'paper'],
    ])
  })

  it('counts a trade that closes while another is being measured', async () => {
    const { add, settled, counted } = meter(async () => {
      if (counted.length === 0 && !late) {
        late = true
        add(loss({ pair: 'ETH-USDT' }))
      }
      return { unitUsd: 1, portfolioUsd: 1000 }
    })
    let late = false
    add(loss())
    await settled()
    expect(counted).toHaveLength(2)
  })

  it('counts the loss on the careful side when the exchange fails', async () => {
    const { add, settled, counted } = meter(() =>
      Promise.reject(new Error('down')),
    )
    add(loss())
    await settled()
    expect(counted).toEqual([[-10, 'live']])
  })

  it('and when it does not answer', async () => {
    const { add, settled, counted } = meter(() => new Promise(() => {}))
    add(loss())
    await settled()
    expect(counted).toEqual([[-10, 'live']])
    // The next one is measured as usual: nothing stays stuck.
    add(loss())
    await settled()
    expect(counted).toHaveLength(2)
  })

  it('never keeps orders waiting for a count that broke', async () => {
    const warn = spyOn(console, 'warn').mockImplementation(() => {})
    const { add, settled } = createLossMeter({
      read: () => Promise.resolve({ unitUsd: 1, portfolioUsd: 1000 }),
      count: () => {
        throw new Error('full disk')
      },
      gatherMs: 1,
    })
    add(loss())
    await settled()
    await settled()
    expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
  })
})
