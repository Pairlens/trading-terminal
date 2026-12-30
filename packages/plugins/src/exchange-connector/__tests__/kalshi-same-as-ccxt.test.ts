// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The same order from ccxt and from us, for Kalshi.
 *
 * What the app ran until this one is the answer key: same order, and what
 * leaves is compared field by field. Where the two differ on purpose it says so
 * here, with the reason.
 */
import { constants, verify } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import {
  createKalshiMarketConnectorPlugin,
  kalshiMarketConnectorManifest,
} from '../kalshi'
import { kalshiPredictionVenue } from '../../prediction-connector/venues/kalshi'
import {
  HOLD,
  KALSHI_ACCOUNT,
  KALSHI_KEYS,
  KALSHI_KEY_ID,
  fakeKalshi,
  kalshiQuestion,
} from '../../test-utils/fake-kalshi'
import type { PluginInstance } from '@pairlens/plugin-system/types'
import type { WireMessage } from '../../test-utils/order-wire'

const OWN_ID = '0123456789abcdef0123456789abcdef'
const market = 'kalshi'

type Said = Record<string, any>

const TOOK = {
  order_id: 'o-1',
  client_order_id: OWN_ID,
  fill_count: '0.00',
  remaining_count: '10.00',
  ts_ms: 1798618560000,
}
const net = fakeKalshi({
  '/portfolio/events/orders': TOOK,
  '/portfolio/events/orders/o-1': { order_id: 'o-1', reduced_by: '10.00' },
})
let plugin: PluginInstance

beforeAll(async () => {
  plugin = createKalshiMarketConnectorPlugin(kalshiMarketConnectorManifest, {
    network: net.network,
  })
  for (const mode of ['live', 'paper']) {
    await plugin.initialize?.({
      ...KALSHI_ACCOUNT,
      credentialId: mode,
      mode,
      country: 'US',
    })
  }
})
afterAll(() => plugin.destroy?.())

async function ours(
  params: Said,
  mode: 'live' | 'paper' = 'live',
): Promise<WireMessage> {
  net.sent.length = 0
  const { pair = HOLD } = params
  const result = await plugin.execute({
    capability: 'trading:orders',
    params: {
      action: 'place',
      market,
      pair,
      credentialId: mode,
      mode,
      tgtCcy: 'contracts',
      ...params,
    },
    context: { pair, market, timeframe: '1m', mode, country: 'US' },
  })
  expect(result).toMatchObject({ success: true })
  expect(net.sent).toHaveLength(1)
  return net.sent[0]
}

/** ccxt's own class, with its own builder, stopped before the network. */
async function theirs(run: (exchange: any) => Promise<unknown>, paper = false) {
  const Kalshi = await kalshiPredictionVenue.loadExchangeClass()
  const exchange = new Kalshi({
    apiKey: KALSHI_KEY_ID,
    privateKey: KALSHI_ACCOUNT.apiSecret,
    enableRateLimit: false,
  }) as any
  if (paper) exchange.setSandboxMode(true)
  let sent: WireMessage | null = null
  exchange.fetch = (url: string, method: string, headers: Said, body: any) => {
    const { host, pathname, searchParams } = new URL(url)
    if (method === 'GET') {
      return { market: kalshiQuestion(HOLD), markets: [kalshiQuestion(HOLD)] }
    }
    sent = {
      via: 'rest',
      host,
      path: pathname,
      headers,
      body: body ? JSON.parse(body) : Object.fromEntries(searchParams),
    }
    return TOOK
  }
  await run(exchange).catch((error: unknown) => {
    if (!sent) throw error
  })
  return sent!
}

const CASES: Array<[name: string, order: Said]> = [
  ['buys a Yes', { side: 'buy' }],
  ['sells a Yes', { side: 'sell' }],
  ['buys a No', { side: 'buy', pair: `${HOLD}-NO` }],
  ['sells a No', { side: 'sell', pair: `${HOLD}-NO` }],
]

describe('an order that', () => {
  it.each(CASES)('%s', async (_name, more) => {
    const order = { type: 'limit', size: '10', price: '0.4', ...more } as Said
    const sent = await ours({ ...order, clientOrderId: OWN_ID })
    const key = await theirs((exchange) =>
      exchange.createOrder(
        order['pair'] ?? HOLD,
        'limit',
        order['side'],
        Number(order['size']),
        Number(order['price']),
        { clientOrderId: OWN_ID },
      ),
    )
    expect([sent.host, sent.path]).toEqual([key.host, key.path])
    const { client_order_id: id, ...rest } = sent.body
    // ccxt has no name for it that Kalshi reads, so an order whose answer got
    // lost could be placed twice.
    const { clientOrderId, ...theirRest } = key.body
    expect(clientOrderId).toBe(OWN_ID)
    expect(rest).toEqual(theirRest)
    // Kalshi does not say later whether it was about the Yes or the No.
    expect(id).toBe(`${OWN_ID}:${order['pair'] ? 'no' : 'yes'}`)
  })

  it('is on paper goes to the practice site', async () => {
    const order = { side: 'buy', type: 'limit', size: '10', price: '0.4' }
    const sent = await ours(order, 'paper')
    const key = await theirs(
      (exchange) => exchange.createOrder(HOLD, 'limit', 'buy', 10, 0.4),
      true,
    )
    expect(sent.host).toBe('external-api.demo.kalshi.co')
    expect(key.host).toBe(sent.host)
  })
})

describe('a cancel', () => {
  it('says which question it is about, which ccxt does not', async () => {
    const sent = await ours({ action: 'cancel', orderId: 'o-1' })
    const key = await theirs((exchange) => exchange.cancelOrder('o-1', HOLD))
    expect([sent.host, sent.path]).toEqual([key.host, key.path])
    // Without it Kalshi looks on the first of its machines only, and does not
    // find an order about bitcoin or tennis.
    expect(key.body).toEqual({})
    expect(sent.body).toEqual({ market_ticker: HOLD })
  })
})

describe('a signature', () => {
  it('is one that Kalshi can check, and is over the same as ccxt’s', async () => {
    const order = { side: 'buy', type: 'limit', size: '10', price: '0.4' }
    const said = await ours(order)
    const key = await theirs((exchange) =>
      exchange.createOrder(HOLD, 'limit', 'buy', 10, 0.4),
    )
    for (const { headers, path } of [said, key]) {
      const of = (name: string) => {
        const found = Object.entries(headers).find(
          ([each]) => each.toLowerCase() === `kalshi-access-${name}`,
        )
        return found?.[1] ?? ''
      }
      expect(of('key')).toBe(KALSHI_KEY_ID)
      expect(
        verify(
          'sha256',
          Buffer.from(`${of('timestamp')}POST${path}`),
          {
            key: KALSHI_KEYS.rsa.publicKey,
            padding: constants.RSA_PKCS1_PSS_PADDING,
            saltLength: 32,
          },
          Buffer.from(of('signature'), 'base64'),
        ),
      ).toBe(true)
    }
  })
})
