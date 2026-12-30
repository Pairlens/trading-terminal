// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Bitvavo through its connector. What an order looks like is in
 * `bitvavo-same-as-ccxt.test.ts`; here is everything around it.
 */
import { afterEach, describe, expect, it } from 'bun:test'
import {
  bitvavoMarketConnectorManifest,
  createBitvavoMarketConnectorPlugin,
} from '../bitvavo'
import {
  BITVAVO_ACCOUNT,
  bitvavoNo,
  bitvavoTook,
  fakeBitvavo,
} from '../../test-utils/fake-bitvavo'
import type { ExchangeAnswer } from '../../test-utils/fake-exchange'
import type { CapabilityId } from '@pairlens/plugin-system/types'

let over: Array<() => unknown> = []
afterEach(async () => {
  for (const end of over) await end()
  over = []
})

const market = 'bitvavo'

async function start(
  answers: Record<string, ExchangeAnswer> = {},
  { isWebPage = false, country = 'ES', mode = 'live' } = {},
) {
  const net = fakeBitvavo(answers)
  const plugin = createBitvavoMarketConnectorPlugin(
    bitvavoMarketConnectorManifest,
    {
      network: { ...net.network, isWebPage },
      storage: { read: async () => null, write: async () => {} },
    },
  )
  over.push(() => plugin.destroy?.())
  await plugin.initialize?.({
    ...BITVAVO_ACCOUNT,
    credentialId: 'mine',
    mode,
    country,
  })
  const ask = (
    capability: CapabilityId,
    params: object = {},
    pair = 'BTC-EUR',
  ) =>
    plugin.execute({
      capability,
      params: { credentialId: 'mine', ...params },
      context: { pair, market, timeframe: '1m', mode: 'live', country },
    }) as Promise<any>
  return {
    ...net,
    ask,
    order: (order: object = {}) =>
      ask('trading:orders', {
        action: 'place',
        market,
        pair: 'BTC-EUR',
        mode,
        side: 'buy',
        type: 'limit',
        size: '0.02',
        price: '59000',
        tgtCcy: 'base_ccy',
        ...order,
      }),
  }
}

const refusal = (promise: Promise<unknown>): Promise<Error> =>
  promise.then(
    () => {
      throw new Error('it was not refused')
    },
    (error: Error) => error,
  )

const TAKES = { privateCreateOrder: bitvavoTook('77') }

describe('in a web page', () => {
  it('has prices, money and orders', async () => {
    const { ask, order } = await start(TAKES, { isWebPage: true })
    expect(
      await ask('market-data:history', { timeframe: '1m' }),
    ).not.toHaveLength(0)
    expect(await ask('trading:balances')).toEqual([
      expect.objectContaining({ currency: 'EUR', available: '900' }),
    ])
    expect(await order()).toMatchObject({ success: true, orderId: '77' })
  })

  // A page may read its addresses, but not send a key to one.
  it('says a key over the connection and nowhere else', async () => {
    const { ask, asked } = await start(TAKES, { isWebPage: true })
    await ask('trading:balances')
    await ask('trading:orders', { action: 'list' })
    const headers = asked.map((each) => JSON.stringify(each))
    expect(headers.join()).not.toContain(BITVAVO_ACCOUNT.apiKey)
  })
})

describe('the prices of every pair', () => {
  it('come in one answer', async () => {
    const { ask } = await start()
    const { tickers } = await ask('market-data:ticker-snapshot')
    expect(tickers).toEqual([
      expect.objectContaining({ symbol: 'BTC-EUR', price: 60_000 }),
      expect.objectContaining({ symbol: 'ETH-EUR', price: 60_000 }),
      expect.objectContaining({ symbol: 'USDC-EUR', price: 0.94 }),
    ])
  })
})

describe('a stop', () => {
  it('is offered in the app and in a web page', () => {
    expect(bitvavoMarketConnectorManifest.metadata).toMatchObject({
      triggerOrders: true,
    })
  })
})

describe('a key', () => {
  it.each([
    [304, 'Request too old.', 'The clock of this computer is off'],
    [305, 'No active API key found.', 'whether it is active'],
    [306, 'No active API key found.', 'sent an email to confirm it'],
    [307, 'IP not allowed.', 'tied to other IP addresses'],
    [309, 'Signature invalid.', 'The secret does not belong to this key'],
    [311, 'No view permission.', 'needs the permission "View access"'],
  ])('that Bitvavo refuses with %d says what to do', async (code, no, what) => {
    const { ask } = await start({ authenticate: bitvavoNo(code, no) })
    const said = await refusal(ask('trading:balances'))
    expect(said.message).toContain(no)
    expect(said.message).toContain(what)
    expect(said.message).not.toContain(BITVAVO_ACCOUNT.apiSecret)
  })
})

describe('on paper', () => {
  // Bitvavo has nowhere to practise and looks no order over.
  it('says that there is no such thing, and sends nothing', async () => {
    const { ask, order, sent, sockets } = await start(TAKES, { mode: 'paper' })
    const says = 'Bitvavo has no paper trading environment'
    const said = await refusal(ask('trading:balances', { mode: 'paper' }))
    expect(said.message).toContain(says)
    const { success, error } = await order()
    expect(success).toBe(false)
    expect(error).toContain(says)
    expect(sent).toEqual([])
    expect(sockets).toEqual([])
  })
})

describe('an order', () => {
  it('that is refused keeps the words of Bitvavo', async () => {
    const { order } = await start({
      privateCreateOrder: bitvavoNo(216, 'You do not have sufficient balance.'),
    })
    const { success, error } = await order()
    expect(success).toBe(false)
    expect(error).toContain('You do not have sufficient balance.')
  })

  // Nobody may be shut in with what they have there.
  it.each(['US', 'GB', 'ES'])(
    'that sells goes out from %s',
    async (country) => {
      const { order } = await start(TAKES, { country })
      expect(await order({ side: 'sell', price: '61000' })).toMatchObject({
        success: true,
        orderId: '77',
      })
    },
  )
})
