// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { Suspense, useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import {
  Outlet,
  createFileRoute,
  useLocation,
  useNavigate,
} from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { parseMarketRefPath } from '@pairlens/shared/market-ref'
import type { ReactNode } from 'react'
import type { ShortcutDefinition } from '@/hooks/use-keyboard-shortcuts'
import { Messages } from '@/components/messages/messages'
import { MessageNews } from '@/components/messages/news'
import { toast } from '@/lib/messages'
import { track } from '@/lib/analytics-events'
import { IdleGuard } from '@/components/idle-guard'
import { ShortcutHintListener } from '@/components/shortcut-hints'
import { useKeyboardShortcuts } from '@/hooks/use-keyboard-shortcuts'
import { TerminalRail } from '@/components/chrome/terminal-rail'
import { TerminalUserMenu } from '@/components/chrome/terminal-user-menu'
import { BillingStateSync } from '@/components/billing/billing-state-sync'
import { AssistantProvider } from '@/lib/assistant-core/assistant-provider'
import { AssistantDock } from '@/components/assistant-dock/assistant-dock'
import { AiSpotlight } from '@/components/assistant-dock/ai-spotlight'
import { IdeaWatcher } from '@/components/assistant-memory/idea-watcher'
import { ResearchHost } from '@/components/research-page/research-host'
import { WebPanelHost } from '@/components/web-panel/web-panel-host'
import { SHELL_SPOTLIGHT_ID } from '@/stores/ai-spotlight-store'
import {
  ASSISTANT_BAR,
  useAssistantPlacement,
} from '@/lib/assistant-core/placement'
import { toggleAssistantFrom } from '@/stores/assistant-store'
import { SectionTour } from '@/components/onboarding/section-tour'
import { MandatoryUpdateHost } from '@/components/updates/mandatory-update-host'
import { TradingGateHost } from '@/components/trading-gate/trading-gate'
import { FirstRunCard } from '@/components/first-run/first-run-card'
import { usePersistedState } from '@/hooks/use-persisted-state'
import { useRecentPairs } from '@/lib/recent-tickers'
import { chartTargetFor } from '@/lib/market-ref/link'
import { authClient } from '@/lib/auth-client'
import { api, clearSessionCache, queryKeys, resolveUrl } from '@/lib/api'
import { PairlensProvider } from '@/lib/pairlens-provider'
import { MarketDataProvider } from '@/lib/market-data-provider'
import { GeoRestrictionDialog } from '@/components/geo-restriction-dialog'
import { GrowthPromptHost } from '@/components/growth/growth-dialog'
import { AiSetupDialogHost } from '@/components/ai/ai-connect-dialog'
import { closeSplashScreen, isHosted, isStandalone } from '@/lib/platform'
import { DESKTOP_CTA_SEEN_KEY } from '@/lib/desktop-download'
import { DesktopMenuBridge } from '@/components/desktop-menu-bridge'
import {
  TauriDragRegion,
  useNeedsTitlebar,
} from '@/components/tauri-drag-region'
import { OmniSearchProvider } from '@/components/omni-search/omni-search-provider'
import { StatusBar } from '@/components/layout/status-bar'
import { WatchlistsProvider } from '@/lib/watchlists-provider'
import { useDesktopCtaStore } from '@/stores/desktop-cta-store'
import { useSettingsDialogStore } from '@/stores/settings-dialog-store'
import { lockNow } from '@/lib/security/lock-store'
import { startVaultBootstrap } from '@/lib/security/vault/vault-bootstrap'
import { VaultSealedBanner } from '@/components/security/vault-sealed-banner'
import { useOptimisticSession } from '@/lib/session'
import { ThemePluginContext, useThemePlugin } from '@/hooks/use-theme-plugin'
import {
  PerformanceModeContext,
  usePerformanceModeState,
  usePerformanceModeSync,
} from '@/hooks/use-performance-mode'
import { WorkspaceTreeSidebar } from '@/components/workspace/workspace-tree-sidebar'
import { FeedbackDialog } from '@/components/feedback/feedback-dialog'
import { DesktopDownloadDialog } from '@/components/feedback/desktop-download-dialog'

import { MobileTerminalRoot, useViewportMode } from '@/mobile'

// No onboarding redirect: anyone can open the terminal and explore it. What
// used to be mandatory moved to the two things that guard money (a declared
// country and the acknowledgments), asked by the "Before you trade" gate at
// the first account or order. See lib/trading-readiness.ts.
export const Route = createFileRoute('/_terminal')({
  component: TerminalLayout,
})

/**
 * Whether a path is a trading page.
 *
 * Two routes render one: the canonical qualified one (`/spot/okx/BTC-USDT`)
 * and `/pair/$pair`, which resolves a bare symbol to a venue and exists for
 * legacy links. Matching only the second is what left the rail lit on Home
 * while a chart was open, and with it the window title and the section tour,
 * both of which read the same value.
 */
function isChartPath(pathname: string): boolean {
  return pathname.startsWith('/pair/') || parseMarketRefPath(pathname) !== null
}

function TerminalLayout() {
  const navigate = useNavigate()
  const location = useLocation()
  const { session } = useOptimisticSession()
  const needsTitlebar = useNeedsTitlebar()

  // Close splash screen once the terminal shell renders
  useEffect(() => {
    closeSplashScreen()
  }, [])

  // Read the vault record and, if a sibling window already holds the data key,
  // ask for it. A window opened after another one unlocked has no other way to
  // learn the key exists — the announcement it would have followed was
  // broadcast before this window was listening. Idempotent per window.
  useEffect(() => {
    startVaultBootstrap()
  }, [])

  const { data: currentUser } = useQuery({
    queryKey: queryKeys.currentUser(),
    queryFn: () => api.getCurrentUser(),
    enabled: Boolean(session),
  })

  const { data: userSettings } = useQuery({
    queryKey: queryKeys.userSettings(),
    queryFn: () => api.getUserSettings(),
    enabled: Boolean(session),
  })

  const signOut = useMutation({
    mutationFn: async () => {
      clearSessionCache()
      const result = await authClient.signOut()
      if (result.error) {
        throw new Error(result.error.message ?? 'Failed to sign out')
      }
    },
    onSuccess: () => {
      track('signed_out')
      toast.success(t('userMenu.signedOut'))
    },
  })

  const { t } = useTranslation()
  const viewport = useViewportMode()
  const perfMode = usePerformanceModeState()
  const [assistantPlacement] = useAssistantPlacement()
  const [workspaceTreeOpen, setWorkspaceTreeOpen] = useState(false)
  const [feedbackOpen, setFeedbackOpen] = useState(false)
  // Store rather than local state: the Notifications/Bots nudge opens this
  // same dialog from deep in the tree (see stores/desktop-cta-store).
  const desktopCtaOpen = useDesktopCtaStore((state) => state.isOpen)
  const desktopCtaScene = useDesktopCtaStore((state) => state.scene)
  const setDesktopCtaOpen = useDesktopCtaStore((state) => state.setOpen)
  // Device-local: the ping badge is a one-time nudge, not a permanent decoration.
  const [desktopCtaSeen, setDesktopCtaSeen] = usePersistedState<boolean>(
    DESKTOP_CTA_SEEN_KEY,
    false,
  )

  // Whoever opened it, the pitch has now been read — retire the ping badge.
  useEffect(() => {
    if (desktopCtaOpen && !desktopCtaSeen) setDesktopCtaSeen(true)
  }, [desktopCtaOpen, desktopCtaSeen, setDesktopCtaSeen])

  const activeItem = location.pathname.startsWith('/notifications')
    ? 'notifications'
    : location.pathname.startsWith('/plugins')
      ? 'plugins'
      : location.pathname.startsWith('/accounts')
        ? 'accounts'
        : location.pathname.startsWith('/workflows')
          ? 'workflows'
          : location.pathname.startsWith('/indicators')
            ? 'indicators'
            : location.pathname.startsWith('/research')
              ? 'research'
              : location.pathname.startsWith('/bots')
                ? 'bots'
                : isChartPath(location.pathname)
                  ? 'charts'
                  : location.pathname.startsWith('/workspace-store')
                    ? 'workspace-store'
                    : location.pathname.startsWith('/workspace/')
                      ? 'workspaces'
                      : 'pairs'

  // Auto-open workspace tree when on a workspace route
  useEffect(() => {
    if (activeItem === 'workspaces') {
      setWorkspaceTreeOpen(true)
    }
  }, [activeItem])

  // Section jumps + the app-wide chords. Each names a keybinding command; what
  // chord that command answers to is the user's call (see lib/keybindings).
  const [recentPairs] = useRecentPairs()
  const lastPair = recentPairs[0]
  const navShortcuts = useMemo<Array<ShortcutDefinition>>(
    () => [
      {
        commandId: 'navigation.pairs',
        action: () => void navigate({ to: '/' }),
      },
      {
        commandId: 'navigation.charts',
        action: () => {
          if (lastPair) {
            void navigate(chartTargetFor(lastPair))
          } else {
            void navigate({ to: '/' })
          }
        },
      },
      {
        commandId: 'navigation.notifications',
        action: () => void navigate({ to: '/notifications' }),
      },
      {
        commandId: 'navigation.workflows',
        action: () => void navigate({ to: '/workflows' }),
      },
      {
        commandId: 'navigation.indicators',
        action: () => void navigate({ to: '/indicators' }),
      },
      {
        commandId: 'navigation.accounts',
        action: () => void navigate({ to: '/accounts' }),
      },
      {
        commandId: 'navigation.plugins',
        action: () => void navigate({ to: '/plugins' }),
      },
      {
        commandId: 'navigation.workspaceTree',
        action: () => setWorkspaceTreeOpen((prev) => !prev),
      },
      {
        commandId: 'navigation.workspaceStore',
        action: () => void navigate({ to: '/workspace-store' }),
      },
      {
        commandId: 'navigation.bots',
        action: () => void navigate({ to: '/bots' }),
      },
      {
        commandId: 'navigation.research',
        action: () => void navigate({ to: '/research' }),
      },
      {
        commandId: 'general.settings',
        action: () => useSettingsDialogStore.getState().open(),
      },
      {
        commandId: 'general.lockTerminal',
        action: () => lockNow('manual'),
      },
      {
        // Never fires the seal directly — it opens the confirm, because this
        // one stops live automations and the user has to see that first.
        commandId: 'general.hardLock',
        action: () => useSettingsDialogStore.getState().open('security'),
      },
      {
        commandId: 'general.toggleAssistant',
        action: () => toggleAssistantFrom('shortcut'),
        // Fires while a field has focus: the whole point is to reach the
        // assistant without leaving whatever you were typing in.
        allowInInput: true,
      },
    ],
    [navigate, lastPair, setWorkspaceTreeOpen],
  )
  useKeyboardShortcuts(navShortcuts)

  const sectionLabelMap: Record<string, string> = {
    pairs: t('discovery.title'),
    charts: t('nav.charts'),
    notifications: t('nav.notifications'),
    indicators: t('nav.indicators'),
    bots: t('nav.bots'),
    research: t('nav.research'),
    accounts: t('nav.accounts'),
    plugins: t('nav.plugins'),
    workspaces: t('layout.workspaces'),
    'workspace-store': t('nav.workspaceStore'),
  }
  const sectionLabel = sectionLabelMap[activeItem]
  const userEmail = currentUser?.email ?? session?.user.email ?? 'local'
  const userName =
    currentUser?.name ?? session?.user.name ?? userEmail.split('@')[0]
  const authUserImage = currentUser?.image ?? session?.user.image ?? undefined
  const customAvatarUrl = resolveUrl(userSettings?.avatarUrl) ?? null
  const userImage = customAvatarUrl ?? authUserImage
  const initials = userName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((segment) => segment[0]?.toUpperCase() ?? '')
    .join('')

  return (
    <PerformanceModeContext.Provider value={perfMode}>
      <PairlensProvider>
        <Messages place={viewport === 'mobile' ? 'top' : 'corner'} />
        <MessageNews />
        <MandatoryUpdateHost />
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
                <FeedbackDialog
                  open={feedbackOpen}
                  onOpenChange={setFeedbackOpen}
                />
                {isHosted && (
                  <DesktopDownloadDialog
                    open={desktopCtaOpen}
                    scene={desktopCtaScene}
                    onOpenChange={setDesktopCtaOpen}
                  />
                )}
                <BillingStateSync />
                <IdeaWatcher />
                {/* Wraps the shell branch, not the routed content: surfaces
                    below register what they can see and do, and the dock
                    reads that union from up here. It is also what lets one
                    conversation survive every navigation. */}
                <AssistantProvider>
                  <ResearchHost />
                  <WebPanelHost />
                  {/* The phone gets its own shell, branched here so that every
                    global provider above stays mounted across a resize in
                    both directions — plugins, sockets, watchlists and theme
                    all survive the swap. `useViewportMode` is correct on the
                    FIRST render (see mobile/use-viewport-mode.ts), so no
                    desktop frame is ever painted on a phone. */}
                  {viewport === 'mobile' ? (
                    <Suspense
                      fallback={<div className="h-svh w-full bg-background" />}
                    >
                      <MobileTerminalRoot />
                    </Suspense>
                  ) : (
                    <div
                      // The one thing `lib/motion/walk-in` waits for.
                      data-terminal-shell=""
                      className={cn(
                        'relative flex h-svh w-full overflow-hidden',
                        needsTitlebar && 'pt-8',
                        // One frame, everywhere. The rail sits on the same
                        // value as the content beside it and dissolves into
                        // it, so moving between a board and a page never
                        // repaints the left edge of the window.
                        'bg-background',
                        // The bottom placement hangs the bubble in a strip
                        // under the shell. Padding here is what keeps it
                        // OUTSIDE the panes: the rail and the inset both
                        // shrink by exactly the bar's height, so nothing
                        // ever ends up underneath it.
                        assistantPlacement === 'bottom' &&
                          ASSISTANT_BAR.reserve,
                      )}
                    >
                      <TauriDragRegion sectionLabel={sectionLabel} />
                      {/* Research says how it works on the page itself. */}
                      {activeItem !== 'research' && (
                        <SectionTour key={activeItem} sectionId={activeItem} />
                      )}
                      <TerminalRail
                        active={activeItem}
                        workspaceTreeOpen={workspaceTreeOpen}
                        onToggleWorkspaceTree={() =>
                          setWorkspaceTreeOpen((prev) => !prev)
                        }
                        desktopCtaSeen={desktopCtaSeen}
                        onOpenDesktopCta={() => setDesktopCtaOpen(true)}
                        onOpenFeedback={() => setFeedbackOpen(true)}
                      >
                        <TerminalUserMenu
                          initials={initials || 'PL'}
                          isSigningOut={signOut.isPending}
                          signOutError={
                            signOut.isError ? signOut.error.message : null
                          }
                          onSignOut={() => signOut.mutate()}
                          authUserImage={authUserImage}
                          customAvatarUrl={customAvatarUrl}
                          userEmail={userEmail}
                          userImage={userImage}
                          userName={userName}
                          hasSession={Boolean(session)}
                        />
                      </TerminalRail>
                      {/* No inset card. Every page inside this frame draws
                          its own surfaces (a board's columns, a settings
                          page's cards), and a card around those was one
                          nesting level that only ever added an edge. */}
                      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                        <div
                          // The ground between the cards is what lights up
                          // when the assistant opens a page, so no page
                          // paints a ground of its own: the shell already
                          // has.
                          data-lit-host
                          className="relative isolate flex min-h-0 flex-1"
                        >
                          {/* The frame itself, and the one target that is
                              always mounted. That is what makes it the
                              landing spot for a navigation: whatever page
                              the assistant just opened, this is here to say
                              "this changed because of me". */}
                          <AiSpotlight
                            id={SHELL_SPOTLIGHT_ID}
                            label={t('assistant.spotlight.shell')}
                            description="The whole terminal. Use it to draw the eye after moving the user to another page."
                          />
                          <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
                            {/* The workspace tree is a column, not a drawer: the
                              board's own surface and radius, with ground on
                              its right, so opening it adds a column to the
                              left of the page rather than a panel with a rule
                              down its edge. */}
                            <div
                              className={cn(
                                'shrink-0 overflow-hidden',
                                workspaceTreeOpen
                                  ? 'w-[266px] py-2.5 pr-2.5'
                                  : 'w-0',
                              )}
                            >
                              <div className="flex h-full w-64 flex-col overflow-hidden rounded-board bg-card text-card-foreground">
                                <WorkspaceTreeSidebar />
                              </div>
                            </div>
                            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                              {/* Above the routed content, not inside it: parked
                            live bots must be visible from any screen, not
                            only from the bots page. */}
                              <VaultSealedBanner />
                              <Outlet />
                            </div>
                          </div>
                        </div>
                        <StatusBar />
                      </div>
                    </div>
                  )}
                  {/* Outside the content area on both shells. On a phone the
                    dock renders nothing: there is no room for a floating
                    window, and the Co-pilot tab already mounts the same
                    conversation. */}
                  {viewport !== 'mobile' && <AssistantDock />}
                </AssistantProvider>
              </OmniSearchProvider>
            </WatchlistsProvider>
          </ThemePluginBridge>
        </MarketDataProvider>
      </PairlensProvider>
    </PerformanceModeContext.Provider>
  )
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
