// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Mobile shell state — three contexts from one provider, never one context.
 *
 * The split mirrors `ChartTerminalProvider`'s discipline and exists for the
 * same reason: the tab bar and context bar must not re-render because a
 * drawing tool changed, and nothing may re-render because a price ticked.
 *
 *   1. MobileFocusContext   — pair / venue. Changes rarely.
 *   2. MobileNavContext     — active tab + overlay stack. User interaction only.
 *   3. MobileActionsContext — stable callbacks. Identity never changes.
 *
 * `openPanel` from the design is DERIVED (`activeTab === 'chart' ? null : tab`),
 * never stored: two sources of truth for one fact eventually disagree.
 *
 * `focusedVenue` is not a fourth source of truth either — it *is*
 * `useChartConfig().market`, and `setFocusedVenue` is `useChartActions()
 * .setMarket`. This provider re-exposes it so chrome needs one hook, while the
 * store of record stays the chart terminal state. That is what keeps venue,
 * chart, trade ticket and copilot in agreement.
 *
 * Nesting note: the provider sits BELOW `ChartTerminalProvider` (the blueprint
 * sketches it above). Above the chart terminal it could not read the market at
 * all, and mirroring it into local state would create exactly the two-way sync
 * the "not a fourth source of truth" rule exists to prevent. Nothing above the
 * chart terminal consumes these contexts, so the move is invisible.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useRouter } from '@tanstack/react-router'

import {
  SHELL_DEPTH_KEY,
  planShellMove,
  reconcileHistory,
  shellDepthOf,
  shellEntryCount,
  suppressPairAdoption,
  truncateShell,
} from './lib/mobile-history'
import { stackWithOverlay } from './lib/overlay-stack'
import type { InstrumentClass } from '@pairlens/shared/market-ref'
import type { PredictionEventSummary } from '@pairlens/shared/instrument-types'
import type { ShellEntries } from './lib/mobile-history'
import type { InstallGuideFrom } from './screens/install-screen'
import type { AnyRouter } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import type { SettingsNavId } from '@/components/settings/settings-nav'
import { useChartActions, useChartConfig } from '@/lib/chart-terminal-context'
import { track } from '@/lib/analytics-events'

export type MobileTab = 'watchlist' | 'trade' | 'chart' | 'copilot' | 'discover'

/**
 * Settings sections reachable on mobile. `accounts` is synthetic — the phone
 * puts Accounts first in the list, which the desktop dialog does not have as
 * a nav id of its own.
 */
export type MobileSettingsSection = SettingsNavId | 'accounts'

export type MobileOverlay =
  | { kind: 'orderbook' }
  | { kind: 'pairPicker'; mode?: 'focus' | 'watchlistAdd' }
  | { kind: 'venuePicker' }
  | { kind: 'settings'; section?: MobileSettingsSection }
  /**
   * `market` opens the API-key wizard for a CEX or broker; `chain` opens the
   * wallet dialog for a DEX venue. They are separate channels because they are
   * separate credentials — the desktop makes the same split in its
   * `?connect=` / `?connectChain=` search params, and collapsing them lands a
   * DEX user in a form asking for an exchange API key. Neither set means "the
   * user picked Add account", which starts at the type picker.
   */
  | { kind: 'connect'; market?: string; chain?: string }
  | { kind: 'news'; index: number }
  /**
   * Discover's "All pairs", or one kind of market from its tile.
   *
   * With a `coin` it is the same list with a closer look at one memecoin open
   * over it: an entry of its own, so that the phone's back closes the sheet
   * and leaves the list.
   */
  | { kind: 'markets'; cls?: InstrumentClass; coin?: string }
  /** Discover's "All events" — every open prediction contract, as a screen. */
  | { kind: 'events' }
  /**
   * One event in full: every market, every outcome. The event travels ON the
   * overlay rather than as an id, because the two surfaces that open it
   * (Discover's strip and the events screen) browse with different scopes, so
   * an id would resolve against a cache entry that may not hold it.
   */
  | {
      kind: 'predictionEvent'
      venue: string
      venueLabel: string
      event: PredictionEventSummary
    }
  /**
   * The same event read as a FIELD: every runner, ranked by probability. It
   * carries the event for the reason above, and because the two surfaces that
   * open it (the chart's event strip and the event screen) both already hold
   * it — a second fetch could only disagree with what they are showing.
   */
  | {
      kind: 'predictionLadder'
      venue: string
      venueLabel: string
      event: PredictionEventSummary
    }
  /** Discover's Fear & Greed card, opened out into the index's history. */
  | { kind: 'fearGreed' }
  /** Discover's P&L card, opened out into the window and the holdings. */
  | { kind: 'pnl' }
  /** One connected credential: rename, permissions, disconnect. */
  | { kind: 'accountDetail'; credentialId: string }
  /**
   * Research. Bare it is where every report is, `asking` is the question
   * being put together, and with a `report` it is that one. Each is an entry
   * of its own, so that the phone's back takes one step and not all of them.
   */
  | { kind: 'research'; report?: string; asking?: true }
  /** How to put Pairlens on this phone's Home Screen. */
  | { kind: 'install'; from: InstallGuideFrom }

export type MobileOverlayKind = MobileOverlay['kind']

export type MobileFocusValue = {
  /**
   * The leg being streamed and traded.
   *
   * The same string as `focusedInstrument` for every asset class but one. On a
   * prediction it is one ANSWER of the focused question, because a question
   * has no book of its own, and it is empty for the moment between opening an
   * event and its field resolving.
   */
  focusedPair: string
  /**
   * What the user opened, and what the address carries.
   *
   * On a prediction this is the EVENT: the question is the instrument, and
   * which side of it you are on is a selection inside it. Everything that
   * names or saves the market reads THIS — the URL, the watchlist star, the
   * recents strip — and everything that streams reads `focusedPair`.
   */
  focusedInstrument: string
  /**
   * The focused market's asset class. Half of what decides which venue may
   * serve it, and part of the canonical URL, so it travels with the pair
   * rather than being looked up from a side table after the fact.
   */
  focusedClass: InstrumentClass
  focusedVenue: string
}

export type MobileNavValue = {
  activeTab: MobileTab
  overlays: Array<MobileOverlay>
}

export type MobileActionsValue = {
  setFocusedPair: (pairKey: string, cls?: InstrumentClass) => void
  /**
   * Open a prediction event ON one of its answers, in one commit.
   *
   * Two calls would paint a frame of the new question with the old question's
   * leg still loaded in the ticket, which is the one frame a trading surface
   * must never show.
   */
  setFocusedPrediction: (eventKey: string, outcomeKey: string) => void
  /**
   * Switch to another answer of the SAME question. Not a navigation: the
   * instrument has not changed, so neither does the address or the history.
   */
  setFocusedOutcome: (outcomeKey: string) => void
  setFocusedVenue: (market: string) => void
  /**
   * Sets the tab WITHOUT claiming a history entry — the seed path, for a URL
   * that names a screen the app should open on. Back from the screen an app
   * opened on leaves the app, which is the platform's own rule; user-driven
   * tab changes go through `selectTab` and are undoable with back.
   */
  setActiveTab: (tab: MobileTab) => void
  /**
   * The tab bar's own action: close whatever covers the app AND go to the
   * tab, as one move. Two calls would consume the overlays' history entries
   * and change the tab in separate commits, and the back button would then
   * step through a tab change that never had an entry of its own.
   *
   * The first panel this opens over the bare chart claims one history entry,
   * so back dismisses the sheet. Panel → panel claims nothing: the entry
   * belongs to "a sheet is up", not to a tab.
   */
  selectTab: (tab: MobileTab) => void
  /** Back to the bare chart: tap-the-chart, drag-down, a row that navigates. */
  dismissPanel: () => void
  /** `from` hands over to the new one: back does not return to it. */
  pushOverlay: (overlay: MobileOverlay, from?: MobileOverlay) => void
  popOverlay: () => void
  /**
   * Identity-addressed close: removes THIS entry wherever it sits in the
   * stack, and no-ops if something else (hardware back, a tab tap) already
   * removed it. The owed close a sheet's 500ms exit schedules must use this,
   * never the positional `popOverlay` — by the time the timer fires, the top
   * may be an overlay the user just opened.
   */
  closeOverlay: (overlay: MobileOverlay) => void
  closeOverlays: () => void
}

const MobileFocusContext = createContext<MobileFocusValue | null>(null)
const MobileNavContext = createContext<MobileNavValue | null>(null)
const MobileActionsContext = createContext<MobileActionsValue | null>(null)

export function useMobileFocus(): MobileFocusValue {
  const ctx = useContext(MobileFocusContext)
  if (!ctx)
    throw new Error('useMobileFocus must be used within a MobileFocusProvider')
  return ctx
}

export function useMobileNav(): MobileNavValue {
  const ctx = useContext(MobileNavContext)
  if (!ctx)
    throw new Error('useMobileNav must be used within a MobileFocusProvider')
  return ctx
}

export function useMobileActions(): MobileActionsValue {
  const ctx = useContext(MobileActionsContext)
  if (!ctx)
    throw new Error(
      'useMobileActions must be used within a MobileFocusProvider',
    )
  return ctx
}

/** The panel currently docked over the chart, or null when the chart is bare. */
export function openPanelFor(
  tab: MobileTab,
): Exclude<MobileTab, 'chart'> | null {
  return tab === 'chart' ? null : tab
}

/** Stable identity, so closing an already-empty stack re-renders nothing. */
const NO_OVERLAYS: Array<MobileOverlay> = []

/**
 * One history entry per step that covers the chart, stamped with the depth it
 * represents.
 *
 * It goes through `router.history` rather than `window.history` so the router
 * keeps its own `__TSR_index` bookkeeping straight — a raw `pushState` leaves
 * the index unset and every later back/forward is then read as a `GO` of an
 * unknown distance. The href is the CURRENT one: neither a panel nor an
 * overlay is a route, and they must not change what a refresh or a share
 * resolves to.
 */
function pushShellEntry(router: AnyRouter, depth: number): void {
  const location = router.history.location
  router.history.push(location.href, {
    ...(location.state as Record<string, unknown> | undefined),
    [SHELL_DEPTH_KEY]: depth,
  })
}

/**
 * Put the depth back on an entry a URL rewrite stripped it from.
 *
 * `navigate({ replace: true })` builds the replacement entry's state from the
 * router's own bookkeeping and nothing else, so every focus change — picking a
 * pair from the watchlist while the sheet is up — silently blanks the stamp of
 * the entry the sheet is standing on. That entry then reads as the base, and
 * the next back press closes every sheet above it at once instead of one.
 * Measured, not theorised: pick a pair in the Watchlist, open Settings, press
 * back, and both the overlay and the panel used to vanish together.
 */
function restampShellEntry(router: AnyRouter, depth: number): void {
  const location = router.history.location
  router.history.replace(location.href, {
    ...(location.state as Record<string, unknown> | undefined),
    [SHELL_DEPTH_KEY]: depth,
  })
}

export function MobileFocusProvider({
  focusedPair,
  focusedInstrument,
  focusedClass,
  opensOn,
  onFocusPair,
  onFocusPrediction,
  onSelectOutcome,
  children,
}: {
  focusedPair: string
  focusedInstrument: string
  focusedClass: InstrumentClass
  /** The tab it starts on. Only the first render reads it. */
  opensOn: MobileTab
  /**
   * Owned by MobileTerminalRoot: sets the pair and its class. The URL is
   * `useMobileRouteSync`'s job, because the venue lives in chart config below
   * the root and a rewrite from up there could only guess at it.
   */
  onFocusPair: (pairKey: string, cls?: InstrumentClass) => void
  onFocusPrediction: (eventKey: string, outcomeKey: string) => void
  onSelectOutcome: (outcomeKey: string) => void
  children: ReactNode
}) {
  const { market } = useChartConfig()
  const { setMarket } = useChartActions()
  const router = useRouter()

  const [activeTab, setTab] = useState<MobileTab>(opensOn)
  const [overlays, setOverlays] = useState<Array<MobileOverlay>>(NO_OVERLAYS)

  /**
   * Tab and stack are mirrored in refs because every shell action has to read
   * the current depth AND touch history in the same tick. Doing that inside a
   * `setState` updater would be a side effect in a function React is free to
   * run twice (it does, in StrictMode), and two history entries would appear
   * for one sheet.
   */
  const stackRef = useRef<Array<MobileOverlay>>(overlays)
  const tabRef = useRef<MobileTab>(activeTab)
  /**
   * Whether the docked panel owns a history entry — not the same question as
   * whether a panel is docked. See `ShellEntries` in lib/mobile-history: the
   * screen the app opens on claims nothing.
   */
  const panelEntryRef = useRef(false)
  /** popstate events we caused ourselves and must not read as a user back. */
  const pendingEventsRef = useRef(0)
  const disarmRef = useRef<number | undefined>(undefined)

  /** Walk `count` of our own entries off the stack, silently. */
  const consumeEntries = useCallback(
    (count: number) => {
      if (count <= 0) return
      pendingEventsRef.current += 1
      // The entry we land on may name the pair the user was on BEFORE they
      // picked one in a sheet — see the rule-3 note in lib/mobile-history.
      suppressPairAdoption()
      router.history.go(-count)
      // A traversal that never lands — two chevron taps the browser coalesces
      // into one pop, a history it refuses to walk — would leave the counter
      // armed and swallow the user's NEXT back press. Disarm on a timer: by
      // then the popstate has either arrived or is not coming.
      window.clearTimeout(disarmRef.current)
      disarmRef.current = window.setTimeout(() => {
        pendingEventsRef.current = 0
      }, 400)
    },
    [router],
  )

  const setTabState = useCallback((tab: MobileTab) => {
    if (tabRef.current === tab) return
    tabRef.current = tab
    setTab(tab)
    track('mobile_tab_changed', { tab })
  }, [])

  const currentEntries = useCallback(
    (): ShellEntries => ({
      panel: panelEntryRef.current,
      overlays: stackRef.current.length,
    }),
    [],
  )

  /**
   * The single place shell state and history move together: one commit, one
   * history operation, computed from the counts either side of it.
   *
   * Splitting it — close the overlays, then change the tab — would `go(-n)`
   * and `push` in the same tick, and the push lands on the entry the traversal
   * has not walked off yet.
   */
  const commitShell = useCallback(
    (next: {
      tab: MobileTab
      overlays: Array<MobileOverlay>
      panelEntry: boolean
    }) => {
      const move = planShellMove(currentEntries(), {
        panel: next.panelEntry,
        overlays: next.overlays.length,
      })
      panelEntryRef.current = next.panelEntry
      if (next.overlays !== stackRef.current) {
        stackRef.current = next.overlays
        setOverlays(next.overlays)
      }
      setTabState(next.tab)
      for (const depth of move.push) pushShellEntry(router, depth)
      consumeEntries(move.back)
    },
    [consumeEntries, currentEntries, router, setTabState],
  )

  const setActiveTab = useCallback(
    (tab: MobileTab) => {
      commitShell({
        tab,
        overlays: stackRef.current,
        // Never CREATES an entry (see the action's doc comment), but going
        // back to the bare chart still releases one the panel holds — a dead
        // entry would cost the user an extra back press to leave the app.
        panelEntry: tab !== 'chart' && panelEntryRef.current,
      })
    },
    [commitShell],
  )

  const dismissPanel = useCallback(() => {
    commitShell({ tab: 'chart', overlays: stackRef.current, panelEntry: false })
  }, [commitShell])

  const pushOverlay = useCallback(
    (overlay: MobileOverlay, from?: MobileOverlay) => {
      // Picker → picker swaps the top entry instead of stacking; everything
      // else stacks. The rule and its rationale live in lib/overlay-stack.ts.
      commitShell({
        tab: tabRef.current,
        overlays: stackWithOverlay(stackRef.current, overlay, from),
        panelEntry: panelEntryRef.current,
      })
    },
    [commitShell],
  )

  const closeOverlay = useCallback(
    (overlay: MobileOverlay) => {
      // Filtering by identity handles every ordering in one branch: the entry
      // is the top (the normal owed close), it is buried under an overlay
      // pushed during its exit (the close reaches past the newcomer), or it
      // is already gone (back / tab tap beat the timer — a no-op, which is
      // what lets a sheet's unmount FLUSH its owed close instead of dropping
      // it). Routing through `commitShell` keeps the history-entry arithmetic
      // intact; a bare slice would strand an entry.
      const next = stackRef.current.filter((o) => o !== overlay)
      if (next.length === stackRef.current.length) return
      commitShell({
        tab: tabRef.current,
        overlays: next.length > 0 ? next : NO_OVERLAYS,
        panelEntry: panelEntryRef.current,
      })
    },
    [commitShell],
  )

  const popOverlay = useCallback(() => {
    if (stackRef.current.length === 0) return
    commitShell({
      tab: tabRef.current,
      overlays: stackRef.current.slice(0, -1),
      panelEntry: panelEntryRef.current,
    })
  }, [commitShell])

  const closeOverlays = useCallback(() => {
    if (stackRef.current.length === 0) return
    commitShell({
      tab: tabRef.current,
      overlays: NO_OVERLAYS,
      panelEntry: panelEntryRef.current,
    })
  }, [commitShell])

  const selectTab = useCallback(
    (tab: MobileTab) => {
      commitShell({
        tab,
        overlays: NO_OVERLAYS,
        // A panel the user opened is undoable with back, whether or not it is
        // the first one: an overlay's entry becomes the panel's in place, so
        // the count still says one sheet is up.
        panelEntry: tab !== 'chart',
      })
    },
    [commitShell],
  )

  // Hardware/browser back. `router.history` fires exactly one notification per
  // popstate, so the pending count is a count of events, not of entries.
  useEffect(() => {
    return router.history.subscribe(({ action }) => {
      if (action.type === 'PUSH') return
      const entries = currentEntries()
      if (action.type === 'REPLACE') {
        // Self-healing rather than a rule every caller of `navigate` has to
        // remember: the rewrite has already happened by the time we hear about
        // it, and re-stamping is one more REPLACE that then agrees with the
        // stack, so it cannot loop.
        const depth = shellEntryCount(entries)
        if (
          depth > 0 &&
          shellDepthOf(router.history.location.state) !== depth
        ) {
          restampShellEntry(router, depth)
        }
        return
      }
      const decision = reconcileHistory({
        pendingEvents: pendingEventsRef.current,
        entryDepth: shellDepthOf(router.history.location.state),
        shellDepth: shellEntryCount(entries),
      })
      if (decision.type === 'consumed') {
        pendingEventsRef.current -= 1
        // Re-arm the stale-URL latch, because THIS is the moment it exists
        // for. `consumeEntries` arms it before `go(-n)`, but the traversal is
        // asynchronous: the focus change that triggered the close commits
        // first, the route sync spends the latch re-asserting the canonical
        // URL, and only then does this popstate land — on an entry whose href
        // still names the pair the user was on BEFORE they picked one in the
        // sheet. Without a second arming that href is adopted and the pick is
        // silently undone (measured: a Discover row selecting ETH-USDT, or a
        // prediction outcome bringing its venue with it, both reverted within
        // a frame).
        suppressPairAdoption()
        return
      }
      if (decision.type === 'settled') return
      // The browser has already moved: apply the landing state, never push or
      // consume for it.
      const landing = truncateShell(entries, decision.depth)
      panelEntryRef.current = landing.panel
      const kept =
        landing.overlays === 0
          ? NO_OVERLAYS
          : stackRef.current.slice(0, landing.overlays)
      if (kept !== stackRef.current) {
        stackRef.current = kept
        setOverlays(kept)
      }
      if (landing.dismissesPanel) setTabState('chart')
      suppressPairAdoption()
    })
  }, [router, currentEntries, setTabState])

  useEffect(() => () => window.clearTimeout(disarmRef.current), [])

  const focus = useMemo<MobileFocusValue>(
    () => ({
      focusedPair,
      focusedInstrument,
      focusedClass,
      focusedVenue: market,
    }),
    [focusedPair, focusedInstrument, focusedClass, market],
  )

  const nav = useMemo<MobileNavValue>(
    () => ({ activeTab, overlays }),
    [activeTab, overlays],
  )

  // Every member is a stable callback, so this object is created once and the
  // whole chrome tree below never re-renders because of it.
  const actions = useMemo<MobileActionsValue>(
    () => ({
      setFocusedPair: onFocusPair,
      setFocusedPrediction: onFocusPrediction,
      setFocusedOutcome: onSelectOutcome,
      setFocusedVenue: setMarket,
      setActiveTab,
      selectTab,
      dismissPanel,
      pushOverlay,
      popOverlay,
      closeOverlay,
      closeOverlays,
    }),
    [
      onFocusPair,
      onFocusPrediction,
      onSelectOutcome,
      setMarket,
      setActiveTab,
      selectTab,
      dismissPanel,
      pushOverlay,
      popOverlay,
      closeOverlay,
      closeOverlays,
    ],
  )

  return (
    <MobileActionsContext value={actions}>
      <MobileFocusContext value={focus}>
        <MobileNavContext value={nav}>{children}</MobileNavContext>
      </MobileFocusContext>
    </MobileActionsContext>
  )
}
