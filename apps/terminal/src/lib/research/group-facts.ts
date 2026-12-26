// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Several instruments held side by side, in numbers.
 *
 * The same three figures go to the writer as facts and into the picture of the
 * group, so the sentence and the bars next to it can not disagree.
 */
import { against } from './chart-facts'
import type { CopilotCandle } from '@/lib/copilot/tool-deps'
import { toOldestFirst } from '@/lib/copilot/tool-deps'

const DAY = 86_400_000
/** How far back a fall is one that people still talk about. */
const FALL_DAYS = 90

export type Fall = {
  /** The highest close before it, and the lowest after that. */
  from: { at: number; close: number }
  to: { at: number; close: number }
  /** In percent, below zero. */
  fell: number
  /** How much of it came back. 1 is all of it, and more is past the top. */
  wonBack: number
}

/** The deepest fall of the last months. Null when it only went up. */
export function deepestFall(candles: Array<CopilotCandle>): Fall | null {
  const bars = toOldestFirst(candles)
  const last = bars.at(-1)
  if (!last) return null
  let top: CopilotCandle | null = null
  let worst: { top: CopilotCandle; low: CopilotCandle } | null = null
  for (const bar of bars) {
    if (bar.ts < last.ts - FALL_DAYS * DAY || bar.close <= 0) continue
    if (!top || bar.close > top.close) top = bar
    else if (
      !worst ||
      bar.close / top.close < worst.low.close / worst.top.close
    )
      worst = { top, low: bar }
  }
  if (!worst) return null
  const { top: from, low: to } = worst
  if (from.close <= to.close) return null
  return {
    from: { at: from.ts, close: from.close },
    to: { at: to.ts, close: to.close },
    fell: (to.close / from.close - 1) * 100,
    wonBack: (last.close - to.close) / (from.close - to.close),
  }
}

const average = (values: Array<number>) =>
  values.reduce((sum, value) => sum + value, 0) / values.length

/**
 * What changes hands on a day, in the money it is priced in: the last week
 * against the month before it. The day that is still going is in neither.
 */
export function tradedADay(
  candles: Array<CopilotCandle>,
): { now: number; before: number } | null {
  const days = toOldestFirst(candles)
    .slice(0, -1)
    .map(({ close, volume }) => close * volume)
  if (days.length < 21) return null
  const now = average(days.slice(-7))
  const before = average(days.slice(-37, -7))
  return now > 0 && before > 0 ? { now, before } : null
}

/** How closely its days go the way of another's, from -1 to 1. */
export function followsAs(
  candles: Array<CopilotCandle>,
  leader: Array<CopilotCandle>,
): number | null {
  return against(candles, leader)?.correlation ?? null
}

/** The close on a day, or the last one before it. */
export function closeOn(
  candles: Array<CopilotCandle>,
  at: number,
): number | null {
  const found = toOldestFirst(candles)
    .filter(({ ts }) => ts <= at)
    .at(-1)
  return found && found.close > 0 ? found.close : null
}

/** From the close of a day to the last one, in percent. */
export function movedSince(
  candles: Array<CopilotCandle>,
  at: number,
): number | null {
  const then = closeOn(candles, at)
  const now = toOldestFirst(candles).at(-1)?.close
  return then && now ? (now / then - 1) * 100 : null
}
