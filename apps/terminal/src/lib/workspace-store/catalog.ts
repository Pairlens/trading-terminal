// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { normalizeInstrumentClass } from '@pairlens/shared/market-ref'
import type {
  TerminalLayout,
  WorkspaceVariableDefinition,
} from '@/lib/layout/types'
import type {
  AssetClass,
  ScreenSize,
  TemplateContext,
  TraderType,
  WorkspaceTemplate,
} from './types'
import type { InstrumentClass } from '@pairlens/shared/market-ref'
import {
  BEST_PRICE,
  BEST_PRICE_WIDE,
  BITCOIN,
  BITCOIN_WIDE,
  CHART_AND_X,
  CHART_AND_X_WIDE,
  CHART_ONLY,
  FOUR_CHARTS,
  NEWS_TRADING,
  NEWS_TRADING_WIDE,
  ORDER_FLOW,
  ORDER_FLOW_WIDE,
  PRESET_DEFAULT,
  PRESET_DEFAULT_WIDE,
  SCALPING,
  SCALPING_WIDE,
  SWING_TRADING,
  SWING_TRADING_WIDE,
  THREE_TIMEFRAMES,
  THREE_TIMEFRAMES_WIDE,
  TWO_CHARTS,
} from '@/lib/layout/presets'
import {
  DISCOVERY_ALL_MARKETS,
  DISCOVERY_ALL_MARKETS_WIDE,
  DISCOVERY_HOME,
  DISCOVERY_HOME_WIDE,
  DISCOVERY_MARKET_MAP,
  DISCOVERY_MARKET_MAP_WIDE,
  DISCOVERY_MY_MONEY,
  DISCOVERY_MY_MONEY_WIDE,
  DISCOVERY_NEWS,
  DISCOVERY_NEWS_WIDE,
  DISCOVERY_SCANNER,
  DISCOVERY_SCANNER_WIDE,
} from '@/lib/layout/workspaces/discovery-presets'
import { boardFor } from '@/lib/layout/default-layout'

// ── Facet display metadata ──────────────────────────────────────────
//
// Ordered so the filter bar renders deterministically. Labels default to
// English; the store wraps them with i18n fallbacks at render time.

export const TRADER_TYPES: Array<TraderType> = [
  'scalper',
  'day-trader',
  'swing-trader',
  'position-investor',
  'news-trader',
  'dex-degen',
  'quant',
]

export const TRADER_TYPE_META: Record<
  TraderType,
  { label: string; description: string }
> = {
  scalper: {
    label: 'Scalper',
    description: 'Fast in-and-out on tight spreads',
  },
  'day-trader': {
    label: 'Day trader',
    description: 'Intraday momentum and flow',
  },
  'swing-trader': {
    label: 'Swing trader',
    description: 'Multi-day trend positions',
  },
  'position-investor': {
    label: 'Investor',
    description: 'Longer-horizon portfolio focus',
  },
  'news-trader': {
    label: 'News trader',
    description: 'Headline- and catalyst-driven',
  },
  'dex-degen': {
    label: 'DEX degen',
    description: 'On-chain and memecoin hunting',
  },
  quant: { label: 'Quant', description: 'Signal- and data-heavy workflows' },
}

export const ASSET_CLASSES: Array<AssetClass> = [
  'crypto-spot',
  'crypto-perp',
  'dex',
  'memecoins',
  'equities',
  'predictions',
  'nfts',
  'multi-asset',
]

export const ASSET_CLASS_META: Record<
  AssetClass,
  { label: string; description: string }
> = {
  'crypto-spot': { label: 'Spot', description: 'Centralised exchanges' },
  'crypto-perp': { label: 'Perps', description: 'Perpetual futures' },
  dex: { label: 'On-chain', description: 'On-chain / decentralised' },
  memecoins: { label: 'Memecoins', description: 'Launchpad tokens' },
  equities: { label: 'Stocks', description: 'Stocks and ETFs' },
  predictions: { label: 'Predictions', description: 'Event contracts' },
  nfts: { label: 'NFTs', description: 'Collections and items' },
  'multi-asset': { label: 'A bit of everything', description: 'Mixed markets' },
}

export const SCREEN_SIZES: Array<ScreenSize> = [
  'compact',
  'standard',
  'wide',
  'multi',
]

export const SCREEN_SIZE_META: Record<
  ScreenSize,
  { label: string; description: string }
> = {
  compact: { label: 'Laptop', description: '1 or 2 columns' },
  standard: { label: 'One monitor', description: '2 or 3 columns' },
  wide: { label: 'Ultrawide', description: '3 or 4 columns' },
  multi: { label: 'Many monitors', description: '4 columns or more' },
}

// ── What a pane needs ───────────────────────────────────────────────
//
// Panes that structurally need an active pair / wallet are bound to the
// template's variables on copy, matching how the layout reducer wires panes
// when they're added interactively.

// These two sets restate what each panel declares in its manifest
// (`requires: ['workspace:active-pair' | 'workspace:active-wallet']`, see
// pairlens-core, pairlens-intelligence and the four family plugins). They
// exist as a copy because the catalog builds its layouts at module scope, long
// before a pane registry exists to ask — `createPaneInstance` in
// lib/layout/reducer.ts is the runtime half of the same rule. A copy can
// drift, so dependency-analysis.test.ts asserts these match the real
// manifests.
const PANES_NEEDING_PAIR = new Set([
  'chart',
  'data-log',
  'depth',
  'orderbook',
  'trades',
  'pair-info',
  'multi-price',
  'timeframes',
  'big-trades',
  'seasonality',
  'price-alerts',
  'notes',
  'position-size',
  'expected-move',
  'liquidity-heatmap',
  'trade-entry',
  'symbol-news',
  'venue-ladder',
  'pair-dossier',
  'sector-peers',
  'funding-belt',
  'liquidation-map',
  'event-header',
  'prediction-chart',
  'event-brief',
  'what-moved-it',
  'outcome-ladder',
  'basket-ticket',
  'pool-stats',
  'onchain-trades',
  'meme-token-stats',
  'meme-flow',
  'meme-safety',
  'route',
  'fee-accrual',
  'lp-position',
  'manage-liquidity',
  'chain-ladder',
  'route-bridge',
  'level-1',
  'company',
  'insider-activity',
  'your-position',
  'nft-collection-header',
  'nft-book',
  'nft-listings',
  'nft-offers',
  'nft-sales',
  'nft-items',
  'nft-traits',
  'nft-ticket',
  'nft-holdings',
])

const PANES_NEEDING_WALLET = new Set([
  'trade-entry',
  'position-size',
  'positions',
  'portfolio',
  'margin-health',
  'basket-ticket',
  'fee-accrual',
  'lp-position',
  'manage-liquidity',
  'route-bridge',
  'in-flight',
  'your-position',
  'nft-ticket',
  'nft-holdings',
])

/** A `$pair` variable defaulting to a concrete market so charts render on open. */
function pairVariable(
  pairKey: string,
  market: string,
): WorkspaceVariableDefinition {
  return {
    name: '$pair',
    label: 'Pair',
    type: 'pair',
    defaultValue: { pairKey, market },
  }
}

/** A `$wallet` variable — no default, so the user picks a connected account. */
const WALLET_VARIABLE: WorkspaceVariableDefinition = {
  name: '$wallet',
  label: 'Account',
  type: 'wallet',
}

// ── Binding + copy ──────────────────────────────────────────────────

function layoutPaneTypes(layout: TerminalLayout): Set<string> {
  const types = new Set<string>()
  for (const col of layout.columns ?? []) {
    for (const cell of col.cells ?? []) {
      for (const pane of cell.panes ?? []) {
        if (pane?.type) types.add(pane.type)
      }
    }
  }
  return types
}

/**
 * Derive the variables a raw layout needs from the panes it contains.
 *
 * Exported because plugin-contributed workspaces go through the same rule:
 * a contribution declares only the market a copy opens on (`pairDefault`),
 * never the variable list, so there is one place that decides what `$pair`
 * and `$wallet` mean.
 */
export function variablesForLayout(
  layout: TerminalLayout,
  pairDefault?: { pairKey: string; market: string } | null,
  wide?: TerminalLayout,
): Array<WorkspaceVariableDefinition> {
  // Both arrangements: which one a copy gets is the window's business, and the
  // variables have to serve either.
  const types = new Set([
    ...layoutPaneTypes(layout),
    ...(wide ? layoutPaneTypes(wide) : []),
  ])
  const vars: Array<WorkspaceVariableDefinition> = []
  if ([...types].some((t) => PANES_NEEDING_PAIR.has(t))) {
    // `null` means "no default": a prediction contract expires, so seeding a
    // copied workspace with one would chart a settled market next month.
    vars.push(
      pairDefault === null
        ? { name: '$pair', label: 'Pair', type: 'pair' }
        : pairVariable(
            pairDefault?.pairKey ?? 'BTC-USDT',
            pairDefault?.market ?? 'okx',
          ),
    )
  }
  if ([...types].some((t) => PANES_NEEDING_WALLET.has(t))) {
    vars.push(WALLET_VARIABLE)
  }
  return vars
}

/**
 * Clone a layout, binding pair-/wallet-consuming panes to the template's
 * variables. Idempotent — panes that already declare a binding keep it. Applied
 * on copy so a template's raw `.layout` can double as an in-place route preset.
 */
export function bindLayoutVariables(
  layout: TerminalLayout,
  variables: ReadonlyArray<WorkspaceVariableDefinition>,
): TerminalLayout {
  const pairVar = variables.find((v) => v.type === 'pair')?.name
  const walletVar = variables.find((v) => v.type === 'wallet')?.name
  return {
    version: 1,
    columns: (layout.columns ?? []).map((col) => ({
      ...col,
      cells: (col.cells ?? []).map((cell) => ({
        ...cell,
        panes: (cell.panes ?? []).map((pane) => {
          const bindings: Record<string, string> = { ...pane.bindings }
          if (
            pairVar &&
            PANES_NEEDING_PAIR.has(pane.type) &&
            !bindings['active-pair']
          ) {
            bindings['active-pair'] = pairVar
          }
          if (
            walletVar &&
            PANES_NEEDING_WALLET.has(pane.type) &&
            !bindings['active-wallet']
          ) {
            bindings['active-wallet'] = walletVar
          }
          return Object.keys(bindings).length > 0
            ? { ...pane, bindings }
            : { ...pane }
        }),
      })),
    })),
  }
}

/**
 * Map a template to the params `createWorkspace` expects (bindings applied). An
 * ultrawide window copies the arrangement made for it.
 */
export function templateToWorkspaceParams(template: WorkspaceTemplate): {
  name: string
  description?: string
  icon?: string
  variables: Array<WorkspaceVariableDefinition>
  defaultLayout: TerminalLayout
} {
  return {
    name: template.name,
    description: template.description,
    icon: template.icon,
    variables: template.variables,
    defaultLayout: bindLayoutVariables(boardFor(template), template.variables),
  }
}

// ── The catalog ─────────────────────────────────────────────────────

//
// A board is here because of a way of trading, not because of a screen: each
// one says in its name what you would open it for, and brings its own
// arrangement for an ultrawide window. Two boards that hold the same panels in
// other proportions are one board.

function template(
  input: Omit<WorkspaceTemplate, 'author' | 'variables'> & {
    /** Seeds the derived `$pair` variable of a copy. `null` leaves it empty. */
    pairDefault?: { pairKey: string; market: string } | null
  },
): WorkspaceTemplate {
  const { pairDefault, ...rest } = input
  return {
    author: 'Pairlens',
    ...rest,
    variables: variablesForLayout(rest.layout, pairDefault, rest.wide),
  }
}

/**
 * A chart-only board where each chart pane gets its OWN pair variable, so the
 * charts stay independent when copied (the whole point of these layouts). On
 * the pair route the bindings are inert (no variables provider) and every chart
 * falls back to the route pair, matching the in-place preset. `chartDefaults`
 * seeds a different pair per chart, in document order.
 */
function multiChartTemplate(
  input: Omit<WorkspaceTemplate, 'author' | 'variables' | 'layout'> & {
    layout: TerminalLayout
    chartDefaults: Array<{ pairKey: string; market: string }>
  },
): WorkspaceTemplate {
  const { chartDefaults, layout: raw, ...rest } = input
  const variables: Array<WorkspaceVariableDefinition> = []
  let chartIdx = 0
  const layout: TerminalLayout = {
    version: 1,
    columns: raw.columns.map((col) => ({
      ...col,
      cells: col.cells.map((cell) => ({
        ...cell,
        panes: cell.panes.map((pane) => {
          if (pane.type !== 'chart') return { ...pane }
          const n = chartIdx + 1
          const name = `$chart${n}`
          variables.push({
            name,
            label: `Chart ${n}`,
            type: 'pair',
            defaultValue: chartDefaults[chartIdx] ?? {
              pairKey: 'BTC-USDT',
              market: 'okx',
            },
          })
          chartIdx += 1
          return {
            ...pane,
            bindings: { ...pane.bindings, 'active-pair': name },
          }
        }),
      })),
    })),
  }
  return { author: 'Pairlens', ...rest, variables, layout }
}

const CHART_DEFAULTS = ['BTC-USDT', 'ETH-USDT', 'SOL-USDT', 'XRP-USDT'].map(
  (pairKey) => ({ pairKey, market: 'okx' }),
)

/** Every class whose markets are drawn as candles on the ordinary chart. */
const CANDLES: Array<AssetClass> = [
  'crypto-spot',
  'crypto-perp',
  'equities',
  'dex',
  'memecoins',
]

// Order matters: it is the order of the Workspaces menu.
export const BUILTIN_WORKSPACE_TEMPLATES: Array<WorkspaceTemplate> = [
  // ── A pair page ──
  template({
    id: 'template:classic-terminal',
    name: 'Spot Execution',
    menuLabel: 'Default',
    context: 'pair',
    routeMenu: true,
    icon: 'CandlestickChart',
    tagline: 'The chart, the book and the ticket, cheapest exchange first.',
    description:
      'The default spot layout: chart with the tape and positions below it, and a rail that leads with the cross-venue ladder above the book and ticket.',
    facets: {
      traderTypes: ['day-trader'],
      assetClasses: ['crypto-spot'],
      screenSizes: ['compact', 'standard', 'wide'],
    },
    tags: ['default', 'balanced'],
    layout: PRESET_DEFAULT,
    wide: PRESET_DEFAULT_WIDE,
  }),
  template({
    id: 'template:scalpers-cockpit',
    name: 'Scalping',
    context: 'pair',
    routeMenu: true,
    icon: 'Zap',
    featured: true,
    tagline: 'The book from top to bottom, the tape under the ticket.',
    description:
      'For trades that last minutes. The order book has a whole column, so you see far more of it, and the trades run right under the ticket, where you are already looking when you buy.',
    facets: {
      traderTypes: ['scalper', 'day-trader'],
      assetClasses: ['crypto-spot'],
      screenSizes: ['compact', 'standard', 'wide'],
    },
    tags: ['scalping', 'orderbook', 'fast'],
    layout: SCALPING,
    wide: SCALPING_WIDE,
  }),
  template({
    id: 'template:swing-overview',
    name: 'Swing trading',
    context: 'pair',
    routeMenu: true,
    icon: 'Activity',
    featured: true,
    tagline: 'Everything you need to hold it for a week.',
    description:
      'The chart, the numbers behind the coin, which way each timeframe points, and what is being written about it. Over the ticket, how much to buy so that being wrong costs what you decided. There is no order book, on purpose: for a trade of days it is mostly noise.',
    facets: {
      traderTypes: ['swing-trader', 'position-investor'],
      assetClasses: ['crypto-spot'],
      screenSizes: ['standard', 'wide'],
    },
    tags: ['swing', 'research', 'news'],
    layout: SWING_TRADING,
    wide: SWING_TRADING_WIDE,
  }),
  template({
    id: 'template:order-flow',
    name: 'Order flow',
    context: 'pair',
    routeMenu: true,
    icon: 'Scan',
    featured: true,
    tagline: 'Where the big orders wait, and who is hitting them.',
    description:
      'The liquidity heatmap under the chart shows where large orders have been sitting. Next to it, the depth and the book show what is there now, and the big trades on up to eight exchanges show who is taking it.',
    facets: {
      traderTypes: ['quant', 'scalper'],
      assetClasses: ['crypto-spot', 'crypto-perp'],
      screenSizes: ['standard', 'wide'],
    },
    tags: ['orderflow', 'heatmap', 'depth'],
    layout: ORDER_FLOW,
    wide: ORDER_FLOW_WIDE,
  }),
  template({
    id: 'template:cross-venue-desk',
    name: 'Best price',
    context: 'pair',
    routeMenu: true,
    icon: 'Scale',
    tagline: 'One coin on every exchange, cheapest first.',
    description:
      'The same pair on every exchange that lists it, live and sorted by price. Click a row and the chart, the book and the ticket move to that exchange.',
    facets: {
      traderTypes: ['quant', 'scalper', 'day-trader'],
      assetClasses: ['crypto-spot'],
      screenSizes: ['standard', 'wide'],
    },
    tags: ['multi-venue', 'spread', 'best-fill'],
    layout: BEST_PRICE,
    wide: BEST_PRICE_WIDE,
  }),
  template({
    id: 'template:news-trading',
    name: 'News trading',
    context: 'pair',
    routeMenu: true,
    icon: 'Radio',
    tagline: 'The headlines first, the chart right beside them.',
    description:
      'What was just published about this coin, over the economic releases still to come today. The chart is next to both, and the book and the ticket are ready when a headline lands.',
    facets: {
      traderTypes: ['news-trader', 'day-trader'],
      assetClasses: ['crypto-spot', 'crypto-perp'],
      screenSizes: ['standard', 'wide'],
    },
    tags: ['news', 'calendar', 'catalyst'],
    layout: NEWS_TRADING,
    wide: NEWS_TRADING_WIDE,
  }),
  template({
    id: 'template:chart-and-x',
    name: 'Chart and X',
    context: 'pair',
    routeMenu: true,
    icon: 'Globe',
    featured: true,
    tagline: 'X beside the chart, on whatever you are trading.',
    description:
      'X opens on the pair you are looking at and changes with it, so you read what people say while you watch what the price does. The book and the ticket stay on the right. Any other site works too.',
    facets: {
      traderTypes: ['news-trader', 'day-trader', 'swing-trader'],
      assetClasses: ['crypto-spot', 'crypto-perp', 'equities'],
      screenSizes: ['standard', 'wide'],
    },
    tags: ['web', 'social', 'x'],
    layout: CHART_AND_X,
    wide: CHART_AND_X_WIDE,
  }),
  template({
    id: 'template:three-timeframes',
    name: 'Three timeframes',
    context: 'pair',
    routeMenu: true,
    icon: 'BarChart3',
    tagline: 'The day, four hours, and your own chart.',
    description:
      'The same market three times. The day and the four hours stand on the left, and the big chart is yours, with your timeframe and your drawings. Change the pair and all three follow.',
    facets: {
      traderTypes: ['swing-trader', 'day-trader'],
      assetClasses: CANDLES,
      screenSizes: ['compact', 'standard', 'wide'],
    },
    tags: ['multi-chart', 'timeframes', 'trend'],
    layout: THREE_TIMEFRAMES,
    wide: THREE_TIMEFRAMES_WIDE,
  }),
  multiChartTemplate({
    id: 'template:dual-charts',
    name: 'Two charts',
    context: 'pair',
    routeMenu: true,
    icon: 'Layers',
    tagline: 'Two markets, side by side.',
    description:
      'Two charts that have nothing to do with each other: each keeps its own market, timeframe and drawings. Click the pair on a chart to change it.',
    facets: {
      traderTypes: ['quant', 'day-trader'],
      assetClasses: ['multi-asset'],
      screenSizes: ['compact', 'standard', 'wide'],
    },
    tags: ['multi-chart', 'compare'],
    layout: TWO_CHARTS,
    chartDefaults: CHART_DEFAULTS,
  }),
  multiChartTemplate({
    id: 'template:quad-charts',
    name: 'Four charts',
    context: 'pair',
    routeMenu: true,
    icon: 'Layers',
    tagline: 'Four markets at once.',
    description:
      'Four charts in a grid, each with its own market, timeframe and drawings. Good for keeping an eye on the ones you follow while you work somewhere else.',
    facets: {
      traderTypes: ['quant', 'day-trader'],
      assetClasses: ['multi-asset'],
      screenSizes: ['standard', 'wide', 'multi'],
    },
    tags: ['multi-chart', 'grid'],
    layout: FOUR_CHARTS,
    chartDefaults: CHART_DEFAULTS,
  }),
  template({
    id: 'template:chart-focus',
    name: 'Chart only',
    context: 'pair',
    routeMenu: true,
    icon: 'Target',
    tagline: 'One chart, the whole window.',
    description:
      'For drawing, for thinking, or for sharing your screen. There is nothing on it but the chart.',
    facets: {
      traderTypes: ['swing-trader', 'day-trader'],
      assetClasses: CANDLES,
      screenSizes: ['compact', 'standard', 'wide'],
    },
    tags: ['chart', 'minimal'],
    layout: CHART_ONLY,
  }),
  // ── Across asset classes, as a workspace of its own ──
  template({
    id: 'template:bitcoin',
    name: 'Bitcoin from every side',
    icon: 'Diamond',
    featured: true,
    tagline: 'The coin, the perp, the liquidations and the bets.',
    description:
      'One market, read five ways. The spot chart, what holding the perpetual costs, where leveraged traders were forced out, what people bet on the next few minutes, and how far options expect the price to move. With the news and a ticket next to it.',
    facets: {
      traderTypes: ['day-trader', 'quant'],
      assetClasses: ['multi-asset'],
      screenSizes: ['standard', 'wide'],
    },
    tags: ['bitcoin', 'futures', 'predictions'],
    layout: BITCOIN,
    wide: BITCOIN_WIDE,
  }),
  // ── Discovery ──
  template({
    id: 'template:home-pulse',
    name: 'Spot Discovery',
    menuLabel: 'Default',
    context: 'discovery',
    routeMenu: true,
    icon: 'Home',
    tagline: 'Open on what moved, and why.',
    description:
      'The spot home board: market pulse, Fear & Greed and the sectors down the left, the movers in the middle, and your watchlist over the news. Everything on it works without an account.',
    facets: {
      traderTypes: ['day-trader', 'swing-trader', 'news-trader'],
      assetClasses: ['crypto-spot'],
      screenSizes: ['standard', 'wide'],
    },
    tags: ['discovery', 'home', 'news'],
    layout: DISCOVERY_HOME,
    wide: DISCOVERY_HOME_WIDE,
  }),
  template({
    id: 'template:all-markets',
    name: 'All markets',
    context: 'discovery',
    routeMenu: true,
    icon: 'Compass',
    featured: true,
    tagline: 'What moved today, whatever it is.',
    description:
      'One page for everything the terminal reads: the coins that moved, the perps that pay the most, the odds that shifted, the memecoins about to graduate, and the news behind them.',
    facets: {
      traderTypes: ['day-trader', 'news-trader'],
      assetClasses: ['multi-asset'],
      screenSizes: ['standard', 'wide'],
    },
    tags: ['discovery', 'movers', 'everything'],
    layout: DISCOVERY_ALL_MARKETS,
    wide: DISCOVERY_ALL_MARKETS_WIDE,
  }),
  template({
    id: 'template:portfolio-command',
    name: 'My money',
    context: 'discovery',
    routeMenu: true,
    icon: 'Shield',
    featured: true,
    tagline: 'What you own, before what you could buy.',
    description:
      'Everything you hold across the accounts you connected, added up. Next to it, your open positions, your limits for the day, and how many different bets it all really is.',
    facets: {
      traderTypes: ['position-investor', 'swing-trader'],
      assetClasses: ['multi-asset'],
      screenSizes: ['standard', 'wide'],
    },
    tags: ['portfolio', 'positions', 'risk'],
    layout: DISCOVERY_MY_MONEY,
    wide: DISCOVERY_MY_MONEY_WIDE,
  }),
  template({
    id: 'template:markets-board',
    name: 'Scanner',
    context: 'discovery',
    routeMenu: true,
    icon: 'ListOrdered',
    tagline: 'Every market there is, ready to filter.',
    description:
      'The full list of markets from every exchange you use, with search, filters and sorting. Your watchlist and the pairs you opened last stay beside it.',
    facets: {
      traderTypes: ['day-trader', 'swing-trader'],
      assetClasses: ['crypto-spot', 'crypto-perp', 'equities', 'dex'],
      screenSizes: ['compact', 'standard', 'wide'],
    },
    tags: ['discovery', 'scanner'],
    layout: DISCOVERY_SCANNER,
    wide: DISCOVERY_SCANNER_WIDE,
  }),
  template({
    id: 'template:sector-analysis',
    name: 'Market map',
    context: 'discovery',
    routeMenu: true,
    icon: 'Gauge',
    tagline: 'The whole market in one picture.',
    description:
      'Every coin as a tile, big when it is worth a lot and colored by its day. The sectors run below, and the winners and the losers stand on the right.',
    facets: {
      traderTypes: ['swing-trader', 'day-trader'],
      assetClasses: ['crypto-spot'],
      screenSizes: ['compact', 'standard', 'wide'],
    },
    tags: ['discovery', 'heatmap', 'sectors'],
    layout: DISCOVERY_MARKET_MAP,
    wide: DISCOVERY_MARKET_MAP_WIDE,
  }),
  template({
    id: 'template:news-board',
    name: 'News',
    context: 'discovery',
    routeMenu: true,
    icon: 'Globe',
    tagline: 'What happened, and what is about to.',
    description:
      'The news as a page to read, with the economic calendar beside it so nothing scheduled surprises you, and your watchlist to see what it did.',
    facets: {
      traderTypes: ['news-trader', 'position-investor'],
      assetClasses: ['crypto-spot', 'crypto-perp', 'equities'],
      screenSizes: ['standard', 'wide'],
    },
    tags: ['discovery', 'news', 'calendar'],
    layout: DISCOVERY_NEWS,
    wide: DISCOVERY_NEWS_WIDE,
  }),
]

export type RoutePreset = {
  label: string
  /** The board's one line, for the menu. */
  tagline?: string
  layout: TerminalLayout
  /** Its arrangement for an ultrawide window. See `boardFor`. */
  wide?: TerminalLayout
  /**
   * The template's variables, carried so an in-place apply can materialize
   * the ones no other pane shares — see `materializePerPaneChartPairs`. The
   * layout alone cannot say what `$chart2` was supposed to mean.
   */
  variables?: Array<WorkspaceVariableDefinition>
}

function toRoutePreset(t: WorkspaceTemplate): RoutePreset {
  return {
    label: t.menuLabel ?? t.name,
    tagline: t.tagline,
    layout: t.layout,
    ...(t.wide ? { wide: t.wide } : {}),
    variables: t.variables,
  }
}

/**
 * Whether a template is built for the given instrument class. Facet values
 * and class slugs are two vocabularies, so both sides go through
 * `normalizeInstrumentClass` — a raw `includes()` here is the exact bug that
 * once made every crypto facet silently match nothing. `multi-asset` is
 * universal by definition.
 */
export function templateServesClass(
  template: WorkspaceTemplate,
  cls: InstrumentClass,
): boolean {
  return template.facets.assetClasses.some(
    (a) => a === 'multi-asset' || normalizeInstrumentClass(a) === cls,
  )
}

/**
 * The store facet an instrument class browses under — the inverse of the
 * `normalizeInstrumentClass` direction `templateServesClass` uses. Drives the
 * pre-filtered "Browse Workspace Store" link in a class's workspaces menu.
 */
export const STORE_ASSET_CLASS_FOR: Record<InstrumentClass, AssetClass> = {
  spot: 'crypto-spot',
  perp: 'crypto-perp',
  dex: 'dex',
  memecoin: 'memecoins',
  stocks: 'equities',
  prediction: 'predictions',
  nft: 'nfts',
}

/**
 * In-place layout presets for a route's ⌘⇧L menu, derived from the catalog —
 * the store is the single source. Returns the raw (bound) layout together with
 * the variables behind it: a binding several panes share is inert on the
 * pair/home routes (no variables provider) and those panes resolve against the
 * route's active pair, while a binding one pane owns is materialized at apply
 * time so a multi-chart board opens with a chart per instrument.
 *
 * Pass `cls` to tailor the menu to an asset class: only templates whose
 * asset-class facet serves it (or `multi-asset`) are offered, so a
 * prediction page never suggests a spot execution desk.
 */
export function routePresets(
  context: TemplateContext,
  cls?: InstrumentClass,
): Record<string, RoutePreset> {
  const out: Record<string, RoutePreset> = {}
  for (const t of BUILTIN_WORKSPACE_TEMPLATES) {
    if ((t.context ?? 'standalone') !== context || !t.routeMenu) continue
    if (cls && !templateServesClass(t, cls)) continue
    out[t.id] = toRoutePreset(t)
  }
  return out
}

/** Menu label that marks the entry a route opens on. */
export const DEFAULT_PRESET_LABEL = 'Default'

/**
 * Id of the synthesized Default entry — the workspace's own `defaultPreset`,
 * offered when no plugin is around to offer it.
 */
export const CLASS_DEFAULT_PRESET_ID = 'preset:class-default'

/**
 * Fold plugin-contributed templates into a route's built-in preset base.
 *
 * What the page is for comes first: the class's Default, then the boards its
 * own family made for it (Funding and Liquidations on a perp), then the ones
 * that suit any market, and last whatever other plugins bring. Object key
 * order is insertion order for string keys, which is what the menu renders
 * from.
 *
 * `defaults` is what the workspace itself opens on. Disabling the family
 * plugin takes the contributed Default with it, but the route still BOOTS on
 * that layout, so a menu with no way back to it is a dead end. When nothing
 * carries the Default slot, it is synthesized and leads.
 *
 * Pure and synchronous — `useRoutePresets` is the React wrapper that feeds it
 * the live registry.
 */
export function mergeRoutePresets(
  base: Record<string, RoutePreset>,
  contributed: ReadonlyArray<WorkspaceTemplate>,
  context: TemplateContext,
  cls?: InstrumentClass,
  defaults?: Pick<RoutePreset, 'layout' | 'wide'>,
): Record<string, RoutePreset> {
  const leading: Record<string, RoutePreset> = {}
  const family: Record<string, RoutePreset> = {}
  const trailing: Record<string, RoutePreset> = {}

  for (const t of contributed) {
    if ((t.context ?? 'standalone') !== context || !t.routeMenu) continue
    if (cls && !templateServesClass(t, cls)) continue
    const bucket =
      t.menuLabel === DEFAULT_PRESET_LABEL
        ? leading
        : t.origin === 'builtin'
          ? family
          : trailing
    bucket[t.id] = toRoutePreset(t)
  }

  // Spot has no family plugin: its Default is the first of the base.
  const [first, ...rest] = Object.entries(base)
  const opensOnBase = first?.[1].label === DEFAULT_PRESET_LABEL
  const merged: Record<string, RoutePreset> = {
    ...leading,
    ...(opensOnBase ? Object.fromEntries([first]) : {}),
    ...family,
    ...Object.fromEntries(opensOnBase ? rest : Object.entries(base)),
    ...trailing,
  }
  const hasDefault = Object.values(merged).some(
    (p) => p.label === DEFAULT_PRESET_LABEL,
  )
  if (hasDefault || !defaults) return merged

  return {
    [CLASS_DEFAULT_PRESET_ID]: {
      label: DEFAULT_PRESET_LABEL,
      ...defaults,
    },
    ...merged,
  }
}
