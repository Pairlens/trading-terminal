// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a desk needs before its real panels can be looked at in the store: a
 * size it would really have, something to show, and names of its own, so that
 * nothing in a picture is ever taken for a panel of somebody's board.
 */
import { venueAccess } from '@pairlens/plugins/venue-access'
import {
  isVenueBoundClass,
  marketServesClass,
} from '@pairlens/shared/market-ref'
import type { InstrumentClass } from '@pairlens/shared/market-ref'

import type {
  LayoutCell,
  PaneInstance,
  TerminalLayout,
  WorkspaceVariableDefinition,
} from '@/lib/layout/types'
import type { MarketOption } from '@/hooks/use-available-markets'
import type { PredictionVenueResult } from '@/hooks/use-prediction-events'
import { isDexPairKey, isNftPairKey, isPerpPairKey } from '@/lib/pairs'
import { eventVolume } from '@/lib/predictions/board'

export type Place = { pairKey: string; market: string }

const PICTURE = 'store-picture'

/** The one chart state every panel of a picture shares. */
export const PICTURE_SCOPE = PICTURE

const placeOf = (value: unknown): Place | null => {
  const place = value as Partial<Place> | undefined
  return place?.pairKey && place.market
    ? { pairKey: place.pairKey, market: place.market }
    : null
}

/** What the desk opens on, when it opens on one thing. */
export function startOf(
  variables: ReadonlyArray<WorkspaceVariableDefinition>,
): Place | null {
  const first = variables.find((variable) => variable.type === 'pair')
  return placeOf(first?.defaultValue)
}

/** The panels of a stock desk that are empty without a price. */
const SHOW_A_PRICE = new Set(['chart', 'trades', 'level-1'])

/**
 * The layout as it is looked at. A desk with a pair per chart gets each one
 * written on its panel; on any other every panel shows the example, and no
 * account is ever filled in.
 */
export function pictureOf(
  layout: TerminalLayout,
  variables: ReadonlyArray<WorkspaceVariableDefinition>,
  /** Where a pair is really asked for, when its own exchange cannot be. */
  reach: (place: Place) => Place | null = (place) => place,
  /** Where the price of a share comes from while no broker is connected. */
  shareAt: Place | null = null,
): TerminalLayout {
  const pairs = new Map(
    variables.flatMap((variable) => {
      const start =
        variable.type === 'pair' ? placeOf(variable.defaultValue) : null
      const place = start && reach(start)
      return place ? [[variable.name, place] as const] : []
    }),
  )
  const several = pairs.size > 1

  const paneOf = (pane: PaneInstance): PaneInstance => {
    const own = several ? pairs.get(pane.bindings?.['active-pair'] ?? '') : null
    const told = placeOf(pane.overrides?.['active-pair'])
    const pair =
      own ??
      (told && reach(told)) ??
      (SHOW_A_PRICE.has(pane.type) ? shareAt : null)
    return {
      id: `${PICTURE}:${pane.id}`,
      type: pane.type,
      ...(pane.overrides || pair
        ? {
            overrides: {
              ...pane.overrides,
              ...(pair ? { 'active-pair': pair } : {}),
            },
          }
        : {}),
    }
  }

  return {
    version: 1,
    columns: (layout.columns ?? []).flatMap((column) => {
      const cells = (column.cells ?? []).flatMap((cell): Array<LayoutCell> => {
        const panes = (cell.panes ?? []).filter((pane) => pane?.type)
        if (panes.length === 0) return []
        return [
          {
            ...cell,
            id: `${PICTURE}:${cell.id}`,
            panes: panes.map(paneOf),
            activeTabIndex: Math.min(
              Math.max(0, cell.activeTabIndex || 0),
              panes.length - 1,
            ),
          },
        ]
      })
      return cells.length > 0
        ? [{ ...column, id: `${PICTURE}:${column.id}`, cells }]
        : []
    }),
  }
}

/** How wide a window a desk is made for, by how many columns it has. */
const WIDTHS = [1100, 1100, 1240, 1400, 1840, 2280, 2700]
/** Lower than this, the panels of a column stand on each other's feet. */
const LEAST_HEIGHT = 820

/**
 * The size the board is laid out at, and how much smaller it is then drawn.
 * Never larger than life: a big box gets a bigger window, not bigger letters.
 */
export function pictureSize(
  columns: number,
  box: { width: number; height: number },
): { width: number; height: number; scale: number } {
  const width = Math.round(
    Math.max(
      box.width,
      WIDTHS[Math.min(columns, WIDTHS.length - 1)],
      (LEAST_HEIGHT * box.width) / Math.max(box.height, 1),
    ),
  )
  const scale = box.width / width
  return { width, height: Math.round(box.height / scale), scale }
}

/**
 * An exchange that answers for this here and now: in this build, in this
 * country, and without a key nobody has given it.
 */
export function answers(
  market: MarketOption,
  country: string,
  hasKey: (market: string) => boolean,
): boolean {
  return (
    !market.desktopOnly &&
    (!market.credentialedMarketData || hasKey(market.value)) &&
    venueAccess(market.value, country).kind !== 'refused'
  )
}

/** What a pair is, by the way it is written. */
function classOf(pair: string): InstrumentClass {
  if (isNftPairKey(pair)) return 'nft'
  if (isDexPairKey(pair)) return 'dex'
  if (isPerpPairKey(pair)) return 'perp'
  return pair.includes('-') ? 'spot' : 'stocks'
}

/**
 * Where to look at a pair. On the exchange the desk names whenever that one
 * answers, or on the first other one that lists things of its kind: a chart of
 * bitcoin says the same on both, and an empty one says nothing.
 */
export function reachable(
  place: Place,
  open: ReadonlyArray<MarketOption>,
): Place | null {
  if (open.some((market) => market.value === place.market)) return place
  const cls = classOf(place.pairKey)
  if (isVenueBoundClass(cls)) return null
  const other = open.find((market) =>
    marketServesClass(market.assetClasses, cls),
  )
  return other ? { ...place, market: other.value } : null
}

/** Who has perpetuals on shares, and sends their prices to a browser. */
const SHARE_VENUES = ['binance-futures', 'okx-futures', 'bybit-futures']

/**
 * A share's price for somebody without a broker: the perpetual on it, which
 * follows it and is there for everybody. Null when the broker answers.
 */
export function shareElsewhere(
  place: Place,
  open: ReadonlyArray<MarketOption>,
): Place | null {
  if (classOf(place.pairKey) !== 'stocks' || reachable(place, open)) return null
  const market = SHARE_VENUES.find((id) => open.some((one) => one.value === id))
  return market ? { pairKey: `${place.pairKey}-USDT-USDT`, market } : null
}

/** The question most money is on, on whichever venue it is asked. */
export function busiestOf(
  venues: ReadonlyArray<Pick<PredictionVenueResult, 'market' | 'events'>>,
): Place | null {
  let most = -1
  let place: Place | null = null
  for (const { market, events } of venues) {
    for (const event of events) {
      const volume = eventVolume(event) ?? 0
      if (volume <= most) continue
      most = volume
      place = { pairKey: event.id, market }
    }
  }
  return place
}
