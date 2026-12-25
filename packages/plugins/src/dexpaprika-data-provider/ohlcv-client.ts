// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { restFetch as fetch } from '@pairlens/market-engine/http'
import {
  isProviderThrottledError,
  isTransportError,
} from '@pairlens/market-engine/errors'
import { assertNotThrottled } from '@pairlens/market-engine/provider-throttle'
import { DEXPAPRIKA_PROVIDER } from './throttle'
import { resolvePool } from './pool-resolver'
import type { Candle } from '@pairlens/shared/types'

const API_BASE = 'https://api.dexpaprika.com'

const HOUR_S = 60 * 60

/**
 * What DexPaprika serves without an API key, which is how this provider runs:
 * bars of an hour or longer, over the last 24 hours. Anything finer or older is
 * a 403 (measured 2026-12-23).
 */
const INTERVALS: Record<
  string,
  { interval: string; barS: number; group?: number }
> = {
  '1h': { interval: '1h', barS: HOUR_S },
  // Not native, so built from four 1h bars.
  '4h': { interval: '1h', barS: 4 * HOUR_S, group: 4 },
  '6h': { interval: '6h', barS: 6 * HOUR_S },
  '12h': { interval: '12h', barS: 12 * HOUR_S },
  '1d': { interval: '24h', barS: 24 * HOUR_S },
}

/** The 24 hours, less a minute so a slow request is still inside them. */
const HISTORY_S = 24 * HOUR_S - 60

/**
 * The oldest bar to ask for, in epoch seconds. `start` is required.
 *
 * Rounded UP to a bar boundary: rounding down would step outside the 24 hours,
 * and a start in the middle of a 4h bar would group the wrong four.
 */
export function historyStart(nowS: number, barS: number, limit: number) {
  const oldest = nowS - Math.min(limit * barS, HISTORY_S)
  return Math.ceil(oldest / barS) * barS
}

type OhlcvBar = {
  time_open: string
  open: number
  high: number
  low: number
  close: number
  volume: number
}

/**
 * Fetch OHLCV candle data from DexPaprika.
 *
 * A timeframe it does not serve is refused rather than answered with no
 * candles. An empty list is an answer: behind a throttled GeckoTerminal it
 * would replace "ask again in a moment" with "this pair has no history".
 */
export async function fetchOhlcv(
  pair: string,
  timeframe: string,
  limit: number,
  network = 'solana',
): Promise<Array<Candle>> {
  const served = INTERVALS[timeframe]
  if (!served) {
    throw new Error(
      `DexPaprika does not publish ${timeframe} candles without an API key. It serves bars of an hour or longer.`,
    )
  }
  const { interval, barS, group = 1 } = served

  const pool = await resolvePool(pair, network)
  if (!pool) return []

  const start = historyStart(Math.floor(Date.now() / 1000), barS, limit)
  // The bars are the first coin's unless they are asked for the other way.
  const inversed = pool.leg === 'quote' ? '&inversed=true' : ''
  // A day never holds more, and the venue refuses a limit over 1000 outright.
  const count = Math.min(limit * group, 24)

  try {
    const res = await fetch(
      `${API_BASE}/networks/${network}/pools/${pool.id}/ohlcv?start=${start}&interval=${interval}&limit=${count}${inversed}`,
    )
    // A throttle is not an empty chart: it has to propagate so the terminal
    // retries instead of recording the pair as one this venue does not carry.
    assertNotThrottled(res, DEXPAPRIKA_PROVIDER)
    if (!res.ok) return []

    const bars = (await res.json()) as Array<OhlcvBar>
    const candles: Array<Candle> = bars.map((b) => ({
      ts: new Date(b.time_open).getTime(),
      open: b.open,
      high: b.high,
      low: b.low,
      close: b.close,
      volume: b.volume,
    }))

    if (group === 1) return candles.slice(-limit)
    return aggregate(candles, group).slice(-limit)
  } catch (err) {
    if (isProviderThrottledError(err) || isTransportError(err)) throw err
    return []
  }
}

function aggregate(candles: Array<Candle>, factor: number): Array<Candle> {
  const result: Array<Candle> = []
  for (let i = 0; i < candles.length; i += factor) {
    const group = candles.slice(i, i + factor)
    if (group.length === 0) continue
    result.push({
      ts: group[0].ts,
      open: group[0].open,
      high: Math.max(...group.map((c) => c.high)),
      low: Math.min(...group.map((c) => c.low)),
      close: group[group.length - 1].close,
      volume: group.reduce((sum, c) => sum + c.volume, 0),
    })
  }
  return result
}
