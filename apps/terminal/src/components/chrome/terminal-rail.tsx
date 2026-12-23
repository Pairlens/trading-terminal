// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useNavigate, useRouterState } from '@tanstack/react-router'
import {
  ArrowRight,
  Bell,
  Bot,
  Bug,
  ChartCandlestick,
  Clock,
  House,
  Layers,
  MonitorDown,
  Plug,
  SquareFunction,
  Store,
  Wallet,
  Workflow,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  formatInstrumentRef,
  normalizeInstrumentClass,
  parseMarketRefPath,
} from '@pairlens/shared/market-ref'
import { Logo } from '@pairlens/design-system/logo'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@pairlens/ui/components/ui/dropdown-menu'
import { RailButton } from './rail-button'
import { RAIL_SEPARATOR } from './rail-chrome'
import type { ReactNode } from 'react'
import type {
  InstrumentClass,
  InstrumentRef,
} from '@pairlens/shared/market-ref'
import type { RailSection } from './rail-chrome'

import { AssistantSidebarOrbItem } from '@/components/assistant-dock/assistant-sidebar-orb'
import {
  PairAvatar,
  PairSymbol,
  PredictionAvatar,
} from '@/components/pair-picker/pair-avatar'
import { useKeybindingLabels } from '@/hooks/use-keybindings'
import { chartTargetFor } from '@/lib/market-ref/link'
import { isHosted } from '@/lib/platform'
import { useRecentPairs } from '@/lib/recent-tickers'
import { useAvailableUpdateCount } from '@/stores/plugin-updates-store'

type TerminalRailProps = {
  active: RailSection
  workspaceTreeOpen: boolean
  onToggleWorkspaceTree: () => void
  /** The one-time dot on the desktop button, until its dialog was read once. */
  desktopCtaSeen: boolean
  onOpenDesktopCta: () => void
  onOpenFeedback: () => void
  /** The account menu, at the foot. */
  children: ReactNode
}

/**
 * The class the rail speaks in: what you are trading on a chart, the section
 * you are browsing on Discovery, and the last thing you traded anywhere else.
 */
function useTradedClass(lastPair: InstrumentRef | undefined): InstrumentClass {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const section = useRouterState({
    select: (s) => (s.location.search as { section?: string }).section,
  })
  return (
    parseMarketRefPath(pathname)?.cls ??
    (pathname === '/' && section ? normalizeInstrumentClass(section) : null) ??
    lastPair?.cls ??
    'spot'
  )
}

export function TerminalRail({
  active,
  workspaceTreeOpen,
  onToggleWorkspaceTree,
  desktopCtaSeen,
  onOpenDesktopCta,
  onOpenFeedback,
  children,
}: TerminalRailProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const shortcut = useKeybindingLabels()
  const [recentPairs] = useRecentPairs()
  const tradedClass = useTradedClass(recentPairs[0])

  return (
    <nav
      aria-label={t('nav.sections')}
      // It scrolls only on a window too short to hold it. A scroll container
      // clips, and the assistant's line flies out of this box.
      className="no-scrollbar relative z-20 flex h-full w-[60px] shrink-0 flex-col items-center gap-1 bg-background pt-[13px] pb-3 [@media(max-height:690px)]:overflow-y-auto"
    >
      {/* Not a control: a place to be glad to be here. The price in the lenses
          wears the class you are trading, and the shades only drop for somebody
          who rests on the logo itself for five seconds. */}
      <Logo
        glasses
        peek="rest"
        asset={tradedClass}
        className="mb-[13px] w-[34px] shrink-0"
      />

      <RailButton
        label={t('nav.pairs')}
        icon={House}
        section="pairs"
        active={active === 'pairs'}
        shortcut={shortcut('navigation.pairs')}
        onClick={() => void navigate({ to: '/' })}
      />
      <ChartsRailItem
        active={active === 'charts'}
        tradedClass={tradedClass}
        recentPairs={recentPairs}
        shortcut={shortcut('navigation.charts')}
      />
      {/* The default placement, and the only one the shell hosts itself. The
          other two live in the dock. */}
      <AssistantSidebarOrbItem />

      <hr className={RAIL_SEPARATOR} />
      <RailButton
        label={t('nav.notifications')}
        icon={Bell}
        section="notifications"
        active={active === 'notifications'}
        shortcut={shortcut('navigation.notifications')}
        onClick={() => void navigate({ to: '/notifications' })}
      />
      <RailButton
        label={t('nav.workflows')}
        icon={Workflow}
        section="workflows"
        active={active === 'workflows'}
        shortcut={shortcut('navigation.workflows')}
        onClick={() => void navigate({ to: '/workflows' })}
      />
      <RailButton
        label={t('nav.indicators')}
        icon={SquareFunction}
        section="indicators"
        active={active === 'indicators'}
        shortcut={shortcut('navigation.indicators')}
        onClick={() => void navigate({ to: '/indicators' })}
      />
      <RailButton
        label={t('nav.bots')}
        icon={Bot}
        section="bots"
        active={active === 'bots'}
        shortcut={shortcut('navigation.bots')}
        onClick={() => void navigate({ to: '/bots' })}
      />

      <hr className={RAIL_SEPARATOR} />
      <RailButton
        label={t('nav.accounts')}
        icon={Wallet}
        section="accounts"
        active={active === 'accounts'}
        shortcut={shortcut('navigation.accounts')}
        onClick={() => void navigate({ to: '/accounts' })}
      />
      <RailButton
        label={t('nav.plugins')}
        icon={Plug}
        section="plugins"
        active={active === 'plugins'}
        shortcut={shortcut('navigation.plugins')}
        badge={<PluginUpdateBadge />}
        onClick={() => void navigate({ to: '/plugins' })}
      />

      <hr className={RAIL_SEPARATOR} />
      <RailButton
        label={t('layout.workspaces')}
        icon={Layers}
        section="workspaces"
        active={active === 'workspaces'}
        aria-expanded={workspaceTreeOpen}
        className={
          workspaceTreeOpen && active !== 'workspaces'
            ? 'bg-card text-foreground'
            : undefined
        }
        shortcut={shortcut('navigation.workspaceTree')}
        onClick={onToggleWorkspaceTree}
      />
      <RailButton
        label={t('nav.workspaceStore')}
        icon={Store}
        section="workspace-store"
        active={active === 'workspace-store'}
        shortcut={shortcut('navigation.workspaceStore')}
        onClick={() => void navigate({ to: '/workspace-store' })}
      />

      <span className="min-h-2 flex-1" />
      {isHosted && (
        <RailButton
          label={t('nav.getDesktopApp')}
          icon={MonitorDown}
          data-message-home="desktop-app"
          badge={desktopCtaSeen ? null : <NewDot />}
          onClick={onOpenDesktopCta}
        />
      )}
      <RailButton
        label={t('nav.feedback')}
        icon={Bug}
        onClick={onOpenFeedback}
      />
      {children}
    </nav>
  )
}

/** A one-time nudge: a soft ping until the dialog behind it was opened once. */
function NewDot() {
  return (
    <span className="pointer-events-none absolute top-1 right-1 flex size-2">
      <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary opacity-75 motion-reduce:hidden" />
      <span className="relative inline-flex size-2 rounded-full bg-primary" />
    </span>
  )
}

function PluginUpdateBadge() {
  const count = useAvailableUpdateCount()
  if (count === 0) return null
  return (
    <span className="pointer-events-none absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-solid px-1 text-[11px] leading-none font-semibold text-solid-foreground">
      {count > 9 ? '9+' : count}
    </span>
  )
}

function ChartsRailItem({
  active,
  tradedClass,
  recentPairs,
  shortcut,
}: {
  active: boolean
  tradedClass: InstrumentClass
  recentPairs: Array<InstrumentRef>
  shortcut: string
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <RailButton
            label={t('nav.charts')}
            icon={ChartCandlestick}
            section="charts"
            active={active}
            tradedClass={tradedClass}
            shortcut={shortcut}
          />
        }
      />
      <DropdownMenuContent
        side="right"
        align="start"
        sideOffset={12}
        // Fixed width, and wide enough that a prediction's subject + side has
        // somewhere to land before the ellipsis takes over.
        className="w-64"
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t('nav.recentPairs')}</DropdownMenuLabel>
        </DropdownMenuGroup>
        {recentPairs.length === 0 ? (
          <div className="px-2 py-4 text-center text-xs text-muted-foreground">
            <Clock className="mx-auto mb-1.5 size-4" />
            {t('nav.noRecentPairs')}
          </div>
        ) : (
          recentPairs.slice(0, 8).map((inst) => (
            <DropdownMenuItem
              key={formatInstrumentRef(inst)}
              onClick={() => void navigate(chartTargetFor(inst))}
            >
              {/* A prediction's routing key has no base leg: splitting it
                  yields the first word of an event slug, so every outcome of
                  one event would get the same lettered circle. */}
              {inst.cls === 'prediction' ? (
                <PredictionAvatar size="sm" className="size-5" />
              ) : (
                <PairAvatar
                  base={inst.id.split('-')[0] ?? inst.id}
                  assetClass={inst.cls}
                  size="sm"
                  className="size-5 text-[11px]"
                />
              )}
              {/* `min-w-0` is this row's half of the deal: without it the flex
                  item refuses to be narrower than its text and a prediction key
                  wraps the menu into a wall instead of eliding. */}
              <PairSymbol
                symbol={inst.id}
                assetClass={inst.cls}
                className="min-w-0 flex-1"
              />
              <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" />
            </DropdownMenuItem>
          ))
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => void navigate({ to: '/' })}>
          <House className="size-4" />
          {t('nav.browseAllPairs')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
