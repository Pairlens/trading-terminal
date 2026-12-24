// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The chart route: `/{class}/{venue}/{id}`.
 *
 * Three segments because each one answers a question the old `/pair/$pair`
 * could not:
 *
 * - **class** is the only thing separating spot from a perp with the same
 *   ticker on the same venue, and it lets this route branch on the page shape
 *   a prediction market will need.
 * - **venue** is the tape. Without it a shared link showed the recipient
 *   whichever venue they happened to prefer, and switching venue swapped the
 *   drawing set (keyed `market:pair`) with no history entry to undo.
 * - **id** carries its arm's own grammar: `BTC-USDT`, a contract address, a
 *   ticker, `marketId~outcome`. Symbol parsing decides nothing here.
 *
 * One dynamic route rather than five static ones. TanStack ranks static
 * segments above dynamic, so no existing route is shadowed, and an unknown
 * class is refused below rather than being allowed to render a chart of
 * nothing.
 */
import { useTranslation } from 'react-i18next'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router'
import { Loader2, Unplug } from 'lucide-react'

import {
  formatInstrumentRef,
  normalizeInstrumentClass,
  normalizeInstrumentId,
  toWatchlistRef,
} from '@pairlens/shared/market-ref'
import { isNftChain } from '@pairlens/shared/nft-types'
import type { MarketRef } from '@pairlens/shared/market-ref'

import type { MarketOption } from '@/hooks/use-available-markets'
import { track } from '@/lib/analytics-events'
import { PAGE_FRAME } from '@/components/chrome/page-chrome'
import { TerminalTopBar } from '@/components/terminal/terminal-top-bar'
import { LayoutShell } from '@/components/layout/layout-shell'
import { NftItemPage } from '@/components/nft/nft-item-page'
import { useRecentPairs } from '@/lib/recent-tickers'
import { InstrumentDeskProvider } from '@/lib/instrument-desk-context'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { useMarketData } from '@/lib/market-data-provider'
import {
  ChartTerminalProvider,
  useChartActions,
  useChartConfig,
} from '@/lib/chart-terminal-context'
import { ActivePairProvider, useActivePair } from '@/lib/active-pair-context'
import { PredictionDeskProvider } from '@/lib/predictions/desk-context'
import { PredictionAssistantSurface } from '@/components/predictions/prediction-assistant-surface'
import { usePredictionDeskState } from '@/hooks/use-prediction-desk'
import { ActiveWalletProvider } from '@/lib/active-wallet-context'
import { useCredentialsStore } from '@/stores/credentials-store'
import { LayoutProvider } from '@/lib/layout/context'
import { WorkspaceProvider } from '@/lib/layout/workspace-context'
import { pairWorkspaceFor } from '@/lib/layout/workspaces/pair-workspace'
import { useWatchlistsStore } from '@/stores/watchlists-store'
import { venueTargetFor } from '@/lib/venue-switch'
import { chartLinkProps } from '@/lib/market-ref/link'

/**
 * `?o=` — which answer of a prediction event the book, the tape and the ticket
 * are pointed at.
 *
 * A search param rather than a fourth path segment, because it is a selection
 * inside the instrument rather than part of its identity: the event is what is
 * watched, linked and charted, and the leg is which side of it you are looking
 * at right now. Every other class ignores it.
 *
 * `?item=` is the same idea for a collection: the one token of it whose page
 * is open. The collection stays the instrument, with its floor and its chart.
 */
export const Route = createFileRoute('/_terminal/$cls/$market/$id')({
  component: ChartTerminalPage,
  validateSearch: (
    search: Record<string, unknown>,
  ): { o?: string; item?: string } => {
    const outcome = search['o']
    // The router reads `?item=8191` as a number.
    const item = String(search['item'] ?? '').trim()
    return {
      ...(typeof outcome === 'string' && outcome.trim() !== ''
        ? { o: outcome }
        : {}),
      ...(item ? { item } : {}),
    }
  },
})

/** A full-page version of the pane empty states: say what is wrong, and where to go. */
function RouteMessage({
  title,
  description,
  action,
}: {
  title: string
  description: string
  action?: React.ReactNode
}) {
  return (
    <main className={PAGE_FRAME}>
      <div className="flex flex-1 flex-col items-center justify-center gap-3 text-muted-foreground">
        <Unplug className="size-10 opacity-40" />
        <p className="text-sm font-medium">{title}</p>
        <p className="max-w-xs text-center text-xs opacity-70">{description}</p>
        {action}
      </div>
    </main>
  )
}

function ChartTerminalPage() {
  const { t } = useTranslation()
  const params = Route.useParams()
  const { markets, defaultMarket } = useAvailableMarkets()
  const { status: mdStatus, pluginsReady } = useMarketData()
  const credentials = useCredentialsStore((s) => s.credentials)

  const cls = normalizeInstrumentClass(params.cls)
  const marketId = params.market.toLowerCase()

  if (mdStatus !== 'connected' || markets.length === 0) {
    if (!pluginsReady) {
      return (
        <main className={PAGE_FRAME}>
          <div className="flex flex-1 items-center justify-center">
            <Loader2 className="size-6 animate-spin text-muted-foreground" />
          </div>
        </main>
      )
    }

    return (
      <RouteMessage
        title={t('routes.noConnectors.title')}
        description={t('routes.noConnectors.description')}
        action={
          <Link
            to="/plugins"
            search={{ tab: 'markets' }}
            className="mt-2 rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent/80"
          >
            {t('routes.noConnectors.manage')}
          </Link>
        }
      />
    )
  }

  // An address that names no class is a typo or a stale link, not a chart.
  if (!cls) {
    return (
      <RouteMessage
        title={t('routes.unknownClass.title')}
        description={t('routes.unknownClass.description', { cls: params.cls })}
      />
    )
  }

  // The URL is explicit about the venue, so this stays strict where the
  // resolver is lenient: a link naming a venue the user has not installed
  // says so and offers the store, rather than quietly charting a different
  // venue's tape under the same address.
  if (!markets.some((m) => m.value === marketId)) {
    return (
      <RouteMessage
        title={t('routes.unknownVenue.title')}
        description={t('routes.unknownVenue.description', {
          venue: params.market,
        })}
        action={
          <Link
            to="/plugins"
            search={{ tab: 'markets' }}
            className="mt-2 rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent/80"
          >
            {t('routes.noConnectors.manage')}
          </Link>
        }
      />
    )
  }

  const ref: MarketRef = {
    cls,
    market: marketId,
    id: normalizeInstrumentId(cls, params.id),
  }

  const marketCreds = credentials.filter((c) => c.market === ref.market)
  const initialWallet =
    marketCreds.length === 1
      ? { walletId: marketCreds[0].id, market: ref.market }
      : null

  // A prediction pair is an EVENT, and an event has no single book to stream:
  // the page has to resolve the field first and decide which answer the
  // instrument panes are addressing. Its own arm, above the providers, because
  // that decision is what feeds them.
  if (ref.cls === 'prediction') {
    return (
      <PredictionTerminalPage
        initialWallet={initialWallet}
        marketRef={ref}
        markets={markets}
        defaultMarket={defaultMarket}
      />
    )
  }

  // Mounted directly, not through ChartTerminalAutoProvider: this page IS the
  // chart terminal, and the two facts the provider needs are already proven
  // above (a parsed ref, a non-empty venue list). The auto provider decides
  // from the GLOBAL active pair, which the page's own content is what sets —
  // so a moment where that global read comes back empty left the page
  // rendering chart consumers with no provider above them.
  return (
    <ActivePairProvider initial={{ pairKey: ref.id, market: ref.market }}>
      <ActiveWalletProvider initial={initialWallet}>
        <ChartTerminalContent
          activePairKey={ref.id}
          marketRef={ref}
          markets={markets}
          defaultMarket={defaultMarket}
        />
      </ActiveWalletProvider>
    </ActivePairProvider>
  )
}

/**
 * The prediction arm.
 *
 * Two identities travel down from here and they are deliberately different.
 * `marketRef` is the EVENT: it is what the address carries, what the top bar
 * titles, what the star watches and what the recents strip remembers. The
 * selected outcome is what the streaming panes address, because a book and a
 * tape are always of one leg. Keeping them apart is the whole point of the
 * change: the user picks a question first and a side second, rather than being
 * made to name a side before the terminal will show them anything.
 */
function PredictionTerminalPage({
  marketRef,
  markets,
  defaultMarket,
  initialWallet,
}: {
  marketRef: MarketRef
  markets: Array<MarketOption>
  defaultMarket: string
  initialWallet: { walletId: string; market: string } | null
}) {
  const navigate = useNavigate()
  const search = Route.useSearch()

  // `replace`, always: flicking between the answers of one event is reading,
  // not navigating, and a back button that has to walk out of twelve runners
  // is a back button nobody presses.
  const handleSelectOutcome = useCallback(
    (outcomeKey: string) => {
      void navigate({
        to: '/$cls/$market/$id',
        params: {
          cls: marketRef.cls,
          market: marketRef.market,
          id: marketRef.id,
        },
        search: { o: outcomeKey },
        replace: true,
      })
    },
    [navigate, marketRef.cls, marketRef.market, marketRef.id],
  )

  const desk = usePredictionDeskState({
    venue: marketRef.market,
    eventKey: marketRef.id,
    selectedKey: search.o ?? '',
    onSelect: handleSelectOutcome,
  })

  // An address that named one LEG rather than the question heals itself: the
  // desk resolved the event behind it, so the URL becomes that event's with
  // the leg carried in `?o=`. Old shared links, alerts and rows starred from
  // the phone all land on the whole field instead of a single side.
  const resolvedEventId = desk.event?.id
  useEffect(() => {
    if (!resolvedEventId) return
    if (resolvedEventId.toLowerCase() === marketRef.id.toLowerCase()) return
    void navigate({
      to: '/$cls/$market/$id',
      params: {
        cls: marketRef.cls,
        market: marketRef.market,
        id: resolvedEventId,
      },
      search: desk.selected ? { o: desk.selected.pairKey } : {},
      replace: true,
    })
  }, [
    resolvedEventId,
    marketRef.cls,
    marketRef.id,
    marketRef.market,
    desk.selected,
    navigate,
  ])

  // Before the field resolves there is no leg to stream, and the event id is
  // not one: handing it to the chart would have the connector look up an
  // outcome that cannot exist. An empty key is what every pane already renders
  // its "no pair" state for.
  const activePairKey = desk.selected?.pairKey ?? ''

  return (
    <PredictionDeskProvider desk={desk}>
      {/* Inside the desk, outside the panes: the assistant has to see the
          event whether or not any particular pane is on the board. */}
      <PredictionAssistantSurface />
      <ActivePairProvider
        initial={{ pairKey: activePairKey, market: marketRef.market }}
      >
        <ActiveWalletProvider initial={initialWallet}>
          <ChartTerminalContent
            activePairKey={activePairKey}
            marketRef={marketRef}
            markets={markets}
            defaultMarket={defaultMarket}
          />
        </ActiveWalletProvider>
      </ActivePairProvider>
    </PredictionDeskProvider>
  )
}

/**
 * Split from the page so the venue-change navigation can be built once, above
 * the provider that consumes it.
 */
function ChartTerminalContent({
  marketRef,
  activePairKey,
  markets,
  defaultMarket,
}: {
  marketRef: MarketRef
  /**
   * What the streaming panes address. The same as `marketRef.id` for every
   * class whose pair IS its instrument, and the selected outcome on a
   * prediction event, whose pair is a question with several tradeable answers.
   */
  activePairKey: string
  markets: Array<MarketOption>
  defaultMarket: string
}) {
  const navigate = useNavigate()

  // Changing venue is a navigation, not a setting. That is what puts the tape
  // in shared links and makes back restore the venue AND its drawings, which
  // are keyed `market:pair` and used to swap with no history entry behind
  // them. `replace` is deliberate: flicking through venues on one pair should
  // not build a back stack the user has to walk out of.
  //
  // Where it lands is `venueTargetFor`'s call, shared with the omni search, so
  // the class travels with the venue: the dropdown offers the perp venues of a
  // spot pair, and picking one has to move the whole address rather than
  // swapping the tape under a class that no longer describes it.
  const handleMarketChange = useCallback(
    (next: string) => {
      const target = venueTargetFor({
        ref: marketRef,
        market: next,
        venueClasses:
          markets.find((m) => m.value === next)?.assetClasses ?? null,
      })
      if (target.kind === 'same' || target.kind === 'unavailable') return
      if (target.kind === 'cross-class') {
        track('venue_class_switched', {
          venue: next,
          asset_class: target.ref.cls,
          outcome: 'moved',
          source: 'picker',
        })
      }
      void navigate({ ...chartLinkProps(target.ref), replace: true })
    },
    [navigate, markets, marketRef],
  )

  return (
    <ChartTerminalProvider
      pairKey={activePairKey}
      markets={markets}
      defaultMarket={defaultMarket}
      marketOverride={marketRef.market}
      instrumentClass={marketRef.cls}
      onMarketChange={handleMarketChange}
    >
      {/* The workspace follows the ASSET CLASS: each class persists its own
          layout under its own key. Keyed by class because this component stays
          mounted across param changes — without the remount, LayoutProvider's
          lazy reducer init would keep the old class's layout in state and the
          persistence effect would write it into the new class's key. */}
      <WorkspaceProvider config={pairWorkspaceFor(marketRef.cls)}>
        <LayoutProvider key={marketRef.cls}>
          <ChartTerminalBody
            activePairKey={activePairKey}
            marketRef={marketRef}
            markets={markets}
          />
        </LayoutProvider>
      </WorkspaceProvider>
    </ChartTerminalProvider>
  )
}

function ChartTerminalBody({
  marketRef,
  activePairKey,
  markets,
}: {
  marketRef: MarketRef
  activePairKey: string
  markets: Array<MarketOption>
}) {
  // The address names the instrument; `activePairKey` names the book. They are
  // the same string everywhere except a prediction event.
  const pairKey = activePairKey
  // By ref, not by ticker: this page may be charting a token, whose stored
  // identity is its address while the header still shows a symbol. The VENUE
  // comes off first for the symbol-shaped arms, because a watchlist entry is
  // an instrument, not a tape: BTC-USDT starred on Binance is starred on OKX.
  const watchKey = formatInstrumentRef(toWatchlistRef(marketRef))
  const isWatched = useWatchlistsStore((s) => s.watchedRefs.has(watchKey))
  const openAddDialog = useWatchlistsStore((s) => s.openAddDialog)

  const { market, timeframe } = useChartConfig()
  const { setMarket } = useChartActions()
  const { setActivePair } = useActivePair()
  const { warmupMarket } = useMarketData()
  const [workspacesOpen, setWorkspacesOpen] = useState(false)
  const [, trackRecentPair] = useRecentPairs()

  // One token of a collection takes the board's place. The collection stays
  // the instrument: same tab, same star, and its board one click back.
  const { item: tokenId } = Route.useSearch()
  const nftItem =
    marketRef.cls === 'nft' && tokenId && isNftChain(marketRef.market)
      ? { chain: marketRef.market, contract: marketRef.id, tokenId }
      : null

  // Record every visited market — pickers only track their own navigations, so
  // direct links and marquee jumps must feed the recents history too.
  useEffect(() => {
    trackRecentPair(marketRef)
  }, [marketRef, trackRecentPair])

  // Keep the GLOBAL active pair in sync. Panes that resolve the global pair
  // (trade entry, positions, …) must trade on the venue being charted.
  useEffect(() => {
    setActivePair({ pairKey, market })
  }, [pairKey, market, setActivePair])

  // No asset-class correction effect here, and that is the point of the route
  // shape. The old page watched a persisted symbol → class side table and
  // pushed the venue around after the fact, which is what let a crypto pair
  // sit on a stock venue long enough to render a price. The class and the
  // venue now arrive together in the address, already agreeing.
  useEffect(() => {
    track('pair_opened', {
      venue: marketRef.market,
      asset_class: marketRef.cls,
      pair: marketRef.id,
    })
  }, [marketRef.id, marketRef.market, marketRef.cls])

  const desk = useMemo(
    () => ({
      pairKey: marketRef.id,
      streamPairKey: pairKey,
      market,
      marketOptions: markets,
      assetClass: marketRef.cls,
      isWatched,
      onStarClick: () => openAddDialog(toWatchlistRef(marketRef)),
      onMarketChange: setMarket,
      onMarketHover: (m: string) => warmupMarket(m, pairKey, timeframe),
    }),
    [
      marketRef,
      pairKey,
      market,
      markets,
      isWatched,
      openAddDialog,
      setMarket,
      warmupMarket,
      timeframe,
    ],
  )

  return (
    <InstrumentDeskProvider desk={desk}>
      <main className={PAGE_FRAME}>
        <TerminalTopBar
          current={marketRef}
          onPairHover={(p) => warmupMarket(market, p, timeframe)}
          workspacesOpen={workspacesOpen}
          onWorkspacesOpenChange={setWorkspacesOpen}
          board={!nftItem}
        />

        {nftItem ? <NftItemPage {...nftItem} /> : <LayoutShell />}
      </main>
    </InstrumentDeskProvider>
  )
}
