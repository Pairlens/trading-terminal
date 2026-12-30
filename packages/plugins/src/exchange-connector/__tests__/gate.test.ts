// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Gate through its connector. What an order looks like is in
 * `gate-same-as-ccxt.test.ts`; here is everything around it.
 */
import { afterEach, describe, expect, it } from 'bun:test'
import { isPlatformRestrictedError } from '@pairlens/market-engine/errors'
import {
  GATE_ADAPTER_INFO,
  createGateMarketConnectorPlugin,
  gateMarketConnectorManifest,
} from '../gate'
import { gateMarketConnectorManifest as before } from '../../ccxt-connector/venues/gate'
import {
  GATE_ACCOUNT,
  GATE_UNIFIED,
  fakeGate,
  gateNo,
  gateTook,
} from '../../test-utils/fake-gate'
import type { ExchangeAnswer } from '../../test-utils/fake-exchange'
import type { CapabilityId } from '@pairlens/plugin-system/types'

let over: Array<() => unknown> = []
afterEach(async () => {
  for (const end of over) await end()
  over = []
})

const pair = 'BTC-USDT'
const market = 'gate'

async function start(
  answers: Record<string, ExchangeAnswer> = {},
  isWebPage = false,
) {
  const net = fakeGate(answers)
  const plugin = createGateMarketConnectorPlugin(gateMarketConnectorManifest, {
    network: { ...net.network, isWebPage },
    storage: { read: async () => null, write: async () => {} },
  })
  over.push(() => plugin.destroy?.())
  for (const mode of ['live', 'paper'] as const) {
    await plugin.initialize?.({ ...GATE_ACCOUNT, credentialId: mode, mode })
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

describe('its manifest', () => {
  it('is the one people have, and no longer for the desktop app alone', () => {
    const { requiresDesktop, ...rest } = before.metadata ?? {}
    expect(requiresDesktop).toBe(true)
    expect(gateMarketConnectorManifest).toEqual({ ...before, metadata: rest })
    expect(GATE_ADAPTER_INFO.requiresDesktop).toBeUndefined()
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
    expect(no.message).toStartWith('Gate lets no web page into its accounts.')
    expect(asked).toHaveLength(lists)
  })
})

describe('a key', () => {
  const invalid = () => gateNo('INVALID_KEY', 'Invalid key provided', 401)
  const strange = {
    '/unified/unified_mode': invalid,
    '/spot/accounts': invalid,
  }

  it('that Gate does not know says where a live one comes from', async () => {
    const { ask } = await start(strange)
    const { message } = await refusal(ask('trading:balances'))
    expect(message).toContain('Invalid key provided')
    expect(message).toContain('made at gate.com')
    expect(message).toContain('Gate EU')
    expect(message).not.toContain(GATE_ACCOUNT.apiSecret)
  })

  it('that its test network does not know says what to choose', async () => {
    const { ask } = await start(strange)
    const { message } = await refusal(ask('trading:balances', paper))
    expect(message).toContain('choose Testnet')
    expect(message).not.toContain('Gate EU')
  })

  it('that may not trade keeps the words of Gate', async () => {
    const { order } = await start({
      '/spot/orders': gateNo('READ_ONLY', 'read only key', 403),
    })
    const { success, error } = await order()
    expect(success).toBe(false)
    expect(error).toContain('read only key')
    expect(error).not.toContain('Gate EU')
  })
})

describe('on paper', () => {
  it('is its test network, with money of its own', async () => {
    const { ask, asked, order } = await start({ '/spot/orders': gateTook('5') })
    expect(await ask('trading:balances', paper)).toEqual([
      expect.objectContaining({ currency: 'USDT', available: '900' }),
    ])
    expect(await order(paper)).toMatchObject({ success: true, orderId: '5' })
    const signed = asked.filter(({ headers }) => headers['key'])
    expect(new Set(signed.map(({ host }) => host))).toEqual(
      new Set(['api-testnet.gateapi.io']),
    )
  })
})

describe('an account where all the money is in one place', () => {
  it('shows that money', async () => {
    const { ask } = await start(GATE_UNIFIED)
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
  it('that is refused keeps the words of Gate', async () => {
    const { order } = await start({
      '/spot/orders': gateNo('BALANCE_NOT_ENOUGH', 'Not enough balance'),
    })
    const { success, error } = await order()
    expect(success).toBe(false)
    expect(error).toContain('Not enough balance')
  })

  it('that buys behind a price has a limit price, or stays here', async () => {
    const { order, sent } = await start()
    const { success, error } = await order({
      type: 'market',
      price: undefined,
      trigger: { triggerPrice: '61000', triggerType: 'sl' },
    })
    expect(success).toBe(false)
    expect(error).toContain('limit price')
    expect(sent).toEqual([])
  })

  it('that waits is not placed twice when its answer is lost', async () => {
    const { order, sent } = await start({
      '/spot/price_orders': ({ method }) => {
        if (method === 'GET') return []
        throw new Error('the line went dead')
      },
    })
    const result = await order({
      side: 'sell',
      type: 'market',
      price: undefined,
      trigger: { triggerPrice: '55000', triggerType: 'sl' },
    })
    // It has no id of ours at Gate, so nobody can look it up.
    expect(result).toMatchObject({ success: false, unsure: true })
    expect(sent).toHaveLength(1)
  })
})
