// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Which intervals a venue actually serves, and what to chart when the user's
 * choice is not one of them.
 *
 * Every CEX on the ccxt bridge accepts the nine intervals the terminal offers,
 * so for years the toolbar could hardcode the list and the persisted
 * `terminal.timeframe` could be handed straight to the connector. Prediction
 * venues broke that: Kalshi's OHLCV endpoint takes 1m/1h/1d and 400s on
 * anything else, Polymarket takes four. A persisted `15m` therefore reached
 * Polymarket, the history probe failed, and the chart sat on "Analyzing
 * market…" — and because that probe is also the availability probe, the pair
 * was then published as unlisted and the trade pane hid itself behind "isn't
 * available on Polymarket" while the ticket worked perfectly.
 *
 * So the clamp happens at the CONSUMER and the preference is never rewritten.
 * The user picked 15m; a venue that cannot draw it is the venue's limitation,
 * not a change of mind, and switching back to a CEX has to land on 15m again.
 * Same shape as the asset-class coercion in `market-asset-classes.ts`: the
 * stored value stays, the resolved one adapts.
 */

import { TIMEFRAME_TO_MS } from '@pairlens/shared/timeframe'

/**
 * Duration of each interval, for ordering only — the shared union's own
 * table, not a copy. An interval added to `Timeframe` is therefore orderable
 * here the moment it exists, where a local copy would have gone on quietly
 * treating it as unknown. A string that is NOT in the union (a third-party
 * connector's own spelling) has no position in the order and is never chosen
 * as a clamp target, though it is still honoured when the venue and the user
 * agree on it.
 */
const TIMEFRAME_MS: Record<string, number> = TIMEFRAME_TO_MS

/**
 * The venue's list, ordered shortest first. Unknown spellings sort last in
 * their declared order rather than being dropped: a connector may serve an
 * interval this build has no chip for, and the user can still be ON it.
 */
export function orderTimeframes(timeframes: Array<string>): Array<string> {
  return [...timeframes].sort((a, b) => {
    const left = TIMEFRAME_MS[a]
    const right = TIMEFRAME_MS[b]
    if (left === undefined && right === undefined) return 0
    if (left === undefined) return 1
    if (right === undefined) return -1
    return left - right
  })
}

/**
 * The interval to actually chart, given what the user wants and what the venue
 * serves.
 *
 * The rule is **nearest smaller, else smallest**:
 *  - the venue serves it, or declares nothing at all → the user's choice
 *    (an empty list means "this venue did not say", and assuming capability is
 *    what every other unknown-venue check in the terminal does);
 *  - otherwise the longest supported interval SHORTER than the request. Down
 *    rather than up because a shorter bar is strictly more information: the
 *    user's window still fits on screen, just in finer bars. Rounding up hides
 *    detail they asked to see and can leave a young market with two bars;
 *  - and when nothing is shorter (a 1m request on a venue whose floor is 1h),
 *    the shortest one there is — the closest thing to what was asked for.
 *
 * Deterministic and pure: the same request on the same venue always charts the
 * same interval, so a reload does not move the chart.
 */
export function clampTimeframeToVenue(
  desired: string,
  supported: Array<string>,
): string {
  if (supported.length === 0) return desired
  if (supported.includes(desired)) return desired

  const ordered = orderTimeframes(supported)
  const target = TIMEFRAME_MS[desired]
  if (target === undefined) return ordered[0] ?? desired

  let best: string | null = null
  for (const candidate of ordered) {
    const ms = TIMEFRAME_MS[candidate]
    if (ms === undefined || ms >= target) continue
    best = candidate
  }
  return best ?? ordered[0] ?? desired
}

export type TimeframeOption = {
  value: string
  /** Chip label — `1D`, not `1d`. The stored value stays lowercase. */
  short: string
  longKey: string
}

/**
 * The intervals this build offers, in order. The desktop's toolbar and the
 * phone's row present the same list in different shapes, so a new interval
 * reaches both.
 */
export const TIMEFRAME_OPTIONS: Array<TimeframeOption> = [
  {
    value: '1m',
    short: '1m',
    longKey: 'chart.timeframes.1m',
  },
  {
    value: '5m',
    short: '5m',
    longKey: 'chart.timeframes.5m',
  },
  {
    value: '15m',
    short: '15m',
    longKey: 'chart.timeframes.15m',
  },
  {
    value: '30m',
    short: '30m',
    longKey: 'chart.timeframes.30m',
  },
  {
    value: '1h',
    short: '1h',
    longKey: 'chart.timeframes.1h',
  },
  {
    value: '2h',
    short: '2h',
    longKey: 'chart.timeframes.2h',
  },
  {
    value: '4h',
    short: '4h',
    longKey: 'chart.timeframes.4h',
  },
  {
    value: '1d',
    short: '1D',
    longKey: 'chart.timeframes.1d',
  },
  {
    value: '3d',
    short: '3D',
    longKey: 'chart.timeframes.3d',
  },
  {
    value: '1w',
    short: '1W',
    longKey: 'chart.timeframes.1w',
  },
  {
    value: '1M',
    short: '1M',
    longKey: 'chart.timeframes.1M',
  },
]

/**
 * The subset of the list a venue can actually draw.
 *
 * A venue that declares nothing keeps all eleven — that is every CEX, and
 * assuming capability is what the terminal's other unknown-venue checks do.
 * An intersection that comes back empty also falls back to the full list
 * rather than rendering a picker with no rows: a connector spelling its
 * intervals in a way this build does not recognise is a reason to offer the
 * usual chips, not to offer none.
 */
export function supportedTimeframeOptions(
  supported: Array<string>,
): Array<TimeframeOption> {
  if (supported.length === 0) return TIMEFRAME_OPTIONS
  const allowed = new Set(supported)
  const filtered = TIMEFRAME_OPTIONS.filter((option) =>
    allowed.has(option.value),
  )
  return filtered.length > 0 ? filtered : TIMEFRAME_OPTIONS
}
