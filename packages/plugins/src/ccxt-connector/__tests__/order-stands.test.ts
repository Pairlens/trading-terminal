// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Which waiting orders are stops, read through ccxt's real classes: the mix-up
 * is in what they make of an exchange's answer, so a fake would not have it.
 */

import { describe, expect, it } from 'bun:test'
import { readVenueOrder } from '../orders'
import { binanceCcxtVenue } from '../venues/binance'
import { bybitCcxtVenue } from '../venues/bybit'
import { okxCcxtVenue } from '../venues/okx'
import { bybitFuturesCcxtVenue } from '../../ccxt-futures-connector/venues/bybit-futures'
import { okxFuturesCcxtVenue } from '../../ccxt-futures-connector/venues/okx-futures'
import { fromFuturesSymbol } from '../../ccxt-futures-connector/futures-symbols'
import type { CcxtVenueConfig } from '../types'

type Row = Record<string, unknown>
type Reader = {
  setMarkets: (markets: Array<Row>) => void
  parseOrder: (raw: Row) => Row
  parseWsOrder: (raw: Row) => Row
}

function market(id: string, kind: 'spot' | 'swap'): Row {
  const swap = kind === 'swap'
  return {
    id,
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

async function reader(venue: CcxtVenueConfig, known: Row): Promise<Reader> {
  const Exchange = await venue.loadExchangeClass()
  const exchange = new Exchange({ ...venue.options }) as unknown as Reader
  exchange.setMarkets([known])
  return exchange
}

const OKX = {
  instId: 'BTC-USDT',
  instType: 'SPOT',
  ordId: '1',
  side: 'buy',
  ordType: 'limit',
  state: 'live',
  px: '50000',
  sz: '0.01',
  accFillSz: '0',
  avgPx: '',
  cTime: '1797000000000',
  uTime: '1797000000000',
}
const OKX_EXITS = {
  attachAlgoOrds: [
    { attachAlgoId: 'a', slTriggerPx: '49000', tpTriggerPx: '56000' },
  ],
}

const BYBIT = {
  symbol: 'BTCUSDT',
  orderId: '1',
  side: 'Buy',
  orderType: 'Limit',
  orderStatus: 'New',
  price: '50000',
  qty: '0.01',
  cumExecQty: '0',
  avgPrice: '',
  triggerPrice: '0.00',
  stopOrderType: '',
  stopLoss: '',
  takeProfit: '',
  createdTime: '1797000000000',
  updatedTime: '1797000000000',
}

describe('a limit order that carries its exits', () => {
  const venues: Array<[string, CcxtVenueConfig, Row, Row, Row]> = [
    [
      'OKX',
      okxCcxtVenue,
      market('BTC-USDT', 'spot'),
      { ...OKX, ...OKX_EXITS },
      {
        ...OKX,
        ordId: '',
        algoId: '2',
        ordType: 'conditional',
        slTriggerPx: '49000',
      },
    ],
    [
      'OKX Futures',
      okxFuturesCcxtVenue,
      market('BTC-USDT-SWAP', 'swap'),
      { ...OKX, ...OKX_EXITS, instId: 'BTC-USDT-SWAP', instType: 'SWAP' },
      {
        ...OKX,
        instId: 'BTC-USDT-SWAP',
        instType: 'SWAP',
        ordId: '',
        algoId: '2',
        ordType: 'conditional',
        slTriggerPx: '49000',
      },
    ],
    [
      'ByBit',
      bybitCcxtVenue,
      market('BTCUSDT', 'spot'),
      { ...BYBIT, stopLoss: '49000', takeProfit: '56000' },
      { ...BYBIT, triggerPrice: '49000', stopOrderType: 'StopOrder' },
    ],
    [
      'ByBit Futures',
      bybitFuturesCcxtVenue,
      market('BTCUSDT', 'swap'),
      { ...BYBIT, stopLoss: '49000', takeProfit: '56000' },
      { ...BYBIT, triggerPrice: '49000', stopOrderType: 'StopLoss' },
    ],
  ]

  it.each(venues)(
    '%s: is a plain waiting order, and a stop loss is still one',
    async (_name, venue, known, entry, stop) => {
      const exchange = await reader(venue, known)
      const toPair = known['swap'] === true ? fromFuturesSymbol : undefined
      const read = (raw: Row) =>
        readVenueOrder(venue, exchange.parseOrder(raw), undefined, toPair)

      const waiting = read(entry)
      expect(waiting).toMatchObject({
        orderId: '1',
        type: 'limit',
        price: '50000',
        status: 'live',
      })
      // With this mark its cancel went to the list of stops.
      expect(waiting).not.toHaveProperty('triggerOrder')
      expect(waiting).not.toHaveProperty('triggerPrice')

      expect(read(stop)).toMatchObject({
        triggerOrder: true,
        triggerPrice: '49000',
      })
    },
  )
})

describe('the take profit of a pair on Binance', () => {
  const REST = {
    symbol: 'BTCUSDT',
    orderId: 7,
    clientOrderId: 'x',
    price: '56000',
    origQty: '0.01',
    executedQty: '0',
    cummulativeQuoteQty: '0',
    status: 'NEW',
    timeInForce: 'GTC',
    type: 'LIMIT_MAKER',
    side: 'SELL',
    stopPrice: '0.00000000',
    time: 1797000000000,
    updateTime: 1797000000000,
  }
  const PUSHED = {
    e: 'executionReport',
    s: 'BTCUSDT',
    i: 7,
    c: 'x',
    C: '',
    S: 'SELL',
    o: 'LIMIT_MAKER',
    f: 'GTC',
    q: '0.01',
    p: '56000',
    P: '0.00000000',
    X: 'NEW',
    z: '0',
    Z: '0',
    O: 1797000000000,
    T: 1797000000000,
  }

  it('says that the stop loss goes with it', async () => {
    const exchange = await reader(binanceCcxtVenue, market('BTCUSDT', 'spot'))
    const read = (raw: Row) => readVenueOrder(binanceCcxtVenue, raw)

    for (const half of [
      exchange.parseOrder({ ...REST, orderListId: 31 }),
      exchange.parseWsOrder({ ...PUSHED, g: 31 }),
    ]) {
      expect(read(half)).toMatchObject({ orderId: '7', pairedWithStop: true })
      expect(read(half)).not.toHaveProperty('triggerOrder')
    }
    // An order of its own.
    for (const plain of [
      exchange.parseOrder({ ...REST, orderListId: -1 }),
      exchange.parseWsOrder({ ...PUSHED, g: -1 }),
    ]) {
      expect(read(plain)).not.toHaveProperty('pairedWithStop')
    }
  })

  it('leaves the stop loss a stop loss', async () => {
    const exchange = await reader(binanceCcxtVenue, market('BTCUSDT', 'spot'))
    const stop = exchange.parseOrder({
      ...REST,
      type: 'STOP_LOSS',
      price: '0.00000000',
      stopPrice: '49000',
      orderListId: 31,
    })
    const read = readVenueOrder(binanceCcxtVenue, stop)
    expect(read).toMatchObject({ triggerOrder: true })
    expect(read).not.toHaveProperty('pairedWithStop')
  })
})
