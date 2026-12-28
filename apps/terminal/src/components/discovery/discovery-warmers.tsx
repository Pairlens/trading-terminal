// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * An asset class of Discovery, asked for before anybody opens it.
 *
 * Every panel fetches when it is drawn, so opening a class used to mean waiting
 * for its slowest source with the tab already pressed. This asks for the same
 * things without drawing them: a panel's own hooks run in a component that
 * renders nothing, the answers land in the cache the panel reads, and the
 * component goes away. The panels' code is brought along the same way.
 *
 * The hooks have to be the panel's own, with the panel's own arguments: the
 * cache knows an answer by what was asked, and a request that differs by one
 * word is a second request and a panel that still waits.
 *
 * Only what is on the reader's own board is asked for, and only the tab that is
 * open in each place.
 */
import { Component, useEffect, useMemo, useRef } from 'react'
import type { ReactNode } from 'react'

import type { DiscoverySectionId } from '@/lib/layout/workspaces/discovery-sections'
import type { TerminalLayout } from '@/lib/layout/types'
import type { NewsScope } from '@/components/news/news-wire'
import type { LaunchpadStage } from '@pairlens/shared/instrument-types'
import { useFearGreed } from '@/components/discovery/use-fear-greed'
import {
  useFundingScanner,
  useInterestReadings,
} from '@/components/futures/funding-scanner'
import {
  LEADING_ROWS,
  LEAST_INTEREST_ROWS,
  extremeCandidates,
  interestTargetOf,
  leadingCells,
} from '@/components/futures/interest-targets'
import {
  NEWS_SCOPE_KEY,
  newsWireParams,
  useNewsWire,
} from '@/components/news/news-wire'
import { useBulkTickers } from '@/hooks/use-bulk-ticker-quotes'
import {
  useCryptoUpDownWindows,
  useSpotHistories,
} from '@/hooks/use-crypto-updown'
import {
  POOL_CHART_WINDOW,
  useChainPools,
  useChainRail,
  useSelectedPoolState,
} from '@/hooks/use-dex-board'
import {
  DEFAULT_ECONOMIC_DAYS,
  useEconomicCalendar,
} from '@/hooks/use-economic-calendar'
import {
  DEFAULT_EARNINGS_DAYS,
  useEarningsCalendar,
} from '@/hooks/use-equity-fundamentals'
import { useEquitySession } from '@/hooks/use-equity-session'
import { useFundingHistories, usePerpQuotes } from '@/hooks/use-funding-rates'
import { useLaunchpadColumn } from '@/hooks/use-launchpad'
import { useMarketInstruments } from '@/hooks/use-market-instruments'
import { useNftCollections, useNftOverview } from '@/hooks/use-nft-market'
import { usePersistedState } from '@/hooks/use-persisted-state'
import { usePoolTrades } from '@/hooks/use-pool-stats'
import {
  usePredictionEvents,
  usePredictionVenues,
} from '@/hooks/use-prediction-events'
import { useSectorMembership } from '@/hooks/use-sector-membership'
import { useSparkline } from '@/hooks/use-sparkline'
import { useTopCoinsSnapshotState } from '@/hooks/use-top-coins-snapshot'
import {
  DiscoverySectionProvider,
  useBoardClass,
} from '@/lib/discovery-section-context'
import { preloadChunk } from '@/lib/lazy-chunk'
import { usePaneRegistry } from '@/lib/layout/pane-registry'
import { loadLayout } from '@/lib/layout/persistence'
import { discoveryWorkspaceFor } from '@/lib/layout/workspaces/discovery-workspace'
import {
  useNftChainFilter,
  useNftFilterStore,
} from '@/lib/nft/discovery-filter-store'
import { PluginHostProvider } from '@/lib/plugin-host-provider'
import { collectUpDownRows, spotPairsOf } from '@/lib/predictions/crypto-updown'

/**
 * Asks for what one panel shows, and says whether something is still missing.
 *
 * `soon` is somebody reaching for the tab. What is only worth having fresh (the
 * swaps of the last minute) or counts against a small allowance (NFTs) is asked
 * for then and not before.
 */
type PanelRead = (soon: boolean) => boolean

// ── On-chain ────────────────────────────────────────────────────────

const readChains: PanelRead = function useChains() {
  const { chain, stats } = useChainRail()
  return chain === null || stats.pendingMarkets.size > 0
}

const readPoolMap: PanelRead = function usePoolMap() {
  const { selected, listing } = useChainPools()
  return selected === null || listing.isLoading || listing.deepening
}

const readPoolDetail: PanelRead = function usePoolDetail(soon) {
  const { pool, pairKey, state, impact } = useSelectedPoolState()
  const line = useSparkline(
    pool?.market,
    pairKey,
    Boolean(pool),
    POOL_CHART_WINDOW,
    { allowWildcardProvider: true, poolAddress: pool?.address },
  )
  const swaps = usePoolTrades(pool?.market, pairKey, {
    enabled: soon && Boolean(pool),
    poolAddress: pool?.address,
  })
  return (
    pool === null ||
    state.isLoading ||
    impact?.isLoading === true ||
    line.state === 'loading' ||
    swaps.isLoading
  )
}

// ── Perps ───────────────────────────────────────────────────────────

const readFundingMatrix: PanelRead = function useFundingMatrix() {
  const { venues, results, rows, isPending, isSettling } = useFundingScanner()
  const targets = useMemo(
    () =>
      [...leadingCells(rows.slice(0, LEADING_ROWS), results, LEADING_ROWS)].map(
        ([, cell]) => interestTargetOf(cell),
      ),
    [rows, results],
  )
  const interest = useInterestReadings(venues, targets, false)
  return isPending || isSettling || interest.isPending
}

const readFundingExtremes: PanelRead = function useFundingExtremes() {
  const { venues, rows, isPending, isSettling } = useFundingScanner()
  const targets = useMemo(
    () => extremeCandidates(rows).map(({ cell }) => interestTargetOf(cell)),
    [rows],
  )
  const interest = useInterestReadings(venues, targets, false)
  const histories = useFundingHistories(venues, targets)
  return (
    isPending ||
    isSettling ||
    interest.isPending ||
    (targets.length > 0 && histories.isPending)
  )
}

const readOpenInterest: PanelRead = function useOpenInterest() {
  const { venues, results, rows, isPending, isSettling } = useFundingScanner()
  const targets = useMemo(
    () =>
      [...leadingCells(rows, results, LEAST_INTEREST_ROWS)].map(([, cell]) =>
        interestTargetOf(cell),
      ),
    [rows, results],
  )
  const interest = useInterestReadings(venues, targets, true)
  return (
    isPending || isSettling || interest.isPending || interest.isChangePending
  )
}

const readBasis: PanelRead = function useBasis() {
  const { isPending, isSettling } = useFundingScanner()
  return isPending || isSettling
}

// ── Predictions ─────────────────────────────────────────────────────

const readEvents: PanelRead = function useEvents() {
  const venues = usePredictionVenues()
  return usePredictionEvents({ venues, query: '', category: null }).isLoading
}

const readUpDown: PanelRead = function useUpDown() {
  const venues = usePredictionVenues()
  const { data, isLoading } = useCryptoUpDownWindows(venues)
  const pairs = useMemo(
    () => spotPairsOf(collectUpDownRows(data ?? [], Date.now())),
    [data],
  )
  const histories = useSpotHistories(pairs)
  return (
    isLoading || pairs.some((pair) => histories.get(pair)?.state === 'pending')
  )
}

// ── Stocks ──────────────────────────────────────────────────────────

const readSession: PanelRead = function useSession() {
  useEquitySession()
  return false
}

const readEarnings: PanelRead = function useEarnings() {
  return useEarningsCalendar({ days: DEFAULT_EARNINGS_DAYS }).isLoading
}

const readEconomy: PanelRead = function useEconomy() {
  return useEconomicCalendar({ days: DEFAULT_ECONOMIC_DAYS }).isLoading
}

// ── Memecoins ───────────────────────────────────────────────────────

const readColumn = (stage: LaunchpadStage): PanelRead =>
  function useColumn() {
    return useLaunchpadColumn(stage).isLoading
  }

// ── NFTs ────────────────────────────────────────────────────────────

const readCollections: PanelRead = function useCollections(soon) {
  const chain = useNftChainFilter()
  const sort = useNftFilterStore((s) => s.sort)
  const ranking = useNftCollections({ chain, sort, enabled: soon })
  const overview = useNftOverview(soon)
  return ranking.isLoading || overview.isLoading
}

// ── What several classes show ───────────────────────────────────────

const readCoins: PanelRead = function useCoins() {
  const state = useTopCoinsSnapshotState()
  useSectorMembership()
  const { settled } = useBulkTickers()
  return state === 'loading' || !settled
}

/** Perps on their own board, coins on every other. */
const readMovers: PanelRead = function useMovers(soon) {
  const perps = useBoardClass() === 'perp'
  const quotes = usePerpQuotes(perps)
  const coins = readCoins(soon)
  return perps ? quotes.isPending : coins
}

const readMood: PanelRead = function useMood() {
  return useFearGreed().isLoading
}

const readNews: PanelRead = function useNews() {
  const board = useBoardClass() === 'stocks' ? 'stocks' : 'crypto'
  const [scope] = usePersistedState<NewsScope>(NEWS_SCOPE_KEY[board], 'assets')
  // Which companies the wire is held to. Until it is here, every story is one
  // about a company the panel does not know.
  const listed = useMarketInstruments({ assetClass: 'stocks' })
  const wire = useNewsWire(newsWireParams(board, scope))
  return wire.isLoading || listed.isLoading
}

/** By panel. One that is not here only gets its code brought ahead of time. */
export const PANEL_READS: Readonly<Partial<Record<string, PanelRead>>> = {
  chains: readChains,
  'pool-map': readPoolMap,
  'pool-detail': readPoolDetail,
  'funding-matrix': readFundingMatrix,
  'funding-extremes': readFundingExtremes,
  'open-interest': readOpenInterest,
  'basis-monitor': readBasis,
  'event-board': readEvents,
  categories: readEvents,
  'odds-movers': readEvents,
  'resolving-soon': readEvents,
  'crypto-updown': readUpDown,
  session: readSession,
  'earnings-calendar': readEarnings,
  'economic-calendar': readEconomy,
  'meme-new': readColumn('new'),
  'meme-graduating': readColumn('graduating'),
  'meme-graduated': readColumn('graduated'),
  'meme-legendary': readColumn('legendary'),
  'nft-collections': readCollections,
  movers: readMovers,
  'market-pulse': readCoins,
  'sector-tape': readCoins,
  'fear-greed': readMood,
  news: readNews,
}

/** The panels of a board: every one, and those on show. */
export function panelsOf(layout: TerminalLayout): {
  all: Array<string>
  open: Array<string>
} {
  const cells = layout.columns.flatMap((column) => column.cells)
  const all = cells.flatMap((cell) => cell.panes.map((pane) => pane.type))
  const open = cells.flatMap(
    (cell) => cell.panes.at(cell.activeTabIndex)?.type ?? [],
  )
  return { all: [...new Set(all)], open: [...new Set(open)] }
}

/** Long enough for one answer to have led to the next question. */
const CALM_MS = 1_000
/** A source that does not answer is the panel's to report, not ours to wait for. */
const GIVE_UP_MS = 45_000

function PanelReader({
  read,
  type,
  soon,
  onDone,
}: {
  read: PanelRead
  type: string
  soon: boolean
  onDone: (type: string) => void
}) {
  // One hook per panel type for as long as this is mounted: the parent keys on
  // the type.
  const waiting = read(soon)

  useEffect(() => {
    const timer = setTimeout(() => onDone(type), waiting ? GIVE_UP_MS : CALM_MS)
    return () => clearTimeout(timer)
  }, [waiting, type, onDone])

  return null
}

/** Nobody asked for this, so a failure in it is nobody's error screen. */
class Quiet extends Component<
  { children: ReactNode; onFail: () => void },
  { failed: boolean }
> {
  override state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  override componentDidCatch() {
    this.props.onFail()
  }
  override render() {
    return this.state.failed ? null : this.props.children
  }
}

export function SectionWarmer({
  section,
  soon,
  onDone,
}: {
  section: DiscoverySectionId
  /** Somebody is reaching for the tab. */
  soon: boolean
  onDone: (section: DiscoverySectionId) => void
}) {
  const registry = usePaneRegistry()
  const { all, open } = useMemo(
    () => panelsOf(loadLayout(discoveryWorkspaceFor(section))),
    [section],
  )

  useEffect(() => {
    for (const type of all) {
      const component = registry.getComponent(type)
      if (component) void preloadChunk(component)
    }
  }, [all, registry])

  const reads = useMemo(() => {
    const out = new Map<PanelRead, string>()
    for (const type of open) {
      const read = PANEL_READS[type]
      // Four panels over one answer are one question. And a panel whose plugin
      // is not installed shows nothing, so it needs nothing.
      if (read && !out.has(read) && registry.getComponent(type)) {
        out.set(read, type)
      }
    }
    return [...out]
  }, [open, registry])

  const left = useRef(new Set(reads.map(([, type]) => type)))
  const finish = useMemo(
    () => (type: string) => {
      left.current.delete(type)
      if (left.current.size === 0) onDone(section)
    },
    [section, onDone],
  )

  useEffect(() => {
    if (reads.length === 0) onDone(section)
  }, [reads, section, onDone])

  return (
    <DiscoverySectionProvider section={section}>
      {reads.map(([read, type]) => (
        <Quiet key={type} onFail={() => finish(type)}>
          <PluginHostProvider paneType={type}>
            <PanelReader read={read} type={type} soon={soon} onDone={finish} />
          </PluginHostProvider>
        </Quiet>
      ))}
    </DiscoverySectionProvider>
  )
}
