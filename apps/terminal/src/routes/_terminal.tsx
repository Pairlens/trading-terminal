// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { Suspense, useEffect } from 'react'
import { Outlet, createFileRoute } from '@tanstack/react-router'

import type { ReactNode } from 'react'
import { Messages } from '@/components/messages/messages'
import { MessageNews } from '@/components/messages/news'
import { IdleGuard } from '@/components/idle-guard'
import { ShortcutHintListener } from '@/components/shortcut-hints'
import { NavShortcuts } from '@/components/chrome/nav-shortcuts'
import { BillingStateSync } from '@/components/billing/billing-state-sync'
import { AssistantProvider } from '@/lib/assistant-core/assistant-provider'
import { IdeaWatcher } from '@/components/assistant-memory/idea-watcher'
import { WebPanelHost } from '@/components/web-panel/web-panel-host'
import { MandatoryUpdateHost } from '@/components/updates/mandatory-update-host'
import { TradingGateHost } from '@/components/trading-gate/trading-gate'
import { FirstRunCard } from '@/components/first-run/first-run-card'
import { desktopPage } from '@/lib/desktop-page'
import { lazyChunk } from '@/lib/lazy-chunk'
import { PairlensProvider } from '@/lib/pairlens-provider'
import { MarketDataProvider } from '@/lib/market-data-provider'
import { GeoRestrictionDialog } from '@/components/geo-restriction-dialog'
import { GrowthPromptHost } from '@/components/growth/growth-dialog'
import { AiSetupDialogHost } from '@/components/ai/ai-connect-dialog'
import { closeSplashScreen, isHosted, isStandalone } from '@/lib/platform'
import { DesktopMenuBridge } from '@/components/desktop-menu-bridge'
import { OmniSearchProvider } from '@/components/omni-search/omni-search-provider'
import { WatchlistsProvider } from '@/lib/watchlists-provider'
import { startVaultBootstrap } from '@/lib/security/vault/vault-bootstrap'
import { useSettled } from '@/hooks/use-settled'
import { ThemePluginContext, useThemePlugin } from '@/hooks/use-theme-plugin'
import {
  PerformanceModeContext,
  usePerformanceModeState,
  usePerformanceModeSync,
} from '@/hooks/use-performance-mode'
import {
  DesktopDownloadHost,
  FeedbackHost,
} from '@/components/feedback/shell-dialogs'

import { MobileTerminalRoot, useViewportMode } from '@/mobile'

// Only the desktop app has a door for agents, so a browser never fetches it.
const AgentHost = lazyChunk(() =>
  import('@/components/agents/agent-host').then((m) => ({
    default: m.AgentHost,
  })),
)

// The phone's own shell comes with `@/mobile`; this is the other one. Each
// device loads the one it draws.
const DesktopShell = desktopPage(() =>
  import('@/components/chrome/desktop-shell').then((m) => ({
    default: m.DesktopShell,
  })),
)
// Two things that nobody waits for at the start, and that bring the whole
// assistant with them.
const AssistantDock = lazyChunk(() =>
  import('@/components/assistant-dock/assistant-dock').then((m) => ({
    default: m.AssistantDock,
  })),
)
const ResearchHost = lazyChunk(() =>
  import('@/components/research-page/research-host').then((m) => ({
    default: m.ResearchHost,
  })),
)

// No onboarding redirect: anyone can open the terminal and explore it. What
// used to be mandatory moved to the two things that guard money (a declared
// country and the acknowledgments), asked by the "Before you trade" gate at
// the first account or order. See lib/trading-readiness.ts.
export const Route = createFileRoute('/_terminal')({
  component: TerminalLayout,
})

/**
 * What stands above every page, and the branch between the two shells.
 *
 * Everything in the terminal hangs under this component, so it reads nothing
 * that changes while somebody trades: not the address, not the account, not
 * what is open. When it did, going from one pair to the next rendered the whole
 * terminal four times over. `__tests__/shell-renders.test.ts` holds that down.
 */
function TerminalLayout() {
  // Read the vault record and, if a sibling window already holds the data key,
  // ask for it. A window opened after another one unlocked has no other way to
  // learn the key exists — the announcement it would have followed was
  // broadcast before this window was listening. Idempotent per window.
  useEffect(() => {
    startVaultBootstrap()
  }, [])

  const viewport = useViewportMode()
  const perfMode = usePerformanceModeState()

  return (
    <PerformanceModeContext.Provider value={perfMode}>
      <PairlensProvider>
        <Messages place={viewport === 'mobile' ? 'top' : 'corner'} />
        <MessageNews />
        <MandatoryUpdateHost />
        <NavShortcuts />
        <MarketDataProvider>
          <ThemePluginBridge>
            <WatchlistsProvider>
              <OmniSearchProvider>
                {isStandalone && <DesktopMenuBridge />}
                <IdleGuard />
                <ShortcutHintListener />
                <GeoRestrictionDialog />
                {/* Above the shell branch, like the dialog above it, so the
                    phone and the desktop share one gate and one first-run
                    card, and a resize never drops a gate mid-answer. */}
                <TradingGateHost />
                <FirstRunCard />
                {/* Above the shell branch so the phone gets growth prompts
                    too; the engine inside decides if/when anything shows. */}
                <GrowthPromptHost />
                {/* Above the shell branch on purpose: the AI gates that open
                    this wizard unmount the moment it connects a model, and a
                    dialog held inside them would vanish mid-flow. */}
                <AiSetupDialogHost />
                <FeedbackHost />
                {isHosted && <DesktopDownloadHost />}
                <BillingStateSync />
                <IdeaWatcher />
                {/* Wraps the shell branch, not the routed content: surfaces
                    below register what they can see and do, and the dock
                    reads that union from up here. It is also what lets one
                    conversation survive every navigation. */}
                <AssistantProvider>
                  <LaterResearchHost />
                  <WebPanelHost />
                  {isStandalone && (
                    <Suspense>
                      <AgentHost />
                    </Suspense>
                  )}
                  {/* The phone gets its own shell, branched here so that every
                    global provider above stays mounted across a resize in
                    both directions — plugins, sockets, watchlists and theme
                    all survive the swap. `useViewportMode` is correct on the
                    FIRST render (see mobile/use-viewport-mode.ts), so no
                    desktop frame is ever painted on a phone. */}
                  <Suspense
                    fallback={<div className="h-svh w-full bg-background" />}
                  >
                    {viewport === 'mobile' ? (
                      <MobileTerminalRoot />
                    ) : (
                      <DesktopShell>
                        <Outlet />
                      </DesktopShell>
                    )}
                    <ShellIsUp />
                  </Suspense>
                  {/* Outside the content area on both shells. On a phone the
                    dock renders nothing: there is no room for a floating
                    window, and the Co-pilot tab already mounts the same
                    conversation. */}
                  {viewport !== 'mobile' && (
                    <Suspense fallback={null}>
                      <AssistantDock />
                    </Suspense>
                  )}
                </AssistantProvider>
              </OmniSearchProvider>
            </WatchlistsProvider>
          </ThemePluginBridge>
        </MarketDataProvider>
      </PairlensProvider>
    </PerformanceModeContext.Provider>
  )
}

/** Behind the first screen and its prices: nobody opened Pairlens for it. */
function LaterResearchHost() {
  return useSettled() ? (
    <Suspense fallback={null}>
      <ResearchHost />
    </Suspense>
  ) : null
}

/** Beside the shell, so that it waits for the shell's code like the shell. */
function ShellIsUp() {
  useEffect(() => {
    closeSplashScreen()
  }, [])
  return null
}

function ThemePluginBridge({ children }: { children: ReactNode }) {
  const themePlugin = useThemePlugin()
  usePerformanceModeSync()
  return (
    <ThemePluginContext.Provider value={themePlugin}>
      {children}
    </ThemePluginContext.Provider>
  )
}
