// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Bitget through its connector. What an order looks like is in
 * `bitget-same-as-ccxt.test.ts`; here is everything around it.
 */
import { afterEach, describe, expect, it } from 'bun:test'
import { isPlatformRestrictedError } from '@pairlens/market-engine/errors'
import {
  BITGET_ADAPTER_INFO,
  bitgetMarketConnectorManifest,
  createBitgetMarketConnectorPlugin,
} from '../bitget'
import {
  BITGET_ADAPTER_INFO as infoBefore,
  bitgetMarketConnectorManifest as manifestBefore,
} from '../../ccxt-connector/venues/bitget'
import {
  BITGET_ACCOUNT,
  BITGET_UNIFIED,
  bitgetNo,
  bitgetSays,
  bitgetTook,
  fakeBitget,
} from '../../test-utils/fake-bitget'
import type { ExchangeAnswer } from '../../test-utils/fake-exchange'
import type { CapabilityId } from '@pairlens/plugin-system/types'

let over: Array<() => unknown> = []
afterEach(async () => {
  for (const end of over) await end()
  over = []
})

const pair = 'BTC-USDT'
const market = 'bitget'

async function start(
  answers: Record<string, ExchangeAnswer> = {},
  isWebPage = false,
) {
  const net = fakeBitget(answers)
  const plugin = createBitgetMarketConnectorPlugin(
    bitgetMarketConnectorManifest,
    {
      network: { ...net.network, isWebPage },
      storage: { read: async () => null, write: async () => {} },
    },
  )
  over.push(() => plugin.destroy?.())
  for (const mode of ['live', 'paper'] as const) {
    await plugin.initialize?.({ ...BITGET_ACCOUNT, credentialId: mode, mode })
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

const paper = { mode: 'paper', credentialId: 'paper' }
const refusal = (promise: Promise<unknown>): Promise<Error> =>
  promise.then(
    () => {
      throw new Error('it was not refused')
    },
    (error: Error) => error,
  )

describe('its manifest', () => {
  it('is the one people have', () => {
    expect(bitgetMarketConnectorManifest).toEqual(manifestBefore)
    expect(BITGET_ADAPTER_INFO).toEqual(infoBefore)
  })
})

describe('in a web page', () => {
  it('has prices, and no accounts', async () => {
    const { ask, asked } = await start({}, true)
    const bars = await ask('market-data:history', { timeframe: '1h' })
    expect(bars).toHaveLength(1)
    const lists = asked.length
    const no = await refusal(ask('trading:balances'))
    expect(isPlatformRestrictedError(no)).toBe(true)
    expect(no.message).toStartWith('Bitget lets no web page into its accounts.')
    expect(asked).toHaveLength(lists)
  })
})

describe('a key', () => {
  const says = (code: string, msg: string) => {
    const no = () => bitgetNo(code, msg)
    return {
      '/account/settings': no,
      '/account/info': no,
      '/spot/account/info': no,
      '/spot/account/assets': no,
    }
  }
  const strange = says('40037', 'Apikey does not exist')

  it('that Bitget does not know says where a live one comes from', async () => {
    const { ask } = await start(strange)
    const { message } = await refusal(ask('trading:balances'))
    expect(message).toContain('Apikey does not exist')
    expect(message).toContain('made at bitget.com')
    expect(message).toContain('Bitget EU')
    expect(message).not.toContain(BITGET_ACCOUNT.apiSecret)
  })

  it('that its demo mode does not know says where to make one', async () => {
    const { ask } = await start(strange)
    const { message } = await refusal(ask('trading:balances', paper))
    expect(message).toContain('Demo API key')
    expect(message).not.toContain('Bitget EU')
  })

  it('with a wrong passphrase says which one is meant', async () => {
    const { ask } = await start(says('40012', 'apikey/password is incorrect'))
    const { message } = await refusal(ask('trading:balances'))
    expect(message).toContain('apikey/password is incorrect')
    expect(message).toContain('made up for this key')
    expect(message).not.toContain('Bitget EU')
  })

  it('that may not trade keeps the words of Bitget', async () => {
    const { order } = await start({
      '/spot/trade/place-order': bitgetNo(
        '40014',
        'Incorrect permissions, need spot trade permissions',
      ),
    })
    const { success, error } = await order()
    expect(success).toBe(false)
    expect(error).toContain('need spot trade permissions')
    expect(error).not.toContain('Bitget EU')
  })
})

describe('on paper', () => {
  it('is its demo mode, with money of its own', async () => {
    const { ask, asked, order } = await start({
      '/spot/trade/place-order': bitgetTook('5'),
    })
    expect(await ask('trading:balances', paper)).toEqual([
      expect.objectContaining({
        currency: 'USDT',
        available: '900',
        total: '1000',
      }),
    ])
    expect(await order(paper)).toMatchObject({ success: true, orderId: '5' })
    const signed = asked.filter(({ headers }) => headers['access-key'])
    expect(signed.length).toBeGreaterThan(2)
    for (const { headers } of signed) expect(headers['paptrading']).toBe('1')
  })

  it('and a real order never says so', async () => {
    const { asked, order } = await start({
      '/spot/trade/place-order': bitgetTook('5'),
    })
    expect(await order()).toMatchObject({ success: true, orderId: '5' })
    for (const { headers } of asked.filter(({ method }) => method === 'POST'))
      expect(headers['paptrading']).toBeUndefined()
  })
})

describe('an account where all the money is in one place', () => {
  it('shows that money', async () => {
    const { ask } = await start(BITGET_UNIFIED)
    expect(await ask('trading:balances')).toEqual([
      expect.objectContaining({
        currency: 'USDT',
        available: '700',
        total: '750',
      }),
    ])
  })
})

describe('an order', () => {
  it('that is refused keeps the words of Bitget', async () => {
    const { order } = await start({
      '/spot/trade/place-order': bitgetNo('43012', 'Insufficient balance'),
    })
    const { success, error } = await order()
    expect(success).toBe(false)
    expect(error).toContain('Insufficient balance')
  })

  it('that waits for a price already behind the market stays here', async () => {
    const { order, sent } = await start({
      '/spot/trade/place-plan-order': bitgetTook('6'),
    })
    // Bitget is told a price and no more, so a stop above the market would be
    // taken for a target, and wait for a rise.
    const { success, error } = await order({
      side: 'sell',
      type: 'market',
      price: undefined,
      trigger: { triggerPrice: '61000', triggerType: 'sl' },
    })
    expect(success).toBe(false)
    expect(error).toContain('61000')
    expect(sent).toEqual([])
  })

  it('whose answer is lost is looked up before anybody says anything', async () => {
    const { order, sent } = await start({
      '/spot/trade/place-order': () => {
        throw new Error('the line went dead')
      },
      '/spot/trade/orderInfo': ({ query }) =>
        bitgetSays([
          {
            symbol: 'BTCUSDT',
            orderId: '9',
            clientOid: query['clientOid'],
            price: '59000',
            size: '0.02',
            orderType: 'limit',
            side: 'buy',
            status: 'live',
            priceAvg: '0',
            baseVolume: '0',
            cTime: String(Date.now()),
            uTime: String(Date.now()),
          },
        ]),
    })
    expect(await order()).toMatchObject({ success: true, orderId: '9' })
    expect(sent).toHaveLength(1)
  })
})
