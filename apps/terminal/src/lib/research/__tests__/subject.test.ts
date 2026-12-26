// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import { baseOf, findSubject, priceUnit } from '../subject'
import type { MarketRef } from '@pairlens/shared/market-ref'
import type { SubjectInput } from '../subject'
import type { AssistantFocus } from '@/lib/assistant-core/tool-deps'
import type { AssistantSurfaceRegistry } from '@/lib/assistant-core/surface-registry'

const MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'

const VENUES = [
  { marketId: 'okx', assetClasses: ['crypto-spot'] },
  { marketId: 'okx-futures', assetClasses: ['crypto-perpetual'] },
  { marketId: 'alpaca', assetClasses: ['stocks'] },
  { marketId: 'jupiter', assetClasses: ['dex'] },
  { marketId: 'polymarket', assetClasses: ['predictions'] },
]

function find(
  input: SubjectInput,
  screen: MarketRef | null = null,
  focus: AssistantFocus = {},
) {
  const detail = screen && {
    assetClass: screen.cls,
    venue: screen.market,
    instrument: screen.id,
  }
  const registry = {
    getContexts: () => (detail ? [{ surfaceId: 'route', detail }] : []),
  } as unknown as AssistantSurfaceRegistry
  return findSubject(
    {
      registry,
      getFocus: () => focus,
      getMarketData: () => ({ availableMarkets: VENUES }) as never,
    },
    input,
  )
}

describe('findSubject', () => {
  test('goes by the name when nothing is on screen', () => {
    expect(find({ pair: 'eth/usdt', market: 'okx' })).toEqual({
      cls: 'spot',
      market: 'okx',
      id: 'ETH-USDT',
    })
    expect(find({ pair: 'BTC-USDT-USDT', market: 'okx-futures' })?.cls).toBe(
      'perp',
    )
  })

  test('a stock asked about from a crypto chart is on a stock venue', () => {
    expect(
      find({ pair: 'AAPL', assetClass: 'stocks' }, null, {
        market: 'okx',
        pair: 'BTC-USDT',
      }),
    ).toEqual({ cls: 'stocks', market: 'alpaca', id: 'AAPL' })
  })

  test('keeps the capitals of a token on Solana', () => {
    expect(
      find({ pair: `${MINT}-usdc`, market: 'jupiter', assetClass: 'memecoin' }),
    ).toEqual({ cls: 'memecoin', market: 'jupiter', id: `${MINT}-USDC` })
  })

  test('the page that is open knows best', () => {
    const coin = { cls: 'memecoin', market: 'jupiter', id: `${MINT}-USDC` }
    expect(find({}, coin as MarketRef)).toEqual(coin as MarketRef)
    // Named in capitals, which on Solana would be another token.
    expect(find({ pair: coin.id.toUpperCase() }, coin as MarketRef)).toEqual(
      coin as MarketRef,
    )
  })

  test('an event comes with the outcome that is on the chart', () => {
    const event = { cls: 'prediction', market: 'polymarket', id: 'fed-march' }
    expect(find({}, event as MarketRef, { pair: 'FED-MARCH~YES' })).toEqual({
      ...(event as MarketRef),
      leg: 'FED-MARCH~YES',
    })
  })

  test('nothing named and nothing open is nothing', () => {
    expect(find({})).toBeNull()
  })
})

describe('what a subject is called', () => {
  const as = (cls: MarketRef['cls'], id: string): MarketRef => ({
    cls,
    market: 'x',
    id,
  })

  test('the part in front of the quote', () => {
    expect(baseOf(as('spot', 'BTC-USDT'))).toBe('BTC')
    expect(baseOf(as('perp', 'SOL-USDT-USDT'))).toBe('SOL')
    expect(baseOf(as('dex', `${MINT}-USDC`))).toBe(MINT)
    expect(baseOf(as('dex', MINT))).toBe(MINT)
    expect(baseOf(as('prediction', 'KXBTCD-26AUG15'))).toBe('KXBTCD-26AUG15')
  })

  test('the sign in front of a price', () => {
    expect(priceUnit(as('spot', 'BTC-USDT'))).toBe('$')
    expect(priceUnit(as('spot', 'BTC-EUR'))).toBe('€')
    expect(priceUnit(as('spot', 'ETH-BTC'))).toBe('BTC')
    expect(priceUnit(as('stocks', 'AAPL'))).toBe('$')
    expect(priceUnit(as('nft', '0xabc'))).toBe('ETH')
    expect(priceUnit({ ...as('nft', 'abc'), market: 'solana' })).toBe('SOL')
  })
})
