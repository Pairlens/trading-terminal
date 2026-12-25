// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What is wrong with a coin, in one line and worst first.
 *
 * Eight checks on a launch, four on a coin that outlived its cycle, and three
 * rules that keep the answer honest:
 *
 * - It never says a coin is fine. The best it can say is that the checks it
 *   HAS found nothing, and how many of them that is.
 * - A number nobody reported is never counted as a good one. The feed leaves
 *   out zeros and unknowns alike, so a gap is a gap, and past `MAX_MISSING` of
 *   them there is no answer at all.
 * - The shares are never added up. A creator who sniped their own coin is in
 *   three of them.
 *
 * Pure, and in ids rather than words: the row's shield, the card on the
 * computer and the sheet on the phone all read this one answer.
 */
import { authorityOf } from './authority'
import type { LaunchpadToken } from '@pairlens/shared/instrument-types'

/** Who can hold a coin, in the order the bars stand in. */
export type HolderGroup =
  'top10' | 'creator' | 'insiders' | 'snipers' | 'bundles'

/** Above this share of the supply, a group holds too much. */
export const HOLDER_LIMITS: Readonly<Record<HolderGroup, number>> = {
  top10: 0.3,
  creator: 0.1,
  insiders: 0.1,
  snipers: 0.2,
  bundles: 0.2,
}

/** A creator with more coins than this... */
const MANY_COINS = 20
/** ...of which fewer than this reached graduation, makes them by the dozen. */
const FEW_GRADUATE = 0.05
/** Less liquidity than this share of the market cap, and selling is falling. */
const THIN = 0.05
/**
 * A pool that somebody emptied keeps a dollar or two, and often a fraction of
 * a cent. Half of what is in one is the coin itself, so from this one all its
 * holders together get twenty-five dollars.
 */
const DRAINED_USD = 50
/**
 * Below this many holders everything is concentrated and it means nothing: the
 * ten largest of twelve wallets hold it all, on every coin there is.
 */
export const FEW_HOLDERS = 25
/** More checks missing than this, and there is nothing to conclude. */
const MAX_MISSING = 2

/** The groups that say nothing yet while there are only a few holders. */
const NEEDS_HOLDERS: ReadonlySet<HolderGroup> = new Set([
  'top10',
  'snipers',
  'bundles',
])

const LAUNCH_GROUPS: ReadonlyArray<HolderGroup> = [
  'top10',
  'creator',
  'insiders',
  'snipers',
  'bundles',
]
/** Nobody snipes a coin that is three years old. */
const LEGEND_GROUPS: ReadonlyArray<HolderGroup> = [
  'top10',
  'creator',
  'bundles',
]

export type CoinWarning =
  /** The creator can still mint more or, failing that, freeze a wallet. */
  | { id: 'mint' }
  | { id: 'freeze' }
  | { id: HolderGroup; share: number }
  /** Coins this creator has made. */
  | { id: 'factory'; coins: number }
  | { id: 'liquidity'; usd: number }
  /** Its pool was emptied: what you hold cannot be sold. */
  | { id: 'drained' }

export type VerdictTone =
  /** Two warnings or more. */
  | 'bad'
  | 'one'
  /** Nothing found in the checks there are. */
  | 'none'
  /** No answer, and `reason` says why. */
  | 'unknown'

export type CoinVerdict = {
  tone: VerdictTone
  /** Worst first. */
  warnings: Array<CoinWarning>
  /** How many checks this kind of coin has. */
  checks: number
  /** How many of them the source did not report. */
  missing: number
  reason:
    | null
    /** Too few holders for the shares to mean anything. */
    | 'early'
    /** Too many checks missing. */
    | 'thin-data'
    /** Nobody publishes who holds coins of this chain. */
    | 'no-holders'
  /** The bars. Null when there is no holder data at all. */
  shares: Array<HolderBar> | null
}

export type HolderBar = {
  id: HolderGroup
  share: number | null
  limit: number
  /** Over its limit, and it counts. */
  over: boolean
}

function shareOf(token: LaunchpadToken, group: HolderGroup): number | null {
  const audit = token.audit
  if (!audit) return null
  const share =
    group === 'top10'
      ? audit.topHoldersPercent
      : group === 'creator'
        ? audit.creatorPercent
        : group === 'insiders'
          ? audit.insidersPercent
          : group === 'snipers'
            ? audit.snipersPercent
            : audit.bundlesPercent
  // Absent as well as null: a list kept from before these fields existed.
  return share ?? null
}

/** Whether this creator makes coins by the dozen. */
export function isFactory(token: LaunchpadToken): boolean | null {
  const made = token.audit?.devMints ?? null
  if (made === null) return null
  // The feed never sends a zero, so a creator without this number has none.
  const graduated = token.audit?.devMigrations ?? 0
  return made > MANY_COINS && graduated < made * FEW_GRADUATE
}

export const isDrained = (token: LaunchpadToken): boolean =>
  token.liquidityUsd !== null && token.liquidityUsd < DRAINED_USD

function isThin(token: LaunchpadToken): boolean | null {
  // No price is left either by then, so there is nothing to compare it with.
  if (isDrained(token)) return true
  const cap = token.marketCapUsd ?? token.fdvUsd
  if (token.liquidityUsd === null || cap === null || cap <= 0) return null
  return token.liquidityUsd < cap * THIN
}

/** Worst first, by how much is left to do about it once you hold the coin. */
const ORDER: ReadonlyArray<CoinWarning['id']> = [
  'drained',
  'mint',
  'freeze',
  'creator',
  'insiders',
  'bundles',
  'snipers',
  'top10',
  'factory',
  'liquidity',
]

export function judgeCoin(token: LaunchpadToken): CoinVerdict {
  const legend = token.stage === 'legendary'
  const groups = legend ? LEGEND_GROUPS : LAUNCH_GROUPS
  // The groups, and mint and freeze as one check; on a launch its creator's
  // record and its liquidity too.
  const checks = groups.length + (legend ? 1 : 3)
  if (!token.audit) {
    return {
      tone: 'unknown',
      warnings: [],
      checks,
      missing: checks,
      reason: 'no-holders',
      shares: null,
    }
  }

  const few = !legend && token.holders !== null && token.holders < FEW_HOLDERS
  const shares = groups.map((id): HolderBar => {
    const share = shareOf(token, id)
    const limit = HOLDER_LIMITS[id]
    const counts = !(few && NEEDS_HOLDERS.has(id))
    return { id, share, limit, over: counts && share !== null && share > limit }
  })
  let missing = shares.filter((bar) => bar.share === null).length
  const warnings: Array<CoinWarning> = shares
    .filter((bar) => bar.over)
    .map((bar) => ({ id: bar.id, share: bar.share! }))

  const check = (found: boolean | null, warning: () => CoinWarning) => {
    if (found === null) missing += 1
    else if (found) warnings.push(warning())
  }
  const authority = authorityOf(token)
  check(authority && authority === 'live', () => ({
    id: token.audit!.mintAuthorityDisabled === false ? 'mint' : 'freeze',
  }))
  if (!legend) {
    check(isFactory(token), () => ({
      id: 'factory',
      coins: token.audit!.devMints!,
    }))
    check(isThin(token), () =>
      isDrained(token)
        ? { id: 'drained' }
        : { id: 'liquidity', usd: token.liquidityUsd! },
    )
  }
  warnings.sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id))

  const reason =
    warnings.length > 0
      ? null
      : few
        ? 'early'
        : missing > MAX_MISSING
          ? 'thin-data'
          : null
  return {
    tone:
      warnings.length > 1
        ? 'bad'
        : warnings.length === 1
          ? 'one'
          : reason
            ? 'unknown'
            : 'none',
    warnings,
    checks,
    missing,
    reason,
    shares,
  }
}

/**
 * The coin that has the most to say: who holds it, and a line on its creator.
 * A reader that goes from one coin to the next is made as tall as this one
 * from the start, so that it does not grow under the thumb.
 */
export function mostToSay(
  tokens: ReadonlyArray<LaunchpadToken>,
): LaunchpadToken | null {
  let most: LaunchpadToken | null = null
  let words = -1
  for (const token of tokens) {
    const { audit, history, liquidityUsd } = token
    const lines = [
      audit?.devMints,
      audit?.botsPercent,
      history?.fromHighPercent,
      token.stage === 'legendary' ? liquidityUsd : null,
    ].filter((value) => value != null).length
    const said = lines + (judgeCoin(token).shares ? 10 : 0)
    if (said <= words) continue
    most = token
    words = said
  }
  return most
}
