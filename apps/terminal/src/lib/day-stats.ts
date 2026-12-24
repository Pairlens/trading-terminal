// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
const DAY_MS = 24 * 60 * 60_000

type Bar = {
  ts: number
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export type DayStats = {
  open: number
  high: number
  low: number
  /** Where the newest hour stands. Minutes old, unlike a ticker. */
  close: number
  /** In the quote currency, valued hour by hour at that hour's own close. */
  quoteVolume: number
}

/**
 * A day out of hourly bars. Only bars inside the window count: a stock's last
 * 24 bars reach back three sessions, and calling that "24h" would be wrong.
 */
export function summarizeDay(
  bars: ReadonlyArray<Bar>,
  now: number,
): DayStats | null {
  const day = bars
    .filter((bar) => bar.ts >= now - DAY_MS && Number.isFinite(bar.close))
    .sort((a, b) => a.ts - b.ts)
  if (day.length === 0) return null
  return {
    open: day[0].open,
    high: Math.max(...day.map((bar) => bar.high)),
    low: Math.min(...day.map((bar) => bar.low)),
    close: day[day.length - 1].close,
    quoteVolume: day.reduce((sum, bar) => sum + bar.volume * bar.close, 0),
  }
}
