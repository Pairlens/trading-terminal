// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the chart is about, the way a website needs to hear it.
 *
 * A pair says `DOGE-USDT` or `6p6xgH…pump-USDC`. X wants `$DOGE`, Reddit does
 * better with "Dogecoin", DexScreener wants the chain and the contract. This is
 * the one place that turns the first into the other three.
 */
import { isSolanaAddress, isTokenAddress } from '@pairlens/shared/market-ref'
import type { InstrumentClass } from '@pairlens/shared/market-ref'

export type Subject = {
  cls: InstrumentClass
  /** What it is for the terminal: when this changes, the page follows. */
  key: string
  /** "DOGE", "NVDA". Nothing for a question with outcomes or a collection. */
  ticker: string | null
  /** What a person calls it: "Dogecoin", "NVIDIA", a question. */
  name: string | null
  /** The contract, for things that live on a chain. */
  address: string | null
  /** DexScreener's name for that chain. */
  chain: string | null
}

/** Markets that are a chain, and what the rest of the web calls it. */
const CHAINS: Readonly<Record<string, string>> = {
  jupiter: 'solana',
  solana: 'solana',
  ethereum: 'ethereum',
  base: 'base',
  arbitrum: 'arbitrum',
  bsc: 'bsc',
  polygon: 'polygon',
}

/** `1000PEPE` and `kBONK` are how futures venues count, not what people say. */
function spoken(base: string): string {
  return base.replace(/^(1000000|10000|1000|1M)(?=[A-Z])/, '')
}

export function subjectOf(input: {
  pairKey: string
  market: string
  cls: InstrumentClass
  /** What the terminal shows for it: a token's ticker, a question's title. */
  shownAs?: string | null
  /** Its full name, when something here knows it. */
  fullName?: string | null
}): Subject {
  const { pairKey, market, cls } = input
  const base = pairKey.split('-')[0] ?? ''
  const key = `${cls}:${market}:${pairKey}`
  const shown = input.shownAs?.trim() || null
  const fullName = input.fullName?.trim() || null

  if (cls === 'prediction' || cls === 'nft') {
    const name = shown && shown !== pairKey ? shown : fullName
    return {
      cls,
      key,
      ticker: null,
      name,
      address: cls === 'nft' && isTokenAddress(base) ? base : null,
      chain: cls === 'nft' ? (CHAINS[market] ?? null) : null,
    }
  }
  if (isTokenAddress(base)) {
    // A shortened address is what the terminal shows until a name arrives. It
    // is nothing to search for.
    const ticker = shown && !/[….]/.test(shown) ? shown : null
    return {
      cls,
      key,
      ticker: ticker?.toUpperCase() ?? null,
      name: fullName,
      address: base,
      chain: CHAINS[market] ?? (isSolanaAddress(base) ? 'solana' : null),
    }
  }
  return {
    cls,
    // The same coin on another venue, or against another currency, is the same
    // thing to read about: the page stays where it is.
    key: `${cls === 'perp' ? 'spot' : cls}:${spoken(base.toUpperCase())}`,
    ticker: spoken(base.toUpperCase()) || null,
    name: fullName,
    address: null,
    chain: null,
  }
}

/** What the address row and the start page call it. */
export function subjectLabel(subject: Subject): string {
  if (subject.ticker) return subject.ticker
  if (subject.name) return subject.name
  const { address } = subject
  return address ? `${address.slice(0, 4)}…${address.slice(-4)}` : ''
}
