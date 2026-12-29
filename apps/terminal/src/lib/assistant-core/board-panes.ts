// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// ── What a pane on a board is of, in the words of a model ────────────
//
// "A board that compares BTC, XRP, ETH and PEPE" is four charts, and each
// has to say which one it is. A pane in a layout may therefore be written
// with a pair of its own, and a timeframe. This is the shape of that, one
// for a saved workspace and for the board on screen, and the reading of it:
// a model writes "PEPE" and the board needs PEPE-USDT on an exchange that
// lists it and answers here.

import { z } from 'zod'

import { marketServesClass } from '@pairlens/shared/market-ref'
import type { ActivePairState } from '@/lib/active-pair-context'
import type { CopilotMarketDataHandle } from '@/lib/copilot/tool-deps'
import type { LayoutSpecPane, PaneReading } from '@/lib/layout/layout-spec'
import {
  VALID_TIMEFRAMES,
  normalizePair,
  normalizeTimeframe,
} from '@/lib/copilot/tool-deps'
import { venuesHere } from '@/lib/copilot/read-target'
import { PAIR_SLOT, TIMEFRAME_SLOT } from '@/lib/layout/several-charts'
import {
  everyExchangeIsKnown,
  listedOn,
  pairAt,
  surelyA,
} from '@/lib/market-ref/where-it-trades'
import { activeMarket } from '@/lib/switch-market'

/** What a pane can be told to show. Spread into whatever names a pane. */
export const PANE_SHOWS = {
  pair: z
    .string()
    .optional()
    .describe(
      'What this pane shows, e.g. ETH-USDT or ETH. Only for a pane that requires workspace:active-pair. Leave it out to follow the board’s own pair.',
    ),
  market: z
    .string()
    .optional()
    .describe(
      'The exchange id for that pair. Leave it out and one that lists it is chosen.',
    ),
  timeframe: z
    .string()
    .optional()
    .describe(
      `For a chart, its candles: ${VALID_TIMEFRAMES.join(', ')}. Leave it out for the usual one.`,
    ),
}

const PANE_SCHEMA = z.union([
  z.string().describe('A pane type id from list_pane_types.'),
  z
    .object({
      type: z.string().describe('A pane type id from list_pane_types.'),
      ...PANE_SHOWS,
    })
    .describe(
      'A pane with something of its own to show. A board can hold as many charts as needed, each with its own pair or timeframe.',
    ),
])

export const LAYOUT_SCHEMA = z
  .object({
    columns: z
      .array(
        z.object({
          width: z
            .number()
            .optional()
            .describe(
              'Share of the board width, roughly a percentage. Omit for an even split.',
            ),
          cells: z
            .array(
              z.object({
                height: z
                  .number()
                  .optional()
                  .describe(
                    'Share of this column height. Omit for an even split.',
                  ),
                panes: z
                  .array(PANE_SCHEMA)
                  .describe(
                    'One pane, or several that render as tabs. A pane is its type id, or an object when it shows a pair or a timeframe of its own.',
                  ),
              }),
            )
            .describe('Cells stacked top to bottom in this column.'),
        }),
      )
      .describe('Columns, left to right.'),
  })
  .describe(
    'The board geometry: columns left to right, each holding cells stacked top to bottom, each cell holding one pane or several as tabs. To compare four coins, make four chart panes, each with its own pair.',
  )

export type LayoutArg = z.infer<typeof LAYOUT_SCHEMA>

export type BoardPaneDeps = {
  getMarketData: () => Pick<CopilotMarketDataHandle, 'availableMarkets'> | null
  /** What is on screen, whose exchange is the first one asked. */
  getFocus: () => { market?: string | null; pair?: string | null } | null
}

type Shows = Omit<Exclude<LayoutSpecPane, string>, 'type'>

const isForCoins = ({ assetClasses }: ReturnType<typeof venuesHere>[number]) =>
  marketServesClass(assetClasses, 'spot')

/** Find a pair the way it was written, or say what is wrong with it. */
export function findPair(
  { pair, market }: { pair: string; market?: string },
  deps: BoardPaneDeps,
): ActivePairState | { error: string } {
  const key = normalizePair(pair)
  const focus = deps.getFocus()
  const venues = venuesHere({
    getMarketData: deps.getMarketData as Parameters<
      typeof venuesHere
    >[0]['getMarketData'],
  })

  if (market) {
    const wanted = market.trim().toLowerCase()
    const venue = venues.find(
      ({ value, label }) => value === wanted || label.toLowerCase() === wanted,
    )
    if (!venue) {
      return {
        error: `"${market}" is not an exchange that can be used here. Leave market out, or call list_markets for the ones that can.`,
      }
    }
    if (venue.desktopOnly) {
      return {
        error: `${venue.label} needs the desktop app. Leave market out and another exchange is chosen.`,
      }
    }
    const written = pairAt(key, { markets: [venue], inUse: [venue.value] })
    if (!written && /^[A-Z0-9]+$/.test(key) && isForCoins(venue)) {
      return {
        error: `"${pair}" is not a pair on ${venue.label}. Write both halves, as in ${key}-USDT, or call search_instruments.`,
      }
    }
    return { pairKey: written?.pair ?? key, market: venue.value }
  }

  if (focus?.market && focus.pair && normalizePair(focus.pair) === key) {
    return { pairKey: focus.pair, market: focus.market }
  }
  const nobodyHasIt =
    key.includes('-') &&
    surelyA(key) === 'spot' &&
    everyExchangeIsKnown() &&
    listedOn(key).length === 0
  const place = nobodyHasIt
    ? null
    : pairAt(key, {
        markets: venues,
        inUse: [focus?.market, activeMarket()],
      })
  return place
    ? { pairKey: place.pair, market: place.market }
    : {
        error: `Nothing connected here is known to trade "${pair}". Call search_instruments to find it, then give both pair and market.`,
      }
}

/** Read what a pane was told to show into what the board keeps on it. */
export function paneReader(deps: BoardPaneDeps) {
  return ({ pair, market, timeframe }: Shows): PaneReading => {
    const overrides: Record<string, unknown> = {}
    if (pair) {
      const found = findPair({ pair, market }, deps)
      if ('error' in found) return found
      overrides[PAIR_SLOT] = found
    }
    if (timeframe) {
      const known = normalizeTimeframe(timeframe)
      if (!known) {
        return {
          error: `"${timeframe}" is not a timeframe. Use one of: ${VALID_TIMEFRAMES.join(', ')}.`,
        }
      }
      overrides[TIMEFRAME_SLOT] = known
    }
    return { overrides }
  }
}
