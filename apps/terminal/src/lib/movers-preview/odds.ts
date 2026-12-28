// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Odds that moved: when they changed their mind, and what is to be got.
 *
 * Everything is in points out of a hundred, which is how a probability is
 * compared.
 */
import type { Candle } from '@pairlens/shared/types'
import type { VerdictTone } from '@/lib/memecoins/verdict'

const HOUR = 3_600_000
const DAY_HOURS = 24

export type OddsDay = {
  /** The last 24 hours, an answer an hour, ending on now. */
  hours: Array<number>
  /** The hour that moved most: where in `hours` it ended, and by how much. */
  biggest: { index: number; at: number; points: number } | null
  /** Where it stood a week ago. Null when it is younger than that. */
  weekAgo: number | null
}

/**
 * A venue leaves out the hours nobody traded in. It did not change its mind in
 * them, so the last answer is carried through.
 */
export function oddsDay(
  candles: ReadonlyArray<Candle>,
  price: number,
  now: number,
): OddsDay {
  const sorted = [...candles].sort((a, b) => a.ts - b.ts)
  const at = (moment: number): number | null => {
    let answer: number | null = null
    for (const candle of sorted) {
      if (candle.ts + HOUR > moment) break
      answer = candle.close * 100
    }
    return answer
  }
  const hours: Array<number> = []
  let biggest: OddsDay['biggest'] = null
  for (let i = 0; i <= DAY_HOURS; i++) {
    const moment = now - (DAY_HOURS - i) * HOUR
    const value = i === DAY_HOURS ? price * 100 : at(moment)
    if (value === null) continue
    const before = hours.at(-1)
    if (before !== undefined) {
      const points = value - before
      if (Math.abs(points) > Math.abs(biggest?.points ?? 0)) {
        biggest = { index: hours.length, at: moment - HOUR / 2, points }
      }
    }
    hours.push(value)
  }
  return {
    hours,
    biggest,
    weekAgo: at(now - 7 * DAY_HOURS * HOUR),
  }
}

/** Points in one hour that are a jump, when they are half of the day's too. */
const JUMP = 3
/** Cents between buyers and sellers that eat what there is to win. */
const WIDE_GAP = 3

export type OddsReading = {
  tone: VerdictTone
  /** The one to say, most pressing first. */
  kind: 'live' | 'gap' | 'jump' | 'walk'
}

export function readOdds({
  biggest,
  gap,
  move,
  now,
  startsAt,
}: {
  biggest: OddsDay['biggest']
  /** In cents. Null when one side has nobody. */
  gap: number | null
  /** In points, over the day. */
  move: number
  now: number
  /** When the game starts, where it is about one. */
  startsAt: number | undefined
}): OddsReading {
  const live = startsAt !== undefined && startsAt <= now
  const wide = gap !== null && gap >= WIDE_GAP
  if (live) return { tone: wide ? 'bad' : 'one', kind: 'live' }
  if (wide) return { tone: 'one', kind: 'gap' }
  const jumped =
    biggest !== null &&
    Math.abs(biggest.points) >= Math.max(JUMP, Math.abs(move) / 2)
  return { tone: 'none', kind: jumped ? 'jump' : 'walk' }
}

export const isWideGap = (gap: number | null): boolean =>
  gap !== null && gap >= WIDE_GAP

/** "72", "<1": never a nought for what can still happen. */
export function pointsText(points: number): string {
  if (points > 0 && points < 1) return '<1'
  if (points > 99 && points < 100) return '>99'
  return String(Math.round(points))
}

/** What a hundred dollars comes back as, at a price between 0 and 1. */
export const paysBack = (price: number): number => Math.round(100 / price)
