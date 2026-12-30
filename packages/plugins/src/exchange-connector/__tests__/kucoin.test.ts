// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * KuCoin through its two connectors, on one key. What an order looks like is in
 * `kucoin-same-as-ccxt.test.ts`; here is everything around it.
 */
import { afterEach, describe, expect, it } from 'bun:test'
import {
  isAccountKeyError,
  isGeoRestrictedError,
  isPlatformRestrictedError,
} from '@pairlens/market-engine/errors'
import {
  createKucoinFuturesMarketConnectorPlugin,
  createKucoinMarketConnectorPlugin,
  kucoinFuturesMarketConnectorManifest,
  kucoinMarketConnectorManifest,
} from '../kucoin'
import {
  KUCOIN_ACCOUNT,
  KUCOIN_UNIFIED,
  fakeKucoin,
  kucoinNo,
  kucoinSays,
} from '../../test-utils/fake-kucoin'
import type { ExchangeAnswer } from '../../test-utils/fake-exchange'
import type { CapabilityId } from '@pairlens/plugin-system/types'

let over: Array<() => unknown> = []
afterEach(async () => {
  for (const end of over) await end()
  over = []
})

const VENUES = {
  kucoin: {
    create: createKucoinMarketConnectorPlugin,
    manifest: kucoinMarketConnectorManifest,
    pair: 'BTC-USDT',
  },
  'kucoin-futures': {
    create: createKucoinFuturesMarketConnectorPlugin,
    manifest: kucoinFuturesMarketConnectorManifest,
    pair: 'BTC-USDT-USDT',
  },
}
type Venue = keyof typeof VENUES
const BOTH = ['kucoin', 'kucoin-futures'] as const

async function start(
  market: Venue,
  answers: Record<string, ExchangeAnswer> = {},
  { country = 'AR', isWebPage = false } = {},
) {
  const net = fakeKucoin(answers)
  const { create, manifest, pair } = VENUES[market]
  const plugin = create(manifest, {
    network: { ...net.network, isWebPage },
    storage: { read: async () => null, write: async () => {} },
  })
  over.push(() => plugin.destroy?.())
  for (const mode of ['live', 'paper'] as const) {
    await plugin.initialize?.({
      ...KUCOIN_ACCOUNT,
      credentialId: mode,
      mode,
      country,
    })
  }
  const ask = (capability: CapabilityId, params: object = {}) =>
    plugin.execute({
      capability,
      params: { credentialId: 'live', ...params },
      context: { pair, market, timeframe: '1m', mode: 'live', country },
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
        size: '3',
        price: '59000',
        tgtCcy: market === 'kucoin' ? 'base_ccy' : 'contracts',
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

describe('where it can be used', () => {
  it.each(BOTH)('%s shows a web page nothing', async (market) => {
    const { ask, asked } = await start(market, {}, { isWebPage: true })
    const no = await refusal(ask('market-data:history', { timeframe: '1h' }))
    expect(isPlatformRestrictedError(no)).toBe(true)
    expect(asked).toEqual([])
  })

  it.each(BOTH)('%s is not for the United States', async (market) => {
    const { ask, asked } = await start(market, {}, { country: 'US' })
    const no = await refusal(ask('market-data:history', { timeframe: '1h' }))
    expect(isGeoRestrictedError(no)).toBe(true)
    expect(asked).toEqual([])
  })

  it('in Europe coins are traded with KuCoin EU, at the prices of all', async () => {
    const { ask, order, asked, sent } = await start(
      'kucoin',
      { '/api/v1/hf/orders': kucoinSays({ orderId: '77' }) },
      { country: 'ES' },
    )
    await ask('market-data:history', { timeframe: '1h' })
    expect(await order()).toMatchObject({ success: true, orderId: '77' })
    expect(sent.map(({ host }) => host)).toEqual(['api.kucoin.eu'])
    const prices = asked.filter(({ path }) => path.includes('/market/'))
    expect(new Set(prices.map(({ host }) => host))).toEqual(
      new Set(['api.kucoin.com']),
    )
  })
})

describe('a key', () => {
  const unknown = kucoinNo('400003', 'KC-API-KEY not exists')

  it('that KuCoin does not know is an error with a name', async () => {
    const { ask } = await start('kucoin', { '/api/v1/accounts': unknown })
    const no = await refusal(ask('trading:balances'))
    expect(isAccountKeyError(no)).toBe(true)
    expect(no.message).toContain('KC-API-KEY not exists')
    expect(no.message).not.toContain('KuCoin EU')
  })

  it('in Europe comes with where it has to be from', async () => {
    const inSpain = { country: 'ES' }
    const coins = await start(
      'kucoin',
      { '/api/v1/accounts': unknown },
      inSpain,
    )
    expect((await refusal(coins.ask('trading:balances'))).message).toContain(
      'KuCoin EU, so the key has to be made there',
    )
    const futures = await start(
      'kucoin-futures',
      { '/api/v1/account-overview': unknown },
      inSpain,
    )
    expect((await refusal(futures.ask('trading:balances'))).message).toContain(
      'KuCoin EU has no futures',
    )
  })

  it('is never in what somebody reads', async () => {
    const { ask } = await start('kucoin', {
      '/api/v1/accounts': kucoinNo(
        '400004',
        `KC-API-PASSPHRASE error ${KUCOIN_ACCOUNT.apiSecret}`,
      ),
    })
    const { message } = await refusal(ask('trading:balances'))
    expect(message).toContain('KC-API-PASSPHRASE error')
    expect(message).not.toContain(KUCOIN_ACCOUNT.apiSecret)
  })
})

describe('on paper', () => {
  it.each(BOTH)(
    '%s has the money of the account, and no orders',
    async (market) => {
      const { ask, sent } = await start(market)
      expect((await ask('trading:balances', paper)).length).toBeGreaterThan(0)
      expect(await ask('trading:orders', { action: 'list', ...paper })).toEqual(
        { open: [], history: [] },
      )
      expect(sent).toEqual([])
    },
  )

  it.each(BOTH)(
    'an order at %s is looked over, and has no number',
    async (market) => {
      const yes = kucoinSays({ orderId: 'x' })
      const { order } = await start(market, {
        '/api/v1/hf/orders/test': yes,
        '/api/v1/orders/test': yes,
      })
      expect(await order(paper)).toEqual({
        success: true,
        onlyLookedAt: true,
      })
    },
  )

  it('leaves the leverage of the real account alone', async () => {
    const { order, sent } = await start('kucoin-futures', {
      '/api/v1/orders/test': kucoinSays({ orderId: 'x' }),
    })
    expect(await order({ ...paper, leverage: 5 })).toMatchObject({
      success: true,
    })
    expect(sent.map(({ path }) => path)).toEqual(['/api/v1/orders/test'])
  })

  it.each(BOTH)('a unified account at %s says why not', async (market) => {
    const { order, sent } = await start(market, KUCOIN_UNIFIED)
    const { success, error } = await order(paper)
    expect(success).toBe(false)
    expect(error).toContain('unified account')
    expect(sent).toEqual([])
  })
})

describe('the money', () => {
  const pot = {
    ...KUCOIN_UNIFIED,
    '/api/ua/v2/unified/account/balance': kucoinSays({
      accounts: [
        {
          accountType: 'UNIFIED',
          currencies: [
            { currency: 'USDT', equity: '100', hold: '0', available: '90' },
          ],
        },
      ],
    }),
  }

  it('of a classic account is two lots, and both count', async () => {
    const coins = await start('kucoin')
    const futures = await start('kucoin-futures')
    for (const { ask } of [coins, futures]) {
      const [row] = await ask('trading:balances')
      expect(row).toMatchObject({ currency: 'USDT', total: '1000' })
      expect(row).not.toHaveProperty('sameAsSpot')
    }
  })

  it('of a unified one is told twice, and counts once', async () => {
    const coins = await start('kucoin', pot)
    const futures = await start('kucoin-futures', pot)
    expect(await coins.ask('trading:balances')).toEqual([
      { currency: 'USDT', total: '100', available: '90', frozen: '10' },
    ])
    expect(await futures.ask('trading:balances')).toMatchObject([
      { currency: 'USDT', total: '100', sameAsSpot: true },
    ])
  })
})
