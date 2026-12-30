// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * MEXC through its connector. What an order looks like is in
 * `orders-on-the-wire.test.ts`; here is everything around it.
 */
import { afterEach, describe, expect, it } from 'bun:test'
import { isPlatformRestrictedError } from '@pairlens/market-engine/errors'
import {
  createMexcMarketConnectorPlugin,
  mexcMarketConnectorManifest,
} from '../mexc'
import {
  MEXC_ACCOUNT,
  fakeMexc,
  mexcNo,
  mexcTook,
} from '../../test-utils/fake-mexc'
import type { ExchangeAnswer } from '../../test-utils/fake-exchange'
import type { CapabilityId } from '@pairlens/plugin-system/types'

let over: Array<() => unknown> = []
afterEach(async () => {
  for (const end of over) await end()
  over = []
})

const market = 'mexc'

async function start(
  answers: Record<string, ExchangeAnswer> = {},
  { isWebPage = false, country = 'CL' } = {},
) {
  const net = fakeMexc(answers)
  const plugin = createMexcMarketConnectorPlugin(mexcMarketConnectorManifest, {
    network: { ...net.network, isWebPage },
    storage: { read: async () => null, write: async () => {} },
  })
  over.push(() => plugin.destroy?.())
  for (const mode of ['live', 'paper'] as const) {
    await plugin.initialize?.({ ...MEXC_ACCOUNT, credentialId: mode, mode })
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

describe('what it offers', () => {
  const offered = mexcMarketConnectorManifest.capabilities.map(({ id }) => id)

  it('is no tape, because its trades have the wrong side half of the time', () => {
    expect(offered).toContain('market-data:candles')
    expect(offered).not.toContain('market-data:trades')
  })

  it('is no stop and no target', async () => {
    const orders = mexcMarketConnectorManifest.capabilities.find(
      ({ id }) => id === 'trading:orders',
    )
    expect(JSON.stringify(orders)).not.toContain('trigger')
    const { order, sent } = await start()
    const { success, error } = await order({
      side: 'sell',
      trigger: { triggerPrice: '55000', triggerType: 'sl' },
    })
    expect(success).toBe(false)
    expect(error).toContain('MEXC takes no stop or target')
    expect(sent).toEqual([])
  })
})

describe('in a web page', () => {
  it('has nothing, and asks for nothing', async () => {
    const { ask, asked } = await start({}, { isWebPage: true })
    const before = asked.length
    for (const what of ['market-data:history', 'trading:balances'] as const) {
      const no = await refusal(ask(what, { timeframe: '1h' }))
      expect(isPlatformRestrictedError(no)).toBe(true)
    }
    expect(asked).toHaveLength(before)
  })
})

describe('a key', () => {
  it('that MEXC does not know says where keys are made', async () => {
    const no = mexcNo(10072, 'Api key info invalid')
    const { ask } = await start({ '/account': no, '/apiKeyInfo': no })
    const said = await refusal(ask('trading:balances'))
    expect(said.message).toContain('mexc.com')
    expect(said.message).toContain('90 days')
    expect(said.message).not.toContain(MEXC_ACCOUNT.apiSecret)
  })

  it('that is tied to another address says so', async () => {
    const no = mexcNo(700006, 'IP [1.2.3.4] not in the ip white list')
    const { ask } = await start({ '/account': no })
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
    expect(sent).toEqual([])
  })

  it('an order is looked over, and has no number', async () => {
    const { order } = await start({ '/order/test': {} })
    expect(await order(paper)).toEqual({ success: true, onlyLookedAt: true })
  })

  it('says why it would not be taken', async () => {
    const { order } = await start({
      '/order/test': mexcNo(30004, 'Insufficient position'),
    })
    const { success, error } = await order(paper)
    expect(success).toBe(false)
    expect(error).toContain('Insufficient position')
  })
})

describe('an order', () => {
  it('that is refused keeps the words of MEXC', async () => {
    const { order } = await start({
      '/order': mexcNo(30004, 'Insufficient position'),
    })
    const { success, error } = await order()
    expect(success).toBe(false)
    expect(error).toContain('Insufficient position')
  })

  it('at market goes as a limit where it takes no market orders', async () => {
    const { order, sent } = await start({ '/order': mexcTook('C02__1') })
    const { success } = await order(
      { type: 'market', side: 'sell', price: undefined },
      'ETH-USDT',
    )
    expect(success).toBe(true)
    expect(sent[0].body).toMatchObject({
      symbol: 'ETHUSDT',
      type: 'IMMEDIATE_OR_CANCEL',
      price: '57000',
    })
  })

  // Nobody may be shut in with what they have there.
  it.each(['US', 'ES', 'CA'])(
    'that sells goes out from %s',
    async (country) => {
      const { order } = await start(
        { '/order': mexcTook('C02__1') },
        { country },
      )
      expect(await order({ side: 'sell', price: '61000' })).toMatchObject({
        success: true,
        orderId: 'C02__1',
      })
    },
  )
})
