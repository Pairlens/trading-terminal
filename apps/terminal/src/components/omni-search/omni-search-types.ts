// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { AssetClass } from '@pairlens/market-engine'
import type { IndicatorType } from '@pairlens/fast-financial-charts/types'
import type { ThemePreviewColors } from '@/components/plugins/plugin-icon'
import type { TerminalLayout } from '@/lib/layout/types'
import type { PairEntry } from '@/components/pair-picker/pair-picker-data'

export type OmniSearchCategory =
  | 'all'
  | 'pairs'
  | 'markets'
  | 'pages'
  | 'workspaces'
  | 'workflows'
  | 'notifications'
  | 'indicators'
  | 'panes'
  | 'plugins'
  | 'actions'

/** Matched [start, end) character ranges in the result's main label. */
export type MatchRanges = Array<[number, number]>

export type PairResult = {
  type: 'pair'
  pair: PairEntry
  isWatched: boolean
}

/**
 * A venue the terminal can chart right now — one entry per ACTIVE market
 * connector plugin, so uninstalled or disabled connectors are absent by
 * construction rather than by an allow-list.
 */
export type MarketResult = {
  type: 'market'
  /** Connector market id ('okx') — the value `terminal.market` holds. */
  marketId: string
  label: string
  iconUrl?: string
  /** Primary asset class, used for the row's category chip. */
  assetClass?: AssetClass
  /** Already the active venue — selecting it is a no-op. */
  isActive: boolean
  /** This build cannot reach the venue — see MarketOption.desktopOnly. */
  desktopOnly: boolean
  matchRanges?: MatchRanges
}

export type PageResult = {
  type: 'page'
  id: string
  name: string
  /** One sentence on what the page is for. */
  description: string
  icon: string
  path: string
  shortcut?: string
  matchRanges?: MatchRanges
}

export type WorkspaceResult = {
  type: 'workspace'
  id: string
  name: string
  description?: string
  icon?: string
  layout: TerminalLayout
  matchRanges?: MatchRanges
}

/** An indicator for the chart on screen. Absent when there is no chart. */
export type IndicatorResult = {
  type: 'indicator'
  indicatorType: IndicatorType
  name: string
  /** Its group in the indicator list, or that the user wrote it. */
  group: string
  /** Drawn over the price, or in a pane of its own under it. */
  separate: boolean
  keywords: Array<string>
  matchRanges?: MatchRanges
}

export type PaneResult = {
  type: 'pane'
  paneType: string
  label: string
  description?: string
  icon: string
  category?: string
  /** The shape the picker draws, see `pane-preview.tsx`. */
  preview?: string
  matchRanges?: MatchRanges
}

export type PluginResult = {
  type: 'plugin'
  id: string
  name: string
  description?: string
  /** A theme is recognised by its colours. */
  themeColors?: ThemePreviewColors
  enabled: boolean
  matchRanges?: MatchRanges
}

export type WorkflowResult = {
  type: 'workflow'
  id: string
  name: string
  description?: string
  matchRanges?: MatchRanges
}

export type NotificationResult = {
  type: 'notification'
  id: string
  name: string
  matchRanges?: MatchRanges
}

export type ActionResult = {
  type: 'action'
  id: string
  label: string
  /** One sentence on what it does, where the name does not say it. */
  description?: string
  icon: string
  shortcut?: string
  /** A theme: worn while its row is the current one, kept with Enter. */
  theme?: { id: string | null; name: string; colors?: ThemePreviewColors }
  /** Hidden search aliases, e.g. ['logout'] for "Sign out". */
  keywords?: Array<string>
  matchRanges?: MatchRanges
  execute: () => void
}

/** Nothing has that name: the words go to the assistant instead. */
export type AskResult = { type: 'ask'; text: string }

export type OmniSearchResult =
  | PairResult
  | MarketResult
  | PageResult
  | WorkspaceResult
  | WorkflowResult
  | NotificationResult
  | IndicatorResult
  | PaneResult
  | PluginResult
  | ActionResult

export type ResultGroup = {
  category: OmniSearchCategory
  label: string
  results: Array<OmniSearchResult>
  /** How many there are when only the best of them are listed. */
  total?: number
  /** Set on rows that came from beyond this device: who found them. */
  source?: string
}
