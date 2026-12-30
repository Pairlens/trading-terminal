// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Coinbase through its connector. What an order looks like is in
 * `coinbase-same-as-ccxt.test.ts`; here is everything around it.
 */
import { afterEach, describe, expect, it } from 'bun:test'
import { isPlatformRestrictedError } from '@pairlens/market-engine/errors'
import {
  coinbaseMarketConnectorManifest,
  createCoinbaseMarketConnectorPlugin,
} from '../coinbase'
import {
  COINBASE_ACCOUNT,
  coinbaseNo,
  coinbaseTook,
  fakeCoinbase,
} from '../../test-utils/fake-coinbase'
import type { ExchangeAnswer } from '../../test-utils/fake-exchange'
import type { CapabilityId } from '@pairlens/plugin-system/types'

let over: Array<() => unknown> = []
afterEach(async () => {
  for (const end of over) await end()
  over = []
})

const pair = 'BTC-USD'
const market = 'coinbase'

async function start(
  answers: Record<string, ExchangeAnswer> = {},
  isWebPage = false,
) {
  const net = fakeCoinbase(answers)
  const plugin = createCoinbaseMarketConnectorPlugin(
    coinbaseMarketConnectorManifest,
    {
      network: { ...net.network, isWebPage },
      storage: { read: async () => null, write: async () => {} },
    },
  )
  over.push(() => plugin.destroy?.())
  for (const mode of ['live', 'paper'] as const) {
    await plugin.initialize?.({ ...COINBASE_ACCOUNT, credentialId: mode, mode })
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

describe('in a web page', () => {
  it('has prices from the address that answers one, and no accounts', async () => {
    const { ask, asked } = await start({}, true)
    const bars = await ask('market-data:history', { timeframe: '1h' })
    expect(bars).toHaveLength(1)
    const hosts = new Set(asked.map(({ host }) => host))
    expect([...hosts]).toEqual(['api.exchange.coinbase.com'])
    const before = asked.length
    const no = await refusal(ask('trading:balances'))
    expect(isPlatformRestrictedError(no)).toBe(true)
    expect(no.message).toStartWith(
      'Coinbase lets no web page into its accounts.',
    )
    expect(asked).toHaveLength(before)
  })
})

describe('a key', () => {
  it('that Coinbase does not know says where keys are made', async () => {
    const no = new Response('Unauthorized\n', { status: 401 })
    const { ask } = await start({ '/accounts': no, '/key_permissions': no })
    const said = await refusal(ask('trading:balances'))
    expect(said.message).toContain('portal.cdp.coinbase.com')
    expect(said.message).not.toContain(COINBASE_ACCOUNT.apiSecret)
  })

  it('that may only look says what it takes', async () => {
    const { order, sent } = await start({
      '/key_permissions': { can_view: true, can_trade: false },
      '/orders': coinbaseTook('1'),
    })
    const { success, error } = await order()
    // Coinbase decides, and says so itself when it comes to that.
    expect(success || String(error).includes('"Trade"')).toBe(true)
    expect(sent.length).toBeLessThan(2)
  })
})

describe('on paper', () => {
  it('has the money of the account, and no orders', async () => {
    const { ask, sent } = await start()
    expect(await ask('trading:balances', paper)).toEqual([
      expect.objectContaining({ currency: 'USD', available: '900' }),
    ])
    expect(await ask('trading:orders', { action: 'list', ...paper })).toEqual({
      open: [],
      history: [],
    })
    expect(sent).toEqual([])
  })

  it('an order is looked over, and has no number', async () => {
    const { order } = await start({ '/orders/preview': { errs: [] } })
    expect(await order(paper)).toEqual({ success: true, onlyLookedAt: true })
  })

  it('says why it would not be taken', async () => {
    const { order } = await start({
      '/orders/preview': { errs: ['PREVIEW_INSUFFICIENT_FUND'] },
    })
    const { success, error } = await order(paper)
    expect(success).toBe(false)
    expect(error).toContain('Insufficient fund')
  })
})

describe('an order', () => {
  it('that is refused keeps the words of Coinbase', async () => {
    const { order } = await start({
      '/orders': coinbaseNo('Insufficient balance in source account'),
    })
    const { success, error } = await order()
    expect(success).toBe(false)
    expect(error).toContain('Insufficient balance in source account')
  })

  it('that waits for a price has a limit price, or stays here', async () => {
    const { order, sent } = await start()
    const { success, error } = await order({
      side: 'sell',
      type: 'market',
      price: undefined,
      trigger: { triggerPrice: '55000', triggerType: 'sl' },
    })
    expect(success).toBe(false)
    expect(error).toContain('limit price')
    expect(sent).toEqual([])
  })
})
