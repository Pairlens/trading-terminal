// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Idle TTL fill: keep the local venue market tables fresh enough that the
 * instrument index can answer "which venues list this pair" without the App
 * Server. NOT a crawler — it rides the venues' existing
 * `market-data:ticker-snapshot` path, whose implementation already does
 * acquire → whenReady (loads/refreshes the market table) → touchIdle through
 * the venue's own exchange host. A second exchange instance would share
 * nothing and race the throttler the live panes depend on, so no exchange is
 * ever constructed here.
 *
 * Discipline: at most a couple of venues per run, stalest first; venues the
 * geo gate or platform gate refuses are skipped for the session; a venue
 * with live subscriptions was freshened by its own subscribe path already
 * (primeSync refreshes stale tables opportunistically). Run in the leader
 * window only — N windows would fetch N copies.
 */
import {
  MARKETS_TTL_MS,
  readCachedVenueListings,
} from '@pairlens/plugins/ccxt-connector'
import {
  isGeoRestrictedError,
  isPlatformRestrictedError,
} from '@pairlens/market-engine/errors'
import { isCorsConstrained } from '@pairlens/market-engine/platform'
import { readCachedFuturesListings } from '@pairlens/plugins/ccxt-futures-connector/listings'
import {
  getLocalInstrumentIndex,
  rebuildLocalInstrumentIndex,
} from './local-index'
import type { CatalogManager } from './ask-catalog'
import type { PluginInstance } from '@pairlens/plugin-system/types'
import { getCountrySetting } from '@/lib/region-settings'

type ManagerLike = CatalogManager & {
  getActivePlugins: () => Array<PluginInstance>
}

const INITIAL_DELAY_MS = 25_000
const INTERVAL_MS = 30 * 60_000
const MAX_VENUES_PER_RUN = 2

/** The read of a venue that brings its table along. */
type Ask =
  | { capability: 'market-data:ticker-snapshot'; params: Record<string, never> }
  | { capability: 'market-data:funding'; params: { action: 'quotes' } }

const SPOT: Ask = { capability: 'market-data:ticker-snapshot', params: {} }
const FUTURES: Ask = {
  capability: 'market-data:funding',
  params: { action: 'quotes' },
}

/** Venue connector plugins that can refresh their table with that read. */
function fillCandidates(
  plugins: Array<PluginInstance>,
  { capability }: Ask,
): Array<{ plugin: PluginInstance; market: string }> {
  const out: Array<{ plugin: PluginInstance; market: string }> = []
  for (const plugin of plugins) {
    const caps = plugin.manifest.capabilities
    if (!caps.some((c) => c.id === capability)) continue
    // The venue id is the non-wildcard candles market — same rule the
    // market-data provider uses to identify a venue connector.
    const venueCap = caps.find(
      (c) => c.id === 'market-data:candles' && !c.markets.includes('*'),
    )
    const market = venueCap?.markets[0]
    if (!market) continue
    if (
      plugin.manifest.metadata?.['requiresDesktop'] === true &&
      isCorsConstrained()
    ) {
      continue
    }
    out.push({ plugin, market })
  }
  return out
}

/**
 * The server reads these through ccxt, which files some of their contracts
 * under futures that end: the ones in dollars that Europe trades on OKX.
 */
const ON_SERVER_IN_PART = new Set(['okx-futures'])

/** The server's list says what this venue has, so nothing is missing without. */
const isOnServerList = (market: string): boolean =>
  !ON_SERVER_IN_PART.has(market) &&
  (getLocalInstrumentIndex()?.entries.some(
    ({ snapshotVenues }) => market in snapshotVenues,
  ) ??
    false)

/**
 * One round. `refused` keeps the venues the geo and platform gates turned
 * away, for the session.
 */
export async function fillInstrumentIndex(
  manager: ManagerLike,
  refused: Set<string>,
  isOver: () => boolean = () => false,
): Promise<void> {
  const fill = async (
    ask: Ask,
    tables: Array<{ venue: string; savedAt: number }>,
    most: number,
    isWanted: (market: string) => boolean = () => true,
  ): Promise<number> => {
    const savedAt = new Map(tables.map((t) => [t.venue, t.savedAt]))
    const now = Date.now()

    const stale = fillCandidates(manager.getActivePlugins(), ask)
      .filter(({ market }) => !refused.has(market) && isWanted(market))
      .filter(({ market }) => {
        const saved = savedAt.get(market)
        return saved === undefined || now - saved >= MARKETS_TTL_MS
      })
      // Missing tables (savedAt undefined → 0) first, then oldest.
      .sort(
        (a, b) => (savedAt.get(a.market) ?? 0) - (savedAt.get(b.market) ?? 0),
      )

    let refreshed = 0
    for (const { plugin, market } of stale) {
      if (isOver() || refreshed >= most) break
      try {
        await plugin.execute({
          ...ask,
          context: {
            pair: '',
            market,
            timeframe: '',
            mode: 'paper' as const,
            country: getCountrySetting(),
          },
        })
        refreshed++
      } catch (err) {
        if (isGeoRestrictedError(err) || isPlatformRestrictedError(err)) {
          refused.add(market)
        }
        // Transient venue errors just wait for the next run.
      }
    }
    return refreshed
  }

  try {
    // The server reads what most futures venues list. One it does not read is
    // known from its own table alone, and until that is here, search has never
    // heard of its contracts.
    const refreshed =
      (await fill(
        FUTURES,
        await readCachedFuturesListings(),
        MAX_VENUES_PER_RUN,
        (market) => !isOnServerList(market),
      )) +
      (await fill(SPOT, await readCachedVenueListings(), MAX_VENUES_PER_RUN))
    if (refreshed > 0 && !isOver()) {
      await rebuildLocalInstrumentIndex(manager)
    }
  } catch {
    // A background job surfaces nothing; the picker degrades to whatever
    // the index already holds.
  }
}

export function startInstrumentIndexFill(manager: ManagerLike): () => void {
  let disposed = false
  const refused = new Set<string>()
  const run = () => {
    if (!disposed) void fillInstrumentIndex(manager, refused, () => disposed)
  }

  const initial = setTimeout(run, INITIAL_DELAY_MS)
  const interval = setInterval(run, INTERVAL_MS)
  return () => {
    disposed = true
    clearTimeout(initial)
    clearInterval(interval)
  }
}
