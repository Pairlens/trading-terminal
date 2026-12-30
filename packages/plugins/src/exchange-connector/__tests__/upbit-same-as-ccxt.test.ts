// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The same order from ccxt and from us, for Upbit.
 *
 * What the app ran until this one is the answer key: same order, and what
 * leaves is compared field by field. Where the two differ on purpose it says so
 * here, with the reason.
 */
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import {
  createUpbitMarketConnectorPlugin,
  upbitMarketConnectorManifest,
} from '../upbit'
import { upbitCcxtVenue } from '../../ccxt-connector/venues/upbit'
import {
  UPBIT_ACCOUNT,
  fakeUpbit,
  upbitTook,
} from '../../test-utils/fake-upbit'
import { cancelOnWire, placeOnWire } from '../../test-utils/order-wire'
import type { PluginInstance } from '@pairlens/plugin-system/types'
import type { OrderParams } from '@pairlens/market-engine/types'
import type { WireMessage } from '../../test-utils/order-wire'

const OWN_ID = 'aB3dE6gH9jK2mN5pQ8sT1vW4'
const PAIR = 'BTC-USDT'
const HOST = 'api.upbit.co.id'

type Mode = 'live' | 'paper'
type Said = Record<string, any>

const net = fakeUpbit({
  '/orders': upbitTook('u-77'),
  '/orders/test': upbitTook('u-77'),
  '/order': upbitTook('u-77'),
})
let plugin: PluginInstance

beforeAll(async () => {
  plugin = createUpbitMarketConnectorPlugin(upbitMarketConnectorManifest, {
    network: net.network,
    storage: { read: async () => null, write: async () => {} },
  })
  for (const mode of ['live', 'paper']) {
    await plugin.initialize?.({ ...UPBIT_ACCOUNT, credentialId: mode, mode })
  }
})
afterAll(() => plugin.destroy?.())

async function ours(mode: Mode, params: Said): Promise<Array<WireMessage>> {
  net.sent.length = 0
  const market = 'upbit'
  const result = await plugin.execute({
    capability: 'trading:orders',
    params: {
      action: 'place',
      market,
      pair: PAIR,
      credentialId: mode,
      mode,
      ...params,
    },
    context: { pair: PAIR, market, timeframe: '1m', mode, country: 'CL' },
  })
  expect(result).toMatchObject({ success: true })
  return [...net.sent]
}

const theirs = async (order: Partial<OrderParams> & { mode: Mode }) =>
  (await placeOnWire(upbitCcxtVenue, order)).sent

const limit = { side: 'buy', type: 'limit', size: '0.02', price: '59000' }
const market = { side: 'buy', type: 'market', size: '0.02' }

const CASES: Array<[name: string, order: Said]> = [
  ['a limit', limit],
  ['a sale at a limit', { ...limit, side: 'sell', price: '61000' }],
  ['a purchase in coins', market],
  ['a purchase for money', { ...market, size: '250', tgtCcy: 'quote_ccy' }],
  ['a sale in coins', { ...market, side: 'sell' }],
]

/** What the token in the header says it is for. */
const claims = ({ headers }: WireMessage): Said => {
  const [name] = Object.keys(headers).filter(
    (each) => each.toLowerCase() === 'authorization',
  )
  const [, body] = headers[name].replace('Bearer ', '').split('.')
  return JSON.parse(Buffer.from(body, 'base64url').toString())
}

describe.each(['live', 'paper'] as const)('%s', (mode) => {
  it.each(CASES)('%s', async (name, order) => {
    const asked = { tgtCcy: 'base_ccy', clientOrderId: OWN_ID, ...order }
    const [sent, ...more] = await ours(mode, asked)
    expect(more).toEqual([])
    // The old connector had no paper there, so both are held next to a live one.
    const [key, ...others] = await theirs({
      ...asked,
      mode: 'live',
    } as Partial<OrderParams> & { mode: Mode })
    expect(others).toEqual([])
    const theirOrder: Said = { ...(key.body as Said) }
    if (name === 'a purchase in coins') {
      // Upbit has no such market order. ccxt turns the coins into money at the
      // last price, and then it buys more or fewer. Ours asks for the coins at
      // any price up to 5% above the market, and what is not there at once is
      // not bought.
      expect(theirOrder).toMatchObject({ ord_type: 'price', price: '1200' })
      Object.assign(theirOrder, {
        ord_type: 'limit',
        time_in_force: 'ioc',
        price: '63000',
        volume: '0.02',
      })
    }
    // One that is only looked over has no use for a name, and Upbit takes each
    // name once.
    if (mode === 'paper') delete theirOrder.identifier
    expect(sent.body).toEqual(theirOrder)
    expect([sent.via, sent.host, key.path]).toEqual([
      'rest',
      HOST,
      '/v1/orders',
    ])
    expect(sent.path).toBe(mode === 'live' ? '/v1/orders' : '/v1/orders/test')
    const [our, their] = [claims(sent), claims(key)]
    expect(our).toMatchObject({
      access_key: UPBIT_ACCOUNT.apiKey,
      query_hash: expect.stringMatching(/^[0-9a-f]{128}$/),
      query_hash_alg: 'SHA512',
    })
    expect(Object.keys(our).sort()).toEqual(Object.keys(their).sort())
  })
})

it('a cancel', async () => {
  const [sent, ...more] = await ours('live', {
    action: 'cancel',
    orderId: 'u-77',
  })
  expect(more).toEqual([])
  const { sent: key } = await cancelOnWire(upbitCcxtVenue, 'u-77')
  expect(key).toHaveLength(1)
  const read = (message: WireMessage) => [
    message.host,
    message.path,
    message.body,
  ]
  expect(read(sent)).toEqual(read(key[0]))
  // Here the two say the same words, so they are signed the same.
  expect(claims(sent).query_hash).toBe(claims(key[0]).query_hash)
})
