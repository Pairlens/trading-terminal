// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The phone, assembled: the row on top, the price, the chart, one sheet for
 * Watchlist and Trade, a page for Discover, the assistant's own room, and the
 * five tabs. Full screens stack on top of all of it.
 *
 * The chart is the floor and never goes away, so everything else is a layer
 * over it with a place of its own in `stage/stage.css`. What happens between
 * two places is in `stage/stage-moves.ts`.
 *
 * A panel is mounted once and kept. Out of sight it sits in a hidden
 * `<Activity>`: its place in the list and what you typed stay, its
 * subscriptions stop.
 */
import {
  Activity,
  Suspense,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useTransition,
} from 'react'
import { Loader2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import {
  useMobileActions,
  useMobileFocus,
  useMobileNav,
} from './mobile-focus-context'
import { useMobileRouteSync } from './use-mobile-route-sync'
import { IdeaMessage } from './lib/idea-message'
import { ResearchMessage } from './lib/research-message'
import { litTab } from './lib/overlay-tabs'
import { InstallBanner, useInstallBanner } from './install/install-banner'
import { useBootWords } from './boot/use-boot-words'
import { ContextBar } from './primitives/context-bar'
import { MobileTabBar } from './primitives/mobile-tab-bar'
import { MobileChartSurface } from './chart/mobile-chart-surface'
import { MobileChartService } from './chart/mobile-chart-service'
import { PaneScrollContext } from './stage/pane-scroll'
import { listenForPull } from './stage/sheet-pull'
import { StageRoot } from './stage/stage-root'
import { groundTab, isLayer, sheetTab, useStage } from './stage/use-stage'
import { useOrderDraftStore } from './lib/order-draft-store'
import { useSettingsLinks } from './use-settings-links'
import type { ComponentType, LazyExoticComponent, ReactNode } from 'react'
import type { MobileOverlay, MobileTab } from './mobile-focus-context'
import type { StageMoves } from './stage/stage-moves'
import type { ChartToolSheetView } from './chart/chart-tool-sheet'
import { endBoot } from '@/lib/boot-screen'
import { importChunk, lazyChunk, preloadChunk } from '@/lib/lazy-chunk'
import { useAvailableMarkets } from '@/hooks/use-available-markets'

type PanelTab = Exclude<MobileTab, 'chart'>

/**
 * The panel modules, as bare factories.
 *
 * They are named rather than inlined into `lazyChunk` so the SAME specifier
 * can be warmed ahead of time (see `useWarmPanels`): `lazyChunk` wraps an
 * import, it does not expose it, and re-importing the identical specifier hits
 * the module cache instead of fetching twice. A cache-busted variant would
 * fork the module graph.
 */
const PANEL_IMPORTS: Record<
  PanelTab,
  () => Promise<{ default: ComponentType }>
> = {
  watchlist: () => import('./panels/watchlist-panel'),
  trade: () => import('./panels/trade-panel'),
  copilot: () => import('./panels/copilot-panel'),
  discover: () => import('./panels/discover-panel'),
}

const PANELS: Record<PanelTab, LazyExoticComponent<ComponentType>> = {
  watchlist: lazyChunk(PANEL_IMPORTS.watchlist),
  trade: lazyChunk(PANEL_IMPORTS.trade),
  copilot: lazyChunk(PANEL_IMPORTS.copilot),
  discover: lazyChunk(PANEL_IMPORTS.discover),
}

/** Discover, ready to be drawn at once: the page the app opens on. */
export const bringDiscover = () => preloadChunk(PANELS.discover)

/** Static keys: the i18n audit cannot follow a template literal. */
const PANEL_LABEL_KEY: Record<PanelTab, string> = {
  watchlist: 'mobile.shell.tabs.watchlist',
  trade: 'mobile.shell.tabs.trade',
  copilot: 'mobile.shell.tabs.copilot',
  discover: 'mobile.shell.tabs.discover',
}

/**
 * Overlay screens, one module per overlay kind. Each module's DEFAULT export
 * is the contract — `{ overlay, onClose }`, with the screen owning its own
 * frame (`FullScreenOverlay` or `PickerSheet`).
 */
const importOrderbookScreen = () => import('./screens/orderbook-screen')
const importPairPickerScreen = () => import('./screens/pair-picker-screen')
const importVenuePickerScreen = () => import('./screens/venue-picker-screen')
const importSettingsScreen = () => import('./screens/settings-screen')
const importConnectAccountSheet = () =>
  import('./screens/connect-account-sheet')
const importNewsReaderSheet = () => import('./screens/news-reader-sheet')
const importMarketsScreen = () => import('./screens/markets-screen')
const importEventsScreen = () => import('./screens/events-screen')
const importPredictionEventScreen = () =>
  import('./screens/prediction-event-screen')
const importOutcomeLadderScreen = () =>
  import('./screens/outcome-ladder-screen')
const importAccountDetailScreen = () =>
  import('./screens/account-detail-screen')
const importFearGreedScreen = () => import('./screens/fear-greed-screen')
const importPnlScreen = () => import('./screens/pnl-screen')
const importResearchScreen = () => import('./screens/research-screen')
const importInstallScreen = () => import('./screens/install-screen')

const OrderbookScreen = lazyChunk(importOrderbookScreen)
const PairPickerScreen = lazyChunk(importPairPickerScreen)
const VenuePickerScreen = lazyChunk(importVenuePickerScreen)
const SettingsScreen = lazyChunk(importSettingsScreen)
const ConnectAccountSheet = lazyChunk(importConnectAccountSheet)
const NewsReaderSheet = lazyChunk(importNewsReaderSheet)
const MarketsScreen = lazyChunk(importMarketsScreen)
const EventsScreen = lazyChunk(importEventsScreen)
const PredictionEventScreen = lazyChunk(importPredictionEventScreen)
const OutcomeLadderScreen = lazyChunk(importOutcomeLadderScreen)
const AccountDetailScreen = lazyChunk(importAccountDetailScreen)
const FearGreedScreen = lazyChunk(importFearGreedScreen)
const PnlScreen = lazyChunk(importPnlScreen)
const ResearchScreen = lazyChunk(importResearchScreen)
const InstallScreen = lazyChunk(importInstallScreen)

/** What stands on the chart itself. */
const importChartTools = () => import('./chart/drawing-toolbar')
const importChartToolSheet = () => import('./chart/chart-tool-sheet')
const importDrawingDesk = () => import('./chart/drawing-desk')
const importLimitLine = () => import('./chart/limit-line-overlay')

const ChartTools = lazyChunk(importChartTools)
const ChartToolSheet = lazyChunk(importChartToolSheet)
const LimitLineOverlay = lazyChunk(importLimitLine)

/**
 * Everything a tap can reach, fetched once the first screen is idle, in the
 * order it is likely to be tapped. One at a time, so the warm-up never
 * competes with the market sockets for the connection.
 *
 * A panel is also rendered out of sight as soon as it is here, so its first
 * opening is as quick as its tenth. The event screens are in the list on every
 * build: reading the plugin ledger here would put a gate in the one place that
 * must not care what is installed.
 */
const PANELS_BY_USE: Array<PanelTab> = [
  'watchlist',
  'trade',
  'discover',
  'copilot',
]
const SCREENS_BY_USE: Array<() => Promise<unknown>> = [
  importChartTools,
  importChartToolSheet,
  importDrawingDesk,
  importLimitLine,
  importPairPickerScreen,
  importSettingsScreen,
  importVenuePickerScreen,
  importOrderbookScreen,
  importMarketsScreen,
  importNewsReaderSheet,
  importConnectAccountSheet,
  importAccountDetailScreen,
  importFearGreedScreen,
  importPnlScreen,
  importEventsScreen,
  importPredictionEventScreen,
  importOutcomeLadderScreen,
  importInstallScreen,
]

/** `requestIdleCallback`, with the timeout every Safari release still needs. */
function onIdle(run: () => void): () => void {
  if (typeof window === 'undefined') return () => {}
  const idle = window.requestIdleCallback
  if (typeof idle === 'function') {
    const handle = idle(run, { timeout: 3000 })
    return () => {
      window.cancelIdleCallback?.(handle)
    }
  }
  const timer = window.setTimeout(run, 1500)
  return () => window.clearTimeout(timer)
}

const pause = () => new Promise<void>((done) => onIdle(done))

/** Fetch everything while nothing else is going on; the panels that are in. */
function useWarmPanels(): ReadonlySet<PanelTab> {
  const [warm, setWarm] = useState<ReadonlySet<PanelTab>>(new Set())
  useEffect(() => {
    let cancelled = false
    const cancelIdle = onIdle(() => {
      void (async () => {
        for (const tab of PANELS_BY_USE) {
          // A warm-up that fails is nobody's problem: the real import tries
          // again, and recovers, when the tab is tapped.
          const loaded = await importChunk(PANEL_IMPORTS[tab]).catch(() => null)
          if (cancelled) return
          if (loaded) setWarm((now) => new Set(now).add(tab))
          await pause()
        }
        for (const load of SCREENS_BY_USE) {
          if (cancelled) return
          await importChunk(load).catch(() => undefined)
        }
      })()
    })
    return () => {
      cancelled = true
      cancelIdle()
    }
  }, [])
  return warm
}

/**
 * Which overlay is MOUNTED, which trails the stack top by one transition.
 *
 * A lazy payload stays uninitialized until first render even when the chunk is warm,
 * so a plain conditional mount suspends and flashes the full-screen spinner.
 * Adopting inside `startTransition` against an ALREADY-mounted boundary makes
 * React hold the current frame until the screen is ready instead — which is
 * also why `OverlayHost` must not carry its own inner `Suspense`: a boundary
 * that mounts during the transition is allowed to show its fallback.
 *
 * Closing keeps the screen for the moment it takes to fade, whatever closed
 * it: the tab or the chart underneath has already changed by then. A sheet
 * with an exit of its own, or a screen that has just played it, goes at once.
 */
function useOverlayAdoption(
  top: MobileOverlay | undefined,
): MobileOverlay | null {
  const [shown, setShown] = useState<MobileOverlay | null>(null)
  const [, startTransition] = useTransition()
  useEffect(() => {
    if (top) {
      // The same kind of screen again, caught on its way out.
      setPhase('exit', 'open')
      startTransition(() => setShown(top))
      return
    }
    if (!setPhase('open', 'exit')) {
      setShown(null)
      return
    }
    const timer = window.setTimeout(() => setShown(null), 150)
    return () => window.clearTimeout(timer)
  }, [top, startTransition])
  return shown
}

/** All of them: a section of Settings lies over its list. */
function setPhase(from: 'open' | 'exit', to: 'open' | 'exit'): boolean {
  const screens = document.querySelectorAll(
    `.pl-overlay[data-pl-overlay='${from}']`,
  )
  for (const screen of screens) screen.setAttribute('data-pl-overlay', to)
  return screens.length > 0
}

/** One of the four panels, on stage or waiting behind it. */
function StagePanel({
  tab,
  shown,
  leaving,
  warm,
  children,
}: {
  tab: PanelTab
  shown: boolean
  leaving: boolean
  warm: boolean
  /** Its place on the stage. */
  children: (panel: ReactNode) => ReactNode
}) {
  const [opened, setOpened] = useState(shown)
  if (shown && !opened) setOpened(true)
  if (!opened && !warm) return null
  const Panel = PANELS[tab]
  return (
    <Activity mode={shown || leaving ? 'visible' : 'hidden'}>
      {children(
        <Suspense fallback={<PanelWait />}>
          <Panel />
          <BootEnds />
        </Suspense>,
      )}
    </Activity>
  )
}

/** The scroller of a sheet's panel, and the panel in it. */
function DeskPane({
  tab,
  leaving,
  children,
}: {
  tab: 'watchlist' | 'trade'
  leaving: boolean
  children: ReactNode
}) {
  const { t } = useTranslation()
  const scrollRef = useRef<HTMLDivElement | null>(null)
  return (
    <section
      aria-label={t(PANEL_LABEL_KEY[tab])}
      className="pl-pane"
      data-stage-pane={tab}
      inert={leaving || undefined}
    >
      <div className="pl-pane-scroll" ref={scrollRef}>
        <PaneScrollContext value={scrollRef}>{children}</PaneScrollContext>
      </div>
    </section>
  )
}

export function MobileSurface() {
  const { t } = useTranslation()
  useMobileRouteSync()
  const warm = useWarmPanels()

  const { activeTab, overlays } = useMobileNav()
  const { focusedVenue } = useMobileFocus()
  const { selectTab, dismissPanel, pushOverlay, closeOverlay } =
    useMobileActions()
  const { markets } = useAvailableMarkets()

  const banner = useInstallBanner()
  useBootWords(banner.up)

  const { stage, played } = useStage(activeTab)
  const movesRef = useRef<StageMoves | null>(null)
  const deskRef = useRef<HTMLDivElement | null>(null)

  const ground = groundTab(stage)
  const desk = sheetTab(ground) ?? sheetTab(stage.from)
  const covered = isLayer(stage.tab) && stage.from === null

  // An order with a price of its own is set on the chart, so a strip of it
  // stays in view above the ticket.
  const orderType = useOrderDraftStore((s) => s.orderType)
  const ticketOpened = useOrderDraftStore((s) => s.ticketOpened)
  const tradeReady = useOrderDraftStore((s) => s.tradeReady)
  const priced = orderType !== 'market' && ticketOpened && tradeReady
  const strip = ground === 'trade' && priced

  // Drawing tools and indicators open over the chart, and belong to it.
  const [toolSheet, setToolSheet] = useState<ChartToolSheetView | null>(null)
  if (toolSheet !== null && activeTab !== 'chart') setToolSheet(null)
  const [toolsOpened, setToolsOpened] = useState(false)
  if (toolSheet !== null && !toolsOpened) setToolsOpened(true)
  const closeTools = useCallback(() => setToolSheet(null), [])
  // The settings of one indicator hang from its name on the chart.
  const [setupId, setSetupId] = useState<string | null>(null)
  if (setupId !== null && activeTab !== 'chart') setSetupId(null)

  // The price stays big until a list has covered it.
  const small =
    ground === 'trade' ||
    (ground === 'watchlist' && stage.from !== 'chart') ||
    (ground === 'chart' && toolSheet !== null)

  const venueLabel =
    markets.find((m) => m.value === focusedVenue)?.label ??
    focusedVenue.toUpperCase()
  // Which tab the bar lights up: none while an overlay that belongs to no tab
  // covers the app, Trade while the order book is open.
  const lit = litTab(activeTab, overlays)

  const openPairPicker = useCallback(
    () => pushOverlay({ kind: 'pairPicker' }),
    [pushOverlay],
  )
  const openVenuePicker = useCallback(
    () => pushOverlay({ kind: 'venuePicker' }),
    [pushOverlay],
  )
  const openSettings = useCallback(
    () => pushOverlay({ kind: 'settings' }),
    [pushOverlay],
  )
  useSettingsLinks()

  // Pull the sheet down to get back to the chart. Beside the ticket the price
  // grows with it, because that is where it is going.
  const onSheet = sheetTab(activeTab)
  useEffect(() => {
    const sheet = deskRef.current
    if (!sheet || !onSheet) return
    return listenForPull(sheet, {
      onStart: () => movesRef.current?.stop(),
      onPull: (by) => movesRef.current?.pull(by, onSheet === 'trade'),
      onEnd: (by, gone) => {
        if (gone) dismissPanel()
        else movesRef.current?.settle(by)
      },
    })
  }, [onSheet, dismissPanel])

  /** The tab you are on, pressed again: back to the top of it. */
  const backToTop = useCallback((tab: MobileTab) => {
    document
      .querySelector(
        `[data-stage-pane="${tab}"] .pl-pane-scroll, [data-layer="${tab}"] .pl-pane-scroll`,
      )
      ?.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  // Only the top of the stack is on screen. It IS a stack because
  // Settings → Add account → Connect and Trade → Connect → back both need one.
  const topOverlay = overlays[overlays.length - 1]
  const shownOverlay = useOverlayAdoption(topOverlay)

  // Identity-addressed, and memoized on the SHOWN overlay: the screen's owed
  // close (deferred 500ms by `useSheetExit`) must remove the entry it was
  // showing, not whatever is on top when the timer fires. A picker's exit is
  // long enough for the user to have opened something else.
  const closeShown = useCallback(() => {
    if (shownOverlay) closeOverlay(shownOverlay)
  }, [closeOverlay, shownOverlay])

  const layer = (tab: 'copilot' | 'discover', panel: ReactNode) => (
    <section
      aria-label={t(PANEL_LABEL_KEY[tab])}
      className="pl-layer"
      data-layer={tab}
      data-move={tab}
      inert={stage.tab !== tab || undefined}
    >
      {panel}
    </section>
  )

  return (
    <StageRoot
      movesRef={movesRef}
      onPlayed={played}
      banner={banner.up}
      pose={`${small}${strip}${banner.up}`}
      tab={stage.tab}
    >
      {/* Renders nothing. It publishes the chart into the ServiceRegistry so
          the assistant, which mounts above the routed content where the chart
          context does not reach, can drive the chart. On desktop `ChartPane`
          does this; the phone never mounts that pane. Out here rather than in
          the chart, so it survives the states where there is no chart. */}
      <MobileChartService />
      <IdeaMessage />
      <ResearchMessage />

      <MobileChartSurface
        covered={covered}
        focus={ground === 'chart' && !toolSheet}
        onDismiss={toolSheet ? closeTools : dismissPanel}
        onSetup={setSetupId}
        onSwitchVenue={openVenuePicker}
        overlay={(visible) =>
          // The draggable price places the levels on the ticket, so it goes
          // when the ticket does.
          strip ? (
            <Suspense fallback={null}>
              <LimitLineOverlay strip={visible} />
            </Suspense>
          ) : null
        }
        setupId={setupId}
        small={small}
        strip={strip}
        tab={ground}
        toolSheet={toolSheet}
        tools={
          <Suspense fallback={null}>
            <ChartTools
              onSheetChange={setToolSheet}
              sheet={toolSheet}
              usable={activeTab === 'chart'}
            />
          </Suspense>
        }
        venueLabel={venueLabel}
      />
      {activeTab === 'chart' ? <BootEnds /> : null}
      {toolsOpened ? (
        <Suspense fallback={null}>
          <ChartToolSheet
            onSetup={setSetupId}
            onView={setToolSheet}
            view={toolSheet}
          />
        </Suspense>
      ) : null}

      <InstallBanner onClose={banner.close} up={banner.up} />
      <ContextBar
        onOpenPairPicker={openPairPicker}
        onOpenSettings={openSettings}
        onOpenVenuePicker={openVenuePicker}
      />

      <div
        className="pl-desk"
        data-move="desk"
        data-off={desk === null ? '' : undefined}
        data-pane={desk ?? undefined}
        data-strip={desk === 'trade' && priced ? '' : undefined}
        inert={onSheet === null || undefined}
        ref={deskRef}
      >
        <div aria-hidden className="pl-grip" />
        {(['watchlist', 'trade'] as const).map((tab) => (
          <StagePanel
            key={tab}
            leaving={stage.from === tab}
            shown={stage.tab === tab}
            tab={tab}
            warm={warm.has(tab)}
          >
            {(panel) => (
              <DeskPane leaving={stage.tab !== tab} tab={tab}>
                {panel}
              </DeskPane>
            )}
          </StagePanel>
        ))}
      </div>

      <StagePanel
        leaving={stage.from === 'discover'}
        shown={stage.tab === 'discover'}
        tab="discover"
        warm={warm.has('discover')}
      >
        {(panel) =>
          layer(
            'discover',
            <>
              <div aria-hidden className="pl-layer-ground" data-move="ground" />
              <div className="pl-layer-body">
                <div className="pl-pane-scroll">{panel}</div>
              </div>
            </>,
          )
        }
      </StagePanel>
      <StagePanel
        leaving={stage.from === 'copilot'}
        shown={stage.tab === 'copilot'}
        tab="copilot"
        warm={warm.has('copilot')}
      >
        {(panel) =>
          layer('copilot', <div className="pl-layer-body">{panel}</div>)
        }
      </StagePanel>

      <MobileTabBar active={lit} onAgain={backToTop} onChange={selectTab} />

      {/* Always mounted, empty or not: only a boundary that predates the
          adoption transition can hold the current frame instead of showing
          its fallback (see useOverlayAdoption). */}
      <Suspense fallback={<OverlayFallback />}>
        {shownOverlay ? (
          <OverlayHost onClose={closeShown} overlay={shownOverlay} />
        ) : null}
      </Suspense>
    </StageRoot>
  )
}

/**
 * The outline the page started with goes when the first screen is drawn, and
 * not before: inside a `Suspense` this waits for the panel next to it.
 */
function BootEnds() {
  useLayoutEffect(endBoot, [])
  return null
}

/** For a tap that is faster than the network. */
function PanelWait() {
  return (
    <div className="flex h-full items-center justify-center py-12">
      <Loader2 className="size-6 animate-spin opacity-40" />
    </div>
  )
}

/**
 * The overlay stack's renderer. One screen module per kind (see the lazy
 * imports above); each screen owns its own frame and receives the narrowed
 * overlay plus `onClose`. The switch exists for type narrowing — TypeScript
 * cannot index a component map with a discriminated union and keep the
 * narrowing.
 */
const OverlayHost = memo(function OverlayHost({
  overlay,
  onClose,
}: {
  overlay: MobileOverlay
  onClose: () => void
}) {
  // No inner Suspense on purpose: the hoisted boundary in MobileSurface is
  // the one the adoption transition can wait on — a boundary mounted HERE
  // would be new to the transition and would flash its fallback.
  switch (overlay.kind) {
    case 'orderbook':
      return <OrderbookScreen onClose={onClose} overlay={overlay} />
    case 'pairPicker':
      return <PairPickerScreen onClose={onClose} overlay={overlay} />
    case 'venuePicker':
      return <VenuePickerScreen onClose={onClose} overlay={overlay} />
    case 'settings':
      return <SettingsScreen onClose={onClose} overlay={overlay} />
    case 'connect':
      return <ConnectAccountSheet onClose={onClose} overlay={overlay} />
    case 'news':
      return <NewsReaderSheet onClose={onClose} overlay={overlay} />
    case 'markets':
      return <MarketsScreen onClose={onClose} overlay={overlay} />
    case 'events':
      return <EventsScreen onClose={onClose} overlay={overlay} />
    case 'predictionEvent':
      return <PredictionEventScreen onClose={onClose} overlay={overlay} />
    case 'predictionLadder':
      return <OutcomeLadderScreen onClose={onClose} overlay={overlay} />
    case 'accountDetail':
      return <AccountDetailScreen onClose={onClose} overlay={overlay} />
    case 'fearGreed':
      return <FearGreedScreen onClose={onClose} overlay={overlay} />
    case 'pnl':
      return <PnlScreen onClose={onClose} overlay={overlay} />
    case 'research':
      return <ResearchScreen onClose={onClose} overlay={overlay} />
    case 'install':
      return <InstallScreen from={overlay.from} onClose={onClose} />
  }
})

function OverlayFallback() {
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center">
      <Loader2 className="size-6 animate-spin text-muted-foreground" />
    </div>
  )
}
