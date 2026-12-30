// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What a panel may ask about funding, and how far a series has moved. */
import { describe, expect, it } from 'bun:test'

import { changeOverSeries, createFundingReads } from '../funding'
import { parseFundingRequest } from '../funding-request'
import type { Exchange } from '@pairlens/fast-exchange-connectors'

describe('parseFundingRequest', () => {
  it('defaults to a full rates sweep', () => {
    expect(parseFundingRequest({})).toEqual({ action: 'funding-rates' })
  })

  it('carries the pair list through both scoped actions', () => {
    expect(
      parseFundingRequest({
        action: 'open-interest',
        pairs: ['BTC-USDT-USDT'],
      }),
    ).toEqual({ action: 'open-interest', pairs: ['BTC-USDT-USDT'] })
  })

  it('refuses a history request with no contract', () => {
    expect(() => parseFundingRequest({ action: 'funding-history' })).toThrow()
    expect(() => parseFundingRequest({ action: 'nonsense' })).toThrow()
  })
})

describe('changeOverSeries', () => {
  it('is null unless both ends can be divided', () => {
    expect(changeOverSeries([])).toBeNull()
    expect(changeOverSeries([5])).toBeNull()
    expect(changeOverSeries([0, 100])).toBeNull()
  })

  it('measures the ends of the window, not the extremes inside it', () => {
    expect(changeOverSeries([100, 400, 50])).toBeCloseTo(-0.5, 10)
  })
})

describe('open interest', () => {
  const bases = ['BTC', 'ETH', 'SOL']
  const pairs = bases.map((base) => `${base}-USDT-USDT`)

  /** An exchange that tells it both ways, and what it was asked. */
  function start(isAskedEach: boolean) {
    const asked: Array<string> = []
    const exchange = {
      markets: async () =>
        bases.map((base) => ({
          id: base,
          kind: 'perp',
          base,
          quote: 'USDT',
          settle: 'USDT',
          open: true,
        })),
      tickers: async () => {
        asked.push('all')
        return new Map(
          bases.map((id) => [id, { openInterest: 5, mark: 2, last: 1, ts: 1 }]),
        )
      },
      openInterest: async ({ id }: { id: string }) => {
        asked.push(id)
        return { openInterest: 5, ts: 1 }
      },
    } as unknown as Exchange
    const marketOf = (pair: string) => ({ base: pair, quote: '' })
    const read = createFundingReads(exchange, 'here', marketOf, isAskedEach)
    return { asked, read }
  }

  it('comes with the prices, and only once', async () => {
    const { asked, read } = start(false)
    const about = { action: 'open-interest', pairs } as const
    const answer = await read(about)
    await read(about)
    expect(answer).toMatchObject({
      entries: pairs.map((pair) => ({ pair, amount: 5, value: 10 })),
    })
    expect(asked).toEqual(['all'])
  })

  it('is asked for contract by contract where it is told no other way', async () => {
    const { asked, read } = start(true)
    const answer = await read({ action: 'open-interest', pairs })
    expect(answer).toMatchObject({
      entries: pairs.map((pair) => ({ pair, amount: 5 })),
    })
    expect(asked).toEqual(bases)
  })
})
