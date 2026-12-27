// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The ready-made boards for a pair page, as geometry.
 *
 * Each one is for a way of trading, never for a screen size: the ones that need
 * another arrangement on an ultrawide have a `_WIDE` twin, and the window picks
 * (`default-layout.ts`). In a twin the panels keep about the size they have on
 * one monitor, and the room that is left goes to what you would otherwise open
 * a second window for. Names, texts and who gets offered which are in the
 * Workspace Store catalog.
 *
 * The boards for perps, predictions, on-chain, stocks, memecoins and NFTs are
 * not here. They ship with the family plugin that owns each class, through
 * `contributes.workspaces`, so uninstalling a family takes its boards out of
 * the store, the Workspaces menu and Discovery with it.
 * `workspaces/pair-workspace.ts` imports the raw geometry of their defaults
 * statically, because a saved layout has to boot whether or not the plugin is
 * installed.
 */
import { board, chartAt, onPair, open, webAt } from '@pairlens/shared/board'
import { layoutId, normalizeLayout } from './utils'
import type { TerminalLayout } from './types'

/**
 * Spot Execution, the spot pair default. Chart, tabbed data strip and the risk
 * bar on the left; a rail that leads with the cross-venue ladder above the
 * order book and the ticket.
 *
 * The ladder goes first on purpose. `use-venue-quotes` already streams every
 * connected venue's best bid and ask for the latency probe, so ranking them by
 * price costs nothing and answers the question a trader asks right before
 * clicking: which venue fills this cheapest. The book below it then shows the
 * depth on the one they picked.
 *
 * Positions is the first tab of the data strip, because once you hold something
 * it is the one you look for, but the strip OPENS on Trades. A fresh terminal
 * has no positions to show, so opening on them was an empty state on every
 * install; the tape is live the moment the chart is.
 */
export const PRESET_DEFAULT: TerminalLayout = board(
  [
    76.6,
    [71, 'chart'],
    [24, 'positions', open('trades'), 'data-log', 'depth', 'pair-info'],
    [5, 'risk'],
  ],
  [23.4, [23, 'venue-ladder'], [34, 'orderbook'], [43, 'trade-entry']],
)

/**
 * The same desk in an ultrawide window: the usual board keeps its sizes, and
 * what is left goes to the watchlist, the hour and the day of the same pair,
 * and a tape of its own.
 */
export const PRESET_DEFAULT_WIDE: TerminalLayout = board(
  [9.9, [100, 'watchlist']],
  [
    44,
    [71, 'chart'],
    [24, 'positions', 'data-log', 'depth', 'pair-info'],
    [5, 'risk'],
  ],
  [25.2, [50, chartAt('1h')], [50, chartAt('1d')]],
  [10.1, [19, 'venue-ladder'], [38, 'orderbook'], [43, 'trades']],
  [10.8, [50, 'trade-entry'], [50, 'market-pulse']],
)

/** One chart and nothing else. What is not here is the point. */
export const CHART_ONLY: TerminalLayout = board([100, [100, 'chart']])

/**
 * Scalping. The book has a column from top to bottom, so far more of it shows
 * than on any other board, and the tape runs under the ticket, where the eyes
 * already are when an order goes in.
 */
export const SCALPING: TerminalLayout = board(
  [54, [76, 'chart'], [24, 'positions', 'data-log']],
  [22, [100, 'orderbook']],
  [24, [50, 'trade-entry'], [50, 'trades']],
)

export const SCALPING_WIDE: TerminalLayout = board(
  [38, [76, 'chart'], [24, 'positions', 'data-log']],
  [22, [55, chartAt('1h')], [45, 'depth']],
  [14, [100, 'orderbook']],
  [13, [100, 'trades']],
  [13, [50, 'trade-entry'], [22, 'venue-ladder'], [28, 'market-pulse']],
)

/**
 * Swing trading, for a position held longer than a session. Which way each
 * timeframe points stands over the pair's own news, and how much to buy stands
 * over the ticket it fills in: with a stop days away, the size is the decision.
 *
 * No order book and no depth pane, which is the point rather than an omission:
 * those are the two panes that open a per-venue depth stream, and a board meant
 * to stay open all day should not hold one. What replaces them is context: what
 * the pair did, what is being written about it, and how the rest of its sector
 * traded.
 */
export const SWING_TRADING: TerminalLayout = board(
  [52, [66, 'chart'], [34, 'pair-dossier', 'positions', 'notes']],
  [24, [48, 'timeframes'], [52, 'symbol-news', 'sector-peers']],
  [24, [50, 'position-size'], [50, 'trade-entry']],
)

export const SWING_TRADING_WIDE: TerminalLayout = board(
  [38, [68, 'chart'], [32, 'pair-dossier', 'positions']],
  [21, [50, chartAt('1d')], [50, 'seasonality']],
  [13.5, [34, 'timeframes'], [66, 'symbol-news']],
  [13.5, [38, 'sector-peers'], [34, 'price-alerts'], [28, 'notes']],
  [14, [50, 'position-size'], [50, 'trade-entry']],
)

/**
 * Order flow: where the resting orders are, and who is hitting them. The
 * heatmap takes the place under the chart because the two share a price axis in
 * the reader's head, and the depth curve stands on the book it sums up. The big
 * trades of every exchange lead over the tape of this one, which is mostly
 * crumbs.
 */
export const ORDER_FLOW: TerminalLayout = board(
  [54, [54, 'chart'], [46, 'liquidity-heatmap']],
  [22, [32, 'depth'], [68, 'orderbook']],
  [24, [50, 'big-trades', 'trades'], [50, 'trade-entry']],
)

export const ORDER_FLOW_WIDE: TerminalLayout = board(
  [32, [76, 'chart'], [24, 'positions', 'data-log']],
  [30, [100, 'liquidity-heatmap']],
  [13, [32, 'depth'], [68, 'orderbook']],
  [12, [52, 'big-trades'], [48, 'trades']],
  [13, [50, 'trade-entry'], [22, 'venue-ladder'], [28, 'market-pulse']],
)

/**
 * The same coin three times. The day and the four hours stand on the left,
 * because they are read first, and the big chart is the one you already had:
 * your timeframe, your drawings.
 */
export const THREE_TIMEFRAMES: TerminalLayout = board(
  [34, [50, chartAt('1d')], [50, chartAt('4h')]],
  [66, [100, 'chart']],
)

export const THREE_TIMEFRAMES_WIDE: TerminalLayout = board(
  [27, [100, chartAt('1d')]],
  [27, [100, chartAt('4h')]],
  [33, [100, 'chart']],
  [13, [26, 'timeframes'], [41, 'position-size'], [33, 'trade-entry']],
)

/** Best price: one coin on every exchange that lists it, cheapest first. */
export const BEST_PRICE: TerminalLayout = board(
  [44, [74, 'chart'], [26, 'positions', 'data-log']],
  [32, [66, 'multi-price'], [34, 'trades']],
  [24, [50, 'orderbook'], [50, 'trade-entry']],
)

export const BEST_PRICE_WIDE: TerminalLayout = board(
  [40, [72, 'chart'], [28, 'positions', 'data-log']],
  [22, [55, 'multi-price'], [45, chartAt('1h')]],
  [13, [60, 'orderbook'], [40, 'depth']],
  [12, [100, 'trades']],
  [13, [50, 'trade-entry'], [50, 'symbol-news']],
)

/**
 * News trading. The headlines about this coin lead, on the left, over the
 * releases that move everything at once.
 */
export const NEWS_TRADING: TerminalLayout = board(
  [26, [60, 'symbol-news', 'news'], [40, 'economic-calendar']],
  [51, [74, 'chart'], [26, 'positions', open('trades'), 'data-log']],
  [23, [48, 'orderbook'], [52, 'trade-entry']],
)

export const NEWS_TRADING_WIDE: TerminalLayout = board(
  [15, [100, 'symbol-news']],
  [15, [100, 'news']],
  [43, [74, 'chart'], [26, 'positions', 'data-log']],
  [14, [55, 'economic-calendar'], [45, 'trades']],
  [13, [45, 'orderbook'], [55, 'trade-entry']],
)

/**
 * The chart beside a site. The Web panel knows X by name and opens it on what
 * is on the chart, so changing the pair changes both.
 */
export const CHART_AND_X: TerminalLayout = board(
  [45, [74, 'chart'], [26, 'positions', open('trades'), 'data-log']],
  [32, [100, webAt('x')]],
  [23, [48, 'orderbook'], [52, 'trade-entry']],
)

export const CHART_AND_X_WIDE: TerminalLayout = board(
  [10, [100, 'watchlist']],
  [40, [76, 'chart'], [24, 'positions', open('trades'), 'data-log']],
  [21, [100, webAt('x')]],
  [16, [100, 'symbol-news']],
  [13, [45, 'orderbook'], [55, 'trade-entry']],
)

/**
 * Two and four charts. Each holds its own instrument: the catalog binds a
 * `$chartN` variable per pane, which `materializePerPaneChartPairs` turns into a
 * pane pin when the board is applied in place. The chart's symbol chip is what
 * edits it afterwards.
 */
export const TWO_CHARTS: TerminalLayout = board(
  [50, [100, 'chart']],
  [50, [100, 'chart']],
)

export const FOUR_CHARTS: TerminalLayout = board(
  [50, [50, 'chart'], [50, 'chart']],
  [50, [50, 'chart'], [50, 'chart']],
)

/**
 * Bitcoin from every side: the coin, the perpetual, the liquidations, what
 * people bet on its next minutes and what its options are priced for. The panes
 * that are not about the spot pair carry their own market, because no single
 * `$pair` could mean all five.
 */
const BTC_PERP = { pairKey: 'BTC-USDT-USDT', market: 'okx-futures' }

/** Of the venues that publish their liquidations, the biggest. */
const BTC_LIQUIDATIONS = {
  pairKey: 'BTC-USDT-USDT',
  market: 'binance-futures',
}

export const BITCOIN: TerminalLayout = board(
  [
    52,
    [58, 'chart'],
    [
      42,
      onPair('liquidation-map', BTC_LIQUIDATIONS),
      'positions',
      'futures-positions',
    ],
  ],
  [
    24,
    [55, 'crypto-updown'],
    [45, onPair('expected-move', BTC_PERP), onPair('funding-belt', BTC_PERP)],
  ],
  [24, [50, 'symbol-news'], [50, 'trade-entry']],
)

export const BITCOIN_WIDE: TerminalLayout = board(
  [35, [74, 'chart'], [26, 'positions', 'futures-positions']],
  [
    25,
    [13, onPair('funding-belt', BTC_PERP)],
    [87, onPair('liquidation-map', BTC_LIQUIDATIONS)],
  ],
  [15, [55, 'crypto-updown'], [45, onPair('expected-move', BTC_PERP)]],
  [13, [100, 'symbol-news']],
  [12, [20, 'venue-ladder'], [35, 'orderbook'], [45, 'trade-entry']],
)

/** Create an NxM grid layout where every cell has a single empty placeholder pane. */
export function createGridLayout(cols: number, rows: number): TerminalLayout {
  const widthPercent = Math.round((100 / cols) * 100) / 100
  const heightPercent = Math.round((100 / rows) * 100) / 100
  return {
    version: 1,
    columns: Array.from({ length: cols }, () => ({
      id: layoutId(),
      widthPercent,
      cells: Array.from({ length: rows }, () => ({
        id: layoutId(),
        heightPercent,
        activeTabIndex: 0,
        panes: [{ id: layoutId(), type: 'empty' }],
      })),
    })),
  }
}

/** Merge a grid into an existing layout at the given position. */
export function mergeGridIntoLayout(
  existing: TerminalLayout,
  cols: number,
  rows: number,
  position: 'left' | 'right' | 'top' | 'bottom',
): TerminalLayout {
  if (position === 'left' || position === 'right') {
    const gridColumns = createGridLayout(cols, rows).columns
    const allColumns =
      position === 'left'
        ? [...gridColumns, ...existing.columns]
        : [...existing.columns, ...gridColumns]
    return normalizeLayout({ version: 1, columns: allColumns })
  }

  // top/bottom: add empty cells to each existing column
  const heightPercent = Math.round((100 / rows) * 100) / 100
  const columns = existing.columns.map((col) => {
    const emptyCells = Array.from({ length: rows }, () => ({
      id: layoutId(),
      heightPercent,
      activeTabIndex: 0,
      panes: [{ id: layoutId(), type: 'empty' as const }],
    }))
    const cells =
      position === 'top'
        ? [...emptyCells, ...col.cells]
        : [...col.cells, ...emptyCells]
    return { ...col, cells }
  })

  return normalizeLayout({ version: 1, columns })
}
