// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A paper order must never reach an account that trades real money.
 *
 * A connector signs with the ACCOUNT's mode and used to overwrite the order's
 * with it, so an assistant order confirmed as paper went out live whenever the
 * connected account was live. The wallet connectors never read the mode at all,
 * and with no `walletId` on the order they fell back to the first wallet.
 *
 * The sweep walks every built-in plugin that places orders, so a new connector
 * is held to this without anyone remembering to add it here.
 */
import { afterEach, beforeEach, describe, expect, it } from 'bun:test'
import * as plugins from '../index'
import { createCexConnectorPlugin } from '../cex-connector'
import * as evm from '../evm-dex-connector'
import { refusePaperOnLive } from '../lib/order-mode'
import type { OrderParams } from '@pairlens/market-engine/types'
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

const placeOrder = (
  market: string,
  params: Record<string, unknown>,
): PluginExecuteParams =>
  ({
    capability: 'trading:orders',
    context: { market, pair: 'ETH-USDT', timeframe: '', country: 'AR' },
    params: {
      action: 'place',
      market,
      pair: 'ETH-USDT',
      side: 'buy',
      type: 'limit',
      size: '0.01',
      price: '1400',
      ...params,
    },
  }) as unknown as PluginExecuteParams

describe('a paper order on a live account', () => {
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

  for (const { manifest, factory } of TRADING) {
    it(`${manifest.id} sends nothing`, async () => {
      const instance = factory!(manifest)
      await instance.initialize?.({
        credentialId: 'account',
        apiKey: 'test',
        apiSecret: 'test',
        passphrase: 'test',
        mode: 'live',
        country: 'AR',
      })
      await instance.initialize?.({
        walletId: 'account',
        address: '0x000000000000000000000000000000000000dEaD',
        getPrivateKey: async () => {
          touched.keys++
          return null
        },
      })
      touched.fetches = []

      // Naming the account, and naming none, where a connector falls back to
      // the first one it holds.
      const named = { credentialId: 'account', walletId: 'account' }
      for (const account of [named, {}]) {
        const result = await instance.execute(
          placeOrder('', { ...account, mode: 'paper' }),
        )
        expect(result).toEqual(refusePaperOnLive('paper', 'live'))
      }
      expect(touched.keys).toBe(0)
      expect(touched.fetches).toEqual([])
      await instance.destroy?.()
    })
  }
})

describe('the mode an exchange receives', () => {
  async function send(asked: string | undefined, account: 'paper' | 'live') {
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
        placeOrder: (order: OrderParams) => {
          received.push(order)
          return Promise.resolve({ success: true, orderId: '1' })
        },
      } as unknown as Parameters<typeof createCexConnectorPlugin>[0],
      { id: 'fake-connector', name: 'Fake' } as unknown as PluginManifest,
    )
    await plugin.initialize!({ credentialId: 'a', apiKey: 'k', mode: account })
    const result = await plugin.execute(
      placeOrder('fake', { credentialId: 'a', ...(asked && { mode: asked }) }),
    )
    return { result, modes: received.map((order) => order.mode) }
  }

  it('is nothing when the order says paper and the account is live', async () => {
    const { result, modes } = await send('paper', 'live')
    expect(modes).toEqual([])
    expect(result).toEqual(refusePaperOnLive('paper', 'live'))
  })

  it('is the account mode when they agree, or when the order names none', async () => {
    expect((await send('paper', 'paper')).modes).toEqual(['paper'])
    expect((await send('live', 'live')).modes).toEqual(['live'])
    expect((await send(undefined, 'live')).modes).toEqual(['live'])
  })

  it('stays paper for a live order on a paper account', async () => {
    expect((await send('live', 'paper')).modes).toEqual(['paper'])
  })
})
