// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The same order from ccxt and from us, for both of OKX's connectors.
 *
 * What the app ran until this one is the answer key: same key, same country,
 * same order, and what leaves is compared field by field. Where the two differ
 * it is said here and why.
 */
import { createHmac } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import {
  createOkxFuturesMarketConnectorPlugin,
  createOkxMarketConnectorPlugin,
  okxFuturesMarketConnectorManifest,
  okxMarketConnectorManifest,
} from '../okx'
import { okxCcxtVenue } from '../../ccxt-connector/venues/okx'
import { okxFuturesCcxtVenue } from '../../ccxt-futures-connector/venues/okx-futures'
import { OKX_ACCOUNT, fakeOkx, okxDone, okxNo } from '../../test-utils/fake-okx'
import { cancelOnWire, placeOnWire } from '../../test-utils/order-wire'
import type { PluginInstance } from '@pairlens/plugin-system/types'
import type { OrderParams } from '@pairlens/market-engine/types'
import type { WireMessage } from '../../test-utils/order-wire'

const OWN_ID = 'aB3dE6gH9jK2mN5pQ8sT1vW4'

const CCXT = { okx: okxCcxtVenue, 'okx-futures': okxFuturesCcxtVenue }
const ID = { okx: 'BTC-USDT', 'okx-futures': 'BTC-USDT-SWAP' }
type Venue = keyof typeof ID

const cancelled = okxDone({ sCode: '0', sMsg: '', ordId: '77' })
const net = fakeOkx({
  '/trade/order': okxDone({ sCode: '0', sMsg: '', ordId: '77' }),
  '/trade/order-algo': okxDone({ sCode: '0', sMsg: '', algoId: '88' }),
  '/trade/cancel-order': cancelled,
  '/trade/cancel-algos': okxDone({ sCode: '0', sMsg: '', algoId: '88' }),
})
const own = {
  network: net.network,
  storage: { read: async () => null, write: async () => {} },
}
let plugins: Record<string, PluginInstance> = {}

beforeAll(async () => {
  plugins = {
    okx: createOkxMarketConnectorPlugin(okxMarketConnectorManifest, own),
    'okx-futures': createOkxFuturesMarketConnectorPlugin(
      okxFuturesMarketConnectorManifest,
      own,
    ),
  }
  for (const plugin of Object.values(plugins)) {
    for (const mode of ['live', 'paper']) {
      await plugin.initialize?.({
        ...OKX_ACCOUNT,
        credentialId: mode,
        mode,
        country: 'ES',
      })
    }
  }
})
afterAll(async () => {
  for (const plugin of Object.values(plugins)) await plugin.destroy?.()
})

type Mode = 'live' | 'paper'

/** What we send: one order, and the leverage before it where one is set. */
async function ours(
  market: string,
  mode: Mode,
  params: Record<string, unknown>,
): Promise<Array<WireMessage>> {
  net.sent.length = 0
  const pair = market === 'okx' ? 'BTC-USDT' : 'BTC-USDT-USDT'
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
    context: { pair, market, timeframe: '1m', mode, country: 'ES' },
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
      futures: venue !== 'okx',
      answer: () => ({ code: '0', data: [{}] }),
    })
  ).sent

/** OKX's own rule for a signature. */
function isSigned({ headers, path, body }: WireMessage): boolean {
  const said = `${headers['ok-access-timestamp']}POST${path}${JSON.stringify(body)}`
  const right = createHmac('sha256', OKX_ACCOUNT.apiSecret).update(said)
  return (
    headers['ok-access-key'] === OKX_ACCOUNT.apiKey &&
    headers['ok-access-passphrase'] === OKX_ACCOUNT.passphrase &&
    headers['ok-access-sign'] === right.digest('base64')
  )
}

/** What the exchange reads of it, without the moment it was sent. */
const read = ({ host, path, headers, body }: WireMessage) => ({
  host,
  path,
  paper: headers['x-simulated-trading'],
  body,
})

/** What ccxt says besides, or in another place. None of it changes an order. */
function withoutHabits(message: WireMessage): WireMessage {
  const {
    // An option of its own that got out.
    createMarketBuyOrderRequiresPrice: _,
    ...body
  } = message.body as Record<string, any>
  const path = message.path.replace('/batch-orders', '/order')
  // What it is without a word about it.
  for (const part of [body, ...(body['attachAlgoOrds'] ?? [])]) {
    for (const name of ['slTriggerPxType', 'tpTriggerPxType']) {
      if (part[name] === 'last') delete part[name]
    }
  }
  // Read on a market order only.
  if (body['ordType'] === 'limit') delete body['tgtCcy']
  // OKX has a name of its own for the id of an order that waits, and does not
  // look at this one. So until now such an order had no id of ours.
  if (path.endsWith('/order-algo')) {
    body['algoClOrdId'] = body['clOrdId']
    delete body['clOrdId']
  }
  if (body['lever']) body['lever'] = String(body['lever'])
  return { ...message, path, body }
}

type Case = [name: string, order: Record<string, unknown>]
const limit = { side: 'buy', type: 'limit', size: '3', price: '59000' }
const market = { side: 'buy', type: 'market', size: '3' }
const stop = { triggerPrice: '55000', triggerType: 'sl' }
const target = { triggerPrice: '70000', triggerType: 'tp' }

const SPOT: Array<Case> = [
  ['a limit', limit],
  ['a purchase in coins', market],
  ['a purchase for money', { ...market, size: '250', tgtCcy: 'quote_ccy' }],
  ['a sale in coins', { ...market, side: 'sell' }],
  ['a sale for money', { ...market, side: 'sell', tgtCcy: 'quote_ccy' }],
  ['a stop', { ...market, side: 'sell', trigger: stop }],
  [
    'a target at a limit',
    { ...limit, side: 'sell', price: '69000', trigger: target },
  ],
  [
    'both exits',
    { ...limit, exits: { stopPrice: '55000', targetPrice: '70000' } },
  ],
  ['a stop loss alone', { ...limit, exits: { stopPrice: '55000' } }],
]
const FUTURES: Array<Case> = [
  ['a limit', limit],
  ['a market order', market],
  ['one that closes', { ...market, side: 'sell', reduceOnly: true }],
  ['one with leverage', { ...limit, leverage: 7 }],
  ['a stop', { ...market, side: 'sell', reduceOnly: true, trigger: stop }],
  [
    'a target at a limit',
    {
      ...limit,
      side: 'sell',
      price: '69000',
      reduceOnly: true,
      trigger: target,
    },
  ],
  [
    'both exits',
    { ...market, exits: { stopPrice: '55000', targetPrice: '70000' } },
  ],
]

describe.each(['live', 'paper'] as const)('%s', (mode) => {
  for (const [venue, cases, tgtCcy] of [
    ['okx', SPOT, 'base_ccy'],
    ['okx-futures', FUTURES, 'contracts'],
  ] as const) {
    const futures = venue !== 'okx'
    describe(venue, () => {
      it.each(cases)('%s', async (_, order) => {
        const asked = { tgtCcy, clientOrderId: OWN_ID, mode, ...order }
        const mine = await ours(venue, mode, asked)
        const key = await theirs(venue, asked)
        expect(mine.map(read)).toEqual(key.map(withoutHabits).map(read))
        for (const message of mine) expect(isSigned(message)).toBe(true)
      })

      it('a cancel', async () => {
        const mine = await ours(venue, mode, {
          action: 'cancel',
          orderId: '77',
        })
        expect(mine.map(({ path, body }) => [path, body])).toEqual([
          ['/api/v5/trade/cancel-order', { instId: ID[venue], ordId: '77' }],
        ])
        if (mode === 'paper') return
        const { sent } = await cancelOnWire(CCXT[venue], '77', { futures })
        expect(mine.map(read)).toEqual(sent.map(read))
      })

      it('a cancel of one that waits, which is on another list', async () => {
        net.answers['/trade/cancel-order'] = okxNo('51400', 'does not exist')
        const mine = await ours(venue, mode, {
          action: 'cancel',
          orderId: '88',
        })
        net.answers['/trade/cancel-order'] = cancelled
        expect(mine).toHaveLength(2)
        if (mode === 'paper') return
        const { sent } = await cancelOnWire(CCXT[venue], '88', {
          futures,
          trigger: true,
        })
        // A list of one from both, which the reader of ccxt's has opened.
        const [, { body, ...rest }] = mine
        const [only] = body as unknown as Array<WireMessage['body']>
        expect(read({ ...rest, body: only })).toEqual(sent.map(read)[0])
      })
    })
  }
})
