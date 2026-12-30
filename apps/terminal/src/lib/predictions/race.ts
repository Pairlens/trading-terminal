// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * "How many answers does this question have, and what do they cost together?"
 *
 * A prediction event is one of two things and the terminal has to tell them
 * apart before it draws anything. A binary event has one market and two legs
 * that sum to a dollar, so the only interesting reading is the probability. A
 * race has many answers, and when only one of them can win the interesting
 * reading is the SUM: if every Yes price adds to 103.4%, buying the whole field
 * is a guaranteed 3.4% loss. That number does not exist on a binary market, nor
 * on a race where several answers can come true (`hasOneWinner`), and must never
 * be shown as if it did.
 *
 * The venues disagree about how a race is shaped — Polymarket gives one market
 * per candidate, Kalshi one market per strike, and either may put several
 * outcomes inside a single market — so `runnersOf` normalizes all three into
 * "the tradeable answers" and everything downstream counts that list.
 */
import type {
  PredictionEventSummary,
  PredictionMarketSummary,
  PredictionOutcomeSummary,
} from '@pairlens/shared/instrument-types'

import { binarySideOf } from '@/lib/predictions/event-labels'

/** One tradeable answer to the event's question. */
export type PredictionRunner = {
  /** The market this answer lives in — what an order and a chart address. */
  market: PredictionMarketSummary
  /** The Yes-side outcome: what "this answer happens" costs. */
  yes: PredictionOutcomeSummary
  /** The complement, when the market publishes one. */
  no: PredictionOutcomeSummary | null
  /** What to call it: the venue's short label, else the question. */
  label: string
  /**
   * Decided while the rest of the event is still being traded.
   *
   * Only where several answers can come true: the levels Bitcoin touched in
   * March pay whatever happens next, so they say nothing about what is open and
   * always come after it. In a race with one winner a decided answer is news
   * about the whole race and keeps its place.
   */
  settled: boolean
}

/**
 * The Yes side of a market, or its first outcome.
 *
 * Label first because both venues spell it, position second because a
 * candidate pair ('Newsom' / 'Field') has no Yes to match and the connectors put the
 * affirmative leg first on both.
 */
export function yesOutcomeOf(
  market: PredictionMarketSummary,
): PredictionOutcomeSummary | null {
  const named = market.outcomes.find((o) => binarySideOf(o.label) === 'yes')
  return named ?? market.outcomes[0] ?? null
}

function noOutcomeOf(
  market: PredictionMarketSummary,
  yes: PredictionOutcomeSummary,
): PredictionOutcomeSummary | null {
  const named = market.outcomes.find((o) => binarySideOf(o.label) === 'no')
  if (named) return named
  const other = market.outcomes.find((o) => o.pairKey !== yes.pairKey)
  return other ?? null
}

/** At this price a Yes has nothing left to win: 100 cents, rounding aside. */
const DECIDED_PRICE = 0.9995

function isDecided(
  market: PredictionMarketSummary,
  yes: PredictionOutcomeSummary,
): boolean {
  if (market.status === 'closed' || market.status === 'resolved') return true
  return (priceOf(yes.price) ?? 0) >= DECIDED_PRICE
}

/**
 * Whether at most one of the event's answers can come true.
 *
 * One market settles one way, however many outcomes it lists. Several markets
 * are separate questions unless the venue says otherwise, and the prices cannot
 * stand in for that: "Exact score" has one winner and adds up to 300% on a thin
 * book, and two unrelated dates can add up to a fair looking 100%.
 */
export function hasOneWinner(
  event: Pick<PredictionEventSummary, 'markets' | 'exclusive'>,
): boolean {
  return (event.markets ?? []).length <= 1 || event.exclusive === true
}

/**
 * The event's tradeable answers, one row per answer.
 *
 * Multi-market events are the common race shape and each market IS an answer,
 * so its Yes leg is the runner and its No leg rides along for the ladder's
 * second chip. A single market carrying more than two outcomes is the other
 * shape: there every outcome is an answer and none of them is a complement.
 *
 * A plain binary market returns its two legs, which makes `runnersOf` total —
 * callers never branch on shape, they count.
 */
export function runnersOf(
  event: Pick<PredictionEventSummary, 'markets' | 'exclusive'>,
): Array<PredictionRunner> {
  const markets = event.markets ?? []

  if (markets.length > 1) {
    const several = !hasOneWinner(event)
    const runners: Array<PredictionRunner> = []
    for (const market of markets) {
      const yes = yesOutcomeOf(market)
      if (!yes) continue
      runners.push({
        market,
        yes,
        no: noOutcomeOf(market, yes),
        label: market.shortTitle?.trim() || market.title,
        settled: several && isDecided(market, yes),
      })
    }
    return runners
  }

  const only = markets[0]
  if (!only) return []
  if (only.outcomes.length > 2) {
    return only.outcomes.map((outcome) => ({
      market: only,
      yes: outcome,
      no: null,
      label: outcome.label,
      settled: false,
    }))
  }
  return only.outcomes.map((outcome) => ({
    market: only,
    yes: outcome,
    no: only.outcomes.find((o) => o.pairKey !== outcome.pairKey) ?? null,
    label: outcome.label,
    settled: false,
  }))
}

/**
 * The event's markets for a list that keeps the venue's own order, except that
 * the ones already settled go last: a card with room for four must not spend it
 * on levels that were reached in March.
 */
export function openMarketsFirst(
  event: Pick<PredictionEventSummary, 'markets' | 'exclusive'>,
): Array<PredictionMarketSummary> {
  const settled = new Set(
    runnersOf(event)
      .filter((runner) => runner.settled)
      .map((runner) => runner.market),
  )
  return event.markets
    .slice()
    .sort((a, b) => Number(settled.has(a)) - Number(settled.has(b)))
}

/**
 * More than two answers means the ladder and the overround are the right
 * reading, and a two-line Yes/No header is not.
 *
 * Deliberately structural rather than a venue or a category test: "who wins
 * the nomination" and "which strike does CPI land above" are the same shape to
 * a trader even though one is a field of candidates and the other a scalar
 * ladder.
 */
export function isRaceEvent(
  event: Pick<PredictionEventSummary, 'markets'>,
): boolean {
  return runnersOf(event).length > 2
}

/** Which price the overround was summed from — stated, never assumed. */
export type OverroundBasis = 'ask' | 'last'

export type EventOverround = {
  /** Sum of the runners' Yes prices, in collateral units (1.034 = 103.4%). */
  total: number
  /** How far above (or below) a fair 100% the field is priced. */
  edge: number
  basis: OverroundBasis
  /** Runners the sum could read a price for. */
  counted: number
  /** Runners with no price at all — the sum understates by this many. */
  missing: number
}

/**
 * The sum of every Yes price in the field.
 *
 * Only worth reading in a race with one winner: ask `hasOneWinner` first.
 *
 * The basis matters enough to be part of the answer. Summing asks measures
 * what buying the whole field would actually cost, which is the reading the
 * arb depends on; summing last prices measures what the market believes, which
 * is the reading available when the venue is not publishing a full book. Mixing
 * the two per runner would produce a number that is neither, so the basis is
 * chosen once for the whole field: asks when EVERY runner has one, last
 * otherwise.
 *
 * Runners with no price are counted as missing rather than as zero. A field
 * summing to 96% because four runners are unquoted is not an arbitrage, and
 * reporting it as one is the failure this split exists to prevent.
 *
 * Null below two runners: one price is not a field.
 */
export function eventOverround(
  runners: Array<PredictionRunner>,
): EventOverround | null {
  if (runners.length < 2) return null

  const asks = runners.map((r) => priceOf(r.yes.ask))
  const useAsk = asks.every((value) => value !== null)
  const basis: OverroundBasis = useAsk ? 'ask' : 'last'

  let total = 0
  let counted = 0
  let missing = 0
  for (const runner of runners) {
    const value = useAsk
      ? priceOf(runner.yes.ask)
      : (priceOf(runner.yes.price) ?? priceOf(runner.yes.ask))
    if (value === null) {
      missing++
      continue
    }
    total += value
    counted++
  }
  if (counted < 2) return null

  return { total, edge: total - 1, basis, counted, missing }
}

/** A probability is a number strictly inside (0, 1]; anything else is absent. */
function priceOf(value: number | undefined): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  if (value <= 0 || value > 1) return null
  return value
}

/**
 * How much of the probability mass the top `n` runners hold.
 *
 * The board's one-line reading of a 128-runner field: "top 4 hold 50%" says
 * more about the shape of the race than any four rows can.
 */
export function topRunnerShare(
  runners: Array<PredictionRunner>,
  n: number,
): number | null {
  const priced = runners
    .map((r) => priceOf(r.yes.price) ?? priceOf(r.yes.ask))
    .filter((value): value is number => value !== null)
  if (priced.length === 0) return null
  const total = priced.reduce((sum, value) => sum + value, 0)
  if (total <= 0) return null
  const top = priced
    .slice()
    .sort((a, b) => b - a)
    .slice(0, n)
    .reduce((sum, value) => sum + value, 0)
  return top / total
}

/**
 * Runners by probability, richest first, with the settled ones last.
 *
 * The order everything reads: what the board opens on, what a card has room
 * for, which lines the chart draws. Unquoted runners sink, ties keep the
 * venue's order (stable sort).
 */
export function byProbability(
  runners: ReadonlyArray<PredictionRunner>,
): Array<PredictionRunner> {
  return runners
    .slice()
    .sort(
      (a, b) =>
        Number(a.settled) - Number(b.settled) ||
        (runnerPrice(b) ?? 0) - (runnerPrice(a) ?? 0),
    )
}

/** The runner's probability for display and sorting, or null when unquoted. */
export function runnerPrice(runner: PredictionRunner): number | null {
  return priceOf(runner.yes.price) ?? priceOf(runner.yes.ask)
}

/**
 * The runner a binary card takes its headline from.
 *
 * Not `runners[0]`. Both venues are free to order a market's legs however they
 * like, and Polymarket regularly puts No first — so the board was printing a
 * 92% headline in green over a question the market gives an 8% chance. The Yes
 * leg is the one every other reading on the card is stated from (the 24h move
 * is signed from it, the chips price it first), so it is the one the number
 * has to be.
 */
export function headlineRunner(
  runners: Array<PredictionRunner>,
): PredictionRunner | null {
  const named = runners.find((r) => binarySideOf(r.yes.label) === 'yes')
  return named ?? runners[0] ?? null
}

/** The answer a one-line row names, and how likely it is. */
export function favouriteOf(
  event: Pick<PredictionEventSummary, 'markets' | 'exclusive'>,
): { label: string; price: number | null } | null {
  const runners = runnersOf(event)
  const pick =
    runners.length > 2 ? byProbability(runners)[0] : headlineRunner(runners)
  return pick ? { label: pick.label, price: runnerPrice(pick) } : null
}

/**
 * Which noun the field's count takes.
 *
 * A single market carrying many outcomes is a set of OUTCOMES on one question
 * ("which strike does CPI land above"). An event carrying many markets is a
 * set of CANDIDATES, each its own question ("does Newsom win the nomination").
 * The board said "candidates" for both, which reads as nonsense over a scalar
 * ladder.
 */
export type RaceFieldKind = 'outcomes' | 'candidates'

export function raceFieldKind(
  event: Pick<PredictionEventSummary, 'markets'>,
): RaceFieldKind {
  return (event.markets ?? []).length > 1 ? 'candidates' : 'outcomes'
}

/** One block of the race card's mass bar: a runner and the width it holds. */
export type MassSegment = {
  pairKey: string
  /** Absolute probability as a percentage of the whole bar, 0..100. */
  percent: number
}

/**
 * The leaders' share of the bar, in ABSOLUTE probability.
 *
 * The bar's job is to say how much of the field the leaders hold, and the grey
 * tail is the answer's other half: "everyone else". Normalising the segments by
 * their own sum destroyed exactly that — four runners at 5% each filled the
 * whole bar and a race with no favourite looked like a race that was decided.
 *
 * A field priced over 100% (the overround, and on a thin book it can be well
 * over) is squeezed proportionally rather than clipped at whichever runner
 * crossed the edge: the bar can never say more than "all of it", and the
 * ranking inside it has to survive the squeeze.
 */
export function massBarSegments(
  runners: Array<PredictionRunner>,
  n: number,
): Array<MassSegment> {
  const segments: Array<MassSegment> = []
  let total = 0
  for (const runner of byProbability(runners).slice(0, n)) {
    const price = runnerPrice(runner)
    if (price === null) continue
    segments.push({ pairKey: runner.yes.pairKey, percent: price * 100 })
    total += price * 100
  }
  if (total <= 100) return segments
  const scale = 100 / total
  return segments.map((segment) => ({
    ...segment,
    percent: segment.percent * scale,
  }))
}
