// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * HTX through its connector. What an order looks like is in
 * `htx-same-as-ccxt.test.ts`; here is everything around it.
 */
import { afterEach, describe, expect, it } from 'bun:test'
import { isPlatformRestrictedError } from '@pairlens/market-engine/errors'
import {
  HTX_ADAPTER_INFO,
  createHtxMarketConnectorPlugin,
  htxMarketConnectorManifest,
} from '../htx'
import {
  HTX_ADAPTER_INFO as infoBefore,
  htxMarketConnectorManifest as manifestBefore,
} from '../../ccxt-connector/venues/htx'
import {
  HTX_ACCOUNT,
  fakeHtx,
  htxNo,
  htxNo6,
  htxSays,
  htxSays2,
  htxSays6,
} from '../../test-utils/fake-htx'
import type { ExchangeAnswer } from '../../test-utils/fake-exchange'
import type { CapabilityId } from '@pairlens/plugin-system/types'

let over: Array<() => unknown> = []
afterEach(async () => {
  for (const end of over) await end()
  over = []
})

const pair = 'BTC-USDT'
const market = 'htx'

async function start(
  answers: Record<string, ExchangeAnswer> = {},
  isWebPage = false,
) {
  const net = fakeHtx(answers)
  const plugin = createHtxMarketConnectorPlugin(htxMarketConnectorManifest, {
    network: { ...net.network, isWebPage },
    storage: { read: async () => null, write: async () => {} },
  })
  over.push(() => plugin.destroy?.())
  for (const mode of ['live', 'paper'] as const) {
    await plugin.initialize?.({ ...HTX_ACCOUNT, credentialId: mode, mode })
  }
  const ask = (capability: CapabilityId, params: object = {}) =>
    plugin.execute({
      capability,
      params: { credentialId: 'live', ...params },
      context: { pair, market, timeframe: '1m', mode: 'live', country: 'CL' },
    }) as Promise<any>
  return {
    ...net,
    ask,
    order: (order: object = {}) =>
      ask('trading:orders', {
        action: 'place',
        market,
        pair,
        mode: 'live',
        side: 'buy',
        type: 'limit',
        size: '0.02',
        price: '59000',
        tgtCcy: 'base_ccy',
        ...order,
      }),
  }
}

const PRACTICE = 'testnet-api.htx.com'
const paper = { mode: 'paper', credentialId: 'paper' }
const stop = {
  side: 'sell',
  type: 'market',
  price: undefined,
  trigger: { triggerPrice: '55000', triggerType: 'sl' },
}
const refusal = (promise: Promise<unknown>): Promise<Error> =>
  promise.then(
    () => {
      throw new Error('it was not refused')
    },
    (error: Error) => error,
  )

describe('its manifest', () => {
  it('is the one people have, and says where a stop is taken', () => {
    expect(htxMarketConnectorManifest).toEqual({
      ...manifestBefore,
      metadata: { ...manifestBefore.metadata, triggerOrders: 'desktop' },
    })
    const { supportedTimeframes, ...info } = HTX_ADAPTER_INFO
    expect(infoBefore).toMatchObject(info)
    // Its own candles of three days, which were made of others before.
    expect(supportedTimeframes.filter((each) => each !== '3d')).toEqual(
      infoBefore.supportedTimeframes,
    )
  })
})

describe('in a web page', () => {
  it('has prices, the money and orders', async () => {
    const { ask, order, asked } = await start(
      { '/v1/order/orders/place': htxSays('5') },
      true,
    )
    expect(await ask('market-data:history', { timeframe: '1h' })).toHaveLength(
      1,
    )
    expect(await ask('trading:balances')).toEqual([
      expect.objectContaining({
        currency: 'USDT',
        available: '900',
        total: '1000',
      }),
    ])
    expect(await order()).toMatchObject({ success: true, orderId: '5' })
    // No page may read an answer from these.
    const closed = /^\/v2\/algo-orders|^\/api\/v6/
    expect(asked.filter(({ path }) => closed.test(path))).toEqual([])
  })

  it('has no stop, and says where there is one', async () => {
    const { order, sent } = await start({}, true)
    const answer = await order(stop).catch((error: Error) => ({
      success: false,
      error: error.message,
    }))
    expect(answer.success).toBe(false)
    expect(answer.error).toContain('desktop app')
    expect(sent).toEqual([])
  })

  it('has no practice accounts', async () => {
    const { ask, asked } = await start({}, true)
    const no = await refusal(ask('trading:balances', paper))
    expect(isPlatformRestrictedError(no)).toBe(true)
    expect(no.message).toStartWith(
      'HTX lets no web page into its practice accounts.',
    )
    expect(asked.filter(({ host }) => host === PRACTICE)).toEqual([])
  })
})

describe('a key', () => {
  it('that HTX does not know says where a live one comes from', async () => {
    const strange = htxNo('api-signature-not-valid', 'Incorrect Access key')
    const { ask } = await start({
      '/v1/account/accounts': strange,
      '/v2/user/uid': strange,
    })
    const { message } = await refusal(ask('trading:balances'))
    expect(message).toContain('Incorrect Access key')
    expect(message).toContain('made at htx.com outside Demo Trading')
    expect(message).not.toContain(HTX_ACCOUNT.apiSecret)
  })

  it('that its practice site does not know says where to make one', async () => {
    const { ask } = await start({
      '/api/v6/account/config': htxNo6('111802', 'Invalid API-KEY'),
    })
    const { message } = await refusal(ask('trading:balances', paper))
    expect(message).toContain('Invalid API-KEY')
    expect(message).toContain('switch to Demo Trading at HTX')
  })
})

describe('on paper', () => {
  it('is its Demo Trading, with money of its own', async () => {
    const { ask, sent, order } = await start({
      '/api/v6/trade/order': htxSays6({ ordId: '6', sCode: '0', sMsg: '' }),
    })
    expect(await ask('trading:balances', paper)).toEqual([
      expect.objectContaining({
        currency: 'USDT',
        available: '700',
        total: '750',
      }),
    ])
    expect(await order(paper)).toMatchObject({ success: true, orderId: '6' })
    expect(sent.map(({ host }) => host)).toEqual([PRACTICE])
  })

  it('and a real order never goes there', async () => {
    const { sent, order } = await start({
      '/v1/order/orders/place': htxSays('5'),
    })
    expect(await order()).toMatchObject({ success: true, orderId: '5' })
    expect(sent.map(({ host }) => host)).toEqual(['api.htx.com'])
  })
})

describe('an order', () => {
  it('that is refused says why in words', async () => {
    const { order } = await start({
      '/v1/order/orders/place': htxNo(
        'order-accountbalance-error',
        'account balance is insufficient',
      ),
    })
    const { success, error } = await order()
    expect(success).toBe(false)
    expect(error).toContain('not enough in the spot account')
  })

  it('that waits for a price already behind the market stays here', async () => {
    const { order, sent } = await start({
      '/v2/algo-orders': htxSays2({ clientOrderId: 'ours' }),
    })
    // HTX is told a price and no more, so a stop above the market would be
    // taken for a target, and wait for a rise.
    const { success, error } = await order({
      ...stop,
      trigger: { triggerPrice: '61000', triggerType: 'sl' },
    })
    expect(success).toBe(false)
    expect(error).toContain('61000')
    expect(sent).toEqual([])
  })

  it('whose answer is lost is looked up before anybody says anything', async () => {
    const { order, sent } = await start({
      '/v1/order/orders/place': () => {
        throw new Error('the line went dead')
      },
      '/v1/order/orders/getClientOrder': ({ query }) =>
        htxSays({
          id: 9,
          symbol: 'btcusdt',
          'client-order-id': query['clientOrderId'],
          'account-id': 7,
          source: 'spot-api',
          type: 'buy-limit',
          amount: '0.02',
          price: '59000',
          state: 'submitted',
          'created-at': Date.now(),
          'field-amount': '0',
          'field-cash-amount': '0',
        }),
    })
    expect(await order()).toMatchObject({ success: true, orderId: '9' })
    expect(sent).toHaveLength(1)
  })
})
