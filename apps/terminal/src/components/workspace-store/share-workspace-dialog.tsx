// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Sharing one of your workspaces in the store. The form is on the left, the
 * card as other people will see it on the right.
 *
 * Whoever cannot share yet (no account, or one younger than the store's
 * minimum age) reads that first, not after filling everything in.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@pairlens/ui/components/ui/dialog'

import { DeskDrawing } from './desk-drawing'
import { NameCircle } from './desk-maker'
import { ShareForm, emptyShareDraft } from './share-form'
import { DESK_CARD } from './workspace-store-card'
import type { ShareDraft } from './share-form'
import type { ReactNode } from 'react'
import type { WorkspaceTemplate } from '@/lib/workspace-store/types'
import type {
  CustomWorkspaceDefinition,
  TerminalLayout,
} from '@/lib/layout/types'
import { SignInDialog } from '@/components/sign-in-dialog'
import { BUILTIN_WORKSPACE_TEMPLATES } from '@/lib/workspace-store/catalog'
import { SHARE_WAIT_MS, sharesFrom } from '@/lib/workspace-store/public-name'
import { useOptimisticSession } from '@/lib/session'
import { useCustomWorkspacesStore } from '@/stores/custom-workspaces-store'

const HOUR = 60 * 60 * 1000

/** The board everybody starts from stands in until there is one to share. */
const NOTHING: TerminalLayout = { version: 1, columns: [] }
const EXAMPLE = BUILTIN_WORKSPACE_TEMPLATES.find(
  (template) => template.id === 'template:classic-terminal',
)

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Preselected workspace. When omitted, the dialog shows a workspace picker. */
  workspace?: CustomWorkspaceDefinition | null
  /** The new desk, and the card on screen that stood for it. */
  onShared?: (template: WorkspaceTemplate, card: HTMLElement | null) => void
}

export function ShareWorkspaceDialog({
  open,
  onOpenChange,
  workspace,
  onShared,
}: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(820px,calc(100dvh-2rem))] gap-0 overflow-hidden rounded-[24px] p-0 sm:max-w-[calc(100%-2rem)] md:w-auto min-[981px]:[&_[data-slot=dialog-close]]:text-ink min-[981px]:[&_[data-slot=dialog-close]]:hover:bg-ink/10">
        <Sharing
          workspace={workspace ?? null}
          onClose={() => onOpenChange(false)}
          {...(onShared ? { onShared } : {})}
        />
      </DialogContent>
    </Dialog>
  )
}

function Sharing({
  workspace,
  onClose,
  onShared,
}: {
  workspace: CustomWorkspaceDefinition | null
  onClose: () => void
  onShared?: Props['onShared']
}) {
  const { t } = useTranslation()
  const { session } = useOptimisticSession()
  const workspaces = useCustomWorkspacesStore((s) => s.workspaces)
  const loadWorkspaces = useCustomWorkspacesStore((s) => s.load)
  useEffect(() => {
    loadWorkspaces()
  }, [loadWorkspaces])

  const [pickedId, setPickedId] = useState<string | null>(null)
  const picked =
    workspace ??
    workspaces.find((w) => w.id === pickedId) ??
    workspaces.at(0) ??
    null

  // The minute the dialog opened is close enough: nobody waits in it.
  const [now] = useState(() => Date.now())
  // The store has the last word on when an account may share.
  const [refusedUntil, setRefusedUntil] = useState<number | null>(null)
  const from = refusedUntil ?? sharesFrom(session?.user.createdAt, now)

  const [draft, setDraft] = useState<ShareDraft>(() =>
    emptyShareDraft(picked, session?.user.name),
  )
  // Another workspace is another desk: start its card over, keep the name the
  // person goes by.
  const drafted = useRef(picked?.id)
  useEffect(() => {
    if (drafted.current === picked?.id) return
    drafted.current = picked?.id
    setDraft((was) => ({ ...emptyShareDraft(picked), author: was.author }))
  }, [picked])
  // The session can land after the dialog opened.
  const accountName = session?.user.name
  useEffect(() => {
    if (accountName) {
      setDraft((was) => (was.author ? was : { ...was, author: accountName }))
    }
  }, [accountName])

  const card = useRef<HTMLDivElement>(null)

  const preview = (
    <div ref={card} className={cn(DESK_CARD, 'text-foreground')} aria-hidden>
      <DeskDrawing
        layout={picked?.defaultLayout ?? EXAMPLE?.layout ?? NOTHING}
        classes={picked ? draft.assetClasses : EXAMPLE?.facets.assetClasses}
        seed={picked?.id ?? 'example'}
      />
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)_36px] items-start gap-2.5">
        <div className="min-w-0">
          <p className="truncate font-display text-[19px] leading-[1.15] font-semibold tracking-[-0.035em]">
            {draft.name.trim() || t('workspaceStore.share.namePlaceholder')}
          </p>
          <p className="mt-1 line-clamp-2 min-h-[34px] text-[13px] leading-[1.3] text-muted-foreground">
            {draft.tagline.trim() ||
              t('workspaceStore.share.taglinePlaceholder')}
          </p>
        </div>
        <span className="flex size-9 items-center justify-center rounded-chip bg-raised">
          <Plus className="size-[18px]" strokeWidth={2.25} />
        </span>
      </div>
      <div className="mt-2 flex h-[26px] items-center gap-2 text-[13px] font-medium text-muted-foreground">
        <NameCircle name={draft.author} />
        <span
          className={cn('truncate', draft.author.trim() && 'text-foreground')}
        >
          {t('workspaceStore.community.by', {
            author: draft.author.trim() || t('workspaceStore.share.yourName'),
          })}
        </span>
      </div>
    </div>
  )

  const looks = (
    <Beside>
      <p className="mb-4 font-display text-[19px] leading-[1.15] font-semibold tracking-[-0.035em]">
        {t('workspaceStore.share.looksLike')}
      </p>
      {preview}
    </Beside>
  )

  if (!session) {
    return (
      <>
        <Waiting
          title={t('workspaceStore.share.title')}
          lead={t('workspaceStore.share.signInRequired')}
          note={t('workspaceStore.share.noAccountNeeded')}
        >
          <SignInDialog>
            <Button size="lg">
              {t('nav.signIn')}
              <ArrowRight className="size-[17px]" strokeWidth={2.25} />
            </Button>
          </SignInDialog>
          <Button size="lg" variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
        </Waiting>
        {looks}
      </>
    )
  }

  if (from !== null && from > now) {
    return (
      <>
        <Waiting
          title={t('workspaceStore.share.tooNewTitle')}
          lead={<TooNew from={from} />}
        >
          <Button size="lg" variant="secondary" onClick={onClose}>
            {t('workspaceStore.backToTheStore')}
          </Button>
        </Waiting>
        <HoursLeft from={from} now={now} />
      </>
    )
  }

  if (!picked) {
    return (
      <>
        <Waiting
          title={t('workspaceStore.share.title')}
          lead={t('workspaceStore.share.noWorkspaces')}
          note={t('workspaceStore.share.makeOne')}
        >
          <Button size="lg" variant="secondary" onClick={onClose}>
            {t('workspaceStore.backToTheStore')}
          </Button>
        </Waiting>
        {looks}
      </>
    )
  }

  return (
    <>
      <ShareForm
        workspace={picked}
        {...(workspace ? {} : { workspaces, onPick: setPickedId })}
        accountName={session.user.name}
        draft={draft}
        onDraft={(patch) => setDraft((was) => ({ ...was, ...patch }))}
        onCancel={onClose}
        onTooNew={setRefusedUntil}
        onShared={(template) => {
          // Before closing: the card is about to leave the page.
          onShared?.(template, card.current)
          onClose()
        }}
      />
      {looks}
    </>
  )
}

/** The pink half. Gone where there is only room for the form. */
function Beside({ children }: { children: ReactNode }) {
  return (
    <div className="flex w-[420px] shrink-0 flex-col justify-center overflow-hidden bg-(--section-workspace-store) p-[34px] text-ink max-[980px]:hidden">
      {children}
    </div>
  )
}

function Waiting({
  title,
  lead,
  note,
  children,
}: {
  title: string
  lead: ReactNode
  note?: string
  children: ReactNode
}) {
  return (
    <div className="flex min-h-[400px] w-[480px] max-w-full shrink flex-col p-7">
      <DialogTitle className="pr-8 font-display text-[38px] leading-none font-bold tracking-[-0.05em] text-balance">
        {title}
      </DialogTitle>
      <DialogDescription className="mt-[18px] font-display text-[19px] leading-[1.32] font-semibold tracking-[-0.03em] text-pretty text-foreground">
        {lead}
      </DialogDescription>
      {note ? (
        <p className="mt-3 text-[14.5px] leading-[1.45] text-muted-foreground">
          {note}
        </p>
      ) : null}
      <div className="mt-auto flex gap-2 pt-6">{children}</div>
    </div>
  )
}

function useMoment() {
  const { i18n } = useTranslation()
  return useMemo(
    () =>
      new Intl.DateTimeFormat(i18n.language, {
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
      }),
    [i18n.language],
  )
}

function TooNew({ from }: { from: number }) {
  const { t } = useTranslation()
  const moment = useMoment()
  return t('workspaceStore.share.tooNewBody', { date: moment.format(from) })
}

function HoursLeft({ from, now }: { from: number; now: number }) {
  const { t } = useTranslation()
  const moment = useMoment()
  const hours = Math.max(1, Math.ceil((from - now) / HOUR))
  const signedUp = from - SHARE_WAIT_MS
  const passed = Math.min(1, Math.max(0, (now - signedUp) / SHARE_WAIT_MS))
  return (
    <Beside>
      <p className="flex items-end gap-3 font-display text-[21px] leading-[1.05] font-semibold tracking-[-0.035em]">
        <b className="-ml-2 text-[168px] leading-[0.74] font-bold tracking-[-0.08em]">
          {hours}
        </b>
        <span className="w-[76px] pb-0.5">
          {t('workspaceStore.share.hoursToGo', { count: hours })}
        </span>
      </p>
      <div
        className="mt-9 h-11 overflow-hidden rounded-xl bg-ink/16"
        aria-hidden
      >
        <div
          className="h-full rounded-xl bg-ink"
          style={{ width: `${passed * 100}%` }}
        />
      </div>
      <div className="mt-3 flex justify-between text-[13px] leading-[1.35] font-medium">
        <p>
          {t('workspaceStore.share.signedUp')}
          <b className="block text-sm font-bold">{moment.format(signedUp)}</b>
        </p>
        <p className="text-right">
          {t('workspaceStore.share.youCanShare')}
          <b className="block text-sm font-bold">{moment.format(from)}</b>
        </p>
      </div>
    </Beside>
  )
}
