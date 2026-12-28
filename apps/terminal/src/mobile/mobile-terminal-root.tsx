// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Everything the mobile shell owns, and nothing the app already provides.
 *
 * `_terminal.tsx` branches here from inside `OmniSearchProvider`, so every
 * global provider — plugins, market data, themes, watchlists, the toaster —
 * is ALREADY above this component and survives a resize across the breakpoint
 * in both directions. What this file adds is the per-pair stack:
 *
 *   ActivePairProvider → ActiveWalletProvider → ChartTerminalProvider
 *
 * `ChartTerminalProvider` is mounted unconditionally, never through
 * `ChartTerminalAutoProvider`. The auto provider decides from the GLOBAL
 * active pair, which one empty read is enough to crash every chart consumer
 * below it (see the note at `pair/$pair.tsx`). Here the two preconditions —
 * a resolved pair and a non-empty venue list — are proven above the mount,
 * and the guards below are the same two `$pair.tsx` renders.
 *
 * No `stateScope`: the phone shares the desktop's timeframe and drawings for
 * the same user on the same device. A level drawn on the phone is there on the
 * laptop, and dragging the window across 768px does not silently revert the
 * timeframe to 15m.
 */
import { useCallback, useEffect, useState } from 'react'
import { useLocation } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { MobileFocusProvider } from './mobile-focus-context'
import { MobilePredictionDesk } from './mobile-prediction-desk'
import { MobileSurface } from './mobile-surface'
import { StageGhost } from './stage/stage-ghost'
import { runsAsApp } from './install/install-prompt'
import { isDesktopOnlyClass } from './lib/desktop-only-classes'
import { marketRefFromPath } from './use-mobile-route-sync'
import {
  focusInstrument,
  focusOutcome,
  focusPrediction,
  outcomeFromSearch,
  seedFocus,
} from './lib/prediction-focus'
import { getInitialViewportMode } from './use-viewport-mode'
import type { MobileTab } from './mobile-focus-context'
import type { MobileFocusState } from './lib/prediction-focus'
import type { InstrumentClass } from '@pairlens/shared/market-ref'
import { MessageAction, MessageCard } from '@/components/chrome/page-message'
import { endBoot } from '@/lib/boot-screen'
import { useRecentPairs } from '@/lib/recent-tickers'
import { ActivePairProvider } from '@/lib/active-pair-context'
import { ActiveWalletProvider } from '@/lib/active-wallet-context'
import { ChartTerminalProvider } from '@/lib/chart-terminal-context'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { useMarketData } from '@/lib/market-data-provider'
import { useCredentialsStore } from '@/stores/credentials-store'
import { track } from '@/lib/analytics-events'

export { bringDiscover } from './mobile-surface'

/** Last resort when there is no route pair and no history. */
const FALLBACK_PAIR = 'BTC-USDT'

export function MobileTerminalRoot() {
  const { t } = useTranslation()
  const location = useLocation()
  const { markets, defaultMarket } = useAvailableMarkets()
  const { status, pluginsReady } = useMarketData()
  const credentials = useCredentialsStore((s) => s.credentials)
  const [recentPairs] = useRecentPairs()

  // Resolved once, synchronously, from the URL the app opened on — an effect
  // here would paint one frame of the wrong pair on every cold load. The class
  // travels with the pair: it is half of what decides which venue may serve
  // it, and deriving it later from a side table is what let a crypto pair sit
  // on a stock venue long enough to render.
  const [focus, setFocus] = useState<MobileFocusState>(() => {
    const routed = marketRefFromPath(location.pathname)
    // A class the phone cannot render must not be seeded from the address.
    // Adopting it mounts a tree with no chart provider under it and the board
    // comes up on the error boundary; `useMobileRouteSync` sends the address
    // itself somewhere the shell can draw.
    if (routed && !isDesktopOnlyClass(routed.cls))
      return seedFocus(
        routed.id,
        routed.cls,
        outcomeFromSearch(location.search),
      )
    // Recents can carry a desktop-only class too: the strip is written by the
    // desktop shell as well, and a collection opened on a laptop must not
    // become the phone's opening screen.
    const recent = recentPairs.find((r) => !isDesktopOnlyClass(r.cls))
    if (recent) return seedFocus(recent.id, recent.cls, '')
    return { instrument: FALLBACK_PAIR, pair: FALLBACK_PAIR, cls: 'spot' }
  })
  // Which tab it opens on, from the same address and at the same moment. It
  // was an effect once: every start showed the chart, and then left it.
  const [opensOn] = useState<MobileTab>(() =>
    location.pathname === '/' ? 'discover' : 'chart',
  )
  const focusedInstrument = focus.instrument
  const focusedPair = focus.pair
  const focusedClass = focus.cls

  // State only. The URL is written by `useMobileRouteSync`, which is the one
  // place that can see all three parts of the address: the venue lives in
  // chart config, BELOW this component, so a rewrite from here could only ever
  // guess at it.
  const setFocusedPair = useCallback(
    (pairKey: string, cls?: InstrumentClass) => {
      setFocus((prev) => focusInstrument(prev, pairKey, cls))
    },
    [],
  )

  /**
   * Point the chart, the book and the ticket at another answer of the SAME
   * question. The instrument does not move, so neither does the address.
   */
  const setFocusedOutcome = useCallback((outcomeKey: string) => {
    setFocus((prev) => focusOutcome(prev, outcomeKey))
  }, [])

  /** Open a question ON a specific answer, in one commit. */
  const setFocusedPrediction = useCallback(
    (eventKey: string, outcomeKey: string) => {
      setFocus((prev) => focusPrediction(prev, eventKey, outcomeKey))
    },
    [],
  )

  useEffect(() => {
    track('mobile_terminal_opened', {
      entry: getInitialViewportMode() === 'mobile' ? 'direct' : 'resize',
      installed: runsAsApp(),
    })
  }, [])

  const nothingToShow =
    pluginsReady && (status !== 'connected' || markets.length === 0)
  useEffect(() => {
    if (nothingToShow) endBoot()
  }, [nothingToShow])

  if (status !== 'connected' || markets.length === 0) {
    if (!pluginsReady) {
      return <StageGhost cls={focusedClass} id={focusedInstrument} />
    }

    // No link to /plugins: `_terminal.tsx` renders this shell INSTEAD of the
    // <Outlet/> at mobile width, so that route can never mount here. The
    // desktop twin's button would change the URL and repaint this same screen,
    // on a page with nothing else on it. What the phone can offer is a retry
    // and an honest sentence about where connectors are managed.
    return (
      <div className="flex h-svh items-end bg-background p-3 pb-[max(var(--pl-safe-bottom),12px)]">
        <MessageCard
          body={
            <>
              {t('routes.noConnectors.description')}{' '}
              {t('mobile.shell.connectorsManagedOnDesktop')}
            </>
          }
          className="max-w-none"
          title={t('routes.noConnectors.title')}
        >
          <MessageAction
            className="h-14 w-full rounded-[18px] text-[17px]"
            onClick={() => window.location.reload()}
          >
            {t('common.retry')}
          </MessageAction>
        </MessageCard>
      </div>
    )
  }

  // Same derivation the desktop route makes: one credential for the default
  // venue means there is nothing to pick, so pick it.
  const marketCreds = credentials.filter((c) => c.market === defaultMarket)
  const initialWallet =
    marketCreds.length === 1
      ? { walletId: marketCreds[0].id, market: defaultMarket }
      : null

  return (
    <ActivePairProvider
      initial={{ pairKey: focusedPair, market: defaultMarket }}
    >
      <ActiveWalletProvider initial={initialWallet}>
        <ChartTerminalProvider
          defaultMarket={defaultMarket}
          /* The class comes off the address, so the stale-venue correction
             below can refuse to move a venue that IS the instrument. Without
             it a `/dex/jupiter/<mint>-USDC` link was rewritten to the user's
             preferred CEX while the connectors were still activating. */
          instrumentClass={focusedClass}
          markets={markets}
          pairKey={focusedPair}
        >
          {/* Inside the chart provider, because the venue a prediction event
              belongs to lives in chart config and nothing above this line can
              see it. The desk resolves the field and hands back the answer to
              stream, which is why `focusedPair` starts empty on a prediction
              and fills a beat later. */}
          <MobilePredictionDesk
            eventKey={focusedClass === 'prediction' ? focusedInstrument : ''}
            onSelectOutcome={setFocusedOutcome}
            selectedKey={focusedPair}
          >
            <MobileFocusProvider
              focusedClass={focusedClass}
              focusedInstrument={focusedInstrument}
              focusedPair={focusedPair}
              onFocusPair={setFocusedPair}
              onFocusPrediction={setFocusedPrediction}
              onSelectOutcome={setFocusedOutcome}
              opensOn={opensOn}
            >
              <MobileSurface />
            </MobileFocusProvider>
          </MobilePredictionDesk>
        </ChartTerminalProvider>
      </ActiveWalletProvider>
    </ActivePairProvider>
  )
}
