// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * No connector sends an order it had to guess about.
 *
 * Each of them used to fill in what an order left out. The mode was the
 * account's, so an assistant order confirmed as paper went out live whenever
 * the connected account was live. The wallet connectors never read the mode,
 * and with no `walletId` they used the first wallet. No unit meant coins, so
 * 1000 DOGE became 1000 contracts. A trigger that could not be read was
 * dropped, so a stop loss became a sale at market.
 *
 * The sweep walks every built-in plugin that places orders, so a new connector
 * is held to this without anyone remembering to add it here.
 */
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import { refusePaperOnLive } from '@pairlens/market-engine/order-request'
import * as plugins from '../index'
import { createCexConnectorPlugin } from '../cex-connector'
import * as evm from '../evm-dex-connector'
import { marketOf } from '../test-utils/order'
import type { OrderParams, OrderResult } from '@pairlens/market-engine/types'
import type {
  PluginExecuteParams,
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'

type Factory = (manifest: PluginManifest) => PluginInstance

const exported = plugins as unknown as Record<string, unknown>

/**
 * Every plugin that trades: `fooManifest` with its `createFooPlugin`. The EVM
 * swap connectors are one factory over a manifest per chain.
 */
const TRADING = Object.entries({ ...exported, ...evm }).flatMap(
  ([name, value]) => {
    const stem = /^(.+)Manifest$/.exec(name)?.[1]
    if (!stem) return []
    const manifest = value as PluginManifest
    if (!manifest.capabilities.some((c) => c.id === 'trading:orders')) return []
    const factory =
      name in evm
        ? evm.createEvmDexConnectorPlugin
        : exported[`create${stem[0].toUpperCase()}${stem.slice(1)}Plugin`]
    return [{ manifest, factory: factory as Factory | undefined }]
  },
)

const touched = { keys: 0, fetches: [] as Array<string> }
const realFetch = globalThis.fetch

beforeEach(() => {
  touched.keys = 0
  touched.fetches = []
  globalThis.fetch = (async (input: unknown) => {
    touched.fetches.push(String(input))
    throw new Error('network is off in this test')
  }) as unknown as typeof fetch
})

afterEach(() => {
  globalThis.fetch = realFetch
})

const NFT_CONTRACT = '0x00000000000000000000000000000000000000c1'

/** An order this connector would try to send, whole: nothing to guess. */
function wholeOrder(plugin: PluginInstance): Record<string, unknown> {
  const family = String(plugin.manifest.metadata?.['family'])
  const counts =
    family === 'cex-futures' || family === 'predictions'
      ? 'contracts'
      : 'base_ccy'
  const nft = family === 'nfts'
  return {
    action: 'place',
    // The NFT connector serves several chains, and its orders name one.
    market: nft ? 'ethereum' : marketOf(plugin),
    pair: nft
      ? NFT_CONTRACT
      : family === 'cex-futures'
        ? 'ETH-USDT-USDT'
        : family === 'equities'
          ? 'AAPL-USD'
          : 'ETH-USDT',
    side: 'buy',
    type: 'limit',
    size: '1',
    tgtCcy: counts,
    price: family === 'predictions' ? '0.4' : '1400',
    mode: 'live',
    credentialId: 'account',
    walletId: 'account',
  }
}

const execute = (plugin: PluginInstance, params: Record<string, unknown>) =>
  plugin.execute({
    capability: 'trading:orders',
    context: {
      market: String(params['market'] ?? ''),
      pair: 'ETH-USDT',
      timeframe: '',
      country: 'AR',
    },
    params,
  } as unknown as PluginExecuteParams) as Promise<OrderResult>

async function connect(
  { manifest, factory }: (typeof TRADING)[number],
  mode: 'paper' | 'live' = 'live',
  id = 'account',
): Promise<PluginInstance> {
  const plugin = factory!(manifest)
  await provision(plugin, id, mode)
  touched.fetches = []
  return plugin
}

async function provision(
  plugin: PluginInstance,
  id: string,
  mode: 'paper' | 'live',
) {
  await plugin.initialize?.({
    credentialId: id,
    apiKey: 'test',
    apiSecret: 'test',
    passphrase: 'test',
    mode,
    country: 'AR',
  })
  await plugin.initialize?.({
    walletId: id,
    address: '0x000000000000000000000000000000000000dEaD',
    getPrivateKey: async () => {
      touched.keys++
      return null
    },
  })
}

/**
 * What a place in the app can forget or get wrong, and what the refusal has to
 * say about it. `undefined` leaves the field out.
 */
const UNCLEAR: Array<[string, Record<string, unknown>, RegExp]> = [
  ['paper on a live account', { mode: 'paper' }, /trades live/],
  ['no mode', { mode: undefined }, /paper or live/],
  ['an unknown mode', { mode: 'demo' }, /paper or live/],
  ['no side', { side: undefined }, /buy or a sell/],
  ['no type', { type: undefined }, /market and limit/],
  ['no unit', { tgtCcy: undefined }, /what its size/],
  ['no size', { size: undefined }, /size above zero/],
  ['a size of zero', { size: '0' }, /size above zero/],
  ['a limit order with no price', { price: undefined }, /limit price/],
  ['no pair', { pair: undefined }, /what to trade/],
  ['another exchange', { market: 'elsewhere' }, /elsewhere/],
  ['a field nobody reads', { stopPrice: '1300' }, /'stopPrice'/],
  [
    'a trigger nobody can read',
    { trigger: { triggerPrice: '1300' } },
    /trigger/,
  ],
]

/** Options that only some exchanges act on. The rest must refuse them. */
const OPTIONS: Array<[string, Record<string, unknown>, Array<string>]> = [
  ['reduceOnly', { reduceOnly: true }, ['cex-futures']],
  ['leverage', { leverage: 5 }, ['cex-futures']],
  ['extendedHours', { extendedHours: true }, ['equities']],
  [
    'trigger',
    { trigger: { triggerPrice: '1300', triggerType: 'sl' } },
    ['cex-spot', 'cex-futures', 'equities'],
  ],
]

describe('an order somebody would have to guess about', () => {
  it('finds the connectors to check', () => {
    const ids = TRADING.map((entry) => entry.manifest.id)
    expect(ids.length).toBeGreaterThan(20)
    expect(ids).toContain('okx-market-connector')
    expect(ids).toContain('alpaca-market-connector')
    expect(ids).toContain('jupiter-dex-connector')
    expect(ids).toContain('ethereum-dex-connector')
    for (const { manifest, factory } of TRADING) {
      expect(typeof factory, manifest.id).toBe('function')
    }
  })

  for (const entry of TRADING) {
    const { manifest } = entry
    const family = String(manifest.metadata?.['family'])

    it(`${manifest.id} sends none of them`, async () => {
      const plugin = await connect(entry)
      const whole = wholeOrder(plugin)
      for (const [name, change, says] of UNCLEAR) {
        const result = await execute(plugin, { ...whole, ...change }).catch(
          (error: unknown) => ({ success: false, error: String(error) }),
        )
        expect(result.success, name).toBe(false)
        expect(result.error, name).toMatch(says)
      }
      for (const [name, option, families] of OPTIONS) {
        if (families.includes(family)) continue
        const result = await execute(plugin, { ...whole, ...option })
        expect(result.error, name).toContain(`cannot act on '${name}'`)
      }
      expect(touched.keys).toBe(0)
      expect(touched.fetches).toEqual([])
      await plugin.destroy?.()
    })

    it(`${manifest.id} does not pick an account`, async () => {
      const plugin = await connect(entry)
      await provision(plugin, 'another', 'live')
      touched.fetches = []
      const result = await execute(plugin, {
        ...wholeOrder(plugin),
        credentialId: undefined,
        walletId: undefined,
      })
      expect(result.success).toBe(false)
      expect(result.error).toMatch(/which of your/)
      expect(touched.keys).toBe(0)
      expect(touched.fetches).toEqual([])
      await plugin.destroy?.()
    })
  }
})

describe('the mode an exchange receives', () => {
  async function send(asked: 'paper' | 'live', account: 'paper' | 'live') {
    const received: Array<OrderParams> = []
    const socket = { connect: () => {}, destroy: () => {} }
    const plugin = createCexConnectorPlugin(
      {
        id: 'fake-connector',
        marketId: 'fake',
        credentialKeys: [{ key: 'apiKey', required: true }],
        defaultMode: 'paper',
        createWsClient: () => socket,
        createPrivateWsClient: () => socket,
        orders: { venue: 'Fake', units: () => ['base_ccy'], options: [] },
        placeOrder: (order: OrderParams) => {
          received.push(order)
          return Promise.resolve({ success: true, orderId: '1' })
        },
      } as unknown as Parameters<typeof createCexConnectorPlugin>[0],
      { id: 'fake-connector', name: 'Fake' } as unknown as PluginManifest,
    )
    await plugin.initialize!({ credentialId: 'a', apiKey: 'k', mode: account })
    const result = await execute(plugin, {
      action: 'place',
      market: 'fake',
      pair: 'ETH-USDT',
      side: 'buy',
      type: 'market',
      size: '1',
      tgtCcy: 'base_ccy',
      credentialId: 'a',
      mode: asked,
    })
    return { result, modes: received.map((order) => order.mode) }
  }

  it('is nothing when the order says paper and the account is live', async () => {
    const { result, modes } = await send('paper', 'live')
    expect(modes).toEqual([])
    expect(result).toEqual(refusePaperOnLive('paper', 'live')!)
  })

  it('is the account mode when they agree', async () => {
    expect((await send('paper', 'paper')).modes).toEqual(['paper'])
    expect((await send('live', 'live')).modes).toEqual(['live'])
  })

  it('stays paper for a live order on a paper account', async () => {
    expect((await send('live', 'paper')).modes).toEqual(['paper'])
  })
})
