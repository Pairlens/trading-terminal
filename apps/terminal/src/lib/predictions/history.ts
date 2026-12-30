// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * How far back the chart of an answer looks.
 *
 * Most answers of a big question change hands a few times a week, and a venue
 * that is asked for 168 candles of such a one goes on asking until it has them.
 * At Kalshi that was one request after the other, and a line of a week that was
 * really of a month. So a chart of answers says when it begins.
 */
import type { Candle } from '@pairlens/shared/types'

/** So many candles of this length, the last of them the one of right now. */
export type AnswerSpan = { limit: number; intervalMs: number }

/**
 * What to ask a venue for. It begins with the candle that was open that long
 * ago, so the first price is the one of a week ago and not of an hour later.
 * One more may fit in, as a moment goes by until the venue is asked.
 */
export function askSince(
  { limit, intervalMs }: AnswerSpan,
  now = Date.now(),
): { limit: number; startTs: number } {
  return { limit: limit + 2, startTs: now - limit * intervalMs }
}

/**
 * A close for each stretch of time up to now, oldest first.
 *
 * Where nobody traded the last price stands. Lines that are drawn next to each
 * other by their position have to end on the same day, and one that skips its
 * quiet days would end a week early.
 */
export function closesUntilNow(
  candles: ReadonlyArray<Pick<Candle, 'ts' | 'close'>>,
  { limit, intervalMs }: AnswerSpan,
  now = Date.now(),
): Array<number> {
  const placeOf = (ts: number) => Math.floor(ts / intervalMs)
  const last = placeOf(now)
  const first = last - limit + 1
  const closes = new Map<number, number>()
  for (const { ts, close } of [...candles].sort((a, b) => a.ts - b.ts)) {
    // What came before the first one says where the line begins.
    if (Number.isFinite(close)) closes.set(Math.max(first, placeOf(ts)), close)
  }
  const line: Array<number> = []
  for (let place = first; place <= last; place++) {
    const close = closes.get(place) ?? line.at(-1)
    if (close !== undefined) line.push(close)
  }
  return line
}
