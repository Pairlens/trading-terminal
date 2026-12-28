// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * URL ⇄ focus, and the one-way door for routes the phone does not have.
 *
 * Mobile is a single-surface app: the five destinations are local state, not
 * routes, because router-driven tabs would either unmount the chart or need a
 * keep-alive hack — and local state is what ports to a native app, where there
 * are no URLs at all.
 *
 * The URL still carries meaning, so the canonical `/{class}/{venue}/{id}`
 * stays in step: refresh, share and deep links all work, and every focus
 * change rewrites it with `replace: true` so the back button does not walk
 * through every pair the user glanced at. Routes that only exist on the
 * desktop redirect back to the canonical one with a single toast — silently
 * dropping them would make a shared link look broken.
 *
 * That redirect is for phones only. A desktop browser dragged or zoomed under
 * 768px gets the shell without the URL rewrite: `replace: true` would burn the
 * history entry it was on, and widening the window back has to land on the
 * screen it left. `getInitialViewportMode()` is what tells the two apart.
 *
 * This hook owns the address outright. It used to share the job with
 * `MobileTerminalRoot`, which could see the pair but not the venue (that lives
 * in chart config, below it) — workable when the URL named only a pair, and
 * impossible now that it names the tape as well.
 *
 * `pair_opened` is emitted from here rather than from the chart route, which
 * never mounts at mobile width. The asset-class correction that route used to
 * run is gone entirely, here and there: the class and the venue arrive
 * together in the address, already agreeing.
 */
import { useEffect, useRef } from 'react'
import { useLocation, useNavigate, useRouter } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import {
  marketRefToPath,
  normalizeInstrumentId,
  parseMarketRefPath,
} from '@pairlens/shared/market-ref'
import { isDesktopOnlyClass } from './lib/desktop-only-classes'

import { useMobileActions, useMobileFocus } from './mobile-focus-context'
import {
  consumePairAdoptionSuppression,
  decidePairAddress,
} from './lib/mobile-history'
import { isShellPath } from './lib/shell-path'
import { getInitialViewportMode } from './use-viewport-mode'
import type { MarketRef } from '@pairlens/shared/market-ref'
import { toast } from '@/lib/messages'
import { track } from '@/lib/analytics-events'

/** Routes the phone deliberately does not carry. */
const DESKTOP_ONLY_PREFIXES = [
  '/notifications',
  '/workflows',
  '/indicators',
  '/bots',
  '/plugins',
  '/workspace-store',
  '/workspace/',
]

export function normalizePairKey(value: string): string {
  return normalizeInstrumentId('spot', value)
}

/** The market a path names, or null when it is not the canonical route. */
export function marketRefFromPath(pathname: string): MarketRef | null {
  return parseMarketRefPath(pathname)
}

export function useMobileRouteSync(): void {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const router = useRouter()
  const location = useLocation()
  const { focusedInstrument, focusedClass, focusedVenue } = useMobileFocus()
  const {
    setFocusedPair,
    setFocusedPrediction,
    setFocusedVenue,
    setActiveTab,
    pushOverlay,
  } = useMobileActions()

  const pathname = location.pathname
  const search = location.search as
    | {
        connect?: unknown
        connectChain?: unknown
        add?: unknown
        o?: unknown
        report?: unknown
      }
    | undefined
  const connectMarket =
    typeof search?.connect === 'string' ? search.connect : undefined
  // The desktop connect gate emits `?connectChain=` for DEX venues and
  // `?connect=` for everything else. Reading only the second one turned a
  // shared wallet link into a bare Settings screen.
  const connectChain =
    typeof search?.connectChain === 'string' ? search.connectChain : undefined
  // `?add=true` starts the connect flow at the account-type picker, with no
  // venue chosen yet. The Get started card's Connect row sends it.
  const connectStart = search?.add === true

  const report = typeof search?.report === 'string' ? search.report : undefined

  // One redirect per visit to a non-canonical path. Without the guard the
  // effect re-runs on the focus change it just caused and toasts twice.
  const handledRef = useRef<string | null>(null)

  /**
   * The address as of the last time this effect reconciled it, so a run can
   * tell WHICH side moved.
   *
   * That question is the whole of the adoption rule below. Null until the
   * first run, because the first run is a cold load: the shell seeds its pair
   * from the path but takes its venue from chart config, so a link to
   * `/spot/kraken/BTC-USDT` arrives already disagreeing and the address has to
   * win.
   */
  const reconciledPathRef = useRef<string | null>(null)
  // Remounted effects start over: without this, StrictMode's second run reads
  // "the address did not move" and puts the old venue back over the one the
  // first run had just adopted.
  useEffect(
    () => () => {
      reconciledPathRef.current = null
    },
    [],
  )

  // The INSTRUMENT, never the leg. On a prediction the address is the
  // question: that is what the user opened, what a share link should reopen,
  // and what the watchlist and the recents strip already store. Which answer
  // is loaded in the ticket is shell state, the same way the tab is.
  const canonical: MarketRef = {
    cls: focusedClass,
    market: focusedVenue,
    id: focusedInstrument,
  }
  const canonicalPath = marketRefToPath(canonical)

  useEffect(() => {
    // On the way out of the shell: the page replacing it owns the address
    // now, and this hook unmounts with the shell a moment later.
    if (!isShellPath(router, pathname)) return

    // Which side moved since the last reconciliation. Read BEFORE anything
    // returns, so a run that has nothing to do still records the address it
    // saw.
    const addressMoved =
      reconciledPathRef.current === null ||
      reconciledPathRef.current !== pathname
    reconciledPathRef.current = pathname

    const routed = marketRefFromPath(pathname)
    if (routed && isDesktopOnlyClass(routed.cls)) {
      // Same rule as the prefix list below: only for a session that STARTED on
      // a phone, so a desktop browser dragged under 768px keeps its address and
      // widening back restores the exact screen.
      if (getInitialViewportMode() === 'desktop') return
      if (handledRef.current === pathname) return
      handledRef.current = pathname
      toast.info(t('mobile.shell.desktopOnlyRoute'))
      void navigate({ to: canonicalPath, replace: true })
      return
    }

    if (routed) {
      handledRef.current = null
      // Which side is the newer fact. The rule, and what reading it backwards
      // cost the pair picker, are in `lib/mobile-history.ts`.
      const decision = decidePairAddress({
        differs:
          routed.id !== focusedInstrument ||
          routed.cls !== focusedClass ||
          routed.market !== focusedVenue,
        addressMoved,
        consumeLatch: consumePairAdoptionSuppression,
      })
      if (decision === 'idle') return
      if (decision === 'reassert') {
        void navigate({ to: canonicalPath, replace: true })
        return
      }

      // Adopt what the address says. Venue first: `setFocusedPair` may drop a
      // redundant update, and both halves have to land for one URL.
      if (routed.market !== focusedVenue) setFocusedVenue(routed.market)
      if (routed.id !== focusedInstrument || routed.cls !== focusedClass) {
        // `?o=` is honoured on the way in and never written back: a link built
        // on a desktop arrives on the answer it meant, and the phone's own
        // address stays the question. An empty leg is the desk's cue to open
        // on the favourite.
        if (routed.cls === 'prediction') {
          setFocusedPrediction(routed.id, outcomeFromSearch(search))
        } else {
          setFocusedPair(routed.id, routed.cls)
        }
      }
      return
    }

    if (handledRef.current === pathname) return
    handledRef.current = pathname

    const goCanonical = () => navigate({ to: canonicalPath, replace: true })

    if (pathname === '/') {
      // A start at `/` is on Discover already (`opensOn` in the root); this is
      // for coming back to it. The seed claims no history entry (see
      // `setActiveTab`), so the order here is free: the replace consumes `/`
      // and back leaves the app, which is what back from an app's opening
      // screen does.
      setActiveTab('discover')
      void goCanonical()
      return
    }

    if (pathname.startsWith('/accounts')) {
      // Canonicalise FIRST and open the overlays on the entry that replaces
      // it. Opening them first pushes above `/accounts`, the replace then
      // lands on the overlay's own entry, and `/accounts` survives underneath
      // — walking back onto it re-runs this branch, which pushes and
      // canonicalises again, and the back button is dead for the session.
      const connect = connectChain
        ? ({ kind: 'connect', chain: connectChain } as const)
        : connectMarket
          ? ({ kind: 'connect', market: connectMarket } as const)
          : connectStart
            ? ({ kind: 'connect' } as const)
            : null
      void goCanonical().then(() => {
        pushOverlay({ kind: 'settings', section: 'accounts' })
        // `@tanstack/history` batches every entry queued in one microtask into
        // a single `pushState`, so pushing the wizard here would hand both
        // overlays the same entry and one back press would close the pair.
        // Wait for that flush and the ladder is honest: wizard → Settings →
        // chart → out.
        if (connect) void Promise.resolve().then(() => pushOverlay(connect))
      })
      return
    }

    if (pathname.startsWith('/research')) {
      // In the same order as above, and for the same reason.
      void goCanonical().then(() => pushOverlay({ kind: 'research', report }))
      return
    }

    if (DESKTOP_ONLY_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
      // Only for a session that STARTED on a phone. A desktop browser dragged
      // (or zoomed) under 768px keeps its URL: the mobile shell renders over
      // the route, widening back restores the exact screen, and the history
      // entry the user was on is not replaced out from under them.
      if (getInitialViewportMode() === 'desktop') return
      toast.info(t('mobile.shell.desktopOnlyRoute'))
      void goCanonical()
      return
    }

    // The legacy `/pair/BTC-USDT` shape, and anything else. That route is its
    // own redirect on the desktop; here the shell already knows what it is
    // focused on, so it just re-asserts the canonical address.
    void goCanonical()
  }, [
    pathname,
    canonicalPath,
    connectChain,
    connectMarket,
    connectStart,
    report,
    focusedInstrument,
    focusedClass,
    focusedVenue,
    navigate,
    search,
    setFocusedPair,
    setFocusedPrediction,
    setFocusedVenue,
    setActiveTab,
    pushOverlay,
    router,
    t,
  ])

  // Product analytics: which markets/venues users actually open. Same event
  // and the same property set the desktop chart route fires.
  useEffect(() => {
    track('pair_opened', {
      venue: focusedVenue,
      asset_class: focusedClass,
      pair: focusedInstrument,
    })
  }, [focusedInstrument, focusedClass, focusedVenue])
}

/**
 * The leg an incoming address names, if it names one.
 *
 * Read, never written. A desktop link carries `?o=` so it can point at one
 * answer; the phone honours that and then keeps its own address on the
 * question, because the question is the instrument and a link shared from a
 * phone should open the market rather than someone else's side of it.
 */
function outcomeFromSearch(search: { o?: unknown } | undefined): string {
  return typeof search?.o === 'string' ? normalizePairKey(search.o) : ''
}
