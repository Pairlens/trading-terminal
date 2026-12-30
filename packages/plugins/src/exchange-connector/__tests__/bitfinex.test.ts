// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Bitfinex through its connector. What an order looks like is in
 * `bitfinex-same-as-ccxt.test.ts`; here is everything around it.
 */
import { afterEach, describe, expect, it } from 'bun:test'
import { isPlatformRestrictedError } from '@pairlens/market-engine/errors'
import {
  BITFINEX_ADAPTER_INFO,
  bitfinexMarketConnectorManifest,
  createBitfinexMarketConnectorPlugin,
} from '../bitfinex'
import {
  BITFINEX_ADAPTER_INFO as infoBefore,
  bitfinexMarketConnectorManifest as manifestBefore,
} from '../../ccxt-connector/venues/bitfinex'
import {
  BITFINEX_ACCOUNT,
  bitfinexNo,
  bitfinexRow,
  bitfinexTook,
  fakeBitfinex,
} from '../../test-utils/fake-bitfinex'
import type { ExchangeAnswer } from '../../test-utils/fake-exchange'
import type { CapabilityId } from '@pairlens/plugin-system/types'

let over: Array<() => unknown> = []
afterEach(async () => {
  for (const end of over) await end()
  over = []
})

const pair = 'BTC-USDT'
const market = 'bitfinex'

async function start(
  answers: Record<string, ExchangeAnswer> = {},
  isWebPage = false,
) {
  const net = fakeBitfinex(answers)
  const plugin = createBitfinexMarketConnectorPlugin(
    bitfinexMarketConnectorManifest,
    {
      network: { ...net.network, isWebPage },
      storage: { read: async () => null, write: async () => {} },
    },
  )
  over.push(() => plugin.destroy?.())
  for (const mode of ['live', 'paper'] as const) {
    const account = { ...BITFINEX_ACCOUNT, credentialId: mode, mode }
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

const SUBMIT = '/auth/w/order/submit'
const paper = { mode: 'paper', credentialId: 'paper' }
/** What the app asks first when somebody connects a key. */
const OPEN = { action: 'list' }
const yes = () => bitfinexTook('on-req', [bitfinexRow()])
const refusal = (promise: Promise<unknown>): Promise<Error> =>
  promise.then(
    () => {
      throw new Error('it was not refused')
    },
    (error: Error) => error,
  )

describe('its manifest', () => {
  it('is the one people have', () => {
    expect(bitfinexMarketConnectorManifest).toEqual(manifestBefore)
    const { supportedTimeframes, ...info } = BITFINEX_ADAPTER_INFO
    expect(infoBefore).toMatchObject(info)
    // And the three days that are made of single ones.
    expect(supportedTimeframes.filter((each) => each !== '3d')).toEqual(
      infoBefore.supportedTimeframes,
    )
  })
})

describe('in a web page', () => {
  it('is refused before anything is asked', async () => {
    const { ask, asked } = await start({}, true)
    const no = await refusal(ask('market-data:history', { timeframe: '1h' }))
    expect(isPlatformRestrictedError(no)).toBe(true)
    expect(
      isPlatformRestrictedError(await refusal(ask('trading:balances'))),
    ).toBe(true)
    expect(asked).toEqual([])
  })
})

describe('a key', () => {
  const says = (said: string) => ({
    '/auth/r/wallets': () => bitfinexNo(10100, said),
    '/auth/r/permissions': () => bitfinexNo(10100, said),
  })

  it('that Bitfinex does not know says where to look', async () => {
    const { ask } = await start(says('apikey: digest invalid'))
    const { message } = await refusal(ask('trading:balances'))
    expect(message).toContain('setting.bitfinex.com/api')
    expect(message).not.toContain(BITFINEX_ACCOUNT.apiSecret)
  })

  it('that is unknown on paper says where one for practising comes from', async () => {
    const { ask } = await start(says('apikey: digest invalid'))
    const { message } = await refusal(ask('trading:balances', paper))
    expect(message).toContain('paper trading sub-account')
  })

  it('that may not trade names what to switch on when it is connected', async () => {
    const { ask } = await start({
      '/auth/r/permissions': [
        ['orders', 1, 0],
        ['wallets', 1, 0],
        ['history', 1, 0],
      ],
    })
    const { message } = await refusal(ask('trading:orders', OPEN))
    expect(message).toContain('"Create and cancel orders"')
  })

  it('of a real account is no key for practising', async () => {
    const user = Array.from({ length: 22 }, () => null)
    const { ask } = await start({
      '/auth/r/permissions': [
        ['account', 1, 0],
        ['orders', 1, 1],
        ['wallets', 1, 0],
        ['history', 1, 0],
      ],
      '/auth/r/info/user': user,
    })
    expect(await ask('trading:orders', OPEN)).toMatchObject({ open: [] })
    const { message } = await refusal(
      ask('trading:orders', { ...OPEN, ...paper }),
    )
    expect(message).toContain('from a real Bitfinex account')
  })
})

describe('an order', () => {
  it('on paper goes to a pair for practising, and a real one never does', async () => {
    const { order, sent } = await start({ [SUBMIT]: yes })
    expect(await order(paper)).toMatchObject({ success: true, orderId: '5' })
    expect(await order()).toMatchObject({ success: true, orderId: '5' })
    expect(sent.map(({ body }) => body['symbol'])).toEqual([
      'tTESTBTC:TESTUSDT',
      'tBTCUST',
    ])
  })

  it('above 100,000 costs no more and brings no less than it says', async () => {
    const { order, sent } = await start({ [SUBMIT]: yes })
    await order({ price: '123456' })
    await order({ price: '123456', side: 'sell' })
    expect(sent.map(({ body }) => body['price'])).toEqual(['123450', '123460'])
  })

  it('that is refused says why in the words of Bitfinex', async () => {
    const { order } = await start({
      [SUBMIT]: () =>
        bitfinexNo(10001, 'Invalid order: not enough exchange balance'),
    })
    const { success, error } = await order()
    expect(success).toBe(false)
    expect(error).toContain('not enough exchange balance')
  })

  it('whose answer is lost is looked up before anybody says anything', async () => {
    const { order, sent, answers } = await start({
      [SUBMIT]: () => {
        throw new Error('the line went dead')
      },
    })
    answers['/auth/r/orders'] = () => [
      bitfinexRow({ id: 9, cid: Number(sent[0]?.body['cid']) }),
    ]
    expect(await order()).toMatchObject({ success: true, orderId: '9' })
    expect(sent).toHaveLength(1)
  })
})
