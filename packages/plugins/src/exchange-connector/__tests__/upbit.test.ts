// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Upbit through its connector. What an order looks like is in
 * `upbit-same-as-ccxt.test.ts`; here is everything around it.
 */
import { afterEach, describe, expect, it } from 'bun:test'
import {
  createUpbitMarketConnectorPlugin,
  upbitMarketConnectorManifest,
} from '../upbit'
import {
  UPBIT_ACCOUNT,
  fakeUpbit,
  upbitNo,
  upbitTook,
} from '../../test-utils/fake-upbit'
import type { ExchangeAnswer } from '../../test-utils/fake-exchange'
import type { CapabilityId } from '@pairlens/plugin-system/types'

let over: Array<() => unknown> = []
afterEach(async () => {
  for (const end of over) await end()
  over = []
})

const market = 'upbit'

async function start(
  answers: Record<string, ExchangeAnswer> = {},
  { isWebPage = false, country = 'CL' } = {},
) {
  const net = fakeUpbit(answers)
  const plugin = createUpbitMarketConnectorPlugin(
    upbitMarketConnectorManifest,
    {
      network: { ...net.network, isWebPage },
      storage: { read: async () => null, write: async () => {} },
    },
  )
  over.push(() => plugin.destroy?.())
  for (const mode of ['live', 'paper'] as const) {
    await plugin.initialize?.({
      ...UPBIT_ACCOUNT,
      credentialId: mode,
      mode,
      country,
    })
  }
  const ask = (
    capability: CapabilityId,
    params: object = {},
    pair = 'BTC-USDT',
  ) =>
    plugin.execute({
      capability,
      params: { credentialId: 'live', ...params },
      context: { pair, market, timeframe: '1m', mode: 'live', country },
    }) as Promise<any>
  return {
    ...net,
    ask,
    order: (order: object = {}, pair = 'BTC-USDT') =>
      ask(
        'trading:orders',
        {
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
        },
        pair,
      ),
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

describe('which of its exchanges', () => {
  it.each([
    ['SG', 'sg-api.upbit.com'],
    ['TH', 'th-api.upbit.com'],
    ['ID', 'api.upbit.co.id'],
    // The one with the most pairs is for everybody else.
    ['ES', 'api.upbit.co.id'],
    ['', 'api.upbit.co.id'],
  ])('%s asks %s, for prices and for orders', async (country, host) => {
    const { ask, order, asked } = await start(
      { '/orders': upbitTook('u-1') },
      { country },
    )
    await ask('market-data:history', { timeframe: '1m' })
    await order({ side: 'sell', price: '61000' })
    expect(new Set(asked.map((each) => each.host))).toEqual(new Set([host]))
    expect(asked.some(({ path }) => path === '/orders')).toBe(true)
  })
})

describe('in a web page', () => {
  it('has prices, money and orders', async () => {
    const { ask, order } = await start(
      { '/orders': upbitTook('u-1') },
      { isWebPage: true },
    )
    expect(
      await ask('market-data:history', { timeframe: '1m' }),
    ).not.toHaveLength(0)
    expect(await ask('trading:balances')).toHaveLength(1)
    expect(await order()).toMatchObject({ success: true, orderId: 'u-1' })
  })
})

describe('a stop or a target', () => {
  it('is not offered, and is refused before anything is sent', async () => {
    const orders = upbitMarketConnectorManifest.capabilities.find(
      ({ id }) => id === 'trading:orders',
    )
    expect(JSON.stringify(orders)).not.toContain('trigger')
    const { order, sent } = await start()
    const { success, error } = await order({
      side: 'sell',
      trigger: { triggerPrice: '55000', triggerType: 'sl' },
    })
    expect(success).toBe(false)
    expect(error).toContain('Upbit takes no stop or target')
    expect(sent).toEqual([])
  })
})

describe('a key', () => {
  it('that Upbit does not know says that each country has its own', async () => {
    const no = upbitNo('invalid_access_key', 'Invalid access key.', 401)
    const { ask } = await start({ '/accounts': no })
    const said = await refusal(ask('trading:balances'))
    expect(said.message).toContain('Invalid access key.')
    expect(said.message).toContain('Singapore, Indonesia and Thailand')
    expect(said.message).not.toContain(UPBIT_ACCOUNT.apiSecret)
  })

  it('that comes with the secret of another one says so', async () => {
    const no = upbitNo('jwt_verification', 'Failed to verify Jwt token.', 401)
    const { ask } = await start({ '/accounts': no })
    const said = await refusal(ask('trading:balances'))
    expect(said.message).toContain('The secret does not belong to this key')
  })

  it('that is tied to another address says so', async () => {
    const no = upbitNo('no_authorization_ip', 'This is not a verified IP.', 401)
    const { ask } = await start({ '/accounts': no })
    const said = await refusal(ask('trading:balances'))
    expect(said.message).toContain('tied to another IP address')
  })
})

describe('on paper', () => {
  it('has the money of the account, and no orders', async () => {
    const { ask, sent } = await start()
    expect(await ask('trading:balances', paper)).toEqual([
      expect.objectContaining({ currency: 'USDT', available: '900' }),
    ])
    expect(await ask('trading:orders', { action: 'list', ...paper })).toEqual({
      open: [],
      history: [],
    })
    expect(sent.filter(({ path }) => path !== '/v1/orders/test')).toEqual([])
  })

  it('an order is looked over, and has no number', async () => {
    const { order } = await start({ '/orders/test': upbitTook('u-1') })
    expect(await order(paper)).toEqual({ success: true, onlyLookedAt: true })
  })

  it('says why it would not be taken', async () => {
    const { order } = await start({
      '/orders/test': upbitNo('insufficient_funds_bid', 'Insufficient funds.'),
    })
    const { success, error } = await order(paper)
    expect(success).toBe(false)
    expect(error).toContain('Insufficient funds.')
  })
})

describe('an order', () => {
  it('that is refused keeps the words of Upbit', async () => {
    const { order } = await start({
      '/orders': upbitNo('insufficient_funds_bid', 'Insufficient funds.'),
    })
    const { success, error } = await order()
    expect(success).toBe(false)
    expect(error).toContain('Insufficient funds.')
  })

  // It has a step for prices in rupiah that grows with the price.
  it('has a price that this pair can have', async () => {
    const { order, sent } = await start({ '/orders': upbitTook('u-1') })
    await order({ price: '1012345678' }, 'BTC-IDR')
    expect(sent[0].body).toMatchObject({
      market: 'IDR-BTC',
      price: '1012340000',
    })
  })

  // Nobody may be shut in with what they have there.
  it.each(['US', 'ES', 'KR'])(
    'that sells goes out from %s',
    async (country) => {
      const { order } = await start(
        { '/orders': upbitTook('u-1') },
        { country },
      )
      expect(await order({ side: 'sell', price: '61000' })).toMatchObject({
        success: true,
        orderId: 'u-1',
      })
    },
  )
})
