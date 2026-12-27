// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * `deribit-options-provider`: how far a coin is expected to move, and which
 * way people are paying to be covered.
 *
 * An option is a price on a distance, so a book of them is the one public
 * number for "how far by Friday" that somebody put money behind. Deribit holds
 * most of the crypto ones, answers without a key and lets a browser read it.
 *
 * Read only. Pairlens trades no options, and this plugin says nothing about
 * direction: the figure is a distance, both ways.
 *
 * BTC and ETH have a book of their own, settled in the coin. The other coins
 * share one book settled in USDC, so asking for SOL brings XRP along; it is
 * fetched once and kept for all of them.
 */
import { fetchOptions, fetchVolatility } from './client'
import { readContract, readExpiries, readVolatility } from './mapper'
import type { OptionContract } from './mapper'
import type { OptionsSummary } from '@pairlens/shared/instrument-types'
import type {
  PluginExecuteParams,
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'

/** The coins Deribit lists options on, and the book each one is in. */
export const OPTION_BOOKS: Readonly<Record<string, string>> = {
  BTC: 'BTC',
  ETH: 'ETH',
  SOL: 'USDC',
  XRP: 'USDC',
  HYPE: 'USDC',
  TRX: 'USDC',
  AVAX: 'USDC',
}
const HAS_VOLATILITY_INDEX = new Set(['BTC', 'ETH'])

const KEEP_MS = 5 * 60_000
const INDEX_WINDOW_MS = 90 * 86_400_000

export const deribitOptionsProviderManifest: PluginManifest = {
  id: 'deribit-options-provider',
  name: 'Deribit Options',
  version: '0.1.0',
  author: 'Pairlens',
  description:
    'What options on BTC, ETH and five more coins say about the days ahead: how far the price is expected to move, and how much people pay to be covered. No key needed.',
  homepage: 'https://www.deribit.com',
  icon: '/posters/deribit-options-provider.png',
  metadata: {
    family: 'cex-futures',
    assetClass: 'crypto-perp',
    abbr: 'DB',
  },
  capabilities: [
    {
      id: 'market-data:options',
      singleton: false,
      // About the coin, not about the exchange it is charted on.
      markets: ['*'],
      priority: 5,
      streaming: false,
    },
  ],
  config: {},
}

type Kept<T> = { at: number; value: Promise<T> }

export type CreateDeribitOptions = { now?: () => number }

export function createDeribitOptionsProviderPlugin(
  manifest: PluginManifest,
  { now = () => Date.now() }: CreateDeribitOptions = {},
): PluginInstance {
  const books = new Map<string, Kept<Array<OptionContract>>>()
  const indexes = new Map<string, Kept<OptionsSummary['volatility']>>()

  /** The same answer for everybody who asks within five minutes. */
  function keep<T>(
    kept: Map<string, Kept<T>>,
    key: string,
    load: () => Promise<T>,
  ): Promise<T> {
    const known = kept.get(key)
    if (known && now() - known.at < KEEP_MS) return known.value
    const value = load()
    kept.set(key, { at: now(), value })
    // A failure is not an answer to keep: the next one to ask tries again.
    value.catch(() => {
      if (kept.get(key)?.value === value) kept.delete(key)
    })
    return value
  }

  async function summary(coin: string): Promise<OptionsSummary> {
    const book = OPTION_BOOKS[coin]
    if (!book) throw new Error(`Deribit lists no options on ${coin}`)
    const [contracts, volatility] = await Promise.all([
      keep(books, book, async () =>
        (await fetchOptions(book)).flatMap((raw) => readContract(raw) ?? []),
      ),
      HAS_VOLATILITY_INDEX.has(coin)
        ? // The index is one row of the panel. Without it the rest still stands.
          keep(indexes, coin, async () =>
            readVolatility(
              await fetchVolatility(coin, now() - INDEX_WINDOW_MS, now()),
            ),
          ).catch(() => null)
        : null,
    ])
    return {
      coin,
      expiries: readExpiries(
        contracts.filter((contract) => contract.coin === coin),
        now(),
      ),
      volatility,
      source: 'Deribit',
      asOf: books.get(book)?.at ?? now(),
    }
  }

  return {
    manifest,
    status: 'installed',
    config: {},

    async execute({ capability, params }: PluginExecuteParams) {
      if (capability !== 'market-data:options') {
        throw new Error(
          `deribit-options-provider: unsupported capability '${capability}'`,
        )
      }
      // Only which coins there are: a panel asks before it asks for a book.
      if (params.action === 'coins') return Object.keys(OPTION_BOOKS)
      return summary(String(params.coin ?? '').toUpperCase())
    },

    async initialize() {},

    async destroy() {
      books.clear()
      indexes.clear()
    },
  }
}
