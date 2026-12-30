// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Crypto.com through its connector. What an order looks like is in
 * `cryptocom-same-as-ccxt.test.ts`; here is everything around it.
 */
import { afterEach, describe, expect, it } from 'bun:test'
import {
  CRYPTOCOM_ADAPTER_INFO,
  createCryptocomMarketConnectorPlugin,
  cryptocomMarketConnectorManifest,
} from '../cryptocom'
import {
  CRYPTOCOM_ADAPTER_INFO as infoBefore,
  cryptocomMarketConnectorManifest as manifestBefore,
} from '../../ccxt-connector/venues/cryptocom'
import {
  CRYPTOCOM_ACCOUNT,
  cryptocomNo,
  cryptocomSaysOne,
  fakeCryptocom,
} from '../../test-utils/fake-cryptocom'
import type { ExchangeAnswer } from '../../test-utils/fake-exchange'
import type { CapabilityId } from '@pairlens/plugin-system/types'

let over: Array<() => unknown> = []
afterEach(async () => {
  for (const end of over) await end()
  over = []
})

const pair = 'BTC-USD'
const market = 'cryptocom'

async function start(
  answers: Record<string, ExchangeAnswer> = {},
  isWebPage = false,
) {
  const net = fakeCryptocom(answers)
  const plugin = createCryptocomMarketConnectorPlugin(
    cryptocomMarketConnectorManifest,
    {
      network: { ...net.network, isWebPage },
      storage: { read: async () => null, write: async () => {} },
    },
  )
  over.push(() => plugin.destroy?.())
  for (const mode of ['live', 'paper'] as const) {
    const account = { ...CRYPTOCOM_ACCOUNT, credentialId: mode, mode }
    await plugin.initialize?.(account)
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
const stop = {
  side: 'sell',
  type: 'market',
  price: undefined,
  trigger: { triggerPrice: '55000', triggerType: 'sl' },
}
const yes = cryptocomSaysOne({ order_id: '5', client_oid: 'ours' })
const refusal = (promise: Promise<unknown>): Promise<Error> =>
  promise.then(
    () => {
      throw new Error('it was not refused')
    },
    (error: Error) => error,
  )

describe('its manifest', () => {
  it('is the one people have', () => {
    expect(cryptocomMarketConnectorManifest).toEqual(manifestBefore)
    const { supportedTimeframes, ...info } = CRYPTOCOM_ADAPTER_INFO
    expect(infoBefore).toMatchObject(info)
    // Weeks, and the three days that are made of single ones.
    expect(
      supportedTimeframes.filter((each) => each !== '3d' && each !== '1w'),
    ).toEqual(infoBefore.supportedTimeframes)
  })
})

describe('in a web page', () => {
  it('has prices, the money, orders and stops', async () => {
    const { ask, order, sent } = await start(
      { 'private/create-order': yes, 'private/advanced/create-order': yes },
      true,
    )
    expect(await ask('market-data:history', { timeframe: '1h' })).toHaveLength(
      1,
    )
    expect(await ask('trading:balances')).toEqual([
      expect.objectContaining({
        currency: 'USD',
        available: '900',
        total: '1000',
      }),
    ])
    expect(await order()).toMatchObject({ success: true, orderId: '5' })
    expect(await order(stop)).toMatchObject({
      success: true,
      orderId: 'advanced-5',
    })
    expect(sent.map(({ via }) => via)).toEqual(['socket', 'socket'])
  })

  it('says that it cannot tell a wrong key from a broken connection', async () => {
    const { ask } = await start(
      {
        '/private/user-balance': () => {
          throw new TypeError('Failed to fetch')
        },
      },
      true,
    )
    const { message } = await refusal(ask('trading:balances'))
    expect(message).toContain('did not accept the key')
  })
})

describe('a key', () => {
  const answered = (code: number, message: string) => ({
    '/private/user-balance': cryptocomNo(code, message),
  })

  it('that Crypto.com does not know says where one comes from', async () => {
    const { ask } = await start(answered(40101, 'UNAUTHORIZED'))
    const { message } = await refusal(ask('trading:balances'))
    expect(message).toContain('made at crypto.com/exchange')
    expect(message).not.toContain(CRYPTOCOM_ACCOUNT.apiSecret)
  })

  it('from another address says what to add to it', async () => {
    const { ask } = await start(answered(40103, 'IP_ILLEGAL'))
    const { message } = await refusal(ask('trading:balances'))
    expect(message).toContain('Add the address of this computer')
  })

  it('that its sandbox does not know says who gets one', async () => {
    const { ask } = await start(answered(40101, 'UNAUTHORIZED'))
    const { message } = await refusal(ask('trading:balances', paper))
    expect(message).toContain('for companies it invites')
  })
})

describe('an order', () => {
  it('on paper goes to the sandbox, and a real one never does', async () => {
    const { order, sent } = await start({ 'private/create-order': yes })
    expect(await order(paper)).toMatchObject({ success: true, orderId: '5' })
    expect(await order()).toMatchObject({ success: true, orderId: '5' })
    expect(sent.map(({ host }) => host)).toEqual([
      'uat-stream.3ona.co',
      'stream.crypto.com',
    ])
  })

  it('that is refused says why in words', async () => {
    const { order } = await start({
      'private/create-order': cryptocomNo(
        306,
        'INSUFFICIENT_AVAILABLE_BALANCE',
      ),
    })
    const { success, error } = await order()
    expect(success).toBe(false)
    expect(error).toContain('not enough in the account')
  })

  it('whose answer is lost is looked up before anybody says anything', async () => {
    const { order, sent, answers } = await start({
      'private/create-order': () => {
        throw new Error('the line went dead')
      },
    })
    answers['/private/get-order-detail'] = ({ body }) =>
      cryptocomSaysOne({
        order_id: '9',
        client_oid: body.params.client_oid,
        order_type: 'LIMIT',
        side: 'BUY',
        instrument_name: 'BTC_USD',
        quantity: '0.02',
        limit_price: '59000',
        avg_price: '0',
        cumulative_quantity: '0',
        cumulative_fee: '0',
        fee_instrument_name: 'BTC',
        status: 'ACTIVE',
        create_time: Date.now(),
        update_time: Date.now(),
      })
    expect(await order()).toMatchObject({ success: true, orderId: '9' })
    expect(sent).toHaveLength(1)
  })
})
