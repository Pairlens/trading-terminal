// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * HTX's ticker channel is a venue choice, not a ccxt default.
 *
 * ccxt subscribes `market.<id>.detail`, which carries open/high/low/close and
 * volume and NO top of book. Every consumer that ranks on bid and ask — the
 * Venue Ladder, the cross-venue arb edge — therefore read HTX as a venue with
 * no book at all, while the depth pane streamed its spread happily. HTX
 * publishes the same 100 ms aggregate WITH `bid`/`ask` on `market.<id>.ticker`,
 * and ccxt routes both channels through one `handleTicker`/`parseTicker` pair,
 * so this is strictly more data on the same single subscription.
 *
 * ccxt reads the option in `watchTicker` AND `unWatchTicker`. If a bump ever
 * moves or renames it, the failure is silent — a ticker that works and quietly
 * stops quoting — which is what this pins.
 */

import { describe, expect, it } from 'bun:test'
import { htxCcxtVenue } from '../venues/htx'
import { normalizeCcxtOrder } from '../orders'
import { wireMarket } from '../../test-utils/order-wire'

describe('htx ticker channel', () => {
  const ccxtOptions = (htxCcxtVenue.options?.['options'] ?? {}) as Record<
    string,
    unknown
  >

  it('subscribes the channel that carries top of book', () => {
    expect(ccxtOptions['watchTicker']).toEqual({
      name: 'market.{marketId}.ticker',
    })
  })

  it('keeps the object-form fetchMarkets override alongside it', () => {
    // Same options bag, and dropping it returns ZERO markets — see the venue
    // header. Asserted here so an edit to one cannot quietly delete the other.
    expect(ccxtOptions['fetchMarkets']).toEqual({
      types: { spot: true, linear: false, inverse: false },
    })
  })
})

describe('htx orders that wait for a price', () => {
  /** The venue's real class, with the answers of one address made up. */
  async function htx(answers: Record<string, unknown>) {
    const Exchange = await htxCcxtVenue.loadExchangeClass()
    const exchange = new Exchange({}) as any
    exchange.setMarkets([wireMarket(htxCcxtVenue, false)])
    exchange.fetchTicker = async () => ({ last: 60_000 })
    exchange.fetchAccountIdByType = async () => '7'
    for (const [name, answer] of Object.entries(answers))
      exchange[name] = async () => answer
    return exchange
  }
  const place = (exchange: any) =>
    exchange.createOrder('BTC/USDT', 'market', 'sell', 0.01, undefined, {
      triggerPrice: 57_000,
      operator: 'lte',
      clientOrderId: 'an-exit',
    })

  it('lists them with their price and their size', async () => {
    const exchange = await htx({
      spotPrivateGetV2AlgoOrdersOpening: {
        code: 200,
        data: [
          {
            lastActTime: 1_700_000_000_500,
            orderOrigTime: 1_700_000_000_000,
            symbol: 'btcusdt',
            source: 'api',
            clientOrderId: 'an-exit',
            orderSide: 'sell',
            orderType: 'market',
            orderSize: '0.01',
            timeInForce: 'ioc',
            stopPrice: '57000',
            orderStatus: 'created',
          },
        ],
      },
    })
    const [order] = await exchange.fetchOpenOrders(
      'BTC/USDT',
      undefined,
      undefined,
      { trigger: true },
    )
    expect(normalizeCcxtOrder(order)).toMatchObject({
      orderId: 'an-exit',
      pair: 'BTC-USDT',
      side: 'sell',
      type: 'market',
      size: '0.01',
      triggerOrder: true,
      triggerPrice: '57000',
      status: 'live',
      createdAt: 1_700_000_000_000,
    })
  })

  it('reads a refusal that arrives as a good answer', async () => {
    // ccxt only throws on the error numbers it knows.
    const refused = { code: 9999, message: 'Order value is too small' }
    const exchange = await htx({
      spotPrivatePostV2AlgoOrders: refused,
      spotPrivateGetV2AlgoOrdersOpening: refused,
      spotPrivatePostV2AlgoOrdersCancellation: {
        code: 200,
        data: { accepted: [], rejected: ['an-exit'] },
      },
    })
    const waiting = { trigger: true }
    await expect(place(exchange)).rejects.toThrow('too small')
    await expect(
      exchange.fetchOpenOrders('BTC/USDT', undefined, undefined, waiting),
    ).rejects.toThrow('too small')
    await expect(
      exchange.cancelOrder('an-exit', 'BTC/USDT', waiting),
    ).rejects.toThrow('did not cancel')
  })

  it('still places a stop loss when the price cannot be read', async () => {
    const exchange = await htx({
      spotPrivatePostV2AlgoOrders: {
        code: 200,
        data: { clientOrderId: 'an-exit' },
      },
    })
    exchange.fetchTicker = async () => {
      throw new Error('no ticker')
    }
    expect(await place(exchange)).toEqual({ id: 'an-exit' })
  })
})
