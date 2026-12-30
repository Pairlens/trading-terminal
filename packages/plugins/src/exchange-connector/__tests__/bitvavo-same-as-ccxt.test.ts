// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The same order from ccxt and from us, for Bitvavo.
 *
 * What the app ran until this one is the answer key: same order, and what
 * leaves is compared field by field. Where the two differ on purpose it says so
 * here, with the reason.
 */
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import {
  bitvavoMarketConnectorManifest,
  createBitvavoMarketConnectorPlugin,
} from '../bitvavo'
import { bitvavoCcxtVenue } from '../../ccxt-connector/venues/bitvavo'
import {
  BITVAVO_ACCOUNT,
  bitvavoTook,
  fakeBitvavo,
} from '../../test-utils/fake-bitvavo'
import { cancelOnWire, placeOnWire } from '../../test-utils/order-wire'
import type { PluginInstance } from '@pairlens/plugin-system/types'
import type { WireMessage } from '../../test-utils/order-wire'

// The terminal's ids are 32 hexadecimal digits, and Bitvavo wants dashes in it.
const OWN_ID = '0123456789abcdef0123456789abcdef'
const PAIR = 'BTC-EUR'

type Said = Record<string, any>

const net = fakeBitvavo({
  privateCreateOrder: bitvavoTook('77'),
  privateCancelOrder: { orderId: '77' },
})
let plugin: PluginInstance

beforeAll(async () => {
  plugin = createBitvavoMarketConnectorPlugin(bitvavoMarketConnectorManifest, {
    network: net.network,
    storage: { read: async () => null, write: async () => {} },
  })
  const account = { ...BITVAVO_ACCOUNT, credentialId: 'live', mode: 'live' }
  await plugin.initialize?.({ ...account, country: 'ES' })
})
afterAll(() => plugin.destroy?.())

async function ours(params: Said): Promise<Array<WireMessage>> {
  net.sent.length = 0
  const market = 'bitvavo'
  const result = await plugin.execute({
    capability: 'trading:orders',
    params: {
      action: 'place',
      market,
      pair: PAIR,
      credentialId: 'live',
      mode: 'live',
      ...params,
    },
    context: {
      pair: PAIR,
      market,
      timeframe: '1m',
      mode: 'live',
      country: 'ES',
    },
  })
  expect(result).toMatchObject({ success: true })
  return [...net.sent]
}

const limit = { side: 'buy', type: 'limit', size: '0.02', price: '59000' }
const market = { side: 'buy', type: 'market', size: '0.02' }
const stop = { triggerPrice: '55000', triggerType: 'sl' }
const target = { triggerPrice: '70000', triggerType: 'tp' }
const rise = { triggerPrice: '61000', triggerType: 'sl' }
const money = { size: '250', tgtCcy: 'quote_ccy' }

const CASES: Array<[name: string, order: Said]> = [
  ['a limit', limit],
  ['a purchase in coins', market],
  ['a purchase for so much money', { ...market, ...money }],
  ['a sale in coins', { ...market, side: 'sell' }],
  ['a sale for so much money', { ...market, side: 'sell', ...money }],
  ['a stop at market', { ...market, side: 'sell', trigger: stop }],
  [
    'a stop at a limit',
    { ...limit, side: 'sell', price: '54900', trigger: stop },
  ],
  ['a target at market', { ...market, side: 'sell', trigger: target }],
  [
    'a target at a limit',
    { ...limit, side: 'sell', price: '69000', trigger: target },
  ],
  ['a purchase behind a price', { ...limit, price: '61100', trigger: rise }],
]

/**
 * Without the number that only tells which answer belongs to it, and the name of
 * the question. ccxt sends one with a trigger by REST, which has neither. A web
 * page cannot, so all of ours go over the connection.
 */
const plain = ({ requestId: _, action: __, ...body }: Said): Said => body

describe('an order', () => {
  it.each(CASES)('%s', async (_name, order) => {
    const asked = { tgtCcy: 'base_ccy', clientOrderId: OWN_ID, ...order }
    const [sent, ...more] = await ours(asked)
    expect(more).toEqual([])
    const { sent: theirs } = await placeOnWire(bitvavoCcxtVenue, {
      ...(asked as object),
      mode: 'live',
    })
    const [key, ...others] = theirs
    expect(others).toEqual([])
    expect(sent).toMatchObject({ via: 'socket', host: 'ws.bitvavo.com' })
    expect(sent.body['action']).toBe('privateCreateOrder')
    // We say how long it is good for, which Bitvavo would take for granted.
    const isLimit = order['type'] === 'limit'
    expect(plain(sent.body)).toEqual({
      ...plain(key.body),
      ...(isLimit ? { timeInForce: 'GTC' } : {}),
    })
  })
})

describe('a cancel', () => {
  it('of an order', async () => {
    const [sent, ...more] = await ours({ action: 'cancel', orderId: '77' })
    expect(more).toEqual([])
    const { sent: key } = await cancelOnWire(bitvavoCcxtVenue, '77')
    expect(sent.body['action']).toBe('privateCancelOrder')
    expect(plain(sent.body)).toEqual(plain(key[0].body))
  })
})
