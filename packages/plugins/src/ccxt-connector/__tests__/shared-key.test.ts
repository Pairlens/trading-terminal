// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * An OKX or ByBit key serves a spot and a futures connector, and the exchange
 * tells both about every order of the account. What each makes of it is asked of
 * ccxt's real classes: a fake would know the markets the test gave it.
 */

import { describe, expect, it } from 'bun:test'
import { CcxtTradingRuntime } from '../orders'
import { bybitCcxtVenue } from '../venues/bybit'
import { okxCcxtVenue } from '../venues/okx'
import { CcxtFuturesTradingRuntime } from '../../ccxt-futures-connector/futures-orders'
import { bybitFuturesCcxtVenue } from '../../ccxt-futures-connector/venues/bybit-futures'
import { okxFuturesCcxtVenue } from '../../ccxt-futures-connector/venues/okx-futures'
import type { CcxtExchangeHost } from '../exchange-host'
import type { CcxtVenueConfig } from '../types'
import type { CexCredentials, CexSlot } from '../../cex-connector'

type Row = Record<string, unknown>
type Heard = {
  orders: Array<Row>
  /** What ccxt hands the watch that is waiting, or the error it dies with. */
  failed?: unknown
}

function market(spotId: string, swapId: string, kind: 'spot' | 'swap'): Row {
  const swap = kind === 'swap'
  return {
    id: swap ? swapId : spotId,
    symbol: swap ? 'BTC/USDT:USDT' : 'BTC/USDT',
    base: 'BTC',
    quote: 'USDT',
    ...(swap ? { settle: 'USDT', linear: true, contractSize: 1 } : {}),
    type: kind,
    spot: !swap,
    swap,
    contract: swap,
    active: true,
    precision: {},
    limits: {},
  }
}

/** Gives one frame of the order feed to the venue's class, as its socket does. */
async function hear(
  venue: CcxtVenueConfig,
  known: Row,
  frame: Row,
): Promise<Heard> {
  const Exchange = await venue.loadExchangeClass()
  const exchange = new Exchange({ ...venue.options }) as unknown as {
    setMarkets: (markets: Array<Row>) => void
    handleMessage: (client: unknown, message: Row) => void
  }
  exchange.setMarkets([known])
  const heard: Heard = { orders: [] }
  const client = {
    url: 'wss://example.invalid/v5/private',
    resolve: (rows: Array<Row>, hash: string) => {
      if (hash === 'orders') {
        heard.orders = rows.filter((r) => venue.ownsOrder?.(r) !== false)
      }
    },
    reject: (error: unknown) => {
      heard.failed = error
    },
  }
  try {
    exchange.handleMessage(client, frame)
  } catch (error) {
    heard.failed = error
  }
  return heard
}

const okxFrame = (instType: string, instId: string): Row => ({
  arg: { channel: 'orders', instType: 'ANY' },
  data: [
    {
      instType,
      instId,
      ordId: `${instType}-1`,
      side: 'buy',
      ordType: 'market',
      state: 'filled',
      sz: '2',
      accFillSz: '2',
      avgPx: '60000',
      cTime: '1800000000000',
      uTime: '1800000000000',
    },
  ],
})

const bybitFrame = (category: string): Row => ({
  topic: 'order',
  data: [
    {
      category,
      symbol: 'BTCUSDT',
      orderId: `${category}-1`,
      side: 'Buy',
      orderType: 'Market',
      orderStatus: 'Filled',
      qty: '2',
      cumExecQty: '2',
      avgPrice: '60000',
      price: '0',
      createdTime: '1800000000000',
      updatedTime: '1800000000000',
    },
  ],
})

const OKX = { spot: 'BTC-USDT', swap: 'BTC-USDT-SWAP' }

const CASES = [
  {
    name: 'OKX spot',
    venue: okxCcxtVenue,
    known: market(OKX.spot, OKX.swap, 'spot'),
    own: [okxFrame('SPOT', OKX.spot), okxFrame('MARGIN', OKX.spot)],
    foreign: [okxFrame('SWAP', OKX.swap), okxFrame('SWAP', 'BTC-USD-SWAP')],
  },
  {
    name: 'OKX futures',
    venue: okxFuturesCcxtVenue,
    known: market(OKX.spot, OKX.swap, 'swap'),
    own: [okxFrame('SWAP', OKX.swap)],
    foreign: [
      okxFrame('SPOT', OKX.spot),
      okxFrame('FUTURES', 'BTC-USDT-270326'),
    ],
  },
  {
    name: 'ByBit spot',
    venue: bybitCcxtVenue,
    known: market('BTCUSDT', 'BTCUSDT', 'spot'),
    own: [bybitFrame('spot')],
    foreign: [bybitFrame('linear')],
  },
  {
    name: 'ByBit futures',
    venue: bybitFuturesCcxtVenue,
    known: market('BTCUSDT', 'BTCUSDT', 'swap'),
    own: [bybitFrame('linear')],
    foreign: [bybitFrame('spot'), bybitFrame('inverse')],
  },
]

describe('a key that serves a spot and a futures connector', () => {
  for (const { name, venue, known, own, foreign } of CASES) {
    it(`${name} hears its own orders`, async () => {
      for (const frame of own) {
        const heard = await hear(venue, known, frame)
        expect(heard.failed).toBeUndefined()
        expect(heard.orders.map((o) => [o['symbol'], o['filled']])).toEqual([
          [known['symbol'], 2],
        ])
      }
    })

    // An error here is worse than a wrong order: ccxt rejects every watch on
    // the socket with it, the sign-in included.
    it(`${name} is left alone by the others`, async () => {
      for (const frame of foreign) {
        const heard = await hear(venue, known, frame)
        expect(heard.failed).toBeUndefined()
        expect(heard.orders).toEqual([])
      }
    })
  }

  // Asked for every market at once, OKX answers with all it has.
  it('lists its own orders', async () => {
    const rows = ['SPOT', 'SWAP'].map((instType) => ({
      id: instType,
      status: 'open',
      info: { instType },
    }))
    const exchange = {
      has: { fetchClosedOrders: true },
      fetchOpenOrders: async () => rows,
      fetchClosedOrders: async () => rows,
    }
    const createHost = () =>
      ({
        setCountry: () => false,
        acquire: async () => ({ exchange, generation: 0 }),
        destroy: async () => {},
      }) as unknown as CcxtExchangeHost
    const slot = {
      credentials: { apiKey: 'key', apiSecret: 'secret', passphrase: 'phrase' },
      mode: 'live',
      country: '',
      currentPair: '',
    } as unknown as CexSlot<CexCredentials>
    const ensureMarkets = async () => {}

    const spot = new CcxtTradingRuntime({
      venue: okxCcxtVenue,
      ensureMarkets,
      createHost,
    })
    const futures = new CcxtFuturesTradingRuntime({
      venue: okxFuturesCcxtVenue,
      ensureMarkets,
      createHost,
    })
    for (const [runtime, own] of [
      [spot, 'SPOT'],
      [futures, 'SWAP'],
    ] as const) {
      const open = await runtime.fetchOpenOrders(slot)
      const closed = await runtime.fetchOrderHistory(slot)
      expect(open.map((o) => o.orderId)).toEqual([own])
      expect(closed.map((o) => o.orderId)).toEqual([own])
    }
  })

  it('keeps rows the exchange did not label', () => {
    // ByBit names the category once per list, not on each order in it.
    expect(bybitCcxtVenue.ownsOrder?.({ info: { symbol: 'BTCUSDT' } })).toBe(
      true,
    )
    expect(bybitCcxtVenue.ownsOrder?.({ id: '1' })).toBe(true)
  })
})
