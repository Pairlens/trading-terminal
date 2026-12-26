// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The order somebody is asked to confirm with their password, in the few words
 * the question needs.
 *
 * Only for a pair that reads as one. The question is drawn outside everything
 * that could look up a contract address or an outcome, and showing the raw id
 * would be worse than showing nothing.
 */
export type ChallengeOrder = {
  side: 'buy' | 'sell'
  pair: string
  /**
   * Only when it is in a currency: what was typed in quote currency, or the
   * coins of a plain spot pair. A perp is sized in contracts by the venue, and
   * "0.02" there is not what was typed.
   */
  amount?: { value: number; unit: string }
}

const TICKER = /^[A-Z0-9.]{1,15}$/

export function challengeOrder(
  params: Record<string, unknown>,
): ChallengeOrder | undefined {
  const { side, pair, size, tgtCcy } = params
  if (side !== 'buy' && side !== 'sell') return undefined
  if (typeof pair !== 'string') return undefined

  const parts = pair.split('-')
  if (parts.length < 2 || !parts.every((part) => TICKER.test(part))) {
    return undefined
  }
  const [base, quote] = parts
  const order: ChallengeOrder = { side, pair: `${base}-${quote}` }
  const value = Number(size)
  const unit = tgtCcy === 'quote_ccy' ? quote : base
  if (parts.length === 2 && unit && Number.isFinite(value) && value > 0) {
    order.amount = { value, unit }
  }
  return order
}
