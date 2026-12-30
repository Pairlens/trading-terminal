// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * `orders-at-the-exit.test.ts` for what is not an exchange with a list of pairs:
 * the broker, the prediction markets, and every chain a wallet swaps on.
 *
 * Units go wrong here in a way of their own. A swap spends an amount of one of
 * two tokens, which depends on the side, in units that depend on the chain
 * (a dollar has 6 decimals on Ethereum and 18 on BSC). An outcome is bought in
 * contracts at a price in cents, and a NO is a YES sold.
 */
import { generateKeyPairSync } from 'node:crypto'
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  mock,
  test,
} from 'bun:test'
import { PluginManager } from '@pairlens/plugin-system'
import {
  alpacaMarketConnectorManifest,
  createAlpacaMarketConnectorPlugin,
  createJupiterDexConnectorPlugin,
  createKalshiMarketConnectorPlugin,
  createPolymarketMarketConnectorPlugin,
  jupiterDexConnectorManifest,
  kalshiMarketConnectorManifest,
  polymarketMarketConnectorManifest,
} from '@pairlens/plugins/all'
import * as evm from '@pairlens/plugins/evm-dex-connector'
import { EVM_CHAINS } from '@pairlens/plugins/evm-dex-connector/chains'
import {
  FAKE_PRICE,
  fakeInternet,
} from '@pairlens/plugins/test-utils/fake-internet'
import {
  HOLD_ID,
  NOT_HOLD_ID,
} from '@pairlens/plugins/test-utils/fake-polymarket'
import {
  account,
  botBuys,
  cancelAfterASwap,
  closeTheApp,
  openAWindow,
  openTheApp,
  placeWith,
  planBuys,
  readyPlan,
  refusal,
} from './from-the-app'
import type { SentOrder } from '@pairlens/plugins/test-utils/fake-internet'
import type { PluginFactory, PluginManifest } from '@pairlens/plugin-system'

import type { Mode } from './from-the-app'

openAWindow()
const { exchangeOrder, outcomeOrder, swapOrder } =
  await import('../terminal-order')
const { assistantOrder } = await import('@/lib/copilot/assistant-order')

const internet = fakeInternet()
const realFetch = globalThis.fetch
// The desktop app asks the internet through this one.
void mock.module('@tauri-apps/plugin-http', () => ({
  fetch: (input: string, init?: RequestInit) => globalThis.fetch(input, init),
}))

const WALLET = {
  // Anvil's first test account. Its key is printed in every tutorial.
  address: '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
  key: '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80',
}
const wallet = (address: string, chain: string) => ({
  walletId: 'wallet',
  address,
  chain,
  getPrivateKey: async () => WALLET.key,
})

const { privateKey: KALSHI_KEY } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
})

const CHAINS = Object.values(EVM_CHAINS)
const PLUGINS: Array<[PluginManifest, PluginFactory]> = [
  [alpacaMarketConnectorManifest, createAlpacaMarketConnectorPlugin],
  [kalshiMarketConnectorManifest, createKalshiMarketConnectorPlugin],
  [polymarketMarketConnectorManifest, createPolymarketMarketConnectorPlugin],
  [jupiterDexConnectorManifest, createJupiterDexConnectorPlugin],
  ...Object.values(evm)
    .filter((value): value is PluginManifest => 'capabilities' in value)
    .map((manifest): [PluginManifest, PluginFactory] => [
      manifest,
      evm.createEvmDexConnectorPlugin,
    ]),
]

/** One app with a paper and a live account at each, and one wallet. */
const app = new PluginManager()
const place = placeWith(app)

beforeAll(async () => {
  openTheApp()
  globalThis.fetch = internet.answer as typeof fetch
  for (const [manifest, create] of PLUGINS) {
    const chain = manifest.metadata?.['walletChain']
    const accounts = chain
      ? [
          wallet(
            chain === 'solana'
              ? 'So11111111111111111111111111111111111111112'
              : WALLET.address,
            String(chain),
          ),
        ]
      : (['paper', 'live'] as const).map((mode) => ({
          credentialId: account(mode).id,
          apiKey: 'key',
          apiSecret:
            manifest === kalshiMarketConnectorManifest ? KALSHI_KEY : 'secret',
          mode,
        }))
    await app.installPlugin(manifest, create)
    for (const signed of accounts) {
      await app.activatePlugin(manifest.id, { country: 'ES', ...signed })
    }
  }
})

afterEach(() => {
  internet.sent.length = 0
})

afterAll(async () => {
  closeTheApp()
  for (const [manifest] of PLUGINS) await app.uninstallPlugin(manifest.id)
  globalThis.fetch = realFetch
})

/** Everything that left, with the prices rounded to what a person typed. */
const heard = (market: string) =>
  internet.sent.map((order) => {
    expect(order.market).toBe(market)
    const { market: _, ...said } = order
    return {
      ...said,
      size: Number(said.size.toFixed(6)),
      ...(said.price === undefined
        ? {}
        : { price: Number(said.price.toFixed(6)) }),
    }
  })

type Said = Omit<SentOrder, 'market' | 'paper'>

describe('alpaca', () => {
  const market = 'alpaca'
  const pair = 'AAPL-USD'
  const shares = { size: 3, counts: 'coins' } as const
  const buy = { side: 'buy', type: 'market', ...shares } as const
  const sell = { side: 'sell', type: 'market', ...shares } as const

  const ticket =
    (
      typed: Pick<Parameters<typeof exchangeOrder>[0], 'side'> &
        Partial<Parameters<typeof exchangeOrder>[0]>,
    ) =>
    async (mode: Mode) =>
      refusal(
        await place(
          exchangeOrder({
            type: 'market',
            amount: '3',
            amountIn: 'base',
            ...typed,
            market,
            pair,
            account: account(mode),
          }),
        ),
      )

  const plan = (mode: Mode) =>
    planBuys(
      place,
      {
        market,
        pair,
        price: FAKE_PRICE,
        manifest: alpacaMarketConnectorManifest,
      },
      {
        workflow: readyPlan('bracket'),
        amount: { amount: '3', tgtCcy: 'base_ccy' },
        account: account(mode),
      },
    )

  const asks: Array<
    [string, (mode: Mode) => Promise<string | undefined>, Array<Said>]
  > = [
    ['the ticket buys 3 shares', ticket({ side: 'buy' }), [buy]],
    [
      'the ticket buys for 600',
      ticket({ side: 'buy', amount: '600', amountIn: 'quote' }),
      [{ ...buy, size: 600, counts: 'money' }],
    ],
    ['the ticket sells 3 shares', ticket({ side: 'sell' }), [sell]],
    [
      'the ticket bids 190 with 570',
      ticket({
        side: 'buy',
        type: 'limit',
        amount: '570',
        amountIn: 'quote',
        limitPrice: '190',
      }),
      [{ ...buy, type: 'limit', price: 190 }],
    ],
    [
      'the ticket sells if it falls to 180',
      ticket({ side: 'sell', type: 'stop', stopPrice: '180' }),
      [{ ...sell, waitsFor: 180 }],
    ],
    [
      'the assistant buys 3 shares',
      async (mode) => {
        const order = await assistantOrder(
          { market, pair, side: 'buy', type: 'market', size: 3 },
          account(mode),
          [],
        )
        return refusal(await place(order!))
      },
      [buy],
    ],
    [
      'a bot buys 3 shares',
      (mode) =>
        botBuys(
          place,
          { market, pair, price: FAKE_PRICE },
          3,
          account(mode).id,
        ),
      [buy],
    ],
    [
      'a plan buys 3 shares and rests both exits',
      plan,
      [buy, { ...sell, waitsFor: 194 }, { ...sell, type: 'limit', price: 210 }],
    ],
  ]

  describe.each(['live', 'paper'] as const)('%s', (mode) => {
    test.each(asks)('%s', async (_, send, says) => {
      expect(await send(mode)).toBeUndefined()
      expect(heard(market)).toEqual(
        says.map((order) => ({ ...order, paper: mode === 'paper' })),
      )
    })
  })
})

describe('prediction markets', () => {
  const YES = 'KXBTC-26DEC31-T100000'
  const NO = `${YES}-NO`
  const ten = { type: 'limit', size: 10, counts: 'contracts' } as const

  const bet = async (
    mode: Mode,
    order: Omit<Parameters<typeof outcomeOrder>[0], 'account'>,
  ) =>
    refusal(
      await place(
        outcomeOrder({
          ...order,
          account:
            order.market === 'polymarket'
              ? { id: 'wallet', mode: 'live' }
              : account(mode),
        }),
      ),
    )

  test.each(['live', 'paper'] as const)('kalshi, %s', async (mode) => {
    const bid = { market: 'kalshi', type: 'limit', contracts: '10' } as const
    const paper = mode === 'paper'
    const order = { ...bid, price: 0.4 }
    expect(await bet(mode, { ...order, pair: YES, side: 'buy' })).toBe(
      undefined,
    )
    expect(await bet(mode, { ...order, pair: YES, side: 'sell' })).toBe(
      undefined,
    )
    expect(await bet(mode, { ...order, pair: NO, side: 'buy' })).toBe(undefined)
    expect(heard('kalshi')).toEqual([
      { ...ten, paper, outcome: YES, side: 'buy', price: 0.4 },
      { ...ten, paper, outcome: YES, side: 'sell', price: 0.4 },
      // A NO at 40 cents is the YES sold at 60.
      { ...ten, paper, outcome: YES, side: 'sell', price: 0.6 },
    ])
  })

  test.each(['live', 'paper'] as const)(
    'the assistant counts contracts on kalshi, %s',
    async (mode) => {
      const order = await assistantOrder(
        {
          market: 'kalshi',
          pair: YES,
          side: 'buy',
          type: 'limit',
          size: 10,
          price: 0.4,
        },
        account(mode),
        [{ marketId: 'kalshi', assetClasses: ['prediction'] }],
      )
      expect(refusal(await place(order!))).toBeUndefined()
      expect(heard('kalshi')).toEqual([
        {
          ...ten,
          paper: mode === 'paper',
          outcome: YES,
          side: 'buy',
          price: 0.4,
        },
      ])
    },
  )

  test('polymarket', async () => {
    const market = 'polymarket'
    // Somebody opens the event, which is what teaches the app its outcomes.
    const found = (await app.execute(
      'market-data:discovery:search',
      { query: 'fed' },
      { market },
    )) as { items: Array<{ symbol: string; outcome: string }> }
    const pairOf = (outcome: string) =>
      found.items.find((item) => item.outcome === outcome)!.symbol

    const order = { market, contracts: '10' } as const
    const limit = { ...order, type: 'limit', price: 0.4 } as const
    expect(
      await bet('live', { ...limit, pair: pairOf('Yes'), side: 'buy' }),
    ).toBeUndefined()
    expect(
      await bet('live', { ...limit, pair: pairOf('No'), side: 'sell' }),
    ).toBeUndefined()
    expect(
      await bet('live', {
        ...order,
        type: 'market',
        pair: pairOf('Yes'),
        side: 'buy',
      }),
    ).toBeUndefined()
    const [bought, sold, taken] = heard(market)
    expect(bought).toEqual({
      ...ten,
      paper: false,
      outcome: HOLD_ID,
      side: 'buy',
      price: 0.4,
    })
    expect(sold).toEqual({
      ...ten,
      paper: false,
      outcome: NOT_HOLD_ID,
      side: 'sell',
      price: 0.4,
    })
    // Money leaves for a purchase at market: what ten cost at the best price,
    // 41 cents. Its worst price is a little above, and there it buys fewer.
    const { size, price, ...asked } = taken
    expect(asked).toEqual({
      paper: false,
      type: 'market',
      counts: 'contracts',
      outcome: HOLD_ID,
      side: 'buy',
    })
    expect(size * price!).toBeCloseTo(10 * 0.41, 4)
    expect(price).toBeCloseTo(0.45, 4)
  })
})

describe.each([
  {
    market: 'jupiter',
    pair: 'SOL-USDC',
    manifest: jupiterDexConnectorManifest,
  },
  ...CHAINS.map(({ market, nativeSymbol, quote }) => ({
    market,
    pair: `W${nativeSymbol}-${quote.symbol}`,
    manifest: PLUGINS.find(
      ([{ metadata }]) => metadata?.['market'] === market,
    )?.[0] as PluginManifest,
  })),
])('a wallet on $market', ({ market, pair, manifest }) => {
  const swap = async (
    typed: Pick<Parameters<typeof swapOrder>[0], 'side' | 'amount'> &
      Partial<Parameters<typeof swapOrder>[0]>,
  ) =>
    refusal(
      await place(
        swapOrder({
          type: 'market',
          amountIn: 'base',
          lastPrice: FAKE_PRICE,
          slippageBps: 50,
          ...typed,
          market,
          pair,
          walletId: 'wallet',
        }),
      ),
    )
  const buy = {
    paper: false,
    side: 'buy',
    type: 'market',
    size: 600,
    counts: 'money',
    slippageBps: 50,
  } as const
  const sell = { ...buy, side: 'sell', size: 3, counts: 'coins' } as const
  const { slippageBps: _, ...rests } = { ...sell, type: 'limit' } as const

  test.each([
    ['buys for 600', { side: 'buy', amount: '600', amountIn: 'quote' }, buy],
    ['buys 3', { side: 'buy', amount: '3' }, buy],
    ['sells 3', { side: 'sell', amount: '3' }, sell],
    ['sells for 600', { side: 'sell', amount: '600', amountIn: 'quote' }, sell],
    [
      'bids 190 for 3',
      { side: 'buy', type: 'limit', amount: '3', limitPrice: '190' },
      { ...rests, side: 'buy', price: 190 },
    ],
    [
      'offers 3 at 210',
      { side: 'sell', type: 'limit', amount: '3', limitPrice: '210' },
      { ...rests, price: 210 },
    ],
  ] as const)('%s', async (_, typed, says) => {
    expect(await swap(typed)).toBeUndefined()
    expect(heard(market)).toEqual([says])
  })

  test('a plan bids twice below the price', async () => {
    expect(
      await planBuys(
        place,
        { market, pair, price: FAKE_PRICE, manifest },
        {
          workflow: readyPlan('ladder-entry'),
          amount: { amount: '6', tgtCcy: 'base_ccy' },
          account: { walletId: 'wallet', slippageBps: 50 },
        },
      ),
    ).toBeUndefined()
    expect(heard(market)).toEqual([
      { ...rests, side: 'buy', price: 198 },
      { ...rests, side: 'buy', price: 195 },
    ])
  })
})

test.each([
  ['alpaca', 'AAPL-USD'],
  ['kalshi', 'KXBTC-26DEC31-T100000'],
  ['polymarket', HOLD_ID],
])(
  'an order waiting at %s can be cancelled after a swap',
  async (market, pair) => {
    const orderId = '1234567890'
    const asked: Array<string> = []
    globalThis.fetch = (async (input, init) => {
      const request = new Request(input, init)
      asked.push(`${request.url} ${await request.clone().text()}`)
      return internet.answer(request)
    }) as typeof fetch
    try {
      await cancelAfterASwap(app, { market, pair, orderId })
    } finally {
      globalThis.fetch = internet.answer as typeof fetch
    }
    const cancelled = asked.filter((request) => request.includes(orderId))
    expect(cancelled).toHaveLength(1)
    expect(new URL(cancelled[0].split(' ')[0]).host).toContain(market)
  },
)
