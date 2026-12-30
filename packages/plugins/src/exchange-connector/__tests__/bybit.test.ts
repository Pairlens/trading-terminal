// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * ByBit through its two connectors, on one key. What an order looks like is in
 * `orders-on-the-wire.test.ts`; here is everything around it.
 */
import { afterEach, describe, expect, it } from 'bun:test'
import { isGeoRestrictedError } from '@pairlens/market-engine/errors'
import {
  bybitFuturesMarketConnectorManifest,
  bybitMarketConnectorManifest,
  createBybitFuturesMarketConnectorPlugin,
  createBybitMarketConnectorPlugin,
} from '../bybit'
import {
  BYBIT_ACCOUNT,
  bybitList,
  bybitNo,
  bybitSays,
  fakeBybit,
} from '../../test-utils/fake-bybit'
import type { ExchangeAnswer } from '../../test-utils/fake-exchange'
import type { CapabilityId } from '@pairlens/plugin-system/types'

let over: Array<() => unknown> = []
afterEach(async () => {
  for (const end of over) await end()
  over = []
})

const VENUES = {
  bybit: {
    create: createBybitMarketConnectorPlugin,
    manifest: bybitMarketConnectorManifest,
    pair: 'BTC-USDT',
  },
  'bybit-futures': {
    create: createBybitFuturesMarketConnectorPlugin,
    manifest: bybitFuturesMarketConnectorManifest,
    pair: 'BTC-USDT-USDT',
  },
}

const wallet = bybitList({
  accountType: 'UNIFIED',
  totalAvailableBalance: '80',
  coin: [
    {
      coin: 'USDT',
      walletBalance: '100',
      equity: '100',
      usdValue: '100',
      locked: '20',
      totalPositionIM: '0',
      totalOrderIM: '0',
      marginCollateral: true,
      collateralSwitch: true,
      borrowAmount: '0',
    },
  ],
})
const done = bybitSays({ orderId: '7', orderLinkId: 'mine' })

async function start(
  market: keyof typeof VENUES,
  country: string,
  answers: Record<string, ExchangeAnswer> = {},
  isWebPage = false,
) {
  const net = fakeBybit({
    '/v5/account/wallet-balance': wallet,
    '/v5/order/create': done,
    '/v5/order/cancel': done,
    ...answers,
  })
  const { create, manifest, pair } = VENUES[market]
  const plugin = create(manifest, {
    network: { ...net.network, isWebPage },
    storage: { read: async () => null, write: async () => {} },
  })
  over.push(() => plugin.destroy?.())
  for (const mode of ['live', 'paper'] as const) {
    await plugin.initialize?.({
      ...BYBIT_ACCOUNT,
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
        tgtCcy: market === 'bybit' ? 'base_ccy' : 'contracts',
        ...order,
      }),
  }
}

const paper = { mode: 'paper', credentialId: 'paper' }
const hosts = (asked: Array<{ host: string }>) => [
  ...new Set(asked.map(({ host }) => host)),
]
const refusal = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (error: Error) => error,
  )

describe('where it goes', () => {
  it.each([
    ['ES', 'api.bybit.eu'],
    ['no', 'api.bybit.eu'],
    ['', 'api.bybit.com'],
    ['AR', 'api.bybit.com'],
    // In Europe and not in its economic area.
    ['CH', 'api.bybit.com'],
    ['GB', 'api.bybit.com'],
  ])('coins for somebody in "%s" are at %s', async (country, host) => {
    const { ask, asked, order } = await start('bybit', country)
    await ask('market-data:history', { timeframe: '1h' })
    expect(await ask('trading:balances')).toHaveLength(1)
    expect(await order()).toMatchObject({ success: true })
    expect(hosts(asked)).toEqual([host])
  })

  it.each(['ES', 'AR'] as const)(
    'one test network for everybody, also from "%s"',
    async (country) => {
      for (const market of ['bybit', 'bybit-futures'] as const) {
        const { order, sent } = await start(market, country)
        expect(await order(paper)).toMatchObject({ success: true })
        expect(hosts(sent)).toEqual(['api-testnet.bybit.com'])
      }
    },
  )

  it.each(['bybit', 'bybit-futures'] as const)(
    '%s has nothing for somebody in the US, not even a price',
    async (market) => {
      const { ask, asked, order } = await start(market, 'US')
      for (const question of [
        () => ask('market-data:history', { timeframe: '1h' }),
        () => ask('trading:balances'),
        () => order(),
        () => order(paper),
      ]) {
        expect(isGeoRestrictedError(await refusal(question()))).toBe(true)
      }
      expect(asked).toEqual([])
    },
  )

  it('a web page may do all of it', async () => {
    const { ask, order } = await start('bybit', 'AR', {}, true)
    expect(await ask('trading:balances')).toHaveLength(1)
    expect(await order()).toMatchObject({ success: true })
  })
})

describe('futures in Europe', () => {
  it('show their prices, from where everybody has them', async () => {
    const { ask, asked } = await start('bybit-futures', 'ES')
    await ask('market-data:history', { timeframe: '1h' })
    await ask('market-data:funding', { action: 'funding-rates' })
    expect(hosts(asked)).toEqual(['api.bybit.com'])
  })

  it('have no account, and the key for coins is not tried', async () => {
    const { ask, order, asked } = await start('bybit-futures', 'ES')
    for (const question of [
      () => ask('trading:balances'),
      () => ask('trading:positions'),
      () => ask('trading:orders', { action: 'list' }),
    ]) {
      const no = await refusal(question())
      expect(isGeoRestrictedError(no)).toBe(true)
      expect(no?.message).toBe(
        'ByBit Futures is not available in your region (ES)',
      )
    }
    for (const each of [{}, { reduceOnly: true }]) {
      expect(await order(each)).toEqual({
        success: false,
        error: 'ByBit Futures is not available in your region (ES)',
      })
    }
    expect(asked).toEqual([])
  })
})

describe('a key ByBit does not know', () => {
  const unknown = {
    '/v5/user/query-api': bybitNo(10003, 'API key is invalid.'),
    '/v5/account/wallet-balance': bybitNo(10003, 'API key is invalid.'),
  }
  const said = async (country: string, credentialId: string) => {
    const { ask } = await start('bybit', country, unknown)
    return (await refusal(ask('trading:balances', { credentialId })))?.message
  }

  it('is one of another place, perhaps', async () => {
    expect(await said('AR', 'live')).toEndWith('API key is invalid. (10003)')
    expect(await said('ES', 'live')).toContain('has to be made at bybit.eu')
    for (const country of ['AR', 'ES']) {
      expect(await said(country, 'paper')).toContain('testnet.bybit.com')
    }
  })
})
