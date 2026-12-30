// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * OKX through its two connectors, on one key. What an order looks like is in
 * `orders-on-the-wire.test.ts`; here is everything around it.
 */
import { afterEach, describe, expect, it } from 'bun:test'
import { isPlatformRestrictedError } from '@pairlens/market-engine/errors'
import {
  createOkxFuturesMarketConnectorPlugin,
  createOkxMarketConnectorPlugin,
  okxFuturesMarketConnectorManifest,
  okxMarketConnectorManifest,
} from '../okx'
import {
  OKX_ACCOUNT,
  OKX_SPOT,
  OKX_SWAP,
  OKX_X_PERP,
  fakeOkx,
  okxDone,
  okxNo,
} from '../../test-utils/fake-okx'
import type { OkxAnswer } from '../../test-utils/fake-okx'
import type { MarketsStorage } from '../kept-markets'
import type { CapabilityId } from '@pairlens/plugin-system/types'

// As long as a real one, which has 8 characters at least.
const KEY = { ...OKX_ACCOUNT, passphrase: 'my own passphrase' }
const T = '1798568159183'
const HOUR = 3_600_000

let over: Array<() => unknown> = []
afterEach(async () => {
  for (const end of over) await end()
  over = []
})
const until = async (is: () => boolean) => {
  for (let i = 0; i < 400 && !is(); i++) await Bun.sleep(5)
}

const VENUES = {
  okx: {
    create: createOkxMarketConnectorPlugin,
    manifest: okxMarketConnectorManifest,
    pair: 'BTC-USDT',
  },
  'okx-futures': {
    create: createOkxFuturesMarketConnectorPlugin,
    manifest: okxFuturesMarketConnectorManifest,
    pair: 'BTC-USDT-USDT',
  },
}

async function start(
  market: keyof typeof VENUES,
  answers: Record<string, OkxAnswer> = {},
  {
    country = 'ES',
    entity = '',
    isWebPage = false,
    storage = { read: async () => null, write: async () => {} },
  }: {
    country?: string
    entity?: string
    isWebPage?: boolean
    storage?: MarketsStorage
  } = {},
) {
  const net = fakeOkx(answers)
  const { create, manifest, pair } = VENUES[market]
  const plugin = create(manifest, {
    network: { ...net.network, isWebPage },
    storage,
  })
  over.push(() => plugin.destroy?.())
  for (const mode of ['live', 'paper'] as const) {
    await plugin.initialize?.({
      ...KEY,
      entity,
      credentialId: mode,
      mode,
      country,
    })
  }
  const about = (capability: CapabilityId, params: object) => ({
    capability,
    params: { credentialId: 'live', ...params },
    context: { pair, market, timeframe: '1m', mode: 'live' as const, country },
  })
  const ask = (capability: CapabilityId, params: object = {}) =>
    plugin.execute(about(capability, params)) as Promise<any>
  return {
    ...net,
    ask,
    order: (order: object) =>
      ask('trading:orders', {
        action: 'place',
        market,
        pair,
        mode: 'live',
        side: 'buy',
        type: 'limit',
        size: '3',
        price: '59000',
        tgtCcy: market === 'okx' ? 'base_ccy' : 'contracts',
        ...order,
      }),
    listen: (capability: CapabilityId, params: object = {}) => {
      const heard: Array<any> = []
      const stop = plugin.subscribe!(about(capability, params), (said) =>
        heard.push(said),
      )
      over.push(stop)
      return heard
    },
  }
}

const row = {
  instId: 'BTC-USDT',
  ordId: '7',
  clOrdId: '',
  side: 'buy',
  ordType: 'limit',
  px: '59000',
  sz: '3',
  tgtCcy: '',
  accFillSz: '0',
  avgPx: '',
  fee: '0',
  feeCcy: 'BTC',
  reduceOnly: 'false',
  state: 'live',
  cTime: T,
  uTime: T,
}
const perpRow = { ...row, instId: 'BTC-USDT-SWAP', ordId: '8' }
const money = okxDone({
  details: [{ ccy: 'USDT', eq: '120', availBal: '100', availEq: '' }],
})

describe('one key in both connectors', () => {
  const lists = {
    '/trade/orders-pending': okxDone(row, perpRow),
    '/trade/orders-algo-pending': okxDone(),
    '/trade/orders-history': okxDone(),
    '/trade/orders-algo-history': okxDone(),
    '/account/balance': money,
  }

  it.each([
    ['okx', '7', 'BTC-USDT'],
    ['okx-futures', '8', 'BTC-USDT-USDT'],
  ] as const)('%s lists its own order only', async (market, orderId, pair) => {
    const { ask } = await start(market, lists)
    const { open } = await ask('trading:orders', { action: 'list' })
    expect(open).toHaveLength(1)
    expect(open[0]).toMatchObject({ orderId, pair })
  })

  it.each([
    ['okx', '7'],
    ['okx-futures', '8'],
  ] as const)('%s hears of its own order only', async (market, orderId) => {
    const { listen, sockets } = await start(market, lists)
    const heard = listen('trading:orders')
    await until(() => sockets.length === 2)
    for (const { url, says, sent } of sockets) {
      await until(() => sent.length > 0)
      expect(sent[0].op).toBe('login')
      says({ event: 'login', code: '0', msg: '' })
      await until(() => sent.length > 1)
      const channel = url.endsWith('/private') ? 'orders' : 'orders-algo'
      expect(sent[1].args).toEqual([{ channel, instType: 'ANY' }])
      says({ event: 'subscribe', arg: { channel, instType: 'ANY' } })
    }
    const filled = { state: 'filled', accFillSz: '3', avgPx: '58990' }
    sockets
      .find(({ url }) => url.endsWith('/private'))
      ?.says({
        arg: { channel: 'orders', instType: 'ANY', uid: '1' },
        data: [
          { ...row, ...filled },
          { ...perpRow, ...filled },
        ],
      })
    const orders = () => heard.filter(({ type }) => type !== 'feed')
    await until(() =>
      orders().some((said) => JSON.stringify(said).includes('filled')),
    )
    const text = JSON.stringify(orders())
    expect(text).toContain(`"orderId":"${orderId}"`)
    expect(text).not.toContain(`"orderId":"${orderId === '7' ? '8' : '7'}"`)
  })

  it('says that the money of futures is the money of spot', async () => {
    const spot = await start('okx', lists)
    const perps = await start('okx-futures', lists)
    const [coins] = await spot.ask('trading:balances')
    expect(coins).toMatchObject({ currency: 'USDT', available: '100' })
    expect(coins.sameAsSpot).toBeUndefined()
    expect(await perps.ask('trading:balances')).toEqual([
      { ...coins, sameAsSpot: true },
    ])
  })
})

describe('the futures of an account in Europe', () => {
  const PAIR = 'BTC-USD-USD'

  it('are ordered under the name OKX has for them, from its own company', async () => {
    const { order, sent } = await start('okx-futures', {
      '/trade/order': okxDone({ sCode: '0', sMsg: '', ordId: '7' }),
    })
    expect(await order({ pair: PAIR })).toMatchObject({ success: true })
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({
      host: 'eea.okx.com',
      body: { instId: OKX_X_PERP.instId, tdMode: 'cross', sz: '3' },
    })
  })

  it('are positions, and say what they are paid with', async () => {
    const money = (ccy: string) => ({
      ccy,
      eq: '100',
      availBal: '100',
      availEq: '100',
    })
    const { ask } = await start('okx-futures', {
      '/account/positions': okxDone({
        instId: OKX_X_PERP.instId,
        instType: 'FUTURES',
        posSide: 'net',
        mgnMode: 'cross',
        pos: '-3',
      }),
      '/account/balance': okxDone({ details: [money('EUR'), money('USDC')] }),
      '/account/config': okxDone({ settleCcy: 'USDC' }),
    })
    expect(await ask('trading:positions')).toMatchObject([
      { pair: PAIR, side: 'short', contracts: 3 },
    ])
    const [euros, dollars] = await ask('trading:balances')
    expect(euros.settles).toBeUndefined()
    expect(dollars).toMatchObject({ currency: 'USDC', settles: 'USD' })
  })
})

describe('which of its three companies', () => {
  const HOSTS = [
    ['ES', '', 'eea.okx.com', 'wseea.okx.com'],
    ['US', '', 'us.okx.com', 'wsus.okx.com'],
    ['AU', '', 'us.okx.com', 'wsus.okx.com'],
    ['AR', '', 'www.okx.com', 'ws.okx.com'],
    ['', '', 'www.okx.com', 'ws.okx.com'],
    // The account says where it is, wherever its owner lives now.
    ['ES', 'us', 'us.okx.com', 'wsus.okx.com'],
    ['US', 'eea', 'eea.okx.com', 'wseea.okx.com'],
    ['DE', 'global', 'www.okx.com', 'ws.okx.com'],
  ]
  it.each(HOSTS)(
    'somebody in "%s" with an account at "%s" trades on %s',
    async (country, entity, host, socket) => {
      const { ask, asked, listen, sockets, order } = await start(
        'okx',
        { '/account/balance': money },
        { country, entity },
      )
      await ask('trading:balances')
      await order({})
      const signed = asked.filter(({ headers }) => headers['ok-access-key'])
      expect(signed.length).toBeGreaterThan(1)
      expect(new Set(signed.map((each) => each.host))).toEqual(new Set([host]))
      // What anybody may read is the same at all three.
      const free = asked.filter(({ headers }) => !headers['ok-access-key'])
      expect(new Set(free.map((each) => each.host))).toEqual(
        new Set(['www.okx.com']),
      )
      listen('trading:orders')
      await until(() => sockets.length === 2)
      expect(new Set(sockets.map(({ url }) => new URL(url).host))).toEqual(
        new Set([socket]),
      )
    },
  )

  it('a paper order is marked, and goes to the same one', async () => {
    const { order, sent } = await start('okx')
    await order({ mode: 'paper', credentialId: 'paper' })
    expect(sent).toHaveLength(1)
    expect(sent[0].host).toBe('eea.okx.com')
    expect(sent[0].headers['x-simulated-trading']).toBe('1')
  })

  it('a key of another one is told where to look', async () => {
    const { ask, order } = await start('okx', {
      '/account/balance': () =>
        Response.json(
          { code: '50119', msg: "API key doesn't exist", data: [] },
          { status: 401 },
        ),
      '/trade/order': okxNo('50119', "API key doesn't exist"),
    })
    const failed = await ask('trading:balances').catch((error: Error) => error)
    for (const said of [failed.message, (await order({})).error]) {
      expect(said).toContain('rejected this API key on eea.okx.com')
      expect(said).toContain('under "OKX account entity"')
    }
  })

  it('a web page is told that an account in Europe needs the app', async () => {
    const answers = { '/account/balance': money }
    const europe = await start('okx', answers, { isWebPage: true })
    const no = await europe.ask('trading:balances').catch((error) => error)
    expect(isPlatformRestrictedError(no)).toBe(true)
    expect(no.message).toStartWith(
      'OKX lets no web page into its European accounts.',
    )
    expect(europe.asked).toEqual([])

    const other = await start('okx', answers, {
      isWebPage: true,
      country: 'AR',
    })
    expect(await other.ask('trading:balances')).toHaveLength(1)
  })
})

describe('an order', () => {
  it('sells for no exits, because the coins are gone', async () => {
    const { order, sent } = await start('okx')
    const { success, error } = await order({
      side: 'sell',
      exits: { stopPrice: '65000' },
    })
    expect(success).toBe(false)
    expect(error).toContain('Only a buy can bring')
    expect(sent).toEqual([])
  })

  it('never costs more or gets bigger by a digit', async () => {
    const { order, sent } = await start('okx')
    await order({ size: '0.0123456789', price: '59000.17' })
    await order({ side: 'sell', price: '59000.12' })
    await order({
      type: 'market',
      price: undefined,
      size: '250.128',
      tgtCcy: 'quote_ccy',
    })
    expect(sent.map(({ body }) => [body['px'], body['sz']])).toEqual([
      ['59000.1', '0.01234'],
      ['59000.2', '3'],
      [undefined, '250.1'],
    ])
  })

  it('never shows the secret or the passphrase of a key', async () => {
    const { apiSecret, passphrase } = KEY
    const { order } = await start('okx', {
      '/trade/order': okxNo('51000', `bad ${apiSecret} and ${passphrase}`),
    })
    const { error } = await order({})
    expect(error).toContain('bad')
    expect(error).not.toContain(apiSecret)
    expect(error).not.toContain(passphrase)
  })
})

describe('prices', () => {
  it('of all coins come in one answer, without what is closed', async () => {
    const shut = { ...OKX_SPOT, instId: 'OLD-USDT', baseCcy: 'OLD' }
    const { ask } = await start('okx', {
      '/public/instruments': okxDone(OKX_SPOT, { ...shut, state: 'suspend' }),
      '/market/tickers': okxDone(
        ...['BTC-USDT', 'OLD-USDT', 'NEW-USDT'].map((instId) => ({
          instId,
          instType: 'SPOT',
          last: '110',
          open24h: '100',
          volCcy24h: '5000',
          ts: T,
        })),
      ),
    })
    expect(await ask('market-data:ticker-snapshot')).toEqual({
      market: 'okx',
      tickers: [
        { symbol: 'BTC-USDT', price: 110, change24h: 10, volume24h: 5000 },
      ],
      ts: expect.any(Number),
    })
  })

  it('of a coin and of its future are never mixed up', async () => {
    const candles = (market: 'okx' | 'okx-futures', pair: string) =>
      start(market, { '/market/candles': okxDone() }).then(
        async ({ ask, asked }) => {
          await ask('market-data:history', { pair, timeframe: '1h' }).catch(
            () => {},
          )
          return asked
            .filter(({ path }) => path === '/market/candles')
            .map(({ query }) => query['instId'])
        },
      )
    expect(await candles('okx', 'BTC-USDT')).toEqual(['BTC-USDT'])
    expect(await candles('okx', 'BTC-USDT-USDT')).toEqual([])
    expect(await candles('okx-futures', 'BTC-USDT-USDT')).toEqual([
      'BTC-USDT-SWAP',
    ])
    expect(await candles('okx-futures', 'BTC-USDT')).toEqual([])
  })
})

describe('history', () => {
  it('lets a chart go before the small lines of a list', async () => {
    const { ask, asked } = await start('okx')
    const history = (limit: number, canWait?: boolean) =>
      ask('market-data:history', {
        pair: 'BTC-USDT',
        timeframe: '1h',
        limit,
        canWait,
      })
    await history(10)
    const lines = [11, 12, 13, 14, 15].map((limit) => history(limit, true))
    await Promise.all([...lines, history(100)])
    const limits = asked
      .filter(({ path }) => path === '/market/candles')
      .map(({ query }) => Number(query['limit']))
    expect(limits).toHaveLength(7)
    expect(limits.indexOf(100)).toBeLessThan(limits.indexOf(12))
  })
})

describe('open interest', () => {
  const answers = {
    '/rubik/stat/contracts/open-interest-history': okxDone(
      [String(24 * HOUR), '150', '0', '0'],
      [String(23 * HOUR), '120', '0', '0'],
      ['0', '100', '0', '0'],
    ),
    '/public/open-interest': okxDone({ instId: 'BTC-USDT-SWAP', oi: '150' }),
  }
  const question = {
    action: 'open-interest',
    pairs: ['BTC-USDT-USDT'],
    history: true,
  }

  it('comes with its last day', async () => {
    const { ask } = await start('okx-futures', answers)
    const { entries } = await ask('market-data:funding', question)
    expect(entries).toHaveLength(1)
    expect(entries[0].change24h).toBeCloseTo(0.5)
    expect(entries[0].hourly).toHaveLength(3)
  })

  it('is asked for all contracts together', async () => {
    const { ask, asked } = await start('okx-futures')
    const { entries } = await ask('market-data:funding', {
      action: 'open-interest',
      pairs: ['BTC-USDT-USDT'],
    })
    expect(entries).toHaveLength(1)
    const questions = asked.filter(({ path }) => path.endsWith('open-interest'))
    expect(questions.map(({ query }) => query['instId'])).toEqual([undefined])
  })

  it('comes without it in a web page, which may not read that', async () => {
    const { ask, asked } = await start('okx-futures', answers, {
      isWebPage: true,
    })
    const { entries } = await ask('market-data:funding', question)
    expect(entries[0].change24h ?? null).toBeNull()
    expect(asked.some(({ path }) => path.includes('rubik'))).toBe(false)
  })
})

describe('its lists of markets', () => {
  it('are kept apart, one for each kind', async () => {
    const kept = new Map<string, any>()
    const storage: MarketsStorage = {
      read: async (exchange, kind) => kept.get(`${exchange}:${kind}`) ?? null,
      write: async (exchange, kind, list) => {
        kept.set(`${exchange}:${kind}`, list)
      },
    }
    const answers = {
      '/public/instruments': okxDone(OKX_SPOT, OKX_SWAP),
      '/account/balance': money,
    }
    for (const market of ['okx', 'okx-futures'] as const) {
      const { order } = await start(market, answers, { storage })
      await order({})
    }
    await until(() => kept.size === 2)
    expect([...kept.keys()].sort()).toEqual(['okx:perp', 'okx:spot'])
  })
})
