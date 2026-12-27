// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a page is talking about: cashtags, contracts, and the names of coins
 * everybody knows.
 *
 * The words come from a stranger's page, so nothing found here is ever more
 * than a chip that puts something on the chart. It never fills a ticket.
 */
import { isSolanaAddress } from '@pairlens/shared/market-ref'

export type Mention =
  | { kind: 'ticker'; ticker: string; times: number }
  | { kind: 'contract'; address: string; times: number }

const CASHTAG = /(?:^|[^\w$])\$([A-Za-z][A-Za-z0-9]{0,9})(?![\w])/g
const EVM = /\b0x[a-fA-F0-9]{40}\b/g
const BASE58 = /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g

/** Money people write with a dollar sign, not a coin. */
const NOT_COINS = new Set(['USD', 'US', 'K', 'M', 'B', 'BN', 'MM', 'T'])

/**
 * A Solana address has capitals, small letters and digits. A long word or a
 * hash in small letters does not.
 */
function isLikelySolana(word: string): boolean {
  return (
    /[A-Z]/.test(word) &&
    /[a-z]/.test(word) &&
    /\d/.test(word) &&
    isSolanaAddress(word)
  )
}

/**
 * @param known full names and the ticker each stands for ("dogecoin" → "DOGE").
 *   A video is called "Dogecoin to a dollar?", with no cashtag anywhere.
 */
export function mentionsIn(
  text: string,
  known: ReadonlyMap<string, string> = new Map(),
): Array<Mention> {
  const tickers = new Map<string, number>()
  const contracts = new Map<string, number>()
  const add = (map: Map<string, number>, key: string) =>
    map.set(key, (map.get(key) ?? 0) + 1)

  for (const [, raw] of text.matchAll(CASHTAG)) {
    const ticker = raw.toUpperCase()
    if (!NOT_COINS.has(ticker)) add(tickers, ticker)
  }
  if (known.size > 0) {
    for (const [word] of text.matchAll(/[\p{L}][\p{L}\p{N}.]{2,}/gu)) {
      const ticker = known.get(word.toLowerCase())
      if (ticker) add(tickers, ticker)
    }
  }
  for (const [address] of text.matchAll(EVM)) {
    add(contracts, address.toLowerCase())
  }
  for (const [word] of text.matchAll(BASE58)) {
    if (isLikelySolana(word)) add(contracts, word)
  }

  return [
    ...[...tickers].map(([ticker, times]): Mention => ({
      kind: 'ticker',
      ticker,
      times,
    })),
    ...[...contracts].map(([address, times]): Mention => ({
      kind: 'contract',
      address,
      times,
    })),
  ].sort((a, b) => b.times - a.times)
}

export function mentionKey(mention: Mention): string {
  return mention.kind === 'ticker' ? `$${mention.ticker}` : mention.address
}

/**
 * Names that are safe to look for in running text. "Sui", "Near" and "Flow"
 * are words in some language, and a chip for each of them is noise.
 */
export function knownNames(
  coins: Iterable<{ symbol: string; name: string }>,
): Map<string, string> {
  const names = new Map<string, string>()
  let taken = 0
  for (const { symbol, name } of coins) {
    if (++taken > 60) break
    const word = name.trim().toLowerCase()
    if (!symbol || word.length < 5 || /\s/.test(word) || COMMON_WORDS.has(word))
      continue
    if (!names.has(word)) names.set(word, symbol.toUpperCase())
  }
  return names
}

const COMMON_WORDS = new Set([
  'avalanche',
  'chain',
  'compound',
  'cosmos',
  'dollar',
  'graph',
  'internet',
  'maker',
  'official',
  'optimism',
  'render',
  'stacks',
  'story',
  'tether',
  'world',
])
