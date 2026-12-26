// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** The arithmetic behind an idea you drag into shape. */
import { IDEA_LIFE_MS, ideaTimeframe } from './memory'
import type { Idea } from './memory'

/** One step of the hand: 0.1 at 63, 100 at 45,500. */
export function priceStep(price: number): number {
  return 10 ** (Math.floor(Math.log10(price)) - 2)
}

/** To the step, without the dust a float leaves behind. */
export function toStep(price: number, step = priceStep(price)): number {
  return Number((Math.round(price / step) * step).toPrecision(12))
}

/** The same idea the other way round, its two prices mirrored on now. */
export function flipIdea(idea: Idea, now: number): Idea {
  const mirror = (price: number) => {
    const across = now * 2 - price
    // Nothing trades under zero, so far away it turns by proportion.
    return toStep(across > 0 ? across : (now * now) / price)
  }
  const { side, startsAt, wrongAt } = idea
  return {
    ...idea,
    side: side === 'long' ? 'short' : 'long',
    startsAt: startsAt && {
      price: mirror(startsAt.price),
      when: startsAt.when === 'above' ? 'below' : 'above',
    },
    wrongAt: mirror(wrongAt),
  }
}

/** Somewhere to start from, for an idea typed in by hand. */
export function firstIdea(
  { ref, symbol, price }: { ref: string; symbol: string; price: number },
  chart: string | null | undefined,
  served: ReadonlyArray<string>,
  now: number,
): Idea {
  return {
    ref,
    symbol,
    side: 'long',
    startsAt: { price: toStep(price * 1.03), when: 'above' },
    wrongAt: toStep(price * 0.95),
    timeframe: ideaTimeframe(chart, served),
    until: now + IDEA_LIFE_MS,
    tell: true,
  }
}

export type RulerPart = { kind: 'wrong' | 'on' | 'between'; width: number }

/**
 * The idea as a line of prices, in percent of its width: where it is wrong,
 * where it is on, and where neither has happened.
 */
export function ideaRuler(
  { side, startsAt, wrongAt }: Pick<Idea, 'side' | 'startsAt' | 'wrongAt'>,
  now: number | null,
): {
  parts: Array<RulerPart>
  at: { wrong: number; start: number | null; now: number | null }
} {
  const other =
    startsAt?.price ?? now ?? wrongAt * (side === 'long' ? 1.1 : 0.9)
  const [low, high] = [Math.min(wrongAt, other), Math.max(wrongAt, other)]
  // Held without a price that turned it on, and the live one right on the line
  // that proves it wrong: there still has to be a line to draw.
  const reach = Math.max(high - low, wrongAt * 0.001)
  const from = low - reach * 0.42
  const to = low + reach * 1.42
  const place = (price: number) =>
    Math.min(97, Math.max(3, ((price - from) / (to - from)) * 100))

  const wrong = place(wrongAt)
  const start = startsAt ? place(startsAt.price) : null
  // From the wrong side to the far one, then turned round for a short.
  const long = side === 'long'
  const depth = (at: number) => (long ? at : 100 - at)
  const w = depth(wrong)
  const s = start === null ? w : depth(start)
  const onNearWrong = startsAt !== null && (startsAt.when === 'below') === long
  const parts: Array<RulerPart> = [
    { kind: 'wrong', width: w },
    { kind: onNearWrong ? 'on' : 'between', width: s - w },
    { kind: onNearWrong ? 'between' : 'on', width: 100 - s },
  ]
  return {
    parts: (long ? parts : parts.reverse()).filter(({ width }) => width > 0),
    at: { wrong, start, now: now === null ? null : place(now) },
  }
}

/** The one number two sentences differ in: "1%" became "2%". */
export function numberChanged(
  before: string,
  after: string,
): { from: string; to: string } | null {
  const numbers = (text: string) => text.match(/\d+(?:[.,]\d+)*\s?%?/g) ?? []
  const [old, now] = [numbers(before), numbers(after)]
  if (old.length !== now.length) return null
  const changed = old.flatMap((from, i) =>
    from.trim() === now[i].trim()
      ? []
      : [{ from: from.trim(), to: now[i].trim() }],
  )
  return changed.length === 1 ? changed[0] : null
}
