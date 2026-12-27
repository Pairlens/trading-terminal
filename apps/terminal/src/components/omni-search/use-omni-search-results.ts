// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useMemo, useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { useTheme } from 'next-themes'

import {
  parseInstrumentRef,
  parseMarketRefPath,
} from '@pairlens/shared/market-ref'
import { rankItems } from './fuzzy'
import { buildMarketResults } from './market-results'
import { useSourceNames } from './search-sources'
import type { MarketResults } from './market-results'
import type {
  ActionResult,
  IndicatorResult,
  NotificationResult,
  OmniSearchCategory,
  OmniSearchResult,
  PageResult,
  PairResult,
  PaneResult,
  PluginResult,
  ResultGroup,
  WorkflowResult,
  WorkspaceResult,
} from './omni-search-types'
import type { InstrumentRef } from '@pairlens/shared/market-ref'
import type { PairEntry } from '@/components/pair-picker/pair-picker-data'
import type { SearchSource } from '@/hooks/use-instrument-search'
import {
  instrumentToPairEntry,
  pairEntryForRef,
} from '@/components/pair-picker/pair-picker-data'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { useInstrumentSearch } from '@/hooks/use-instrument-search'
import { useKeybindingLabels } from '@/hooks/use-keybindings'
import { useMarketInstruments } from '@/hooks/use-market-instruments'
import { usePersistedState } from '@/hooks/use-persisted-state'
import { useThemePluginContext } from '@/hooks/use-theme-plugin'
import { HOUSE_THEME_COLORS } from '@/lib/theme/house-theme'
import { usePaneRegistry } from '@/lib/layout/pane-registry'
import { usePairlens } from '@/lib/pairlens-provider'
import { aboutPair } from '@/lib/pairs'
import { toggleFullscreen } from '@/lib/fullscreen'
import { hostedAiEnabled } from '@/lib/hosted-ai'
import { getLockConfig } from '@/lib/security/lock-config'
import { lockNow } from '@/lib/security/lock-store'
import { isStandalone, openTerminalWindow } from '@/lib/platform'
import { manualUpdateCheck } from '@/lib/update-check'
import { useOptimisticSession } from '@/lib/session'
import { authClient, hasAppServer } from '@/lib/auth-client'
import { openAssistantFrom } from '@/stores/assistant-store'
import { useCreateWorkspaceDialogStore } from '@/stores/create-workspace-dialog-store'
import { useCustomWorkspacesStore } from '@/stores/custom-workspaces-store'
import { useNotificationStore } from '@/stores/notification-store'
import { useSettingsDialogStore } from '@/stores/settings-dialog-store'
import { isEntryWatched } from '@/lib/market-ref/entry'
import { useRecentPairs } from '@/lib/recent-tickers'
import { useWatchlistsStore } from '@/stores/watchlists-store'
import { useWorkflowStore } from '@/stores/workflow-store'
import {
  localizedText,
  pluginDescription,
  pluginTitle,
} from '@/lib/plugin-text'
import { useChartService } from '@/hooks/use-chart-service'
import {
  INDICATOR_CATALOG,
  buildCustomCatalogEntries,
  entryLabel,
  getCustomIndicatorsVersion,
  subscribeToCustomIndicators,
} from '@/lib/indicators/indicator-catalog'

const MAX_PAIRS_IN_ALL = 8
const MAX_MARKETS_IN_ALL = 5
const MAX_ACTIONS_IN_ALL = 6
const MAX_INDICATORS_IN_ALL = 5
/** What one chain or venue may add to the "All" list. */
const MAX_PER_SOURCE_IN_ALL = 6

type ScoredCategory<T> = { items: Array<T>; topScore: number }

type UseOmniSearchResultsReturn = {
  groups: Array<ResultGroup>
  categoryCounts: Record<OmniSearchCategory, number>
  /** Everyone asked beyond this device, in the order they are listed. */
  sources: Array<SearchSource>
  retryFailed: () => void
  /** The pair rows are what this device knew before anyone was asked. */
  isPairSearch: boolean
}

export function useOmniSearchResults(
  query: string,
  activeCategory: OmniSearchCategory,
  recentActionIds: Array<string>,
): UseOmniSearchResultsReturn {
  const { t } = useTranslation()
  const { resolvedTheme, setTheme } = useTheme()
  const { pluginManager, pluginStateVersion } = usePairlens()
  const { session } = useOptimisticSession()
  const registry = usePaneRegistry()
  const allSymbolsSet = useWatchlistsStore((s) => s.allSymbolsSet)
  const watchedRefs = useWatchlistsStore((s) => s.watchedRefs)
  const workspaces = useCustomWorkspacesStore((s) => s.workspaces)
  const workflows = useWorkflowStore((s) => s.workflows)
  const notificationRules = useNotificationStore((s) => s.rules)
  const openSettings = useSettingsDialogStore((s) => s.open)
  const { availableThemes, activeThemeId, selectTheme } =
    useThemePluginContext()
  // Read live rather than hardcoded: rebind a chord in Keyboard settings and
  // its row relabels itself.
  const shortcutOf = useKeybindingLabels()

  const q = query.trim().toLowerCase()

  // Pair-flavored query: separators normalized so "btc usdt" → "btc-usdt".
  const pairQ = q.replace(/[\s/]+/g, '-')
  const pairSearchEnabled =
    activeCategory === 'all' || activeCategory === 'pairs'

  // Pair search (server-backed, 2+ chars)
  const { items: instruments } = useMarketInstruments()
  const {
    data: searchResults,
    isSearchActive,
    localCount,
    sources,
    retryFailed,
  } = useInstrumentSearch(pairSearchEnabled ? q : '')
  // The shared store: entries are refs, so a token here keeps its address.
  const [recentPairs] = useRecentPairs()

  // ── Pairs ───────────────────────────────────────────────────────────

  const allPairs = useMemo(
    () => (instruments?.length ? instruments.map(instrumentToPairEntry) : []),
    [instruments],
  )

  const pairsBySymbol = useMemo(
    () => new Map(allPairs.map((p) => [p.symbol, p])),
    [allPairs],
  )

  const pairResults = useMemo<{
    items: Array<PairResult>
    isFallback: boolean
  }>(() => {
    if (pairQ.length === 0) {
      // Empty state: recent + watched
      const recent = recentPairs
        .map((ref) => pairEntryForRef(ref, pairsBySymbol))
        .filter((p): p is PairEntry => p !== null)
        .slice(0, 8)
        .map((pair): PairResult => ({
          type: 'pair',
          pair,
          isWatched: isEntryWatched(pair, watchedRefs),
        }))
      const recentIds = new Set(recent.map((r) => r.pair.symbol))
      // From the refs, not the symbol set: a token is stored by address, so
      // a symbol-keyed lookup would drop it out of this section entirely.
      const watched = [...watchedRefs]
        .map((key) => parseInstrumentRef(key))
        .filter((ref): ref is InstrumentRef => ref !== null)
        .map((ref) => pairEntryForRef(ref, pairsBySymbol))
        .filter((p): p is PairEntry => p !== null)
        .filter((p) => !recentIds.has(p.symbol))
        .slice(0, 8)
        .map((pair): PairResult => ({
          type: 'pair',
          pair: pair,
          isWatched: true,
        }))
      const browse = [...recent, ...watched]
      if (browse.length > 0) return { items: browse, isFallback: false }

      // Fresh install: no recents, no watchlist — show top-ranked markets
      // so the pairs group is never empty.
      const top = [...allPairs]
        .sort((a, b) => a.rank - b.rank)
        .slice(0, 6)
        .map((pair): PairResult => ({ type: 'pair', pair, isWatched: false }))
      return { items: top, isFallback: true }
    }

    // Server search (2+ chars)
    if (isSearchActive && searchResults) {
      // Only what this device knew. What the chains and venues find later is
      // listed below, under whoever found it, so nothing here ever moves.
      const items = searchResults
        .slice(0, localCount)
        .map(instrumentToPairEntry)
        .sort((a, b) => {
          const af = allSymbolsSet.has(a.symbol) ? 0 : 1
          const bf = allSymbolsSet.has(b.symbol) ? 0 : 1
          if (af !== bf) return af - bf
          return a.rank - b.rank
        })
        .map((pair): PairResult => ({
          type: 'pair',
          pair,
          isWatched: isEntryWatched(pair, watchedRefs),
        }))
      return { items, isFallback: false }
    }

    // Client filter (1-char)
    if (pairQ.length === 1) {
      const items = allPairs
        .filter(
          (p) =>
            p.symbol.toLowerCase().includes(pairQ) ||
            p.name.toLowerCase().includes(pairQ) ||
            p.base.toLowerCase().includes(pairQ),
        )
        .sort((a, b) => {
          const af = allSymbolsSet.has(a.symbol) ? 0 : 1
          const bf = allSymbolsSet.has(b.symbol) ? 0 : 1
          if (af !== bf) return af - bf
          return a.rank - b.rank
        })
        .slice(0, 20)
        .map((pair): PairResult => ({
          type: 'pair',
          pair,
          isWatched: isEntryWatched(pair, watchedRefs),
        }))
      return { items, isFallback: false }
    }

    return { items: [], isFallback: false }
  }, [
    pairQ,
    isSearchActive,
    searchResults,
    localCount,
    allPairs,
    pairsBySymbol,
    recentPairs,
    allSymbolsSet,
    watchedRefs,
  ])

  const laterResults = useMemo(
    () =>
      sources.map((source) => ({
        id: source.id,
        items: source.items.map((instrument): PairResult => {
          const pair = instrumentToPairEntry(instrument)
          return {
            type: 'pair',
            pair,
            isWatched: isEntryWatched(pair, watchedRefs),
          }
        }),
      })),
    [sources, watchedRefs],
  )

  // ── Markets (venues) ──────────────────────────────────────────────
  // Sourced from the active connector plugins, so the list follows whatever
  // is installed and enabled — including third-party connectors — and a
  // disabled connector's venue disappears from the palette with it.

  const { markets: availableMarkets, defaultMarket } = useAvailableMarkets()
  const [activeMarket] = usePersistedState<string>(
    'terminal.market',
    defaultMarket,
  )

  const marketResults = useMemo<MarketResults>(
    () => buildMarketResults(q, availableMarkets, activeMarket),
    [q, availableMarkets, activeMarket],
  )

  // ── Pages ─────────────────────────────────────────────────────────

  const pageResults = useMemo<ScoredCategory<PageResult>>(() => {
    type PageDef = PageResult & { keywords: Array<string> }
    const pages: Array<PageDef> = [
      {
        type: 'page',
        id: 'discovery',
        name: t('discovery.title'),
        description: t('search.pages.discovery'),
        shortcut: shortcutOf('navigation.pairs'),
        icon: 'Home',
        path: '/',
        keywords: ['home', 'discovery', 'discover', 'markets', 'overview'],
      },
      {
        type: 'page',
        id: 'plugins',
        name: t('nav.plugins'),
        description: t('search.pages.plugins'),
        shortcut: shortcutOf('navigation.plugins'),
        icon: 'Blocks',
        path: '/plugins',
        keywords: ['extensions', 'connectors', 'marketplace', 'store'],
      },
      {
        type: 'page',
        id: 'accounts',
        name: t('nav.accounts'),
        description: t('search.pages.accounts'),
        shortcut: shortcutOf('navigation.accounts'),
        icon: 'Wallet',
        path: '/accounts',
        keywords: ['portfolio', 'wallet', 'balances', 'exchange', 'keys'],
      },
      {
        type: 'page',
        id: 'workflows',
        name: t('nav.workflows'),
        description: t('search.pages.workflows'),
        shortcut: shortcutOf('navigation.workflows'),
        icon: 'Waypoints',
        path: '/workflows',
        keywords: ['automation', 'rules'],
      },
      {
        type: 'page',
        id: 'indicators',
        name: t('nav.indicators'),
        description: t('search.pages.indicators'),
        shortcut: shortcutOf('navigation.indicators'),
        icon: 'SquareFunction',
        path: '/indicators',
        keywords: ['python', 'script', 'pine', 'strategy', 'backtest'],
      },
      {
        type: 'page',
        id: 'research',
        name: t('nav.research'),
        description: t('search.pages.research'),
        shortcut: shortcutOf('navigation.research'),
        icon: 'Telescope',
        path: '/research',
        keywords: ['report', 'analysis', 'company', 'deep', 'fundamentals'],
      },
      {
        type: 'page',
        id: 'bots',
        name: t('nav.bots'),
        description: t('search.pages.bots'),
        shortcut: shortcutOf('navigation.bots'),
        icon: 'Bot',
        path: '/bots',
        keywords: ['bots', 'automation', 'strategy', 'trading', 'algo'],
      },
      {
        type: 'page',
        id: 'notifications',
        name: t('nav.notifications'),
        description: t('search.pages.notifications'),
        shortcut: shortcutOf('navigation.notifications'),
        icon: 'Bell',
        path: '/notifications',
        keywords: ['alerts', 'alarms'],
      },
      {
        type: 'page',
        id: 'workspace-store',
        name: t('nav.workspaceStore'),
        description: t('search.pages.workspaceStore'),
        shortcut: shortcutOf('navigation.workspaceStore'),
        icon: 'Store',
        path: '/workspace-store',
        keywords: ['templates', 'gallery', 'layouts'],
      },
    ]
    if (!q) return { items: pages, topScore: 0 }
    const ranked = rankItems(q, pages, {
      primary: (p) => p.name,
      keywords: (p) => p.keywords,
    })
    return {
      items: ranked.map(({ item, ranges }) => ({
        ...item,
        matchRanges: ranges,
      })),
      topScore: ranked[0]?.score ?? 0,
    }
  }, [q, shortcutOf, t])

  // ── Workspaces ────────────────────────────────────────────────────

  const workspaceResults = useMemo<ScoredCategory<WorkspaceResult>>(() => {
    const items: Array<WorkspaceResult> = workspaces.map((ws) => ({
      type: 'workspace',
      id: ws.id,
      name: ws.name,
      description: ws.description,
      icon: ws.icon,
      layout: ws.defaultLayout,
    }))
    if (!q) return { items, topScore: 0 }
    const ranked = rankItems(q, items, {
      primary: (w) => w.name,
      secondary: (w) => w.description,
    })
    return {
      items: ranked.map(({ item, ranges }) => ({
        ...item,
        matchRanges: ranges,
      })),
      topScore: ranked[0]?.score ?? 0,
    }
  }, [q, workspaces])

  // ── Workflows ───────────────────────────────────────────────────────

  const workflowResults = useMemo<ScoredCategory<WorkflowResult>>(() => {
    const items: Array<WorkflowResult> = workflows.map((w) => ({
      type: 'workflow',
      id: w.id,
      name: w.name,
      description: w.description,
    }))
    if (!q) return { items, topScore: 0 }
    const ranked = rankItems(q, items, {
      primary: (w) => w.name,
      secondary: (w) => w.description,
    })
    return {
      items: ranked.map(({ item, ranges }) => ({
        ...item,
        matchRanges: ranges,
      })),
      topScore: ranked[0]?.score ?? 0,
    }
  }, [q, workflows])

  // ── Notifications ──────────────────────────────────────────────────

  const notificationResults = useMemo<
    ScoredCategory<NotificationResult>
  >(() => {
    const items: Array<NotificationResult> = notificationRules.map((r) => ({
      type: 'notification',
      id: r.id,
      name: r.name,
    }))
    if (!q) return { items, topScore: 0 }
    const ranked = rankItems(q, items, { primary: (r) => r.name })
    return {
      items: ranked.map(({ item, ranges }) => ({
        ...item,
        matchRanges: ranges,
      })),
      topScore: ranked[0]?.score ?? 0,
    }
  }, [q, notificationRules])

  // ── Panes ─────────────────────────────────────────────────────────

  const paneDefinitions = registry.getDefinitions()
  const paneResults = useMemo<ScoredCategory<PaneResult>>(() => {
    const items: Array<PaneResult> = Object.entries(paneDefinitions)
      .filter(([key, def]) => key !== 'empty' && def.unlisted !== true)
      // Desktop-only panes are dropped here rather than badged: every result
      // in this list is one keystroke from being added, and the add-pane
      // dialog is the surface that shows what the desktop app adds.
      .filter(([, def]) => !def.requiresDesktop || isStandalone)
      .map(([key, def]) => ({
        type: 'pane' as const,
        paneType: key,
        label: localizedText(def.label) ?? t(def.labelKey),
        description: def.descriptionKey
          ? t(def.descriptionKey)
          : localizedText(def.description),
        icon: def.icon,
        category: def.category,
        preview: def.preview,
      }))
    if (!q) return { items, topScore: 0 }
    const ranked = rankItems(q, items, {
      primary: (p) => p.label,
      secondary: (p) => p.category,
      keywords: (p) => [p.paneType],
    })
    return {
      items: ranked.map(({ item, ranges }) => ({
        ...item,
        matchRanges: ranges,
      })),
      topScore: ranked[0]?.score ?? 0,
    }
  }, [paneDefinitions, q, t])

  // ── Indicators ──────────────────────────────────────────────────────────
  // For the chart on screen, so only where there is one.

  const chart = useChartService()
  const customIndicators = useSyncExternalStore(
    subscribeToCustomIndicators,
    getCustomIndicatorsVersion,
    getCustomIndicatorsVersion,
  )
  const indicatorResults = useMemo<ScoredCategory<IndicatorResult>>(() => {
    if (!chart) return { items: [], topScore: 0 }
    const items = [...buildCustomCatalogEntries(), ...INDICATOR_CATALOG].map(
      (entry): IndicatorResult => ({
        type: 'indicator',
        indicatorType: entry.type,
        name: entryLabel(entry, t),
        group: t(entry.categoryKey),
        separate: entry.pane === 'separate',
        // `BollingerBands` is found by "bollinger bands" too.
        keywords: [entry.type.replace(/([a-z])([A-Z])/g, '$1 $2'), 'indicator'],
      }),
    )
    if (!q) return { items, topScore: 0 }
    const ranked = rankItems(q, items, {
      primary: (i) => i.name,
      secondary: (i) => i.group,
      keywords: (i) => i.keywords,
    })
    return {
      items: ranked.map(({ item, ranges }) => ({
        ...item,
        matchRanges: ranges,
      })),
      topScore: ranked[0]?.score ?? 0,
    }
  }, [chart, customIndicators, q, t])

  // ── Plugins ───────────────────────────────────────────────────────

  const pluginResults = useMemo<ScoredCategory<PluginResult>>(() => {
    const allPlugins = pluginManager.getInstalledPlugins()
    const items: Array<PluginResult> = allPlugins.map((p) => ({
      type: 'plugin' as const,
      id: p.manifest.id,
      // Searched as well as shown — a German user types German.
      name: pluginTitle(p.manifest),
      description: pluginDescription(p.manifest),
      themeColors: p.manifest.theme?.previewColors,
      enabled: p.status === 'active',
    }))
    if (!q) return { items, topScore: 0 }
    const ranked = rankItems(q, items, {
      primary: (p) => p.name,
      secondary: (p) => p.description,
      keywords: (p) => [p.id],
    })
    return {
      items: ranked.map(({ item, ranges }) => ({
        ...item,
        matchRanges: ranges,
      })),
      topScore: ranked[0]?.score ?? 0,
    }
    // pluginStateVersion is the re-run trigger; pluginManager reads are non-reactive
  }, [q, pluginManager, pluginStateVersion])

  // ── Actions ───────────────────────────────────────────────────────

  const actionDefs = useMemo<Array<ActionResult>>(() => {
    const isDark = resolvedTheme === 'dark'
    const items: Array<ActionResult> = [
      // First in the list on purpose. The assistant is the one surface with
      // no icon in the shell chrome to click when the bubble sits collapsed in
      // the rail, so the palette is where most people will meet its chord.
      {
        type: 'action',
        id: 'open-assistant',
        label: t('assistantDock.open'),
        icon: 'Sparkles',
        shortcut: shortcutOf('general.toggleAssistant'),
        keywords: ['ai', 'assistant', 'copilot', 'chat', 'ask', 'agent'],
        execute: () => openAssistantFrom('palette'),
      },
      {
        type: 'action',
        id: isDark ? 'toggle-theme' : 'toggle-theme-dark',
        label: isDark
          ? t('search.actions.lightMode')
          : t('search.actions.darkMode'),
        icon: isDark ? 'Sun' : 'Moon',
        keywords: ['theme', 'dark mode', 'light mode', 'night', 'appearance'],
        execute: () => setTheme(isDark ? 'light' : 'dark'),
      },
      {
        type: 'action',
        id: 'open-settings',
        label: t('search.actions.openSettings'),
        icon: 'Settings2',
        shortcut: shortcutOf('general.settings'),
        keywords: ['preferences', 'options', 'config'],
        execute: openSettings,
      },
      {
        type: 'action',
        id: 'new-window',
        label: t('search.actions.newWindow'),
        description: t('search.actionHints.newWindow'),
        icon: 'AppWindow',
        shortcut: isStandalone ? shortcutOf('general.newWindow') : '',
        keywords: ['duplicate', 'window', 'tab'],
        // Duplicate the current view into a new window (browser-tab style)
        execute: () =>
          void openTerminalWindow(
            window.location.pathname + window.location.search,
          ),
      },
      {
        type: 'action',
        id: 'reload-window',
        label: t('search.actions.reload'),
        description: t('search.actionHints.reload'),
        icon: 'RefreshCw',
        keywords: ['refresh', 'restart'],
        execute: () => window.location.reload(),
      },
      // One action for both surfaces: desktop asks the Tauri updater,
      // browsers compare against /version.json — feedback lands as a toast
      // either way, so firing from the palette is enough.
      {
        type: 'action',
        id: 'check-updates',
        label: t('updater.checkNow'),
        description: t('search.actionHints.checkUpdates'),
        icon: 'CloudDownload',
        keywords: ['update', 'updates', 'upgrade', 'version', 'latest'],
        execute: () => void manualUpdateCheck(),
      },
      // Web only: on desktop the native window controls own fullscreen.
      ...(isStandalone
        ? []
        : [
            {
              type: 'action',
              id: 'toggle-fullscreen',
              label: t('search.actions.fullscreen'),
              icon: 'Maximize',
              shortcut: shortcutOf('general.toggleFullscreen'),
              keywords: ['full screen', 'maximize', 'focus', 'zen'],
              execute: () => void toggleFullscreen(),
            } satisfies ActionResult,
          ]),
      {
        type: 'action',
        id: 'new-workspace',
        label: t('nav.newWorkspace'),
        description: t('search.actionHints.newWorkspace'),
        icon: 'SquarePlus',
        keywords: ['create workspace', 'add workspace', 'layout'],
        execute: () => useCreateWorkspaceDialogStore.getState().open(),
      },
      // The plain screen lock fires directly — it is reversible with the
      // password and stops nothing. With the lock not set up it falls through
      // to Security settings instead of silently doing nothing.
      {
        type: 'action',
        id: 'lock-terminal',
        label: t('menu.lockTerminal'),
        icon: 'Lock',
        shortcut: shortcutOf('general.lockTerminal'),
        keywords: ['lock', 'screen', 'password', 'away', 'afk'],
        execute: () => {
          if (getLockConfig().enabled) lockNow('manual')
          else openSettings('security')
        },
      },
      // Hard lock. Routed through Security settings rather than fired
      // directly: this stops live automations, and an action with that
      // consequence must not be one Enter keystroke away from a fuzzy match.
      {
        type: 'action',
        id: 'hard-lock',
        label: t('search.actions.hardLock'),
        description: t('search.actionHints.hardLock'),
        icon: 'ShieldOff',
        keywords: ['lock', 'seal', 'vault', 'stop bots', 'panic'],
        execute: () => openSettings('security'),
      },
    ]

    // Deep links into every settings section
    const settingsSections: Array<{
      id: string
      nameKey: string
      icon: string
      keywords: Array<string>
    }> = [
      {
        id: 'profile',
        nameKey: 'settings.nav.profile',
        icon: 'CircleUser',
        keywords: ['account', 'avatar', 'name'],
      },
      {
        id: 'ai',
        nameKey: 'settings.nav.ai',
        icon: 'Sparkles',
        keywords: [
          'ai',
          'assistant',
          'provider',
          'model',
          'api key',
          'openai',
          'anthropic',
          'gemini',
          'grok',
          'openrouter',
          'ollama',
          'local',
        ],
      },
      {
        id: 'plugins',
        nameKey: 'settings.nav.plugins',
        icon: 'Puzzle',
        keywords: ['extensions', 'connectors'],
      },
      {
        id: 'region',
        nameKey: 'settings.nav.region',
        icon: 'MapPin',
        keywords: ['country', 'location', 'geo'],
      },
      {
        id: 'currency',
        nameKey: 'settings.nav.currency',
        icon: 'Coins',
        keywords: ['fiat', 'usd', 'eur'],
      },
      {
        id: 'risk',
        nameKey: 'settings.nav.risk',
        icon: 'ShieldCheck',
        keywords: ['guardrails', 'limits', 'stop loss'],
      },
      {
        id: 'security',
        nameKey: 'settings.nav.security',
        icon: 'Lock',
        keywords: ['lock', 'password', 'privacy', 'screen lock'],
      },
      {
        id: 'appearance',
        nameKey: 'settings.nav.appearance',
        icon: 'Paintbrush',
        keywords: ['theme', 'colors', 'font'],
      },
      {
        id: 'keyboard',
        nameKey: 'settings.nav.keyboard',
        icon: 'Keyboard',
        keywords: ['shortcuts', 'keybindings', 'hotkeys', 'keymap'],
      },
      {
        id: 'performance',
        nameKey: 'settings.nav.performance',
        icon: 'Gauge',
        keywords: ['fps', 'rendering', 'speed'],
      },
      {
        id: 'language',
        nameKey: 'settings.nav.language',
        icon: 'Globe',
        keywords: ['locale', 'translation', 'idioma'],
      },
    ]
    // The hosted plan's billing page, only where a deployment sells one.
    if (hostedAiEnabled()) {
      settingsSections.push({
        id: 'billing',
        nameKey: 'settings.nav.billing',
        icon: 'Sparkles',
        keywords: [
          'billing',
          'subscription',
          'plan',
          'upgrade',
          'credits',
          'usage',
          'pro',
          'max',
        ],
      })
    }
    // Only meaningful when there is an account to sync with — a standalone
    // build has no App Server and hides the section entirely.
    if (hasAppServer) {
      settingsSections.push({
        id: 'cloud-sync',
        nameKey: 'settings.nav.cloudSync',
        icon: 'Cloud',
        keywords: ['sync', 'cloud', 'backup', 'account', 'devices'],
      })
    }
    // Desktop-only section: the deep link would open an empty pane in a
    // browser build, so it isn't offered there.
    if (isStandalone) {
      settingsSections.push({
        id: 'desktop',
        nameKey: 'settings.nav.desktop',
        icon: 'AppWindow',
        keywords: [
          'close',
          'window',
          'background',
          'tray',
          'quit',
          'dock',
          'menu bar',
        ],
      })
    }
    for (const section of settingsSections) {
      items.push({
        type: 'action',
        id: `settings-${section.id}`,
        label: t('search.actions.settingsSection', {
          name: t(section.nameKey),
        }),
        description: t('search.actionHints.settings'),
        icon: section.icon,
        keywords: ['settings', 'preferences', ...section.keywords],
        execute: () => openSettings(section.id),
      })
    }

    if (session && hasAppServer) {
      items.push({
        type: 'action',
        id: 'sign-out',
        label: t('search.actions.signOut'),
        description: t('search.actionHints.signOut'),
        icon: 'LogOut',
        keywords: ['logout', 'log out'],
        execute: () => void authClient.signOut(),
      })
    }

    // Theme switching actions
    if (availableThemes.length > 0) {
      // The look the terminal has with no theme on, when one is.
      if (activeThemeId) {
        items.push({
          type: 'action',
          id: 'theme-reset',
          label: t('search.actions.switchTheme', { name: 'Pairlens' }),
          icon: 'Palette',
          theme: { id: null, name: 'Pairlens', colors: HOUSE_THEME_COLORS },
          keywords: ['theme', 'default', 'reset', 'original'],
          execute: () => selectTheme(null),
        })
      }
      // One action per available theme (skip currently active)
      for (const theme of availableThemes) {
        if (theme.id === activeThemeId) continue
        items.push({
          type: 'action',
          id: `theme-${theme.id}`,
          label: t('search.actions.switchTheme', { name: theme.name }),
          icon: 'Palette',
          theme: {
            id: theme.id,
            name: theme.name,
            colors: theme.manifest.theme?.previewColors,
          },
          keywords: ['theme', 'skin'],
          execute: () => selectTheme(theme.id),
        })
      }
    }

    return items
  }, [
    resolvedTheme,
    setTheme,
    openSettings,
    session,
    availableThemes,
    activeThemeId,
    selectTheme,
    shortcutOf,
    t,
  ])

  // ── Plugin commands ─────────────────────────────────────────────
  const pluginCommandDefs = useMemo<Array<ActionResult>>(() => {
    const active = pluginManager.getActivePlugins()
    const commands: Array<ActionResult> = []
    for (const plugin of active) {
      for (const cmd of plugin.manifest.contributes?.commands ?? []) {
        commands.push({
          type: 'action',
          id: `${plugin.manifest.id}:${cmd.id}`,
          label: cmd.labelKey
            ? t(cmd.labelKey)
            : (localizedText(cmd.label) ?? cmd.id),
          icon: cmd.icon ?? 'Terminal',
          shortcut: cmd.shortcut,
          keywords: [plugin.manifest.name, cmd.id],
          execute: () => {
            const here = parseMarketRefPath(window.location.pathname)
            plugin.executeCommand?.(
              cmd.id,
              pluginManager.contextFor(
                here ? aboutPair(here.market, here.id) : { market: null },
              ),
            )
          },
        })
      }
    }
    return commands
    // pluginStateVersion is the re-run trigger; pluginManager reads are non-reactive
  }, [pluginManager, pluginStateVersion, t])

  const allActionResults = useMemo<ScoredCategory<ActionResult>>(() => {
    const defs = [...actionDefs, ...pluginCommandDefs]
    const recencyRank = new Map(recentActionIds.map((id, i) => [id, i]))

    if (!q) {
      // Browse mode: recently used first, then declared order (stable sort).
      const items = [...defs].sort(
        (a, b) =>
          (recencyRank.get(a.id) ?? Infinity) -
          (recencyRank.get(b.id) ?? Infinity),
      )
      return { items, topScore: 0 }
    }

    const ranked = rankItems(q, defs, {
      primary: (a) => a.label,
      keywords: (a) => a.keywords,
    })
    // Recently used commands get a small boost among matches.
    const boosted = ranked
      .map((r) => ({
        ...r,
        score: r.score + (recencyRank.has(r.item.id) ? 2 : 0),
      }))
      .sort((a, b) => b.score - a.score)
    return {
      items: boosted.map(({ item, ranges }) => ({
        ...item,
        matchRanges: ranges,
      })),
      topScore: boosted[0]?.score ?? 0,
    }
  }, [q, actionDefs, pluginCommandDefs, recentActionIds])

  // ── Build groups ──────────────────────────────────────────────────

  const sourceName = useSourceNames()
  const { groups, categoryCounts } = useMemo(() => {
    const counts: Record<OmniSearchCategory, number> = {
      all: 0,
      pairs:
        pairResults.items.length +
        laterResults.reduce((sum, source) => sum + source.items.length, 0),
      markets: marketResults.items.length,
      pages: pageResults.items.length,
      workspaces: workspaceResults.items.length,
      workflows: workflowResults.items.length,
      notifications: notificationResults.items.length,
      indicators: indicatorResults.items.length,
      panes: paneResults.items.length,
      plugins: pluginResults.items.length,
      actions: allActionResults.items.length,
    }
    counts.all =
      counts.pairs +
      counts.markets +
      counts.pages +
      counts.workspaces +
      counts.workflows +
      counts.notifications +
      counts.indicators +
      counts.panes +
      counts.plugins +
      counts.actions

    // What came from beyond this device, under whoever found it, and always
    // last: a row that is already there never moves for one that is not.
    const laterGroups = (limit: number): Array<ResultGroup> =>
      laterResults
        .filter((source) => source.items.length > 0)
        .map((source) => ({
          category: 'pairs' as const,
          label: t('search.onSource', { name: sourceName(source.id) }),
          source: source.id,
          results: source.items.slice(0, limit),
        }))

    const buildGroups = (): Array<ResultGroup> => {
      if (activeCategory !== 'all') {
        const categoryMap: Record<
          Exclude<OmniSearchCategory, 'all'>,
          { label: string; results: Array<OmniSearchResult> }
        > = {
          pairs: {
            label: t('search.categories.pairs'),
            results: pairResults.items,
          },
          markets: {
            label: t('search.categories.markets'),
            results: marketResults.items,
          },
          pages: {
            label: t('search.categories.pages'),
            results: pageResults.items,
          },
          workspaces: {
            label: t('search.categories.workspaces'),
            results: workspaceResults.items,
          },
          workflows: {
            label: t('search.categories.workflows'),
            results: workflowResults.items,
          },
          notifications: {
            label: t('search.categories.notifications'),
            results: notificationResults.items,
          },
          indicators: {
            label: t('search.categories.indicators'),
            results: indicatorResults.items,
          },
          panes: {
            label: t('search.categories.panes'),
            results: paneResults.items,
          },
          plugins: {
            label: t('search.categories.plugins'),
            results: pluginResults.items,
          },
          actions: {
            label: t('search.categories.actions'),
            results: allActionResults.items,
          },
        }
        const entry = categoryMap[activeCategory]
        const own: Array<ResultGroup> =
          entry.results.length > 0
            ? [
                {
                  category: activeCategory,
                  label: entry.label,
                  results: entry.results,
                },
              ]
            : []
        return activeCategory === 'pairs'
          ? [...own, ...laterGroups(Infinity)]
          : own
      }

      // "All" tab — pairs first, remaining groups ranked by best match.
      const result: Array<ResultGroup> = []

      // Venues only while searching — otherwise every connector would sit
      // between the user's recents and everything else on an empty query.
      const marketsGroup: ResultGroup | null =
        q && marketResults.items.length > 0
          ? {
              category: 'markets',
              label: t('search.categories.markets'),
              results: marketResults.items.slice(0, MAX_MARKETS_IN_ALL),
              total: marketResults.items.length,
            }
          : null

      // Typing a venue's name outright beats the pairs that merely carry it in
      // their symbol — "okx" means OKX, not OKX-MASCOT-BLOCKY.
      if (marketsGroup && marketResults.namesVenue) result.push(marketsGroup)

      if (pairResults.items.length > 0) {
        result.push({
          category: 'pairs',
          label: q
            ? t('search.categories.pairs')
            : pairResults.isFallback
              ? t('search.topMarkets')
              : t('search.recentAndWatched'),
          results: pairResults.items.slice(0, MAX_PAIRS_IN_ALL),
          total: q ? pairResults.items.length : undefined,
        })
      }

      type Candidate = ResultGroup & { topScore: number }
      const candidates: Array<Candidate> = []

      if (marketsGroup && !marketResults.namesVenue) {
        candidates.push({ ...marketsGroup, topScore: marketResults.topScore })
      }

      if (pageResults.items.length > 0) {
        candidates.push({
          category: 'pages',
          label: t('search.categories.pages'),
          results: pageResults.items,
          topScore: pageResults.topScore,
        })
      }
      if (workspaceResults.items.length > 0) {
        candidates.push({
          category: 'workspaces',
          label: t('search.categories.workspaces'),
          results: workspaceResults.items,
          topScore: workspaceResults.topScore,
        })
      }
      if (workflowResults.items.length > 0) {
        candidates.push({
          category: 'workflows',
          label: t('search.categories.workflows'),
          results: workflowResults.items.slice(0, 4),
          total: workflowResults.items.length,
          topScore: workflowResults.topScore,
        })
      }
      if (notificationResults.items.length > 0) {
        candidates.push({
          category: 'notifications',
          label: t('search.categories.notifications'),
          results: notificationResults.items.slice(0, 4),
          total: notificationResults.items.length,
          topScore: notificationResults.topScore,
        })
      }
      if (indicatorResults.items.length > 0 && q) {
        candidates.push({
          category: 'indicators',
          label: t('search.categories.indicators'),
          results: indicatorResults.items.slice(0, MAX_INDICATORS_IN_ALL),
          total: indicatorResults.items.length,
          topScore: indicatorResults.topScore,
        })
      }
      if (paneResults.items.length > 0 && q) {
        // Only show panes in "All" when searching
        candidates.push({
          category: 'panes',
          label: t('search.categories.panes'),
          results: paneResults.items.slice(0, 6),
          total: paneResults.items.length,
          topScore: paneResults.topScore,
        })
      }
      if (pluginResults.items.length > 0 && q) {
        // Only show plugins in "All" when searching
        candidates.push({
          category: 'plugins',
          label: t('search.categories.plugins'),
          results: pluginResults.items.slice(0, 4),
          total: pluginResults.items.length,
          topScore: pluginResults.topScore,
        })
      }
      if (allActionResults.items.length > 0) {
        candidates.push({
          category: 'actions',
          label: t('search.categories.actions'),
          results: allActionResults.items.slice(0, MAX_ACTIONS_IN_ALL),
          total: allActionResults.items.length,
          topScore: allActionResults.topScore,
        })
      }

      // While searching, surface the strongest-matching group first.
      if (q) candidates.sort((a, b) => b.topScore - a.topScore)

      for (const { topScore: _, ...group } of candidates) result.push(group)

      return [...result, ...laterGroups(MAX_PER_SOURCE_IN_ALL)]
    }

    return { groups: buildGroups(), categoryCounts: counts }
  }, [
    activeCategory,
    q,
    pairResults,
    marketResults,
    pageResults,
    workspaceResults,
    workflowResults,
    notificationResults,
    indicatorResults,
    paneResults,
    pluginResults,
    allActionResults,
    laterResults,
    sourceName,
    t,
  ])

  return {
    groups,
    categoryCounts,
    sources,
    retryFailed,
    isPairSearch: isSearchActive && pairSearchEnabled,
  }
}
