// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, it } from 'bun:test'
import { CAPABILITY_META } from '@pairlens/shared/capability-meta'
import { PluginResolver } from '@pairlens/plugin-system'

import { whoAnswers } from '../who-answers'
import type { AnswerLine } from '../who-answers'
import type { CapabilityId, PluginInstance } from '@pairlens/plugin-system'
import { BOOTSTRAP_PLUGINS } from '@/lib/plugins/bootstrap-bundle'

/** Everything a fresh terminal ships, with the ones that need a key off. */
const shipped: Array<PluginInstance> = BOOTSTRAP_PLUGINS.map(
  ({ manifest }) =>
    ({
      manifest,
      status: Object.values(manifest.config).some((field) => field.required)
        ? 'installed'
        : 'active',
    }) as PluginInstance,
)

const none = () => []
const ids = (line: AnswerLine | null | undefined) =>
  line?.line.map(({ plugin }) => plugin.manifest.id)

describe('what a fresh terminal asks its plugins', () => {
  const found = whoAnswers(shipped, none)
  const row = (id: CapabilityId) => found.choose.find((r) => r.meta.id === id)

  it('leaves out nothing except themes and the assistant', () => {
    const shown = [
      ...found.choose,
      ...found.together,
      ...found.perVenue,
      ...found.single,
    ].map(({ meta }) => meta.id)
    expect(shown.toSorted()).toEqual(
      CAPABILITY_META.map(({ id }) => id)
        .filter((id) => id !== 'theme:override' && id !== 'ai:inference')
        .toSorted(),
    )
  })

  it('offers a choice only where more than one can answer', () => {
    expect(found.choose.map(({ meta }) => meta.id)).toEqual([
      'market-data:candles',
      'market-data:ticker',
      'market-data:history',
      'market-data:nft',
      'market-data:pool-stats',
      'market-data:liquidations',
      'market-data:discovery',
      'ai:web-search',
    ])
  })

  it('says that the data providers only stand in for on-chain charts', () => {
    expect(ids(row('market-data:candles')?.general)).toEqual([
      'geckoterminal-data-provider',
      'dexpaprika-data-provider',
    ])
    expect(row('market-data:candles')?.only).toBe('dex')
    expect(row('market-data:pool-stats')?.only).toBeNull()
  })

  it('never lines up a venue with a source that does not trade its class', () => {
    const markets = row('market-data:candles')?.markets
    expect(markets?.map(({ market }) => market)).toEqual(['jupiter'])
    expect(ids(markets?.[0])?.[0]).toBe('jupiter-dex-connector')
  })

  it('makes one choice of the same two on every market', () => {
    const liquidations = row('market-data:liquidations')
    expect(ids(liquidations?.general)).toEqual([
      'pairlens-intelligence',
      'coinglass-liquidations',
    ])
    expect(liquidations?.markets).toEqual([])
  })

  it('knows which questions every venue answers for itself', () => {
    const venue = found.perVenue.map(({ meta }) => meta.id)
    expect(venue).toContain('trading:orders')
    expect(venue).toContain('market-data:orderbook')
    expect(found.perVenue.every(({ waiting }) => waiting === null)).toBe(true)
  })

  it('says who a question waits for when nobody can answer it', () => {
    const { perVenue } = whoAnswers(
      shipped.map((plugin) =>
        plugin.manifest.id === 'helius-rpc-provider'
          ? { ...plugin, status: 'disabled' }
          : plugin,
      ),
      none,
    )
    const rpc = perVenue.find(({ meta }) => meta.id === 'rpc:solana')
    expect(rpc?.waiting?.plugin.manifest.id).toBe('helius-rpc-provider')
    expect(rpc?.waiting?.state).toBe('off')
  })
})

describe('the order on screen', () => {
  it('is the one the resolver goes by, whatever the order', () => {
    const resolver = new PluginResolver()
    for (const plugin of shipped) resolver.registerPlugin(plugin)
    const orders: Array<[CapabilityId, string, Array<string>]> = [
      [
        'market-data:pool-stats',
        '*',
        ['dexscreener-data-provider', 'dexpaprika-data-provider'],
      ],
      ['market-data:candles', '*', ['dexpaprika-data-provider']],
      ['market-data:candles', 'jupiter', ['geckoterminal-data-provider']],
      ['ai:web-search', '*', ['exa-search']],
    ]
    for (const apply of [false, true]) {
      if (apply) for (const order of orders) resolver.setUserOrder(...order)
      const { choose } = whoAnswers(shipped, (capability, market) =>
        resolver.getUserOrder(capability, market),
      )
      for (const { meta, general, markets } of choose) {
        const lines = [...(general ? [general] : []), ...markets]
        for (const { market, line } of lines) {
          // A market nobody names is where only the general ones answer.
          const asked =
            market === '*' && meta.id !== 'market-data:liquidations'
              ? undefined
              : market === '*'
                ? 'binance-futures'
                : market
          const answer = resolver.resolve({
            capability: meta.id,
            market: asked,
          })
          const real = answer
            ? [answer.plugin, ...answer.fallbacks].map((p) => p.manifest.id)
            : []
          const here = line
            .filter(({ state }) => state === 'ready')
            .map(({ plugin }) => plugin.manifest.id)
          expect(real.filter((id) => here.includes(id))).toEqual(here)
        }
      }
    }
  })

  it('keeps one that cannot answer where the user put it', () => {
    const line = (order: Array<string>) =>
      whoAnswers(shipped, () => order).choose.find(
        ({ meta }) => meta.id === 'market-data:liquidations',
      )?.general
    const mine = line(['coinglass-liquidations'])
    expect(mine?.own).toBe(true)
    expect(mine?.line.map(({ state }) => state === 'ready')).toEqual([
      false,
      true,
    ])
    expect(ids(line([]))).toEqual([
      'pairlens-intelligence',
      'coinglass-liquidations',
    ])
  })
})
