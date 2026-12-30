// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Kraken through its two connectors, on one key. What an order looks like is in
 * `kraken-same-as-ccxt.test.ts`; here is everything around it.
 */
import { afterEach, describe, expect, it } from 'bun:test'
import { isPlatformRestrictedError } from '@pairlens/market-engine/errors'
import {
  createKrakenFuturesMarketConnectorPlugin,
  createKrakenMarketConnectorPlugin,
  krakenFuturesMarketConnectorManifest,
  krakenMarketConnectorManifest,
} from '../kraken'
import {
  KRAKEN_ACCOUNT,
  fakeKraken,
  krakenNo,
  krakenSays,
} from '../../test-utils/fake-kraken'
import type { ExchangeAnswer } from '../../test-utils/fake-exchange'
import type { CapabilityId } from '@pairlens/plugin-system/types'

let over: Array<() => unknown> = []
afterEach(async () => {
  for (const end of over) await end()
  over = []
})

const VENUES = {
  kraken: {
    create: createKrakenMarketConnectorPlugin,
    manifest: krakenMarketConnectorManifest,
    pair: 'BTC-USDT',
  },
  'kraken-futures': {
    create: createKrakenFuturesMarketConnectorPlugin,
    manifest: krakenFuturesMarketConnectorManifest,
    pair: 'BTC-USD-USD',
  },
}
type Venue = keyof typeof VENUES
const BOTH = ['kraken', 'kraken-futures'] as const

async function start(
  market: Venue,
  answers: Record<string, ExchangeAnswer> = {},
  isWebPage = false,
) {
  const net = fakeKraken(answers)
  const { create, manifest, pair } = VENUES[market]
  const plugin = create(manifest, {
    network: { ...net.network, isWebPage },
    storage: { read: async () => null, write: async () => {} },
  })
  over.push(() => plugin.destroy?.())
  for (const mode of ['live', 'paper'] as const) {
    await plugin.initialize?.({ ...KRAKEN_ACCOUNT, credentialId: mode, mode })
  }
  const ask = (capability: CapabilityId, params: object = {}) =>
    plugin.execute({
      capability,
      params: { credentialId: 'live', ...params },
      context: { pair, market, timeframe: '1m', mode: 'live', country: 'ES' },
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
        tgtCcy: market === 'kraken' ? 'base_ccy' : 'contracts',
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

describe('in a web page', () => {
  it('coins have prices, and no accounts', async () => {
    const { ask, asked } = await start('kraken', {}, true)
    await ask('market-data:history', { timeframe: '1h' })
    const before = asked.length
    expect(before).toBeGreaterThan(0)
    const no = await refusal(ask('trading:balances'))
    expect(isPlatformRestrictedError(no)).toBe(true)
    expect(no.message).toStartWith('Kraken lets no web page into its accounts.')
    expect(asked).toHaveLength(before)
  })

  it('futures have nothing', async () => {
    const { ask, asked } = await start('kraken-futures', {}, true)
    const no = await refusal(ask('market-data:history', { timeframe: '1h' }))
    expect(isPlatformRestrictedError(no)).toBe(true)
    expect(asked).toEqual([])
  })
})

describe('a key', () => {
  it.each(BOTH)('that %s does not know is tried once', async (market) => {
    const no = krakenNo('EAPI:Invalid key')
    const { ask, asked } = await start(market, {
      '/0/private/GetApiKeyInfo': no,
      '/0/private/GetWebSocketsToken': no,
      '/0/private/BalanceEx': no,
    })
    const signed = () =>
      asked.filter(({ path }) => path.startsWith('/0/private')).length
    const said = await refusal(ask('trading:balances'))
    expect(said.message).toContain('Keys are made at kraken.com')
    expect(said.message).toContain('futures.kraken.com does not work')
    const before = signed()
    await refusal(ask('trading:balances'))
    await refusal(ask('trading:orders', { action: 'list' }))
    expect(signed()).toBe(before)
  })

  it('needs the permission that opens a connection, for futures', async () => {
    const { ask } = await start('kraken-futures', {
      '/0/private/GetWebSocketsToken': krakenNo('EGeneral:Permission denied'),
    })
    const said = await refusal(ask('trading:balances'))
    expect(said.message).toContain('Permission denied')
    // Nothing is wrong with the key itself.
    expect(said.message).not.toContain('kraken.com')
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
      const { order } = await start(market, {
        '/0/private/AddOrder': krakenSays({ descr: { order: 'buy' } }),
        add_order: { success: true, result: {} },
      })
      expect(await order(paper)).toEqual({
        success: true,
        onlyLookedAt: true,
      })
    },
  )

  it('leaves the leverage of the real account alone', async () => {
    const { order, sent } = await start('kraken-futures', {
      add_order: { success: true, result: {} },
    })
    expect(await order({ ...paper, leverage: 5 })).toMatchObject({
      success: true,
    })
    expect(sent.map(({ body }) => body['method'])).toEqual(['add_order'])
  })
})
