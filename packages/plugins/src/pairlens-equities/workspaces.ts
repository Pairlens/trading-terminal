// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Workspace presets shipped by `pairlens-equities`.
 *
 * A leaf data module: plain boards, no runtime dependency on the plugin system or on the Alpaca connector. The terminal
 * imports it through its own subpath
 * (`@pairlens/plugins/pairlens-equities/workspaces`) to seed the stocks class
 * default at boot.
 */
import { board, chartAt } from '@pairlens/shared/board'
import type { ContributedWorkspace } from '@pairlens/shared/plugin-types'

const ALPACA_REQUIREMENT = {
  pluginId: 'alpaca-market-connector',
  reason: 'Streams US equities data and routes stock orders',
}

/**
 * Equities Terminal — the default pair layout for the `stocks` asset class.
 * The session clock leads the column, the chart takes the middle, and the data
 * strip carries time and sales beside positions.
 *
 * Still no order book: the broker feed quotes top-of-book, not depth, so
 * `level-1` stands in for it, and a stock has one venue and a spread rather
 * than fourteen tapes. The clock heads the column because extended hours
 * change what the ticket will accept, not just a label on it, and it is the
 * one fact on this board that is true of every pane at once.
 *
 * The clock's own cell is `fitContent`, so the 8% below is a nominal share
 * rather than a reservation: it draws one row and the chart takes what is
 * left. The rail is 22% because the ticket lives in it and a stock ticket at
 * 240px wraps its own quantity field.
 */
export const EQUITIES_TERMINAL_LAYOUT = board(
  [
    78,
    [8, 'session-clock'],
    [62, 'chart'],
    [30, 'trades', 'positions', 'data-log'],
  ],
  [22, [26, 'level-1'], [74, 'trade-entry', 'symbol-news']],
)

/**
 * The rest of the list on the left, and the business beside the chart: with
 * this much room nobody has to choose between the price and the company.
 */
export const EQUITIES_TERMINAL_WIDE = board(
  [15, [100, 'movers']],
  [
    40,
    [5, 'session-clock'],
    [66, 'chart'],
    [29, 'trades', 'positions', 'data-log'],
  ],
  [21, [45, chartAt('1d')], [55, 'company']],
  [13, [62, 'symbol-news'], [38, 'insider-activity']],
  [11, [16, 'level-1'], [48, 'trade-entry'], [36, 'your-position']],
)

/**
 * Equities Company — the pair as a business rather than a price. Chart over
 * the company pane and the insider tape, the symbol wire beside it, and your
 * position above the ticket.
 *
 * One pane replaces what used to be a five-tab strip: valuation, growth,
 * margins, the next catalyst and the analyst range. When the connector cannot
 * supply fundamentals the pane says so, rather than drawing a grid of dashes
 * that reads as real data with every number missing.
 *
 * Insider filings sit directly under the fundamentals because they answer the
 * question the valuation raises: the people who know the business are either
 * buying it at this multiple or selling into it. Stacked rather than tabbed,
 * so nobody has to remember to look.
 *
 * The chart takes 45% rather than the 60% it used to, and that is the whole
 * point of the board. At 60% the fundamentals pane got a 44px window onto
 * 566px of content: a reader saw the ticker and the next earnings date, and
 * every multiple, margin and analyst number was below the fold on a pane whose
 * entire job is to show them. On this board the price is the context and the
 * business is the subject, so the split now says that.
 */
export const EQUITIES_COMPANY_LAYOUT = board(
  [54, [45, 'chart'], [31, 'company'], [24, 'insider-activity']],
  [24, [100, 'symbol-news']],
  [22, [77, 'your-position'], [23, 'trade-entry']],
)

export const EQUITIES_COMPANY_WIDE = board(
  [38, [100, 'chart']],
  [23, [62, 'company'], [38, 'insider-activity']],
  [16, [100, 'symbol-news']],
  [11.5, [100, 'earnings-calendar']],
  [11.5, [45, 'your-position'], [55, 'trade-entry']],
)

/**
 * News and earnings, for trading the calendar. What was written about the stock
 * and who reports next stand on the left, because on this board they are read
 * before the chart. The economic releases sit under the chart: a rate decision
 * moves every ticker, this one included.
 */
export const EQUITIES_NEWS_LAYOUT = board(
  [26, [58, 'symbol-news'], [42, 'earnings-calendar']],
  [
    52,
    [7, 'session-clock'],
    [65, 'chart'],
    [28, 'economic-calendar', 'positions'],
  ],
  [22, [26, 'level-1'], [74, 'trade-entry']],
)

export const EQUITIES_NEWS_WIDE = board(
  [15, [100, 'symbol-news']],
  [15, [100, 'news']],
  [
    43,
    [5, 'session-clock'],
    [67, 'chart'],
    [28, 'positions', 'trades', 'data-log'],
  ],
  [15, [55, 'earnings-calendar'], [45, 'economic-calendar']],
  [12, [16, 'level-1'], [48, 'trade-entry'], [36, 'your-position']],
)

/**
 * Equities Discovery, the home board for stocks.
 *
 * The session state leads the wide middle column with the earnings week under
 * it, because on a stock desk "is it open, and until when" comes before "what
 * is moving". The movers stand on the left, one column read top to bottom, and
 * the macro releases share the right one with the news.
 *
 * The clock comes from the broker connector's own calendar rather than a
 * hardcoded 09:30, because holidays and half days are exactly the days it
 * matters. No sentiment gauge and no heatmap here: both read a crypto index
 * and would be quietly wrong above a list of tickers.
 */
export const EQUITIES_DISCOVERY_LAYOUT = board(
  [25, [100, 'movers']],
  [50.5, [55, 'session'], [45, 'earnings-calendar']],
  [24.5, [60, 'economic-calendar'], [40, 'news']],
)

export const EQUITIES_DISCOVERY_WIDE = board(
  [17, [100, 'movers']],
  [35, [50, 'session'], [50, 'earnings-calendar']],
  [16, [100, 'economic-calendar']],
  [16, [100, 'news']],
  [16, [100, 'watchlist']],
)

/** Id of the stock home board — the Equities section opens on it. */
export const EQUITIES_DISCOVERY_TEMPLATE_ID = 'template:equities-discovery'

export const EQUITIES_WORKSPACES: Array<ContributedWorkspace> = [
  {
    id: 'template:equities-terminal',
    name: 'Equities Terminal',
    menuLabel: 'Default',
    context: 'pair',
    routeMenu: true,
    icon: 'BarChart3',
    tagline: 'The chart, the trading day and the ticket.',
    description:
      'The default stock layout: the session clock leads, then the chart with time and sales and positions below it, and a rail carrying Level 1 quotes over the ticket and the symbol wire. Outside regular hours the clock says so, and the ticket goes limit-only.',
    facets: {
      traderTypes: ['day-trader', 'position-investor'],
      assetClasses: ['equities'],
      screenSizes: ['standard', 'wide'],
    },
    tags: ['equities', 'stocks', 'news'],
    layout: EQUITIES_TERMINAL_LAYOUT,
    wide: EQUITIES_TERMINAL_WIDE,
    pairDefault: { pairKey: 'AAPL', market: 'alpaca' },
    requiredPlugins: [ALPACA_REQUIREMENT],
  },
  {
    id: 'template:equities-news',
    name: 'News and earnings',
    context: 'pair',
    routeMenu: true,
    icon: 'Radio',
    tagline: 'Who reports, and what it did to the price.',
    description:
      'For trading the calendar. The news on this stock and who reports next on the left, the chart in the middle over the economic releases of the day, the ticket on the right.',
    facets: {
      traderTypes: ['news-trader', 'day-trader'],
      assetClasses: ['equities'],
      screenSizes: ['standard', 'wide'],
    },
    tags: ['stocks', 'news', 'earnings'],
    layout: EQUITIES_NEWS_LAYOUT,
    wide: EQUITIES_NEWS_WIDE,
    pairDefault: { pairKey: 'AAPL', market: 'alpaca' },
    requiredPlugins: [ALPACA_REQUIREMENT],
  },
  {
    id: EQUITIES_DISCOVERY_TEMPLATE_ID,
    name: 'Equities Discovery',
    menuLabel: 'Default',
    context: 'discovery',
    routeMenu: true,
    icon: 'BarChart3',
    tagline: 'Who reports, what is due, and what moved.',
    description:
      'The stock home board: where the session is right now, who reports and when, and the macro releases due, with the movers and the news wire beside them. The clock comes from the broker calendar, so holidays and half days are right.',
    facets: {
      traderTypes: ['day-trader', 'position-investor'],
      assetClasses: ['equities'],
      screenSizes: ['standard', 'wide'],
    },
    tags: ['discovery', 'equities', 'stocks'],
    layout: EQUITIES_DISCOVERY_LAYOUT,
    wide: EQUITIES_DISCOVERY_WIDE,
    requiredPlugins: [ALPACA_REQUIREMENT],
  },
  {
    id: 'template:equities-company',
    name: 'Equities Company',
    menuLabel: 'Company',
    context: 'pair',
    routeMenu: true,
    icon: 'Building2',
    tagline: 'The business behind the ticker.',
    description:
      'For holding a stock rather than trading it: the chart over valuation, growth, margins, the next catalyst and the analyst range, with the symbol wire beside it and your position above the ticket.',
    facets: {
      traderTypes: ['position-investor', 'swing-trader'],
      assetClasses: ['equities'],
      screenSizes: ['standard', 'wide'],
    },
    tags: ['equities', 'stocks', 'fundamentals'],
    layout: EQUITIES_COMPANY_LAYOUT,
    wide: EQUITIES_COMPANY_WIDE,
    pairDefault: { pairKey: 'AAPL', market: 'alpaca' },
    requiredPlugins: [ALPACA_REQUIREMENT],
  },
]
