// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The NFT workspaces, as data.
 *
 * A leaf module on purpose: plain boards, no runtime. It is imported statically by the terminal's `pair-workspace.ts` and
 * `discovery-workspace.ts` because those seed the layout reducer on first
 * paint, before any plugin has activated, and it is ALSO shipped through
 * `contributes.workspaces` so the Workspace Store and the layouts menu read the
 * same geometry. One source, two paths in.
 */
import { board } from '@pairlens/shared/board'
import type { ContributedWorkspace } from '@pairlens/shared/plugin-types'

/**
 * The NFT desk.
 *
 * Built around one claim: a collection is a market with a bid, an ask and a
 * tape. So the chart leads, as it does on every desk, with the ladder beside
 * it (what it is made of is one tab away), and then the ticket with the
 * wallet's own items under it, because selling starts from what you hold. What
 * the collection is (supply, holders, royalty) shares that corner: it is read
 * once, not watched.
 *
 * The chart is the ORDINARY chart pane, not a bespoke one. A floor price over
 * time is a candle series like any other, so the connector serves
 * `market-data:candles` and the WebGL chart, its drawings, its indicators and
 * its timeframe control all work unchanged. That is the opposite of the
 * prediction board, which needed its own chart because an event has many
 * outcomes at once and a single price line cannot say what it is doing.
 */
export const NFT_TERMINAL_LAYOUT = board(
  [55, [58, 'chart'], [42, 'nft-items', 'nft-sales', 'nft-traits']],
  [22, [52, 'nft-book'], [48, 'nft-listings', 'nft-offers']],
  [23, [60, 'nft-ticket'], [40, 'nft-collection-header', 'nft-holdings']],
)

/** The items get a wall of their own, and the trait floors stand beside it. */
export const NFT_TERMINAL_WIDE = board(
  [36, [62, 'chart'], [38, 'nft-sales']],
  [25, [100, 'nft-items']],
  [13, [100, 'nft-traits']],
  [13, [52, 'nft-book'], [48, 'nft-listings', 'nft-offers']],
  [13, [58, 'nft-ticket'], [42, 'nft-collection-header', 'nft-holdings']],
)

/**
 * The collector's board: the same market, read the way someone picking
 * individual tokens reads it. The items grid takes the space the chart holds on
 * the trade board, trait floors get a column of their own, and the ticket stays
 * because the point is still to trade.
 */
export const NFT_COLLECTOR_LAYOUT = board(
  [60, [20, 'nft-collection-header'], [80, 'nft-items']],
  [22, [60, 'nft-traits'], [40, 'nft-holdings']],
  [18, [55, 'nft-ticket'], [45, 'nft-sales']],
)

export const NFT_COLLECTOR_WIDE = board(
  [46, [15, 'nft-collection-header'], [85, 'nft-items']],
  [14, [100, 'nft-traits']],
  [14, [50, 'nft-listings'], [50, 'nft-sales']],
  [13, [100, 'nft-holdings']],
  [13, [55, 'nft-ticket'], [45, 'nft-offers']],
)

/**
 * The NFT Discovery board.
 *
 * The collections take the board and everything else stands beside them,
 * because this is the one class people pick by looking. The rail holds what
 * narrows the wall (chains) and what a wall cannot say: whose floor moved, and
 * where the money went. Fresh mints and the whale tape share the movers' cell,
 * one press away.
 */
export const NFT_DISCOVERY_LAYOUT = board(
  [77, [100, 'nft-collections']],
  [
    23,
    [30, 'nft-chains'],
    [40, 'nft-movers', 'nft-mints', 'nft-tape'],
    [30, 'nft-overview'],
  ],
)

export const NFT_DISCOVERY_WIDE = board(
  [52, [100, 'nft-collections']],
  [12, [40, 'nft-chains'], [60, 'nft-overview']],
  [16, [55, 'nft-movers'], [45, 'nft-mints']],
  [20, [100, 'nft-tape']],
)

/**
 * A tape-first Discovery variant. Whale sales are the fastest read on what is
 * happening in NFTs right now, and on the default board they are a third of a
 * rail; here they are the board.
 */
export const NFT_FLOW_LAYOUT = board(
  [58, [100, 'nft-tape']],
  [42, [45, 'nft-movers'], [55, 'nft-collections']],
)

export const NFT_FLOW_WIDE = board(
  [36, [100, 'nft-tape']],
  [32, [100, 'nft-collections']],
  [16, [100, 'nft-movers']],
  [16, [100, 'nft-mints']],
)

export const NFT_DISCOVERY_TEMPLATE_ID = 'template:nft-discovery'

/**
 * Pudgy Penguins on Ethereum: liquid enough that every pane on the board has
 * something in it, and indexed by every provider we can reach, so a cold open
 * never lands on a collection one provider has never heard of.
 */
const NFT_PAIR_DEFAULT = {
  pairKey: '0xbd3531da5cf5857e7cfaa92426877b022e612cf8',
  market: 'ethereum',
}

export const NFT_WORKSPACES: Array<ContributedWorkspace> = [
  {
    id: 'template:nft-terminal',
    name: 'NFT Desk',
    menuLabel: 'Default',
    context: 'pair',
    routeMenu: true,
    icon: 'Gem',
    tagline: 'The floor as a chart, the listings as a book.',
    description:
      'Floor chart with a two-sided ladder beside it, where listings and collection offers are the real depth. The items grid, the sales tape and trait floors share the tabs below the chart.',
    facets: {
      traderTypes: ['day-trader', 'swing-trader'],
      assetClasses: ['nfts'],
      screenSizes: ['standard', 'wide'],
    },
    tags: ['nft', 'floor', 'orderbook'],
    pairDefault: NFT_PAIR_DEFAULT,
    layout: NFT_TERMINAL_LAYOUT,
    wide: NFT_TERMINAL_WIDE,
  },
  {
    id: 'template:nft-collector',
    name: 'Collector',
    menuLabel: 'Collector',
    context: 'pair',
    routeMenu: true,
    icon: 'Images',
    tagline: 'Pick the token, not the floor.',
    description:
      'The items grid at full width with trait floors beside it, for buying one specific token rather than whatever is cheapest.',
    facets: {
      traderTypes: ['swing-trader', 'position-investor'],
      assetClasses: ['nfts'],
      screenSizes: ['standard', 'wide'],
    },
    tags: ['nft', 'traits', 'rarity'],
    pairDefault: NFT_PAIR_DEFAULT,
    layout: NFT_COLLECTOR_LAYOUT,
    wide: NFT_COLLECTOR_WIDE,
  },
  {
    id: NFT_DISCOVERY_TEMPLATE_ID,
    name: 'NFT Discovery',
    menuLabel: 'Default',
    context: 'discovery',
    routeMenu: true,
    icon: 'Gem',
    tagline: 'What moved across NFT collections.',
    description:
      'Collections with 90 days of their floor price, chain by chain. Beside them, the floors that moved, where the money went, new mints and the biggest sales.',
    facets: {
      traderTypes: ['day-trader', 'swing-trader'],
      assetClasses: ['nfts'],
      screenSizes: ['standard', 'wide'],
    },
    tags: ['nft', 'discovery', 'trending'],
    layout: NFT_DISCOVERY_LAYOUT,
    wide: NFT_DISCOVERY_WIDE,
  },
  {
    id: 'template:nft-flow',
    name: 'NFT Flow',
    menuLabel: 'Flow',
    context: 'discovery',
    routeMenu: true,
    icon: 'Receipt',
    tagline: 'The biggest sales, as they happen.',
    description:
      'Whale sales across every indexed collection, with floor movers and the rankings table alongside.',
    facets: {
      traderTypes: ['day-trader', 'news-trader'],
      assetClasses: ['nfts'],
      screenSizes: ['compact', 'standard'],
    },
    tags: ['nft', 'tape', 'whales'],
    layout: NFT_FLOW_LAYOUT,
    wide: NFT_FLOW_WIDE,
  },
]
