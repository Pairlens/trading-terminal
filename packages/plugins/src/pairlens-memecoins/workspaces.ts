// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Workspace presets shipped by `pairlens-memecoins`.
 *
 * A leaf data module: plain boards, no runtime dependency on the plugin system or on any connector. The terminal imports it
 * through its own subpath (`@pairlens/plugins/pairlens-memecoins/workspaces`)
 * to seed the memecoin class default at boot.
 */
import { board, webAt } from '@pairlens/shared/board'
import type { ContributedWorkspace } from '@pairlens/shared/plugin-types'

/**
 * Memecoin Discovery — the launchpad board, and the reason the class exists.
 *
 * Four columns, one per stage of a token's life: minted, climbing the bonding
 * curve, migrated to a real pool, and the handful that outlived the cycle. A
 * memecoin trader reads left to right and works the column that matches their
 * risk, so the stages are side by side rather than tabs over one list — the
 * whole skill is noticing that a name in Graduating was in New ten minutes
 * ago.
 *
 * Equal widths on purpose. Any weighting here would be a claim about which
 * stage is worth more attention, and that is the trader's call, not ours.
 */
export const MEMECOIN_DISCOVERY_LAYOUT = board(
  [25, [100, 'meme-new']],
  [25, [100, 'meme-graduating']],
  [25, [100, 'meme-graduated']],
  [25, [100, 'meme-legendary']],
)

/** The four columns keep their width, and your own list joins them. */
export const MEMECOIN_DISCOVERY_WIDE = board(
  [18, [100, 'meme-new']],
  [18, [100, 'meme-graduating']],
  [18, [100, 'meme-graduated']],
  [18, [100, 'meme-legendary']],
  [14, [100, 'watchlist']],
  [14, [100, 'news']],
)

/**
 * Memecoin Terminal — the default pair layout for the `memecoin` class.
 *
 * Deliberately not the DEX board. A pool desk is read in reserves, fee tier
 * and price impact; a memecoin desk is read in market cap, who is buying, and
 * whether the deployer can still mint. Every trenches terminal converged on
 * the same shape for a token page, and this is it: the chart over the tape,
 * the token's dossier and its audit beside them, the ticket at the right edge
 * with the trader's own book under it.
 *
 * Every column has to earn its height. Token Stats and Token Safety are
 * `fitContent` panes, so they draw their rows and hand the rest of the column
 * to Pool Stats, which reads the pool the token migrated into (and says so
 * honestly while it is still on the curve). The ticket is `fitContent` too,
 * so Positions takes whatever the ticket leaves. The first cut of this board
 * gave each of those panes a percentage, and on a 1300px window that was
 * three cards of empty space under seven rows of figures.
 *
 * The tape and the flow strip share a tab cell under the chart because they
 * answer the same question at two scales: the flow strip is buys against
 * sells over four windows, the tape is the last two hundred of them.
 */
export const MEMECOIN_TERMINAL_LAYOUT = board(
  [58, [64, 'chart'], [36, 'onchain-trades', 'meme-flow']],
  [22, [40, 'meme-token-stats'], [25, 'meme-safety'], [35, 'pool-stats']],
  [20, [60, 'trade-entry'], [40, 'positions']],
)

/** The launches stay in sight on the left while this coin is on the chart. */
export const MEMECOIN_TERMINAL_WIDE = board(
  [15, [50, 'meme-new'], [50, 'meme-graduating']],
  [41, [68, 'chart'], [32, 'meme-flow']],
  [18, [100, 'onchain-trades']],
  [13, [40, 'meme-token-stats'], [25, 'meme-safety'], [35, 'pool-stats']],
  [13, [55, 'trade-entry'], [45, 'positions']],
)

/**
 * Memecoin Sniper — the compact board for working the curve.
 *
 * New launches and the graduating ladder side by side, with a chart and a
 * ticket under them. Built for the trader who never leaves Discovery: the two
 * columns that decide the entry stay on screen while the order goes in.
 */
export const MEMECOIN_SNIPER_LAYOUT = board(
  [34, [50, 'meme-new'], [50, 'meme-graduating']],
  [44, [62, 'chart'], [38, 'meme-flow']],
  [22, [50, 'trade-entry'], [22, 'meme-safety'], [28, 'positions']],
)

export const MEMECOIN_SNIPER_WIDE = board(
  [17, [100, 'meme-new']],
  [17, [100, 'meme-graduating']],
  [36, [68, 'chart'], [32, 'meme-flow']],
  [16, [100, 'onchain-trades']],
  [14, [50, 'trade-entry'], [28, 'meme-safety'], [22, 'positions']],
)

/**
 * A memecoin beside the place where it is being talked about. The Web panel
 * opens X on the coin that is on the chart and follows it when the coin
 * changes, so the board is two panes doing one job: the story and the price.
 *
 * It takes a native window over the pane, so this board is only offered in the
 * desktop app.
 */
export const MEMECOIN_SOCIAL_LAYOUT = board(
  [45, [66, 'chart'], [34, 'onchain-trades', 'meme-flow', 'positions']],
  [33, [100, webAt('x')]],
  [22, [58, 'trade-entry'], [42, 'meme-safety', 'meme-token-stats']],
)

export const MEMECOIN_SOCIAL_WIDE = board(
  [15, [50, 'meme-new'], [50, 'meme-graduating']],
  [37, [68, 'chart'], [32, 'meme-flow', 'positions']],
  [20, [100, webAt('x')]],
  [15, [100, 'onchain-trades']],
  [13, [50, 'trade-entry'], [28, 'meme-safety'], [22, 'meme-token-stats']],
)

/** Id of the memecoin home board — the Memecoins section opens on it. */
export const MEMECOIN_DISCOVERY_TEMPLATE_ID = 'template:memecoin-discovery'

export const MEMECOIN_WORKSPACES: Array<ContributedWorkspace> = [
  {
    id: MEMECOIN_DISCOVERY_TEMPLATE_ID,
    name: 'Memecoin Discovery',
    menuLabel: 'Default',
    context: 'discovery',
    routeMenu: true,
    icon: 'Rocket',
    tagline: 'New, graduating, graduated, and the big ones.',
    description:
      'The launchpad board: minted in the last hour, climbing the bonding curve with progress against the graduation threshold, migrated to a real pool, and the large caps that outlived their cycle. Every row carries market cap, liquidity, and buys against sells, and clicking one opens its chart and a swap ticket.',
    facets: {
      traderTypes: ['dex-degen', 'scalper'],
      assetClasses: ['memecoins'],
      screenSizes: ['standard', 'wide'],
    },
    tags: ['discovery', 'memecoins', 'launchpad', 'onchain'],
    layout: MEMECOIN_DISCOVERY_LAYOUT,
    wide: MEMECOIN_DISCOVERY_WIDE,
  },
  {
    id: 'template:memecoin-terminal',
    name: 'Memecoin Terminal',
    menuLabel: 'Default',
    context: 'pair',
    routeMenu: true,
    icon: 'Rocket',
    tagline: 'The chart, who is buying, and who can still mint.',
    description:
      'The chart over the trades of this coin. Beside it, its numbers, what the safety checks say about whoever made it, and the pool it trades in. The ticket is on the right with your positions under it. There is no order book, because these coins do not have one.',
    facets: {
      traderTypes: ['dex-degen', 'day-trader'],
      assetClasses: ['memecoins'],
      screenSizes: ['standard', 'wide'],
    },
    tags: ['memecoins', 'onchain', 'swap'],
    layout: MEMECOIN_TERMINAL_LAYOUT,
    wide: MEMECOIN_TERMINAL_WIDE,
    pairDefault: {
      pairKey: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263-USDC',
      market: 'jupiter',
    },
    requiredPlugins: [
      {
        pluginId: 'jupiter-dex-connector',
        reason: 'Routes Solana swaps and streams on-chain prices',
      },
    ],
  },
  {
    id: 'template:memecoin-sniper',
    name: 'Memecoin Sniper',
    menuLabel: 'Sniper',
    context: 'pair',
    routeMenu: true,
    icon: 'Crosshair',
    tagline: 'New coins on the left, the ticket on the right.',
    description:
      'Built for working launches: new mints and the graduating ladder stay on screen while the chart, the flow strip and the swap ticket fill the rest. The safety panel sits under the ticket, because the mint authority is the last thing worth checking before an order.',
    facets: {
      traderTypes: ['dex-degen', 'scalper'],
      assetClasses: ['memecoins'],
      screenSizes: ['standard', 'wide'],
    },
    tags: ['memecoins', 'launchpad', 'onchain'],
    layout: MEMECOIN_SNIPER_LAYOUT,
    wide: MEMECOIN_SNIPER_WIDE,
    pairDefault: {
      pairKey: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263-USDC',
      market: 'jupiter',
    },
    requiredPlugins: [
      {
        pluginId: 'jupiter-dex-connector',
        reason: 'Routes Solana swaps and streams on-chain prices',
      },
    ],
  },
  {
    id: 'template:memecoin-social',
    name: 'Memecoins and X',
    context: 'pair',
    routeMenu: true,
    icon: 'Globe',
    tagline: 'What people say, next to what it does.',
    description:
      'X opens on the coin you are looking at and changes with it, right beside the chart. The ticket and the safety checks stay in reach, so you can read, check and buy without leaving the window.',
    facets: {
      traderTypes: ['news-trader', 'dex-degen'],
      assetClasses: ['memecoins'],
      screenSizes: ['standard', 'wide'],
    },
    tags: ['memecoins', 'social', 'x'],
    layout: MEMECOIN_SOCIAL_LAYOUT,
    wide: MEMECOIN_SOCIAL_WIDE,
    pairDefault: {
      pairKey: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263-USDC',
      market: 'jupiter',
    },
    requiredPlugins: [
      {
        pluginId: 'jupiter-dex-connector',
        reason: 'Routes Solana swaps and streams on-chain prices',
      },
    ],
  },
]
