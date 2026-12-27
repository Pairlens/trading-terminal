// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { getCoreStepTypes } from '@pairlens/workflow-engine/core-steps'
import { queryInstruments } from '../catalog'
import type {
  PluginExecuteParams,
  PluginInstance,
  PluginManifest,
} from '@pairlens/plugin-system/types'

export const pairlensCoreManifest: PluginManifest = {
  id: 'pairlens-core',
  name: 'Pairlens Core',
  version: '0.1.0',
  author: 'Pairlens',
  description:
    'Core trading terminal: charts, order books, trade entry, market discovery, and watchlists',
  homepage: 'https://pairlens.finance',
  // Served from the terminal bundle, not pairlens.finance: a first-party
  // plugin's mark must render offline, on the desktop app, and inside the
  // desktop CSP without reaching for the marketing site.
  icon: '/logo512.png',
  metadata: { family: 'core' },
  capabilities: [
    {
      id: 'market-data:discovery',
      singleton: false,
      markets: ['*'],
      priority: 99,
      streaming: false,
    },
    {
      id: 'market-data:discovery:search',
      singleton: false,
      markets: ['*'],
      priority: 99,
      streaming: false,
    },
    {
      id: 'workflow:step-types',
      singleton: false,
      markets: ['*'],
      priority: 0,
      streaming: false,
    },
  ],
  config: {},
  contributes: {
    panels: [
      {
        id: 'chart',
        label: 'Chart',
        labelKey: 'panes.chart',
        descriptionKey: 'paneDescriptions.chart',
        icon: 'CandlestickChart',
        preview: 'chart',
        category: 'charting',
        minHeight: 200,
        singleton: true,
        requires: ['workspace:active-pair'],
      },
      {
        id: 'data-log',
        label: 'Data log',
        labelKey: 'panes.dataLog',
        descriptionKey: 'paneDescriptions.dataLog',
        icon: 'ScrollText',
        preview: 'tape',
        category: 'charting',
        minHeight: 100,
        requires: ['workspace:active-pair'],
      },
      {
        id: 'depth',
        label: 'Market depth',
        labelKey: 'panes.marketDepth',
        descriptionKey: 'paneDescriptions.marketDepth',
        icon: 'Layers',
        preview: 'depth',
        category: 'charting',
        minHeight: 100,
        requires: ['workspace:active-pair'],
      },
      {
        id: 'orderbook',
        label: 'Order book',
        labelKey: 'panes.orderBook',
        descriptionKey: 'paneDescriptions.orderBook',
        icon: 'BookOpen',
        preview: 'book',
        category: 'charting',
        minHeight: 100,
        requires: ['workspace:active-pair'],
      },
      {
        id: 'trades',
        label: 'Trades',
        labelKey: 'panes.trades',
        descriptionKey: 'paneDescriptions.trades',
        icon: 'Receipt',
        preview: 'tape',
        category: 'charting',
        minHeight: 100,
        requires: ['workspace:active-pair'],
      },
      {
        id: 'multi-price',
        label: 'Multi-Price',
        labelKey: 'panes.multiPrice',
        descriptionKey: 'paneDescriptions.multiPrice',
        icon: 'Scale',
        preview: 'table',
        category: 'charting',
        minHeight: 120,
        requires: ['workspace:active-pair'],
      },
      {
        id: 'pair-info',
        label: 'Pair info',
        labelKey: 'panes.pairInfo',
        descriptionKey: 'paneDescriptions.pairInfo',
        icon: 'Info',
        preview: 'stats',
        category: 'charting',
        minHeight: 100,
        requires: ['workspace:active-pair'],
      },
      {
        id: 'venue-ladder',
        label: 'Venue ladder',
        labelKey: 'panes.venueLadder',
        descriptionKey: 'paneDescriptions.venueLadder',
        icon: 'ListOrdered',
        preview: 'table',
        category: 'charting',
        minHeight: 100,
        requires: ['workspace:active-pair'],
      },
      {
        id: 'pair-dossier',
        label: 'Pair Dossier',
        labelKey: 'panes.pairDossier',
        descriptionKey: 'paneDescriptions.pairDossier',
        icon: 'FileText',
        preview: 'stats',
        category: 'charting',
        minHeight: 140,
        requires: ['workspace:active-pair'],
      },
      {
        id: 'timeframes',
        label: 'Timeframes',
        labelKey: 'panes.timeframes',
        descriptionKey: 'paneDescriptions.timeframes',
        icon: 'Rows3',
        preview: 'table',
        category: 'charting',
        minHeight: 140,
        requires: ['workspace:active-pair'],
      },
      {
        id: 'big-trades',
        label: 'Big trades',
        labelKey: 'panes.bigTrades',
        descriptionKey: 'paneDescriptions.bigTrades',
        icon: 'Fish',
        preview: 'tape',
        category: 'charting',
        minHeight: 140,
        requires: ['workspace:active-pair'],
      },
      {
        id: 'seasonality',
        label: 'Seasonality',
        labelKey: 'panes.seasonality',
        descriptionKey: 'paneDescriptions.seasonality',
        icon: 'Leaf',
        preview: 'sparkbar',
        category: 'charting',
        minHeight: 160,
        requires: ['workspace:active-pair'],
      },
      {
        id: 'correlation',
        label: 'Moves together',
        labelKey: 'panes.correlation',
        descriptionKey: 'paneDescriptions.correlation',
        icon: 'Blend',
        preview: 'heat',
        category: 'charting',
        minHeight: 160,
      },
      {
        id: 'price-alerts',
        label: 'Price alerts',
        labelKey: 'panes.priceAlerts',
        descriptionKey: 'paneDescriptions.priceAlerts',
        icon: 'Bell',
        preview: 'feed',
        category: 'charting',
        minHeight: 180,
        requires: ['workspace:active-pair'],
      },
      {
        id: 'notes',
        label: 'Notes',
        labelKey: 'panes.notes',
        descriptionKey: 'paneDescriptions.notes',
        icon: 'NotebookPen',
        preview: 'text',
        category: 'charting',
        minHeight: 160,
        requires: ['workspace:active-pair'],
      },
      {
        id: 'trade-entry',
        label: 'Trade Entry',
        labelKey: 'panes.trade',
        descriptionKey: 'paneDescriptions.trade',
        icon: 'ArrowUpDown',
        preview: 'ticket',
        category: 'trading',
        minHeight: 180,
        singleton: true,
        fitContent: true,
        requires: ['workspace:active-pair', 'workspace:active-wallet'],
      },
      {
        id: 'position-size',
        label: 'Position size',
        labelKey: 'panes.positionSize',
        descriptionKey: 'paneDescriptions.positionSize',
        icon: 'Ruler',
        preview: 'form',
        category: 'trading',
        minHeight: 240,
        requires: ['workspace:active-pair', 'workspace:active-wallet'],
      },
      {
        id: 'positions',
        label: 'Positions',
        labelKey: 'panes.positions',
        descriptionKey: 'paneDescriptions.positions',
        icon: 'Layers',
        preview: 'table',
        category: 'trading',
        minHeight: 100,
        requires: ['workspace:active-wallet'],
      },
      {
        id: 'portfolio',
        label: 'Portfolio',
        labelKey: 'panes.portfolio',
        descriptionKey: 'paneDescriptions.portfolio',
        icon: 'PieChart',
        preview: 'donut',
        category: 'trading',
        singleton: true,
        minHeight: 200,
        requires: ['workspace:active-wallet'],
      },
      {
        id: 'risk',
        label: 'Risk',
        labelKey: 'panes.risk',
        descriptionKey: 'paneDescriptions.risk',
        icon: 'ShieldCheck',
        preview: 'form',
        category: 'trading',
        minHeight: 32,
        singleton: true,
        compact: true,
        fitContent: true,
      },
      {
        id: 'markets',
        label: 'Markets',
        labelKey: 'panes.markets',
        descriptionKey: 'paneDescriptions.markets',
        icon: 'LayoutGrid',
        preview: 'table',
        category: 'discovery',
        singleton: true,
      },
      {
        id: 'watchlist',
        label: 'Watchlist',
        labelKey: 'panes.watchlist',
        descriptionKey: 'paneDescriptions.watchlist',
        icon: 'Star',
        preview: 'table',
        category: 'discovery',
      },
      {
        id: 'liquidity-heatmap',
        label: 'Liquidity Heatmap',
        labelKey: 'panes.liquidityHeatmap',
        descriptionKey: 'paneDescriptions.liquidityHeatmap',
        icon: 'Flame',
        preview: 'heat',
        category: 'charting',
        minHeight: 150,
        singleton: true,
        requires: ['workspace:active-pair'],
      },
      {
        id: 'recent-tickers',
        label: 'Recent Tickers',
        labelKey: 'panes.recentTickers',
        descriptionKey: 'paneDescriptions.recentTickers',
        icon: 'History',
        preview: 'table',
        category: 'discovery',
        singleton: true,
      },
      {
        id: 'web',
        label: 'Web',
        labelKey: 'panes.web',
        descriptionKey: 'paneDescriptions.web',
        icon: 'Globe',
        preview: 'browser',
        category: 'discovery',
        minHeight: 100,
        // Embedding a site means a native child webview positioned over the
        // pane. A browser tab has only an iframe, and the sites people put
        // here (exchanges, TradingView, X) all send X-Frame-Options or a
        // frame-ancestors CSP, so the browser version is a blank box.
        requiresDesktop: true,
      },
    ],
  },
}

export function createPairlensCorePlugin(
  manifest: PluginManifest,
): PluginInstance {
  async function execute(params: PluginExecuteParams): Promise<unknown> {
    const { capability, params: p } = params
    const market = String(p['market'] ?? 'crypto')

    if (capability === 'market-data:discovery') {
      return queryInstruments(market, p)
    }

    if (capability === 'market-data:discovery:search') {
      const query = String(p['query'] ?? '').toLowerCase()
      if (!query) return { items: [], total: 0, hasMore: false }
      return queryInstruments(market, { ...p, q: query })
    }

    if (capability === 'workflow:step-types') {
      return getCoreStepTypes()
    }

    throw new Error(`pairlens-core: unsupported capability '${capability}'`)
  }

  return {
    manifest,
    status: 'installed',
    config: {},
    execute,
  }
}
