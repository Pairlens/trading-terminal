// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Workspace presets shipped by `pairlens-dex`.
 *
 * A leaf data module: plain boards, no runtime dependency on the plugin system or on any connector. The terminal imports it
 * through its own subpath (`@pairlens/plugins/pairlens-dex/workspaces`) to seed
 * the dex class default at boot.
 */
import { board } from '@pairlens/shared/board'
import type { ContributedWorkspace } from '@pairlens/shared/plugin-types'

/**
 * DEX Terminal — the default pair layout for the `dex` asset class. Chart over
 * pool stats, the on-chain tape in the middle, and the swap ticket above the
 * aggregator route.
 *
 * Still no order book and no depth pane, and now for a stated reason rather
 * than an absence: DEX data providers synthesize bid/ask from pool state, so
 * that pane would render fabricated depth. `pool-stats` is what an AMM
 * actually has (reserves both sides, value locked, 24h volume, fee tier, and
 * impact at three sizes), and `route` shows the aggregator's split, so the
 * slippage on the ticket has a cause you can read.
 */
export const DEX_TERMINAL_LAYOUT = board(
  [58, [65, 'chart'], [35, 'pool-stats']],
  [24, [100, 'onchain-trades']],
  [18, [77, 'trade-entry'], [23, 'route']],
)

/** The same pool, with its price on every other chain and the wire beside it. */
export const DEX_TERMINAL_WIDE = board(
  [10.5, [100, 'watchlist']],
  [44, [66, 'chart'], [34, 'pool-stats']],
  [16.5, [100, 'onchain-trades']],
  [17, [38, 'chain-ladder'], [62, 'symbol-news']],
  [12, [60, 'trade-entry'], [40, 'route']],
)

/**
 * DEX Liquidity — the LP side of the same pool. Chart over fees accrued, the
 * position in the middle, and the range editor on the right.
 *
 * Every pane here reads a wallet's own position, so the template opens bound
 * to an account rather than read-only: a range and an impermanent-loss figure
 * with nobody holding them is a chart of nothing.
 */
export const DEX_LIQUIDITY_LAYOUT = board(
  [56, [69, 'chart'], [31, 'fee-accrual']],
  [24, [100, 'lp-position']],
  [20, [100, 'manage-liquidity']],
)

export const DEX_LIQUIDITY_WIDE = board(
  [42, [69, 'chart'], [31, 'fee-accrual']],
  [16, [100, 'lp-position']],
  [15, [100, 'manage-liquidity']],
  [15, [100, 'onchain-trades']],
  [12, [36, 'pool-stats'], [26, 'route'], [38, 'chain-ladder']],
)

/**
 * DEX Cross-Chain — the same token, priced per chain, with the bridge next to
 * it. The chain ladder leads, over the chart; the bridge route takes the
 * middle column, and transfers still confirming sit above recent tickers.
 *
 * Ladder totals are gas-adjusted, which is the only comparison worth making:
 * the cheapest quote on the most expensive chain is routinely the worst fill.
 */
export const DEX_CROSS_CHAIN_LAYOUT = board(
  [59, [34, 'chain-ladder'], [66, 'chart']],
  [23, [100, 'route-bridge']],
  [18, [78, 'in-flight'], [22, 'recent-tickers']],
)

export const DEX_CROSS_CHAIN_WIDE = board(
  [42, [28, 'chain-ladder'], [72, 'chart']],
  [16, [65, 'route-bridge'], [35, 'in-flight']],
  [15, [100, 'onchain-trades']],
  [14, [100, 'chains', 'recent-tickers']],
  [13, [58, 'trade-entry'], [42, 'pool-stats']],
)

/**
 * DEX Discovery — the home board for on-chain markets. Chain first, then pool:
 * a chain rail on the left, the chain's pools as a map in the middle over the
 * flow through the one you picked, and that pool's detail on the right.
 *
 * Chain rows come from the installed chain connectors, so a chain with no
 * connector is absent rather than a dead link, and the pool rows under it are
 * always ones this install can actually chart and swap.
 */
export const DEX_DISCOVERY_LAYOUT = board(
  [17, [100, 'chains']],
  [58.5, [74, 'pool-map'], [26, 'liquidity-flow']],
  [24.5, [100, 'pool-detail']],
)

export const DEX_DISCOVERY_WIDE = board(
  [11, [100, 'chains']],
  [47, [74, 'pool-map'], [26, 'liquidity-flow']],
  [15, [100, 'pool-detail']],
  [14, [100, 'watchlist']],
  [13, [100, 'news']],
)

/** Id of the on-chain home board — the DEX section opens on it. */
export const DEX_DISCOVERY_TEMPLATE_ID = 'template:dex-discovery'

export const DEX_WORKSPACES: Array<ContributedWorkspace> = [
  {
    id: 'template:dex-terminal',
    name: 'DEX Terminal',
    menuLabel: 'Default',
    context: 'pair',
    routeMenu: true,
    icon: 'Flame',
    tagline: 'The chart, the pool and the swap. No made-up order book.',
    description:
      'The default on-chain layout: a chart over pool stats, the on-chain tape beside it, and a swap ticket above the aggregator route so slippage has a stated cause. There is no order book column: pool-quoted depth is synthetic, so it is not shown.',
    facets: {
      traderTypes: ['dex-degen', 'day-trader'],
      assetClasses: ['dex'],
      screenSizes: ['standard', 'wide'],
    },
    tags: ['dex', 'onchain', 'swap'],
    layout: DEX_TERMINAL_LAYOUT,
    wide: DEX_TERMINAL_WIDE,
    pairDefault: { pairKey: 'SOL-USDC', market: 'jupiter' },
  },
  {
    id: DEX_DISCOVERY_TEMPLATE_ID,
    name: 'DEX Discovery',
    menuLabel: 'Default',
    context: 'discovery',
    routeMenu: true,
    icon: 'Flame',
    tagline: 'Pick the chain, then the pool.',
    description:
      'Pick a chain and see its pools as a map: big when they trade a lot, colored by their day. Click one and its figures and the money going through it stand beside it, one click from its chart and a swap.',
    facets: {
      traderTypes: ['dex-degen', 'day-trader'],
      assetClasses: ['dex'],
      screenSizes: ['standard', 'wide'],
    },
    tags: ['discovery', 'dex', 'onchain'],
    layout: DEX_DISCOVERY_LAYOUT,
    wide: DEX_DISCOVERY_WIDE,
  },
  {
    id: 'template:dex-liquidity',
    name: 'DEX Liquidity',
    menuLabel: 'Liquidity',
    context: 'pair',
    routeMenu: true,
    icon: 'Droplets',
    tagline: 'Your range, your fees, your impermanent loss.',
    description:
      'The LP side of a pool: the chart with your range on it, fees accrued and the APR they imply, time in range, and impermanent loss measured against simply holding. The range editor sits beside it, so a position is rebalanced without leaving the chart.',
    facets: {
      traderTypes: ['dex-degen', 'position-investor'],
      assetClasses: ['dex'],
      screenSizes: ['standard', 'wide'],
    },
    tags: ['dex', 'onchain', 'liquidity'],
    layout: DEX_LIQUIDITY_LAYOUT,
    wide: DEX_LIQUIDITY_WIDE,
    pairDefault: { pairKey: 'SOL-USDC', market: 'jupiter' },
  },
  {
    id: 'template:dex-cross-chain',
    name: 'DEX Cross-Chain',
    menuLabel: 'Cross-Chain',
    context: 'pair',
    routeMenu: true,
    icon: 'Waypoints',
    tagline: 'The same token, every chain, gas included.',
    description:
      'A board for moving between chains: the chain ladder prices the token everywhere with gas folded into the total, the bridge route states its fee and how long it takes, and transfers still confirming sit beside them with their current stage.',
    facets: {
      traderTypes: ['dex-degen', 'quant'],
      assetClasses: ['dex'],
      screenSizes: ['standard', 'wide'],
    },
    tags: ['dex', 'onchain', 'bridge'],
    layout: DEX_CROSS_CHAIN_LAYOUT,
    wide: DEX_CROSS_CHAIN_WIDE,
    pairDefault: { pairKey: 'ETH-USDC', market: 'ethereum' },
  },
]
