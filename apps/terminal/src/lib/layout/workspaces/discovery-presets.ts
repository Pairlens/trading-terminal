// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The ready-made Discovery boards that belong to no family plugin, as geometry.
 * A leaf module (no catalog import) so the Workspace Store catalog can wrap
 * these into templates without a cycle.
 */
import { board, viewOf } from '@pairlens/shared/board'
import type { TerminalLayout } from '../types'

// Default home: everything on this board works without an account. It opens on
// what moved and why rather than on a list of pairs.
//
// Reading order left to right: the size and the mood of the market (pulse over
// Fear and Greed over the sectors), what moved in it (one full-height ranking,
// the pane here that can always use another row), and then the reader's own
// side of it: the watchlist, and the news that explains both.
//
// The two outer columns are the narrow ones because their panes are written
// for a column: the pulse is a page to read there, and a strip of five equal
// figures when somebody gives it the width of a board.
//
// The markets scanner is not on this board: it is a jumping-off point rather
// than something to read, and it duplicates what search does from any screen.
//
// The three snapshot panes all read what `use-top-coins-snapshot` already
// fetches, so the board costs one REST call rather than three.
export const DISCOVERY_HOME: TerminalLayout = board(
  [23.5, [51, 'market-pulse'], [20, 'fear-greed'], [29, 'sector-tape']],
  [52.3, [100, 'movers']],
  [24.2, [41, 'watchlist'], [59, 'news']],
)

// The same page in an ultrawide window: two more lists of movers, and the whole
// market as a map with the coin you point at read out below it. The rail of
// small figures and the news keep the width they are written for.
export const DISCOVERY_HOME_WIDE: TerminalLayout = board(
  [
    9.8,
    [34, 'market-pulse'],
    [13, 'fear-greed'],
    [23, 'sector-tape'],
    [30, 'watchlist'],
  ],
  [18.4, [100, 'movers']],
  [18.4, [57, viewOf('movers', 'losers')], [43, viewOf('movers', 'unusual')]],
  [40.6, [100, 'heatmap']],
  [12.8, [60, 'news'], [40, 'economic-calendar']],
)

/**
 * Everything the terminal reads, one column each: what moved, what a perp pays,
 * whose odds shifted, which memecoin is about to graduate, and the news.
 */
export const DISCOVERY_ALL_MARKETS: TerminalLayout = board(
  [31, [100, 'movers']],
  [22, [55, 'funding-extremes'], [45, 'odds-movers']],
  [23, [100, 'meme-graduating']],
  [24, [60, 'news'], [40, 'economic-calendar']],
)

export const DISCOVERY_ALL_MARKETS_WIDE: TerminalLayout = board(
  [17, [100, 'movers']],
  [14, [60, 'funding-extremes'], [40, 'open-interest']],
  [14, [50, 'odds-movers'], [50, 'resolving-soon']],
  [16, [100, 'crypto-updown']],
  [14, [100, 'meme-graduating']],
  [12.5, [100, 'watchlist']],
  [12.5, [60, 'news'], [40, 'economic-calendar']],
)

/**
 * What you own, before what you could buy. Every account in one column, the
 * open positions of every kind in the next, and on the right how many different
 * bets all of it really is.
 */
export const DISCOVERY_MY_MONEY: TerminalLayout = board(
  [42, [100, 'portfolio']],
  [33, [50, 'positions'], [50, 'futures-positions', 'prediction-positions']],
  [25, [5, 'risk'], [52, 'correlation'], [43, 'news', 'watchlist']],
)

export const DISCOVERY_MY_MONEY_WIDE: TerminalLayout = board(
  [26, [100, 'portfolio']],
  [21, [50, 'positions'], [50, 'futures-positions']],
  [21, [42, 'prediction-positions'], [58, 'correlation']],
  [16, [45, 'risk-controls'], [55, 'watchlist']],
  [16, [60, 'news'], [40, 'economic-calendar']],
)

/** The scanner, with the pairs you keep beside the ones you look for. */
export const DISCOVERY_SCANNER: TerminalLayout = board(
  [72, [100, 'markets']],
  [28, [62, 'watchlist'], [38, 'recent-tickers']],
)

export const DISCOVERY_SCANNER_WIDE: TerminalLayout = board(
  [44, [100, 'markets']],
  [18, [100, 'movers']],
  [13, [62, 'watchlist'], [38, 'recent-tickers']],
  [13, [100, 'market-pulse']],
  [12, [100, 'news']],
)

/** The market as a map, and the two ends of it as lists. */
export const DISCOVERY_MARKET_MAP: TerminalLayout = board(
  [66, [78, 'heatmap'], [22, 'sector-tape']],
  [34, [50, viewOf('movers', 'gainers')], [50, viewOf('movers', 'losers')]],
)

export const DISCOVERY_MARKET_MAP_WIDE: TerminalLayout = board(
  [52, [100, 'heatmap']],
  [12, [25, 'sector-tape'], [42, 'market-pulse'], [33, 'watchlist']],
  [18, [100, viewOf('movers', 'gainers')]],
  [18, [100, viewOf('movers', 'losers')]],
)

/** The wire as the page, with what is scheduled next beside it. */
export const DISCOVERY_NEWS: TerminalLayout = board(
  [48, [100, 'news']],
  [27, [100, 'economic-calendar']],
  [25, [55, 'watchlist'], [45, 'movers']],
)

export const DISCOVERY_NEWS_WIDE: TerminalLayout = board(
  [44, [100, 'news']],
  [20, [55, 'economic-calendar'], [45, 'earnings-calendar']],
  [20, [100, 'movers']],
  [16, [56, 'watchlist'], [44, 'market-pulse']],
)
