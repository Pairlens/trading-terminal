// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@pairlens/ui'

import { useActiveSection } from './active-section'
import { RailAccount } from './rail-account'
import { TerminalRail } from './terminal-rail'
import type { ReactNode } from 'react'
import type { RailSection } from './rail-chrome'

import { AiSpotlight } from '@/components/assistant-dock/ai-spotlight'
import { StatusBar } from '@/components/layout/status-bar'
import { SectionTour } from '@/components/onboarding/section-tour'
import { OrderKeysHost } from '@/components/terminal/order-keys/order-keys-host'
import { VaultSealedBanner } from '@/components/security/vault-sealed-banner'
import {
  TauriDragRegion,
  useNeedsTitlebar,
} from '@/components/tauri-drag-region'
import { WorkspaceTreeSidebar } from '@/components/workspace/workspace-tree-sidebar'
import {
  ASSISTANT_BAR,
  useAssistantPlacement,
} from '@/lib/assistant-core/placement'
import { SHELL_SPOTLIGHT_ID } from '@/stores/ai-spotlight-store'
import { useShellStore } from '@/stores/shell-store'

/**
 * The frame of the desktop terminal: the rail, the workspace tree, the status
 * bar and the page between them.
 *
 * It asks for nothing that changes while somebody trades. What does change
 * (the section, the tree, the account) is read by the piece that draws it, so
 * a navigation renders those pieces and the page, and not the frame.
 */
export function DesktopShell({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const needsTitlebar = useNeedsTitlebar()
  const [assistantPlacement] = useAssistantPlacement()

  return (
    <div
      // The one thing `lib/motion/walk-in` waits for.
      data-terminal-shell=""
      className={cn(
        'relative flex h-svh w-full overflow-hidden',
        needsTitlebar && 'pt-8',
        // One frame, everywhere. The rail sits on the same value as the
        // content beside it and dissolves into it, so moving between a board
        // and a page never repaints the left edge of the window.
        'bg-background',
        // The bottom placement hangs the bubble in a strip under the shell.
        // Padding here is what keeps it OUTSIDE the panes: the rail and the
        // inset both shrink by exactly the bar's height, so nothing ever ends
        // up underneath it.
        assistantPlacement === 'bottom' && ASSISTANT_BAR.reserve,
      )}
    >
      <TitleBar />
      <PageTour />
      <OrderKeysHost />
      <TerminalRail>
        <RailAccount />
      </TerminalRail>
      {/* No inset card. Every page inside this frame draws its own surfaces (a
          board's columns, a settings page's cards), and a card around those
          was one nesting level that only ever added an edge. */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div
          // The ground between the cards is what lights up when the assistant
          // opens a page, so no page paints a ground of its own: the shell
          // already has.
          data-lit-host
          className="relative isolate flex min-h-0 flex-1"
        >
          {/* The frame itself, and the one target that is always mounted. That
              is what makes it the landing spot for a navigation: whatever page
              the assistant just opened, this is here to say "this changed
              because of me". */}
          <AiSpotlight
            id={SHELL_SPOTLIGHT_ID}
            label={t('assistant.spotlight.shell')}
            description="The whole terminal. Use it to draw the eye after moving the user to another page."
          />
          <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
            <WorkspaceTreeColumn />
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
              {/* Above the routed content, not inside it: parked live bots must
                  be visible from any screen, not only from the bots page. */}
              <VaultSealedBanner />
              {children}
            </div>
          </div>
        </div>
        <StatusBar />
      </div>
    </div>
  )
}

const SECTION_LABEL: Record<RailSection, string> = {
  pairs: 'discovery.title',
  charts: 'nav.charts',
  notifications: 'nav.notifications',
  workflows: 'nav.workflows',
  indicators: 'nav.indicators',
  bots: 'nav.bots',
  research: 'nav.research',
  accounts: 'nav.accounts',
  plugins: 'nav.plugins',
  workspaces: 'layout.workspaces',
  'workspace-store': 'nav.workspaceStore',
}

/** The section's name in the title bar of the desktop window. */
function TitleBar() {
  const { t } = useTranslation()
  const section = useActiveSection()
  return <TauriDragRegion sectionLabel={t(SECTION_LABEL[section])} />
}

function PageTour() {
  const section = useActiveSection()
  // Research says how it works on the page itself.
  if (section === 'research') return null
  return <SectionTour key={section} sectionId={section} />
}

/**
 * The workspace tree is a column, not a drawer: the board's own surface and
 * radius, with ground on its right, so opening it adds a column to the left of
 * the page rather than a panel with a rule down its edge.
 */
function WorkspaceTreeColumn() {
  const open = useShellStore((state) => state.workspaceTreeOpen)
  const show = useShellStore((state) => state.openWorkspaceTree)
  const onWorkspace = useActiveSection() === 'workspaces'

  useEffect(() => {
    if (onWorkspace) show()
  }, [onWorkspace, show])

  return (
    <div
      className={cn(
        'shrink-0 overflow-hidden',
        open ? 'w-[266px] py-2.5 pr-2.5' : 'w-0',
      )}
    >
      <div className="flex h-full w-64 flex-col overflow-hidden rounded-board bg-card text-card-foreground">
        <WorkspaceTreeSidebar />
      </div>
    </div>
  )
}
