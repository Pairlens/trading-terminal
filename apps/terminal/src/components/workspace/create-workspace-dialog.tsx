// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A board of your own.
 *
 * The first time somebody opens this they do not know what a workspace is, so
 * the window shows them one: pick a start on the left and that board is laid
 * out on the right, panel by panel, with its names on. An empty one is a start
 * like any other. It comes with a pair and an account to follow, because a
 * chart that has neither has nothing to draw.
 */
import { useMemo, useState } from 'react'
import { ArrowRight, Plus } from 'lucide-react'
import { Link, useNavigate } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@pairlens/ui/components/ui/dialog'
import { Input } from '@pairlens/ui/components/ui/input'

import './create-workspace.css'

import type { FormEvent, ReactNode } from 'react'
import type { InstrumentClass } from '@pairlens/shared/market-ref'
import type { TerminalLayout } from '@/lib/layout/types'
import type { WorkspaceTemplate } from '@/lib/workspace-store/types'
import { DEFAULT_WORKSPACE_ICON } from '@/components/workspace/workspace-icons'
import {
  DeskDrawing,
  NamedDeskDrawing,
} from '@/components/workspace-store/desk-drawing'
import { MomentButton } from '@/components/chrome/moment'
import { WorkspaceIconPicker } from '@/components/workspace/workspace-icon-picker'
import { desktopPanels } from '@/lib/layout/desktop-panels'
import { isStandalone } from '@/lib/platform'
import { startingBoards } from '@/lib/workspace-store/starting-boards'
import {
  templateDescription,
  templateName,
  templateTagline,
} from '@/lib/workspace-store/template-labels'
import { uniqueWorkspaceName } from '@/lib/layout/save-workspace'
import { usePaneRegistry } from '@/lib/layout/pane-registry'
import { useAddDesk } from '@/components/workspace-store/use-add-desk'
import { useCustomWorkspacesStore } from '@/stores/custom-workspaces-store'
import { useMarketRefOrNull } from '@/lib/market-ref/use-market-ref'
import { useRecentPairs } from '@/lib/recent-tickers'
import { useTradedClass } from '@/components/chrome/use-traded-class'
import { useWorkspaceTemplates } from '@/lib/workspace-store/use-workspace-templates'

type CreateWorkspaceDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
}

const EMPTY_BOARD: TerminalLayout = {
  version: 1,
  columns: [
    {
      id: 'default-col',
      widthPercent: 100,
      cells: [
        {
          id: 'default-cell',
          panes: [],
          activeTabIndex: 0,
          heightPercent: 100,
        },
      ],
    },
  ],
}

/** What an empty board follows until its owner says otherwise. */
const FIRST_PAIR = { pairKey: 'BTC-USDT', market: 'okx' }

/** An event settles and a collection is not a pair, so neither is a start. */
const PAIR_CLASSES = new Set<InstrumentClass>([
  'spot',
  'perp',
  'dex',
  'memecoin',
  'stocks',
])

export function CreateWorkspaceDialog({
  open,
  onOpenChange,
}: CreateWorkspaceDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="block overflow-hidden rounded-[24px] p-0 sm:max-w-[min(1080px,calc(100%-2rem))]"
      >
        <NewWorkspace onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

/** Mounted with the window, so every opening starts from the first board. */
function NewWorkspace({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const cls = useTradedClass()
  const [recentPairs] = useRecentPairs()
  const toMarketRef = useMarketRefOrNull()
  const { templates, registry } = useWorkspaceTemplates()
  const desk = useAddDesk(registry)
  const workspaces = useCustomWorkspacesStore((s) => s.workspaces)
  const createWorkspace = useCustomWorkspacesStore((s) => s.createWorkspace)

  const panes = usePaneRegistry().getDefinitions()
  // A start has to work where it is offered: in a browser that leaves out the
  // boards built around a panel only the desktop app has.
  const starts = useMemo(
    () =>
      startingBoards(
        templates.filter(
          (template) =>
            isStandalone || desktopPanels(template.layout, panes).length === 0,
        ),
        cls,
        window.innerWidth,
      ),
    [templates, cls, panes],
  )
  // An id, or null for the empty one. Until something is picked it is the
  // first board there is.
  const [picked, setPicked] = useState<string | null | undefined>(undefined)
  const start =
    picked === null
      ? null
      : (starts.find((template) => template.id === picked) ??
        starts.at(0) ??
        null)

  const [ownName, setOwnName] = useState<string | null>(null)
  const [ownIcon, setOwnIcon] = useState<string | null>(null)
  const suggestedName = uniqueWorkspaceName(
    start ? templateName(t, start) : t('workspace.create.namePlaceholder'),
    workspaces.map((workspace) => workspace.name),
  )
  const icon = ownIcon ?? start?.icon ?? DEFAULT_WORKSPACE_ICON

  const create = async (event: FormEvent) => {
    event.preventDefault()
    if (desk.adding) return
    const name = ownName?.trim() || suggestedName
    if (start) {
      const made = await desk.add(start, { name, icon, thenOpen: true })
      if (made) onDone()
      return
    }
    const lastSeen = recentPairs.find((ref) => PAIR_CLASSES.has(ref.cls))
    const lastRef = lastSeen ? toMarketRef(lastSeen) : null
    const id = createWorkspace({
      name,
      icon,
      variables: [
        {
          name: '$pair',
          label: t('workspace.variables.typePair'),
          type: 'pair',
          defaultValue: lastRef
            ? { pairKey: lastRef.id, market: lastRef.market }
            : FIRST_PAIR,
        },
        { name: '$wallet', label: t('accounts.account'), type: 'wallet' },
      ],
      defaultLayout: EMPTY_BOARD,
    })
    onDone()
    void navigate({
      to: '/workspace/$workspaceId',
      params: { workspaceId: id },
    })
  }

  return (
    <div className="grid h-[min(680px,calc(100dvh-2rem))] grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <form
        className="flex min-h-0 flex-col p-6"
        onSubmit={(event) => void create(event)}
      >
        <DialogTitle className="text-[clamp(30px,3.2vw,42px)] leading-[0.92] font-bold tracking-[-0.06em] text-balance">
          {t('workspace.create.title')}
        </DialogTitle>
        <DialogDescription className="mt-3 text-[14.5px] leading-[1.42] text-pretty">
          {t('workspace.create.description')}
        </DialogDescription>

        <p
          id="workspace-start"
          className="mt-5 mb-1.5 text-xs text-muted-foreground"
        >
          {t('workspace.create.startFrom')}
        </p>
        <div className="-mx-2 min-h-0 flex-1 overflow-y-auto overscroll-contain px-2">
          <div role="radiogroup" aria-labelledby="workspace-start">
            {starts.map((template) => (
              <Start
                key={template.id}
                selected={start?.id === template.id}
                title={templateName(t, template)}
                note={templateTagline(t, template)}
                onPick={() => setPicked(template.id)}
              >
                <DeskDrawing
                  layout={template.layout}
                  classes={template.facets.assetClasses}
                  seed={template.id}
                />
              </Start>
            ))}
            <Start
              selected={start === null}
              title={t('workspace.create.empty')}
              note={t('workspace.create.emptyNote')}
              onPick={() => setPicked(null)}
            >
              <span className="flex h-full items-center justify-center rounded-[5px] bg-current/10">
                <Plus className="size-4" />
              </span>
            </Start>
          </div>
          <Link
            to="/workspace-store"
            onClick={onDone}
            className="mt-1 inline-flex h-9 items-center gap-1.5 rounded-pick px-2 text-[13px] font-medium text-muted-foreground outline-hidden transition-colors hover:bg-well hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            {t('workspace.create.allBoards')}
            <ArrowRight className="size-3.5" />
          </Link>
        </div>

        <label
          htmlFor="ws-name"
          className="mt-4 mb-1.5 text-xs text-muted-foreground"
        >
          {t('common.name')}
        </label>
        <div className="flex items-center gap-1.5">
          <WorkspaceIconPicker
            className="size-[46px] rounded-[13px]"
            value={icon}
            onChange={setOwnIcon}
          />
          <Input
            id="ws-name"
            className="h-[46px] rounded-[13px] text-[15px]"
            value={ownName ?? suggestedName}
            maxLength={80}
            onChange={(event) => setOwnName(event.target.value)}
            onFocus={(event) => event.target.select()}
          />
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <MomentButton type="submit" disabled={desk.adding !== null}>
            {t('workspace.create.submit')}
          </MomentButton>
          <MomentButton second onClick={onDone}>
            {t('common.cancel')}
          </MomentButton>
        </div>
      </form>

      <Preview key={start?.id ?? 'empty'} start={start} />
      {desk.dialog}
    </div>
  )
}

function Start({
  selected,
  title,
  note,
  onPick,
  children,
}: {
  selected: boolean
  title: string
  note: string
  onPick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onPick}
      className={cn(
        'flex w-full cursor-pointer items-center gap-3 rounded-chip p-2 text-left outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset',
        selected ? 'bg-solid text-solid-foreground' : 'hover:bg-well',
      )}
    >
      <span className="block h-[37px] w-[66px] shrink-0 overflow-hidden">
        {children}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-display text-[16px] leading-[1.15] font-semibold tracking-[-0.03em]">
          {title}
        </span>
        <span
          className={cn(
            'mt-0.5 block truncate text-[12.5px] leading-[1.3]',
            selected ? 'opacity-70' : 'text-muted-foreground',
          )}
        >
          {note}
        </span>
      </span>
    </button>
  )
}

/** The board you are about to have, laid out panel by panel. */
function Preview({ start }: { start: WorkspaceTemplate | null }) {
  const { t } = useTranslation()
  return (
    <div className="new-workspace-stage flex min-h-0 flex-col bg-(--section-workspaces) p-6 text-ink">
      {start ? (
        <NamedDeskDrawing
          className="min-h-0 flex-1 text-foreground"
          layout={start.layout}
          classes={start.facets.assetClasses}
          seed={start.id}
        />
      ) : (
        <div className="new-workspace-empty flex min-h-0 flex-1 items-center justify-center rounded-board bg-ink/12">
          <Plus className="size-14" strokeWidth={1.75} />
        </div>
      )}
      <p className="mt-5 text-[26px] leading-none font-display font-semibold tracking-[-0.045em]">
        {start ? templateName(t, start) : t('workspace.create.empty')}
      </p>
      <p className="mt-2 line-clamp-3 min-h-[60px] max-w-[60ch] text-[14px] leading-[1.42] font-medium">
        {start
          ? templateDescription(t, start)
          : t('workspace.create.emptyDescription')}
      </p>
    </div>
  )
}
