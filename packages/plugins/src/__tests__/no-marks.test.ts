// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * No order carries ccxt's broker code.
 *
 * ccxt puts one on every order unless it is taken off, and earns a share of
 * the trading fee with it (see `ccxt-connector/no-marks.ts`). So this reads
 * what each exchange is sent. The codes to look for come from the ccxt class
 * itself, which keeps the test right when an update changes one. One in a
 * place nobody has seen yet shows up as a header that is not on the list, or
 * as an exchange whose class suddenly has a code.
 */
import { describe, expect, it } from 'bun:test'
import { MARK_OPTIONS } from '../ccxt-connector/no-marks'
import { PredictionExchangeHost } from '../prediction-connector/exchange-host'
import { kalshiPredictionVenue } from '../prediction-connector/venues/kalshi'
import { polymarketPredictionVenue } from '../prediction-connector/venues/polymarket'
import { cancelOnWire, placeOnWire } from '../test-utils/order-wire'
import { venueFiles } from '../test-utils/tapped-connectors'
import type { CcxtVenueConfig } from '../ccxt-connector/types'
import type { OrderParams } from '@pairlens/market-engine/types'
import type { WireMessage } from '../test-utils/order-wire'

const ID = '0123456789abcdef0123456789abcdef'

const stop = { triggerPrice: '57000', triggerType: 'sl' as const }
const both = { stopPrice: '57000', targetPrice: '63000' }
const ORDERS: Array<Partial<OrderParams>> = [
  { type: 'limit', price: '60000' },
  { type: 'market' },
  { type: 'market', side: 'buy' },
  { type: 'market', side: 'buy', size: '600', tgtCcy: 'quote_ccy' },
  { type: 'market', trigger: stop },
  { type: 'limit', price: '56900', trigger: stop },
  { type: 'market', bracket: both },
  { type: 'limit', side: 'buy', price: '60000', exits: both },
]

/** What a request needs: who asks, when, the signature and the format. */
const KNOWN_HEADER =
  /^(accept|content-type|authorization|authent|key|sign|timestamp|cb-version)$|(api-?key|access-key|key-version|passphrase|api-sign|access-sign|signature|timestamp|nonce|window)$/

/** The codes a ccxt class has in its settings. */
function codesOf(exchange: { options?: Record<string, unknown> }) {
  const leaves = (value: unknown): Array<string> =>
    typeof value === 'string'
      ? [value]
      : value !== null && typeof value === 'object'
        ? Object.values(value).flatMap(leaves)
        : []
  return MARK_OPTIONS.flatMap((option) => leaves(exchange.options?.[option]))
}

async function venueAt(file: string): Promise<CcxtVenueConfig> {
  const module = (await import(file)) as Record<string, CcxtVenueConfig>
  const name = Object.keys(module).find((key) => key.endsWith('CcxtVenue'))
  return module[name!]
}

async function sentTo(venue: CcxtVenueConfig, futures: boolean) {
  const sent: Array<WireMessage> = []
  for (const order of ORDERS) {
    // With the terminal's own id, and without one as another caller may.
    for (const clientOrderId of [ID, undefined]) {
      const placed = await placeOnWire(
        venue,
        { mode: 'live', clientOrderId, ...order },
        { futures },
      )
      sent.push(...placed.sent)
    }
  }
  const cancelled = await cancelOnWire(venue, '123', { futures })
  return [...sent, ...cancelled.sent]
}

const VENUES = [false, true].flatMap((futures) =>
  venueFiles(futures).map((file) => ({ file, futures })),
)

describe("ccxt's broker code", () => {
  for (const { file, futures } of VENUES) {
    const name = file.split('/').pop()!.replace('.ts', '')
    it(`is on nothing that ${name} is sent`, async () => {
      const venue = await venueAt(file)
      const Raw = await venue.loadExchangeClass()
      const codes = [...codesOf(new Raw({})), 'ccxt']
      const sent = await sentTo(venue, futures)
      expect(sent.length).toBeGreaterThan(4)

      const found = sent.flatMap((message) => {
        const text = JSON.stringify(message).toLowerCase()
        return codes.filter((code) => text.includes(code.toLowerCase()))
      })
      expect(found).toEqual([])

      const headers = new Set(sent.flatMap((m) => Object.keys(m.headers)))
      expect([...headers].filter((h) => !KNOWN_HEADER.test(h))).toEqual([])
    })
  }

  it('sits in the settings of these classes, and of no other', async () => {
    const marked: Array<string> = []
    for (const { file } of VENUES) {
      const venue = await venueAt(file)
      const Raw = await venue.loadExchangeClass()
      if (codesOf(new Raw({})).length > 0) marked.push(venue.marketId)
    }
    // A new name here is a new code: see that nothing above lets it through.
    expect(marked.sort()).toEqual([
      'binance',
      'binance-futures',
      'bitget',
      'bybit',
      'bybit-futures',
      'coinbase',
      'cryptocom',
      'htx',
      'kucoin',
      'kucoin-futures',
      'mexc',
      'okx',
      'okx-futures',
    ])
  })
})

describe('an order at Coinbase', () => {
  const idOf = async (mode: 'paper' | 'live', clientOrderId?: string) => {
    const venue = await venueAt(
      VENUES.find(({ file }) => file.endsWith('/coinbase.ts'))!.file,
    )
    const { sent } = await placeOnWire(venue, {
      mode,
      type: 'limit',
      price: '60000',
      clientOrderId,
    })
    expect(sent).toHaveLength(1)
    return sent[0].body['client_order_id']
  }

  it('keeps the id it was given, so it cannot be placed twice', async () => {
    expect(await idOf('live', ID)).toBe(ID)
    expect(await idOf('live')).toMatch(/^[0-9a-f]{32}$/)
  })

  it('has none when it is only a preview', async () => {
    expect(await idOf('paper', ID)).toBeUndefined()
  })
})

describe('an order at a prediction market', () => {
  /** An address with nothing on it, whose key everybody knows. */
  const wallet = {
    privateKey: `0x${'11'.repeat(32)}`,
    walletAddress: '0x19E7E376E7C213B7E7e7e46cc70A5dD086DAff2A',
  }

  it('names no builder at Polymarket', async () => {
    const host = new PredictionExchangeHost({
      venue: polymarketPredictionVenue,
      credentials: wallet,
    })
    const { exchange } = await host.acquire()
    const polymarket = exchange as unknown as {
      outcome: () => object
      buildClobOrderBody: (...order: Array<unknown>) => {
        body: { order: { builder: string } }
      }
    }
    polymarket.outcome = () => ({
      outcomeId: '123456',
      precision: { price: 0.01 },
      negRisk: false,
    })
    const { body } = polymarket.buildClobOrderBody('X', 'limit', 'buy', 10, 0.5)
    expect(body.order.builder).toBe(`0x${'0'.repeat(64)}`)
    await host.destroy()
  })

  it('has nothing to take off at Kalshi', async () => {
    const Raw = await kalshiPredictionVenue.loadExchangeClass()
    const exchange = new Raw({}) as { options?: Record<string, unknown> }
    expect(codesOf(exchange)).toEqual([])
  })
})
