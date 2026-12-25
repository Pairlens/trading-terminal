// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'
import { krakenAltnames } from '../kraken-altnames'
import { trimMarkets } from '../markets'
import { krakenCcxtVenue } from '../venues/kraken'

/** A row as Kraken's own class makes it, and as our cache keeps it. */
function row(id: string, base: string, quote: string, ids: [string, string]) {
  return {
    id,
    symbol: `${base}/${quote}`,
    base,
    quote,
    baseId: ids[0],
    quoteId: ids[1],
    spot: true,
    active: true,
    precision: { amount: 1e-8, price: 0.1 },
    limits: {},
    info: {},
  }
}

const MARKETS = trimMarkets({
  btc: row('XXBTZUSD', 'BTC', 'USD', ['XXBT', 'ZUSD']),
  doge: row('XXDGXXBT', 'DOGE', 'BTC', ['XXDG', 'XXBT']),
  usdt: row('USDTZUSD', 'USDT', 'USD', ['USDT', 'ZUSD']),
  usdc: row('XBTUSDC', 'BTC', 'USDC', ['XXBT', 'USDC']),
  zeta: row('ZETAUSD', 'ZETA', 'USD', ['ZETA', 'ZUSD']),
})

const restingOrder = (pair: string) => ({
  id: 'OTWO01-AAAAA-BBBBBB',
  status: 'open',
  opentm: 1798000000,
  descr: {
    pair,
    type: 'buy',
    ordertype: 'limit',
    price: '41000.0',
    price2: '0',
    leverage: 'none',
    order: `buy 0.01 ${pair} @ limit 41000.0`,
  },
  vol: '0.01',
  vol_exec: '0',
})

describe("Kraken's short pair names", () => {
  it('names the old pairs and leaves the ones that only look like them', () => {
    expect(
      Object.fromEntries(
        Object.entries(
          krakenAltnames(Object.fromEntries(MARKETS.map((m) => [m.symbol, m]))),
        ).map(([name, market]) => [name, (market as { id: string }).id]),
      ),
    ).toEqual({
      XBTUSD: 'XXBTZUSD',
      XDGXBT: 'XXDGXXBT',
      USDTUSD: 'USDTZUSD',
    })
  })

  it('reads an order on an instance that was handed its markets', async () => {
    const Kraken = await krakenCcxtVenue.loadExchangeClass()
    const exchange = new Kraken({}) as unknown as {
      setMarkets: (markets: unknown) => unknown
      parseOrder: (order: unknown) => { symbol?: string }
    }
    exchange.setMarkets(MARKETS)
    const symbolOf = (pair: string) =>
      exchange.parseOrder(restingOrder(pair)).symbol
    expect(symbolOf('XBTUSD')).toBe('BTC/USD')
    expect(symbolOf('XDGXBT')).toBe('DOGE/BTC')
    expect(symbolOf('XBTUSDC')).toBe('BTC/USDC')
    expect(symbolOf('ZETAUSD')).toBe('ZETA/USD')
  })
})
