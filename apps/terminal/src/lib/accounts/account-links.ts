// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Where "Trade on …" goes: a market that account can really trade. */
import type { AccountSource } from './account-values'
import type { InstrumentRef, MarketRef } from '@pairlens/shared/market-ref'
import { DEX_CHAINS } from '@/lib/dex/chain-catalog'

const SOL_MINT = 'So11111111111111111111111111111111111111112'
const WETH = '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2'

type Place = Pick<AccountSource, 'kind' | 'venue'>

/** Can this account's key sign there? One wallet key serves many chains. */
const signsOn = ({ kind, venue }: Place, market: string): boolean =>
  kind === 'wallet'
    ? DEX_CHAINS.some((c) => c.market === market && c.walletChain === venue)
    : market === venue || market === `${venue}-futures`

/**
 * What was last on screen there (`recent`, newest first), or else the first
 * thing to look at. Null for a venue without one market to start from:
 * Discovery lists them.
 */
export function tradeRefFor(
  account: Place,
  recent: ReadonlyArray<InstrumentRef> = [],
): MarketRef | null {
  for (const { cls, market, id } of recent) {
    if (market && signsOn(account, market)) return { cls, market, id }
  }
  if (account.kind === 'broker') {
    return { cls: 'stocks', market: account.venue, id: 'AAPL-USD' }
  }
  if (account.kind === 'wallet') {
    if (account.venue === 'solana') {
      return { cls: 'dex', market: 'jupiter', id: `${SOL_MINT}-USDC` }
    }
    return account.venue === 'ethereum'
      ? { cls: 'dex', market: 'ethereum', id: `${WETH}-USDC` }
      : null
  }
  switch (account.venue) {
    case 'kalshi':
      return null
    case 'kraken-futures':
      return { cls: 'perp', market: account.venue, id: 'BTC-USD-USD' }
    case 'hyperliquid':
      return { cls: 'perp', market: account.venue, id: 'BTC-USDC-USDC' }
    case 'bitvavo':
      return { cls: 'spot', market: account.venue, id: 'BTC-EUR' }
    default:
      return { cls: 'spot', market: account.venue, id: 'BTC-USDT' }
  }
}
