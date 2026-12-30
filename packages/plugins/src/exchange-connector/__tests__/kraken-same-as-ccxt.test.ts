// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The same order from ccxt and from us, for both of Kraken's connectors.
 *
 * What the app ran until this one is the answer key: same key, same order, and
 * what leaves is compared field by field. The two do not take the same road.
 * ccxt sends a plain order for coins over the socket and we never do. Its
 * futures use the API that only knows the keys Kraken Futures used to have, and
 * ours the connection that takes an ordinary one. So both are put into the
 * words of ours first, and everything that is not only another word is said
 * here with its reason.
 */
import { createHash, createHmac } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import {
  createKrakenFuturesMarketConnectorPlugin,
  createKrakenMarketConnectorPlugin,
  krakenFuturesMarketConnectorManifest,
  krakenMarketConnectorManifest,
} from '../kraken'
import { krakenCcxtVenue } from '../../ccxt-connector/venues/kraken'
import { krakenFuturesCcxtVenue } from '../../ccxt-futures-connector/venues/kraken-futures'
import {
  KRAKEN_ACCOUNT,
  fakeKraken,
  krakenSays,
} from '../../test-utils/fake-kraken'
import { cancelOnWire, placeOnWire } from '../../test-utils/order-wire'
import type { PluginInstance } from '@pairlens/plugin-system/types'
import type { OrderParams } from '@pairlens/market-engine/types'
import type { WireMessage } from '../../test-utils/order-wire'

const OWN_ID = 'aB3dE6gH9jK2mN5pQ8sT1vW4'
/** Kraken takes 18 letters or a UUID, so ours goes out as one. */
const AS_UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/

const CCXT = {
  kraken: krakenCcxtVenue,
  'kraken-futures': krakenFuturesCcxtVenue,
}
type Venue = keyof typeof CCXT
type Mode = 'live' | 'paper'
type Said = Record<string, unknown>

const net = fakeKraken({
  '/0/private/AddOrder': krakenSays({ txid: ['OAAAAA-BBBBB-CCCCCC'] }),
  '/0/private/CancelOrder': krakenSays({ count: 1 }),
  add_order: { success: true, result: { order_id: '77' } },
  cancel_order: { success: true, result: { order_id: '77' } },
})
const own = {
  network: net.network,
  storage: { read: async () => null, write: async () => {} },
}
let plugins: Record<string, PluginInstance> = {}

beforeAll(async () => {
  plugins = {
    kraken: createKrakenMarketConnectorPlugin(
      krakenMarketConnectorManifest,
      own,
    ),
    'kraken-futures': createKrakenFuturesMarketConnectorPlugin(
      krakenFuturesMarketConnectorManifest,
      own,
    ),
  }
  for (const plugin of Object.values(plugins)) {
    for (const mode of ['live', 'paper']) {
      await plugin.initialize?.({ ...KRAKEN_ACCOUNT, credentialId: mode, mode })
    }
  }
})
afterAll(async () => {
  for (const plugin of Object.values(plugins)) await plugin.destroy?.()
})

/** What we send: one order, and the leverage before it where one is set. */
async function ours(
  market: Venue,
  mode: Mode,
  params: Said,
): Promise<Array<WireMessage>> {
  net.sent.length = 0
  const pair = market === 'kraken' ? 'BTC-USDT' : 'BTC-USD-USD'
  const result = await plugins[market].execute({
    capability: 'trading:orders',
    params: {
      action: 'place',
      market,
      pair,
      credentialId: mode,
      mode,
      ...params,
    },
    context: { pair, market, timeframe: '1m', mode, country: 'AR' },
  })
  expect(result).toMatchObject({ success: true })
  return [...net.sent]
}

const theirs = async (
  venue: Venue,
  order: Partial<OrderParams> & { mode: Mode },
) =>
  (
    await placeOnWire(CCXT[venue], order, {
      futures: venue !== 'kraken',
      // Without a yes to the leverage it sends no order.
      answer: () => krakenSays({}),
    })
  ).sent

/** Kraken's own rule: the number and the form, hashed, behind the path. */
function isSigned({ headers, path, body }: WireMessage): boolean {
  const form = new URLSearchParams(body as Record<string, string>).toString()
  const digest = createHash('sha256')
    .update(`${String(body['nonce'])}${form}`)
    .digest()
  const right = createHmac(
    'sha512',
    Buffer.from(KRAKEN_ACCOUNT.apiSecret, 'base64'),
  )
    .update(Buffer.concat([Buffer.from(path), digest]))
    .digest('base64')
  return (
    headers['api-key'] === KRAKEN_ACCOUNT.apiKey &&
    headers['api-sign'] === right
  )
}

/** One of ours without what is new every time. */
function mine({ body }: WireMessage): Said {
  const { nonce: _nonce, ...form } = body
  const { token: _token, ...said } =
    (body['params'] as Said | undefined) ?? form
  if ('cl_ord_id' in said) {
    expect(String(said['cl_ord_id'])).toMatch(AS_UUID)
    said['cl_ord_id'] = OWN_ID
  }
  return said
}

const text = (value: unknown) => (value === undefined ? {} : String(value))

/** An order for coins as ccxt sends it, over either road, in the words of REST. */
function coins({ body }: WireMessage): Said {
  const { nonce: _nonce, ...form } = body
  const over = body['params'] as Said | undefined
  const said: Said = over
    ? {
        ordertype: over['order_type'],
        type: over['side'],
        volume: text(over['order_qty']),
        cl_ord_id: over['cl_ord_id'],
        ...('limit_price' in over
          ? { price: String(over['limit_price']) }
          : {}),
      }
    : form
  // Which price sets it off. Not said, it is this.
  if (
    'price' in said &&
    !['limit', 'market'].includes(String(said['ordertype']))
  )
    said['trigger'] = 'last'
  // Kraken knows a pair by either name.
  return { ...said, pair: 'BTC/USDT' }
}

const TYPES: Record<string, [plain: string, atLimit?: string]> = {
  mkt: ['market'],
  lmt: ['limit', 'limit'],
  stp: ['stop-loss', 'stop-loss-limit'],
  take_profit: ['take-profit', 'take-profit-limit'],
}

/** An order for futures as ccxt sends it, in the words of the new connection. */
function contracts({ path, body }: WireMessage): Said {
  const { symbol } = body
  if (path.endsWith('/leveragepreferences')) {
    const max_leverage = Number(body['maxLeverage'])
    return {
      asset_class: 'derivatives',
      leverage_mode: { symbol, max_leverage },
    }
  }
  const { limitPrice, stopPrice } = body
  const [plain, atLimit] = TYPES[String(body['orderType'])]
  return {
    asset_class: 'derivatives',
    symbol,
    side: body['side'],
    order_type: limitPrice ? atLimit : plain,
    order_qty: Number(body['size']),
    cl_ord_id: body['cliOrdId'],
    // Said on every order of ours, as what it is when nobody says it.
    reduce_only: body['reduceOnly'] === 'true',
    ...(limitPrice
      ? { limit_price: Number(limitPrice), time_in_force: 'gtc' }
      : {}),
    ...(stopPrice
      ? {
          triggers: {
            reference: body['triggerSignal'],
            price: Number(stopPrice),
            price_type: 'static',
          },
        }
      : {}),
  }
}

type Case = [name: string, order: Said]
const limit = { side: 'buy', type: 'limit', size: '3', price: '59000' }
const market = { side: 'buy', type: 'market', size: '3' }
const stop = { triggerPrice: '55000', triggerType: 'sl' }
const target = { triggerPrice: '70000', triggerType: 'tp' }

const SPOT: Array<Case> = [
  ['a limit', limit],
  ['a purchase in coins', market],
  ['a purchase for money', { ...market, size: '250', tgtCcy: 'quote_ccy' }],
  ['a sale in coins', { ...market, side: 'sell' }],
  ['a stop', { ...market, side: 'sell', trigger: stop }],
  [
    'a target at a limit',
    { ...limit, side: 'sell', price: '69000', trigger: target },
  ],
]
const closing = { side: 'sell', reduceOnly: true }
const FUTURES: Array<Case> = [
  ['a limit', limit],
  ['a market order', market],
  ['one that closes', { ...market, ...closing }],
  ['one with leverage', { ...limit, leverage: 7 }],
  ['a stop', { ...market, ...closing, trigger: stop }],
  [
    'a target at a limit',
    { ...limit, ...closing, price: '69000', trigger: target },
  ],
]

describe.each(['live', 'paper'] as const)('%s', (mode) => {
  describe('kraken', () => {
    it.each(SPOT)('%s', async (_, order) => {
      const asked = {
        tgtCcy: 'base_ccy',
        clientOrderId: OWN_ID,
        mode,
        ...order,
      }
      const sent = await ours('kraken', mode, asked)
      const key = await theirs(
        'kraken',
        asked as Partial<OrderParams> & { mode: Mode },
      )
      expect(sent.map(mine)).toEqual(key.map(coins))
      for (const message of sent) {
        expect(message).toMatchObject({
          host: 'api.kraken.com',
          path: '/0/private/AddOrder',
          via: 'rest',
        })
        expect(isSigned(message)).toBe(true)
        expect(message.body['validate']).toBe(
          mode === 'paper' ? 'true' : undefined,
        )
      }
    })
  })

  describe('kraken-futures', () => {
    it.each(FUTURES)('%s', async (_, order) => {
      const asked = {
        tgtCcy: 'contracts',
        clientOrderId: OWN_ID,
        mode,
        ...order,
      }
      const sent = await ours('kraken-futures', mode, asked)
      const key = await theirs(
        'kraken-futures',
        asked as Partial<OrderParams> & { mode: Mode },
      )
      expect(sent.map(mine)).toEqual(
        mode === 'live'
          ? key.map(contracts)
          : // The practice site ccxt sends these to closed in July 2026. Ours go
            // to the real one to be looked over, and leave its leverage alone.
            key
              .map(contracts)
              .filter((each) => 'order_type' in each)
              .map((each) => ({ ...each, validate: true })),
      )
      for (const { host, path, body } of sent) {
        expect([host, path]).toEqual(['uws.kraken.com', '/v2/private'])
        expect((body['params'] as Said)['token']).toBe('door')
      }
    })
  })
})

describe('a cancel', () => {
  const cancel = { action: 'cancel', orderId: '77' }

  it('of an order for coins', async () => {
    const [sent, ...more] = await ours('kraken', 'live', cancel)
    expect(more).toEqual([])
    const { sent: key } = await cancelOnWire(krakenCcxtVenue, '77')
    expect(key).toHaveLength(1)
    const read = ({ host, path, body: { txid } }: WireMessage) => [
      host,
      path,
      txid,
    ]
    expect(read(sent)).toEqual(read(key[0]))
  })

  it('of an order for futures', async () => {
    const sent = await ours('kraken-futures', 'live', cancel)
    expect(sent.map(({ body }) => body)).toMatchObject([
      { method: 'cancel_order', params: { order_id: ['77'] } },
    ])
  })
})
