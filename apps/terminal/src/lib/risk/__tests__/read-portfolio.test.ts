// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { STALE_MS, readPortfolio } from '../read-portfolio'
import type { MeteredTrade } from '../loss-meter'
import type { ExchangeCredential } from '@/stores/credentials-store'
import type { BalanceRecord } from '@/stores/balances-store'
import { clearBalances, upsertBalance } from '@/stores/balances-store'
import { useCredentialsStore } from '@/stores/credentials-store'

const credential = (id: string, mode: 'paper' | 'live') =>
  ({ id, mode, market: 'okx' }) as ExchangeCredential

const hold = (
  credentialId: string,
  currency: string,
  total: string,
  more?: Partial<BalanceRecord>,
) =>
  upsertBalance({
    credentialId,
    currency,
    total,
    available: total,
    frozen: '0',
    market: 'okx',
    updatedAt: Date.now(),
    ...more,
  })

const closed: MeteredTrade = {
  id: 'order-1:1',
  at: 1,
  realized: -30,
  cost: 1000,
  leverage: 1,
  market: 'okx',
  pair: 'BTC-USDT',
  mode: 'live',
  credentialId: 'real',
  scope: 'real',
}

const read = (
  trade: Partial<MeteredTrade> = {},
  refresh: () => Promise<void> = () => Promise.resolve(),
) =>
  readPortfolio(
    { ...closed, ...trade },
    {
      refresh,
      pricesFor: () =>
        Promise.resolve(
          new Map([
            ['BTC', 90_000],
            ['KRW', 1 / 1500],
          ]),
        ),
    },
  )

beforeEach(() => {
  clearBalances()
  useCredentialsStore.setState({
    credentials: [credential('real', 'live'), credential('demo', 'paper')],
  })
})
afterEach(() => {
  clearBalances()
  useCredentialsStore.setState({ credentials: [] })
})

describe('readPortfolio', () => {
  it('leaves play money out of the real portfolio, and the other way round', async () => {
    hold('real', 'USDT', '1000')
    hold('demo', 'USDT', '100000')
    expect(await read()).toEqual({ unitUsd: 1, portfolioUsd: 1000 })
    expect(await read({ mode: 'paper', scope: 'demo' })).toEqual({
      unitUsd: 1,
      portfolioUsd: 100_000,
    })
  })

  it('goes by what the account holds after the trade', async () => {
    hold('real', 'USDT', '1000')
    const { portfolioUsd } = await read({}, () => {
      hold('real', 'USDT', '400')
      return Promise.resolve()
    })
    expect(portfolioUsd).toBe(400)
  })

  it('does not trust a balance from a while ago', async () => {
    hold('real', 'USDT', '1000', { updatedAt: Date.now() - STALE_MS - 1 })
    expect((await read()).portfolioUsd).toBeNull()
  })

  it('does not take another account for the one that traded', async () => {
    useCredentialsStore.setState({
      credentials: [credential('real', 'live'), credential('second', 'live')],
    })
    hold('second', 'USDT', '5000')
    expect((await read()).portfolioUsd).toBeNull()
  })

  it('knows what a unit of the quote is worth', async () => {
    hold('real', 'KRW', '3000000')
    const { unitUsd, portfolioUsd } = await read({ pair: 'BTC-KRW' })
    expect(unitUsd).toBeCloseTo(1 / 1500)
    expect(portfolioUsd).toBeCloseTo(2000)
  })

  it('says it does not know a contract whose size nobody published', async () => {
    hold('real', 'USDT', '1000')
    const { unitUsd } = await read({
      market: 'kucoin-futures',
      // No other test lists it, and what one lists the app remembers.
      pair: 'NOBODY-USDT-USDT',
    })
    expect(unitUsd).toBeNull()
  })
})
