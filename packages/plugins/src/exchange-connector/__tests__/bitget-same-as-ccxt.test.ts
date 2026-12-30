// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The same order from ccxt and from us, for Bitget.
 *
 * What the app ran until this one is the answer key: same order, and what
 * leaves is compared field by field, for both kinds of account. Where the two
 * differ on purpose it says so here, with the reason.
 */
import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import {
  bitgetMarketConnectorManifest,
  createBitgetMarketConnectorPlugin,
} from '../bitget'
import { bitgetCcxtVenue } from '../../ccxt-connector/venues/bitget'
import {
  BITGET_ACCOUNT,
  BITGET_UNIFIED,
  bitgetNo,
  bitgetTook,
  fakeBitget,
} from '../../test-utils/fake-bitget'
import { cancelOnWire, placeOnWire } from '../../test-utils/order-wire'
import type { PluginInstance } from '@pairlens/plugin-system/types'
import type { OrderParams } from '@pairlens/market-engine/types'
import type { WireAccount, WireMessage } from '../../test-utils/order-wire'

const OWN_ID = 'aB3dE6gH9jK2mN5pQ8sT1vW4'
const PAIR = 'BTC-USDT'

type Mode = 'live' | 'paper'
type Said = Record<string, any>
type Net = ReturnType<typeof fakeBitget>

const TAKES = {
  '/spot/trade/place-order': bitgetTook('77'),
  '/spot/trade/place-plan-order': bitgetTook('78'),
  '/spot/trade/cancel-order': bitgetTook('77'),
  '/spot/trade/cancel-plan-order': bitgetTook('78'),
  '/trade/place-order': bitgetTook('77'),
  '/trade/place-strategy-order': bitgetTook('78'),
  '/trade/cancel-order': bitgetTook('77'),
  '/trade/cancel-strategy-order': bitgetTook('78'),
}

const NETS: Record<WireAccount, Net> = {
  classic: fakeBitget(TAKES),
  unified: fakeBitget({ ...TAKES, ...BITGET_UNIFIED }),
}
const plugins = {} as Record<WireAccount, PluginInstance>

async function start(net: Net): Promise<PluginInstance> {
  const plugin = createBitgetMarketConnectorPlugin(
    bitgetMarketConnectorManifest,
    {
      network: net.network,
      storage: { read: async () => null, write: async () => {} },
    },
  )
  for (const mode of ['live', 'paper']) {
    const account = { ...BITGET_ACCOUNT, credentialId: mode, mode }
    await plugin.initialize?.(account)
  }
  return plugin
}

beforeAll(async () => {
  plugins.classic = await start(NETS.classic)
  plugins.unified = await start(NETS.unified)
})
afterAll(async () => {
  await plugins.classic.destroy?.()
  await plugins.unified.destroy?.()
})

async function ours(
  account: WireAccount,
  mode: Mode,
  params: Said,
  [from, net] = [plugins[account], NETS[account]],
): Promise<Array<WireMessage>> {
  net.sent.length = 0
  const market = 'bitget'
  const result = await from.execute({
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

const limit = { side: 'buy', type: 'limit', size: '0.02', price: '59000' }
const market = { side: 'buy', type: 'market', size: '0.02' }
const stop = { triggerPrice: '55000', triggerType: 'sl' }
const target = { triggerPrice: '70000', triggerType: 'tp' }

const CASES: Array<[name: string, order: Said]> = [
  ['a limit', limit],
  ['a purchase in coins', market],
  ['a purchase for money', { ...market, size: '250', tgtCcy: 'quote_ccy' }],
  ['a sale in coins', { ...market, side: 'sell' }],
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
  [
    'a purchase behind a price',
    {
      ...limit,
      price: '61100',
      trigger: { triggerPrice: '61000', triggerType: 'sl' },
    },
  ],
]

/** ccxt writes some of its numbers as numbers. */
const asText = (body: Said): Said =>
  Object.fromEntries(
    Object.entries(body).map(([name, value]) => [
      name,
      typeof value === 'number' ? String(value) : value,
    ]),
  )

/** What ccxt sends, as we mean it. */
function meant(body: Said, name: string, account: WireAccount): Said {
  const order = asText(body)
  const size = account === 'classic' ? 'size' : 'qty'
  const lasts = account === 'classic' ? 'force' : 'timeInForce'
  if (order['triggerPrice']) {
    // Two fields its manual does not have for one that waits. And it goes off
    // by the last price, which is the one on the chart, and not by a mark price
    // that Bitget works out from several exchanges.
    expect(order[lasts]).toBe('GTC')
    delete order[lasts]
    delete order['price']
    return { ...order, triggerType: 'fill_price' }
  }
  if (order['tpslMode']) {
    // It is this one when nobody says it.
    return { ...order, type: 'tpsl' }
  }
  if (name === 'a purchase in coins') {
    // Bitget buys at market for money only, so ccxt sends what the coins cost
    // by the last price, and the account gets a little more or less than
    // somebody asked for. Ours asks for the coins, at any price up to 5% above
    // the market, and what is not there at once is not bought.
    expect(order[size]).toBe('1200')
    return {
      ...order,
      orderType: 'limit',
      price: '63000',
      [size]: '0.02',
      [lasts]: 'ioc',
    }
  }
  // Its manual writes it small. One at market has no use for it, and only the
  // older generation wants to be told.
  if (account === 'classic') return { ...order, force: 'gtc' }
  if (order['orderType'] === 'market') delete order[lasts]
  return order
}

describe.each(['classic', 'unified'] as const)('%s', (account) => {
  describe.each(['live', 'paper'] as const)('%s', (mode) => {
    it.each(CASES)('%s', async (name, order) => {
      const asked = {
        tgtCcy: 'base_ccy',
        clientOrderId: OWN_ID,
        mode,
        ...order,
      }
      const [sent, ...more] = await ours(account, mode, asked)
      expect(more).toEqual([])
      const { sent: theirs } = await placeOnWire(
        bitgetCcxtVenue,
        asked as Partial<OrderParams> & { mode: Mode },
        { account },
      )
      const [key, ...others] = theirs
      expect(others).toEqual([])
      expect([sent.host, sent.path]).toEqual([key.host, key.path])
      expect(sent.headers['paptrading']).toBe(key.headers['paptrading'])
      expect(sent.body as Said).toEqual(meant(key.body, name, account))
    })
  })
})

describe('a cancel', () => {
  const read = ({ host, path, body }: WireMessage) => [host, path, body]
  const host = 'api.bitget.com'

  it('of an order', async () => {
    for (const [account, path, about] of [
      ['classic', '/api/v2/spot/trade', { symbol: 'BTCUSDT' }],
      ['unified', '/api/v3/trade', { category: 'SPOT' }],
    ] as const) {
      const [sent, ...more] = await ours(account, 'live', {
        action: 'cancel',
        orderId: '77',
      })
      expect(more).toEqual([])
      const said = [host, `${path}/cancel-order`, { ...about, orderId: '77' }]
      expect(read(sent)).toEqual(said)
    }
    const { sent: key } = await cancelOnWire(bitgetCcxtVenue, '77')
    expect(key.map(({ path }) => path)).toEqual(['/api/v3/trade/cancel-order'])
    expect(key[0]?.body).toMatchObject({ orderId: '77' })
  })

  it('of one that waits, which has another address', async () => {
    const unknown = () => bitgetNo('43001', 'The order does not exist')
    const other = {
      classic: fakeBitget({ ...TAKES, '/spot/trade/cancel-order': unknown }),
      unified: fakeBitget({
        ...TAKES,
        ...BITGET_UNIFIED,
        '/trade/cancel-order': unknown,
      }),
    }
    const paths: Array<string> = []
    for (const account of ['classic', 'unified'] as const) {
      const plugin = await start(other[account])
      const sent = await ours(
        account,
        'live',
        { action: 'cancel', orderId: '78' },
        [plugin, other[account]],
      )
      await plugin.destroy?.()
      paths.push(...sent.map(({ path }) => path))
    }
    expect(paths).toEqual([
      '/api/v2/spot/trade/cancel-order',
      '/api/v2/spot/trade/cancel-plan-order',
      '/api/v3/trade/cancel-order',
      '/api/v3/trade/cancel-strategy-order',
    ])
  })
})
