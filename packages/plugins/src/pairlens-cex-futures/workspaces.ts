// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Workspace presets shipped by `pairlens-cex-futures`.
 *
 * A leaf data module: plain boards, no runtime dependency on the plugin system
 * or on a connector. The terminal imports it through its own subpath
 * (`@pairlens/plugins/pairlens-cex-futures/workspaces`) to seed the perp class
 * default at boot, so pulling in the futures workspaces never drags a connector
 * runtime into the main bundle.
 *
 * Every board has a `_WIDE` twin for an ultrawide window: the panels keep about
 * the size they have on one monitor, and the room that is left goes to what a
 * perp trader would otherwise open a second window for.
 */
import { board, chartAt } from '@pairlens/shared/board'
import type { ContributedWorkspace } from '@pairlens/shared/plugin-types'

/**
 * Perps Terminal, the default pair layout for the `perp` asset class. Same
 * skeleton as the spot default so a spot trader feels at home, but the data
 * strip carries `futures-positions` (entry, mark, liquidation, per-venue
 * contracts) instead of the spot positions pane, which reads nothing from a
 * futures account.
 */
export const PERPS_TERMINAL_LAYOUT = board(
  [
    79,
    [71, 'chart'],
    [24, 'trades', 'futures-positions', 'data-log', 'depth', 'pair-info'],
    [5, 'risk'],
  ],
  [21, [52, 'orderbook'], [48, 'trade-entry']],
)

/**
 * The carry on every other contract on the left, the four hours and the
 * liquidations of this one beside the chart, and margin under the ticket.
 */
export const PERPS_TERMINAL_WIDE = board(
  [11.5, [44, 'funding-extremes'], [56, 'open-interest']],
  [
    43,
    [9, 'funding-belt'],
    [63, 'chart'],
    [23, 'futures-positions', 'data-log', 'depth', 'pair-info'],
    [5, 'risk'],
  ],
  [23.5, [50, chartAt('4h')], [50, 'liquidation-map']],
  [11, [50, 'orderbook'], [50, 'trades']],
  [11, [55, 'trade-entry'], [45, 'margin-health']],
)

/**
 * Perps Discovery, the home board for the futures section. It scans by cost of
 * carry rather than by price, which is the thing a perp desk actually shops
 * for: the funding matrix takes the wide column, and the funding extremes, open
 * interest and the basis monitor share the narrow one.
 *
 * A price scanner already lives on the spot board, and repeating it here made
 * the section the same page a fifth time. All four panes read the
 * `fetchFundingRates` / `fetchOpenInterest` pair the perps venues already
 * serve, so the board opens nothing new.
 */
export const PERPS_DISCOVERY_LAYOUT = board(
  [75, [100, 'funding-matrix']],
  [25, [43, 'funding-extremes'], [26, 'open-interest'], [31, 'basis-monitor']],
)

export const PERPS_DISCOVERY_WIDE = board(
  [42, [100, 'funding-matrix']],
  [14, [100, 'funding-extremes']],
  [14, [50, 'open-interest'], [50, 'basis-monitor']],
  [16, [100, 'movers']],
  [14, [60, 'news'], [40, 'futures-positions']],
)

/**
 * Scalping a perp: the same instrument at the smallest scale the venue sends.
 * The book and the tape get a full-height column each, because on this board
 * they are read more than the chart is, and the next funding stamp stays in
 * sight, because a position held a minute too long pays it.
 */
export const PERPS_SCALPING_LAYOUT = board(
  [
    55,
    [15, 'funding-belt'],
    [62, 'chart'],
    [23, 'futures-positions', 'data-log'],
  ],
  [21, [100, 'orderbook']],
  [24, [62, 'trade-entry'], [38, 'trades']],
)

export const PERPS_SCALPING_WIDE = board(
  [
    39,
    [9, 'funding-belt'],
    [67, 'chart'],
    [24, 'futures-positions', 'data-log'],
  ],
  [22, [50, chartAt('1h')], [50, 'liquidation-map']],
  [13, [100, 'orderbook']],
  [13, [100, 'trades']],
  [13, [55, 'trade-entry'], [45, 'margin-health']],
)

/**
 * Perps Carry, the desk for holding a perp rather than scalping one. The
 * funding belt gets a cell of its own above the chart: the countdown to the
 * next stamp, the current and predicted rate, what the last 8h, 24h and 7d paid
 * or earned, and what holding the current size to the next stamp costs. Beside
 * it stands what the same trade pays elsewhere, because carry is chosen by
 * comparing.
 */
export const PERPS_CARRY_LAYOUT = board(
  [
    55,
    [15, 'funding-belt'],
    [59, 'chart'],
    [26, 'futures-positions', 'data-log'],
  ],
  [22, [55, 'funding-extremes'], [45, 'basis-monitor']],
  [23, [30, 'orderbook'], [70, 'trade-entry']],
)

export const PERPS_CARRY_WIDE = board(
  [
    36,
    [9, 'funding-belt'],
    [65, 'chart'],
    [26, 'futures-positions', 'data-log'],
  ],
  [28, [100, 'funding-matrix']],
  [13, [55, 'funding-extremes'], [45, 'open-interest']],
  [11.5, [55, 'basis-monitor'], [45, 'margin-health']],
  [11.5, [45, 'orderbook'], [55, 'trade-entry']],
)

/**
 * Perps Risk, the same pair read as exposure. The liquidation map draws the
 * contract's own candles behind the prints, so it IS the chart of this board
 * and gets the room of one, with open contracts under it and margin beside
 * them.
 *
 * `risk-controls` writes the same `risk-config-store` the 24px risk strip
 * summarises: max daily loss, max daily trades, max position size, kill
 * switch. Putting the limits where the trade happens is the whole point of the
 * board. With room for it, the size worked out from the stop stands over the
 * ticket it fills in; on a laptop the leverage in the ticket needs that room.
 */
export const PERPS_RISK_LAYOUT = board(
  [
    54,
    [68, 'liquidation-map'],
    [32, 'futures-positions', 'trades', 'data-log'],
  ],
  [22, [38, 'margin-health'], [62, 'risk-controls']],
  [24, [30, 'orderbook'], [70, 'trade-entry']],
)

export const PERPS_RISK_WIDE = board(
  [33, [70, 'liquidation-map'], [30, 'futures-positions', 'data-log']],
  [29, [70, 'chart'], [30, 'trades']],
  [12.5, [45, 'margin-health'], [55, 'risk-controls']],
  [12.5, [55, 'orderbook'], [45, 'open-interest']],
  [13, [48, 'position-size'], [52, 'trade-entry']],
)

/** Id of the futures home board: the CEX Futures section opens on it. */
export const PERPS_DISCOVERY_TEMPLATE_ID = 'template:perps-discovery'

const PERP_PAIR = { pairKey: 'BTC-USDT-USDT', market: 'binance-futures' }

export const CEX_FUTURES_WORKSPACES: Array<ContributedWorkspace> = [
  {
    id: 'template:perps-terminal',
    name: 'Perps Terminal',
    menuLabel: 'Default',
    context: 'pair',
    routeMenu: true,
    icon: 'TrendingUp',
    tagline: 'The chart, the book and a ticket with leverage.',
    description:
      'The default perpetual-futures layout: a large chart with the tape, open contracts (entry, mark, liquidation), and market data tabbed below it, with an order book over a leverage-aware ticket on the right.',
    facets: {
      traderTypes: ['day-trader', 'scalper'],
      assetClasses: ['crypto-perp'],
      screenSizes: ['standard', 'wide'],
    },
    tags: ['futures', 'perps', 'leverage'],
    layout: PERPS_TERMINAL_LAYOUT,
    wide: PERPS_TERMINAL_WIDE,
    pairDefault: PERP_PAIR,
  },
  {
    id: PERPS_DISCOVERY_TEMPLATE_ID,
    name: 'Perps Discovery',
    menuLabel: 'Default',
    context: 'discovery',
    routeMenu: true,
    icon: 'TrendingUp',
    tagline: 'What it costs to hold each perp.',
    description:
      'The futures home board: the funding matrix takes the wide side, with the funding extremes, open interest and the basis monitor beside it. It ranks perps by what holding them costs, which is the question a price scanner never answers.',
    facets: {
      traderTypes: ['day-trader', 'scalper'],
      assetClasses: ['crypto-perp'],
      screenSizes: ['standard', 'wide'],
    },
    tags: ['discovery', 'futures', 'perps'],
    layout: PERPS_DISCOVERY_LAYOUT,
    wide: PERPS_DISCOVERY_WIDE,
  },
  {
    id: 'template:perps-scalping',
    name: 'Perps scalping',
    menuLabel: 'Scalping',
    context: 'pair',
    routeMenu: true,
    icon: 'Zap',
    tagline: 'The book and the trades, top to bottom.',
    description:
      'For trades that last minutes. The order book has a column to itself, the ticket sits over the tape, and the next funding payment counts down above the chart.',
    facets: {
      traderTypes: ['scalper', 'day-trader'],
      assetClasses: ['crypto-perp'],
      screenSizes: ['standard', 'wide'],
    },
    tags: ['futures', 'perps', 'scalping'],
    layout: PERPS_SCALPING_LAYOUT,
    wide: PERPS_SCALPING_WIDE,
    pairDefault: PERP_PAIR,
  },
  {
    id: 'template:perps-carry',
    name: 'Funding',
    context: 'pair',
    routeMenu: true,
    icon: 'Timer',
    tagline: 'What holding this pays, here and elsewhere.',
    description:
      'For a perp you mean to hold. The next payment, the current rate and what your size pays or earns stand above the chart. Beside it, the contracts that pay the most and the least, and how far each perp trades from spot.',
    facets: {
      traderTypes: ['swing-trader', 'day-trader'],
      assetClasses: ['crypto-perp'],
      screenSizes: ['standard', 'wide'],
    },
    tags: ['futures', 'perps', 'funding'],
    layout: PERPS_CARRY_LAYOUT,
    wide: PERPS_CARRY_WIDE,
    pairDefault: PERP_PAIR,
  },
  {
    id: 'template:perps-risk',
    name: 'Liquidations',
    context: 'pair',
    routeMenu: true,
    icon: 'ShieldCheck',
    tagline: 'Where others were forced out, and your own limits.',
    description:
      'The liquidation map takes the place of the chart: the candles, with every forced exit of the last days painted over them. Your margin and your own limits stand beside it, and you can change the limits right there.',
    facets: {
      traderTypes: ['day-trader', 'swing-trader'],
      assetClasses: ['crypto-perp'],
      screenSizes: ['standard', 'wide'],
    },
    tags: ['futures', 'perps', 'risk'],
    layout: PERPS_RISK_LAYOUT,
    wide: PERPS_RISK_WIDE,
    pairDefault: PERP_PAIR,
  },
]
