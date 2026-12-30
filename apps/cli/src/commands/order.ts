// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import {
  mayPractise,
  opensSomething,
  sayWhyNot,
  whyNot,
} from '@pairlens/plugins/venue-countries'
import { signIn } from '../account'
import { liveLimits, orderCountry, readCliSetup } from '../cli-config'
import { factsOf } from '../connector'
import { reserve } from '../live-tally'
import { orderWorthUsd } from '../order-worth'
import { CliError, messageOf } from '../output'
import type { OrderResult } from '@pairlens/market-engine/types'
import type { Mode } from '../account'
import type { GivenKeys } from '../keys'

export type OrderAsk = {
  market: string
  pair: string
  side: 'buy' | 'sell'
  type: 'market' | 'limit'
  size: string
  price?: string
  /** Futures only: it can close a position and never open one. */
  reduceOnly?: boolean
  mode: Mode
  /** Optional; must match the declared country when given. */
  country?: string
  keys?: GivenKeys
}

export type OrderAnswer = {
  /** `checked`: on paper the exchange would take it, and placed nothing. */
  status: 'accepted' | 'checked'
  market: string
  mode: Mode
  orderId: string | null
  /** What it counted as against the limits. Live orders only. */
  worthUsd?: number
}

const dollars = (usd: number) => `$${usd.toFixed(2)}`

/**
 * No answer is not a no: the order may be at the exchange. How it reads where a
 * connector does not say `unsure` itself.
 */
const NO_ANSWER = /timed? ?out|timeout|network|fetch failed|socket|ECONN/i

export async function order(ask: OrderAsk): Promise<OrderAnswer> {
  const { market, pair, side, type, size, price, mode } = ask

  // Same rule as the terminal: no order, paper or live, before `setup`.
  const setup = readCliSetup()
  const country = orderCountry(setup, ask.country)
  const not = opensSomething(ask) ? whyNot(market, country) : null
  if (not && !(mode === 'paper' && mayPractise(not))) {
    throw new CliError(
      'closed-here',
      `${sayWhyNot(not)} Nothing was sent. Selling, closing and cancelling still work there.`,
      { country },
    )
  }
  const limits = mode === 'live' ? liveLimits(setup) : null

  const { kind } = factsOf(market)
  if (ask.reduceOnly && kind !== 'futures') {
    throw new CliError('usage', '--reduce-only is for futures.')
  }

  const { manager, scope } = await signIn({
    market,
    pair,
    mode,
    country,
    keys: ask.keys ?? {},
  })

  // Closing a futures position is never held back by its size.
  let takeBack = () => {}
  let worthUsd: number | undefined
  if (limits !== null && !ask.reduceOnly) {
    worthUsd = await orderWorthUsd(
      manager,
      { market, kind },
      { pair, side, type, size, price },
    )
    const details = { worthUsd, ...limits }
    if (worthUsd > limits.maxOrderUsd) {
      throw new CliError(
        'over-limit',
        `This order is worth about ${dollars(worthUsd)}, and the limit on this machine is ${dollars(limits.maxOrderUsd)} for one live order. Nothing was sent.`,
        details,
      )
    }
    const kept = reserve(worthUsd, limits.maxDayUsd)
    if (!kept.fits) {
      throw new CliError(
        'over-limit',
        `This order is worth about ${dollars(worthUsd)}. Live orders of the last 24 hours come to ${dollars(kept.spentUsd)}, and the limit on this machine is ${dollars(limits.maxDayUsd)}. Nothing was sent.`,
        { ...details, spentUsd: kept.spentUsd },
      )
    }
    takeBack = kept.takeBack
  }

  let result: OrderResult
  try {
    result = (await manager.execute(
      'trading:orders',
      {
        action: 'place',
        market,
        mode,
        pair,
        side,
        type,
        size,
        // Coins or shares, and contracts where the exchange counts those.
        tgtCcy:
          kind === 'futures' || kind === 'predictions'
            ? 'contracts'
            : 'base_ccy',
        ...(price ? { price } : {}),
        ...(ask.reduceOnly ? { reduceOnly: true } : {}),
      },
      scope,
    )) as OrderResult
  } catch (error) {
    result = { success: false, error: messageOf(error) }
  }

  if (!result.success) {
    const reason = result.error ?? 'The exchange gave no reason.'
    if (result.unsure || NO_ANSWER.test(reason)) {
      throw new CliError(
        'unknown',
        `${reason.replace(/\.?$/, '.')} The order may have arrived: look at \`orders\` before you send it again.`,
      )
    }
    takeBack()
    throw new CliError('rejected', reason)
  }

  return {
    status: result.onlyLookedAt ? 'checked' : 'accepted',
    market,
    mode,
    orderId: result.orderId ?? null,
    ...(worthUsd === undefined ? {} : { worthUsd }),
  }
}
