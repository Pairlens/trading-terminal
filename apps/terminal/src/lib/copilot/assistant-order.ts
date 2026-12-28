// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The order a confirmed assistant card sends.
 *
 * The card speaks the person's language: an amount of the asset, on a perpetual
 * too, and contracts on a prediction market. What the venue counts is worked
 * out here, for the account the card's mode picked.
 */
import type { TradeSource } from '@/lib/analytics-events'
import type { OrderAccount, TerminalOrder } from '@/lib/orders/terminal-order'
import { contractsForBase } from '@/lib/futures/contract-size'
import {
  exchangeOrder,
  outcomeOrder,
  perpOrder,
} from '@/lib/orders/terminal-order'
import { isPerpPairKey } from '@/lib/pairs'

type Proposal = {
  market: string
  pair: string
  side: 'buy' | 'sell'
  type: 'market' | 'limit'
  size: number
  price?: number | null
}

/**
 * Null when the size of one contract cannot be read: the amount would be a
 * guess, and that guess once sent a million DOGE for a thousand.
 */
export async function assistantOrder(
  proposal: Proposal,
  account: OrderAccount,
  markets: Array<{ marketId: string; assetClasses: Array<string> }>,
  source: TradeSource = 'copilot',
): Promise<TerminalOrder | null> {
  const { market, pair, side, type, size, price } = proposal
  const placed = { market, pair, side, account, source }
  const classes = markets.find((info) => info.marketId === market)?.assetClasses
  if (classes?.includes('prediction')) {
    return outcomeOrder({
      ...placed,
      type,
      contracts: String(size),
      price,
    })
  }
  const typed = {
    ...placed,
    type,
    ...(type === 'limit' && price != null ? { limitPrice: String(price) } : {}),
  }
  if (!isPerpPairKey(pair)) {
    return exchangeOrder({ ...typed, amount: String(size), amountIn: 'base' })
  }
  const sized = await contractsForBase(market, pair, size)
  return sized && perpOrder({ ...typed, ...sized, reduceOnly: false })
}
