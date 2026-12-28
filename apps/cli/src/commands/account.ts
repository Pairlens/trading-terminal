// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What is on an account, and taking an order off it. */
import { signIn } from '../account'
import { declaredCountry, liveLimits, readCliSetup } from '../cli-config'
import { lastComplaint } from '../complaints'
import { factsOf } from '../connector'
import { CliError, messageOf, note } from '../output'
import type {
  NormalizedBalance,
  NormalizedOrderUpdate,
  NormalizedPosition,
  OrderResult,
} from '@pairlens/market-engine/types'
import type { Mode } from '../account'
import type { GivenKeys } from '../keys'

type Ask = {
  market: string
  pair?: string
  mode: Mode
  country?: string
  keys?: GivenKeys
}

const enter = (ask: Ask) =>
  signIn({
    ...ask,
    country: declaredCountry(readCliSetup(), ask.country),
    keys: ask.keys ?? {},
  })

export async function balances(ask: Ask): Promise<Array<NormalizedBalance>> {
  const { manager, scope } = await enter(ask)
  return (await manager.execute(
    'trading:balances',
    {},
    scope,
  )) as Array<NormalizedBalance>
}

export async function positions(ask: Ask): Promise<Array<NormalizedPosition>> {
  if (factsOf(ask.market).kind === 'spot') {
    throw new CliError(
      'usage',
      `${ask.market} is a spot market. What you hold there is in \`balances\`.`,
    )
  }
  const { manager, scope } = await enter(ask)
  return (await manager.execute(
    'trading:positions',
    {},
    scope,
  )) as Array<NormalizedPosition>
}

export type Orders = {
  open: Array<NormalizedOrderUpdate>
  history: Array<NormalizedOrderUpdate>
}

export async function orders(ask: Ask): Promise<Orders> {
  const { manager, scope } = await enter(ask)
  // `pairs` asks for everything that rests. Without it a connector answers
  // for the pair it traded last, and one that just started has none.
  const all = (await manager.execute(
    'trading:orders',
    { action: 'list', pairs: ask.pair ? [ask.pair] : [] },
    scope,
  )) as Partial<Orders>
  const mine = (list: Array<NormalizedOrderUpdate> = []) => {
    const wanted = ask.pair?.toUpperCase().replaceAll('/', '-')
    const seen = new Set<string>()
    return list.filter(({ orderId, pair }) => {
      if (wanted !== undefined && pair.toUpperCase() !== wanted) return false
      if (seen.has(orderId)) return false
      seen.add(orderId)
      return true
    })
  }
  // Connectors answer a history they could not read with an empty one.
  const complaint = lastComplaint()
  if (complaint?.includes('order-history')) {
    note(`The history may be incomplete. ${messageOf(complaint)}`)
  }
  return { open: mine(all.open), history: mine(all.history) }
}

export async function cancel(
  ask: Ask & { pair: string; orderId: string; trigger: boolean },
): Promise<{
  status: 'cancelled'
  market: string
  mode: Mode
  orderId: string
}> {
  // A live order that rests can be somebody's stop loss. New terms do not
  // stand in the way of a cancel, but live orders have to be on.
  if (ask.mode === 'live') liveLimits(readCliSetup())
  const { manager, scope } = await enter(ask)
  const result = (await manager.execute(
    'trading:orders',
    {
      action: 'cancel',
      orderId: ask.orderId,
      pair: ask.pair,
      ...(ask.trigger ? { trigger: true } : {}),
    },
    scope,
  )) as OrderResult
  if (!result.success) {
    throw new CliError(
      'rejected',
      result.error ?? 'The exchange gave no reason.',
    )
  }
  return {
    status: 'cancelled',
    market: ask.market,
    mode: ask.mode,
    orderId: ask.orderId,
  }
}
