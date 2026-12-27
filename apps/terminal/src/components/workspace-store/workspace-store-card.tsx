// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { Check, Heart, Loader2, Plus } from 'lucide-react'
import { Link } from '@tanstack/react-router'
import { memo } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import { DeskDrawing } from './desk-drawing'
import { DeskMaker } from './desk-maker'
import type { TemplateReadiness } from '@/lib/workspace-store/dependency-analysis'
import type { WorkspaceTemplate } from '@/lib/workspace-store/types'
import { useMissingInBrowser } from '@/lib/layout/desktop-panels'
import {
  templateName,
  templateTagline,
} from '@/lib/workspace-store/template-labels'

/** A card, for the grid here and for the preview while you share one. */
export const DESK_CARD = 'relative flex flex-col rounded-board bg-card p-3'

const NOT_READY = {
  'needs-enable': 'workspaceStore.readinessDot.needsEnable',
  'needs-install': 'workspaceStore.readinessDot.needsInstall',
} as const

type Props = {
  template: WorkspaceTemplate
  readiness: TemplateReadiness
  /** The user already has a copy: the button opens it. */
  owned: boolean
  adding: boolean
  onAdd: (template: WorkspaceTemplate) => void
  onOpenCopy: (template: WorkspaceTemplate) => void
  /** Set when this store lets the reader keep favourites. */
  onToggleFavorite?: (template: WorkspaceTemplate) => void
  favoritePending?: boolean
}

export const WorkspaceStoreCard = memo(function WorkspaceStoreCard({
  template,
  readiness,
  owned,
  adding,
  onAdd,
  onOpenCopy,
  onToggleFavorite,
  favoritePending,
}: Props) {
  const { t } = useTranslation()
  const name = templateName(t, template)
  const missingHere = useMissingInBrowser(template.layout).length > 0
  const addLabel = owned
    ? t('workspaceStore.openCopy')
    : t('workspaceStore.addToMine')

  return (
    <article
      data-desk={template.id}
      className={cn(
        DESK_CARD,
        'transition-[transform,opacity] duration-200 ease-settle hover:-translate-y-1 has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring motion-reduce:hover:translate-y-0',
      )}
    >
      <DeskDrawing
        layout={template.layout}
        classes={template.facets.assetClasses}
        seed={template.id}
      />
      <div className="mt-3 grid grid-cols-[minmax(0,1fr)_36px] items-start gap-2.5">
        <div className="min-w-0">
          <h3 className="truncate font-display text-[19px] leading-[1.15] font-semibold tracking-[-0.035em]">
            {/* The whole card is the link; the buttons sit above it. */}
            <Link
              to="/workspace-store"
              search={{ template: template.id }}
              className="outline-hidden after:absolute after:inset-0 after:rounded-board"
            >
              {name}
            </Link>
          </h3>
          <p className="mt-1 line-clamp-2 min-h-[34px] text-[13px] leading-[1.3] text-muted-foreground">
            {templateTagline(t, template)}
          </p>
        </div>
        <button
          type="button"
          data-desk-add=""
          disabled={adding}
          onClick={() => (owned ? onOpenCopy(template) : onAdd(template))}
          aria-label={`${addLabel}: ${name}`}
          title={addLabel}
          className={cn(
            'relative z-[1] flex size-9 cursor-pointer items-center justify-center rounded-chip outline-hidden transition-[transform,background-color] focus-visible:ring-2 focus-visible:ring-ring active:translate-y-[3px]',
            owned ? 'bg-solid text-solid-foreground' : 'bg-raised hover:bg-key',
          )}
        >
          {adding ? (
            <Loader2 className="size-[18px] animate-spin" />
          ) : owned ? (
            <Check className="size-[18px]" strokeWidth={2.5} />
          ) : (
            <Plus className="size-[18px]" strokeWidth={2.25} />
          )}
        </button>
      </div>
      <div className="mt-2 flex h-[26px] items-center gap-3">
        <DeskMaker template={template} className="flex-1" />
        {template.community ? (
          <DeskPopularity
            template={template}
            {...(onToggleFavorite ? { onToggleFavorite } : {})}
            {...(favoritePending ? { favoritePending } : {})}
          />
        ) : readiness !== 'ready' ? (
          <span className="shrink-0 text-xs text-muted-foreground">
            {t(NOT_READY[readiness])}
          </span>
        ) : missingHere ? (
          <span className="shrink-0 text-xs text-muted-foreground">
            {t('workspaceStore.needsDesktop')}
          </span>
        ) : null}
      </div>
    </article>
  )
})

/** How many people copied a shared desk, and how many keep it. */
function DeskPopularity({
  template,
  onToggleFavorite,
  favoritePending,
}: {
  template: WorkspaceTemplate
  onToggleFavorite?: (template: WorkspaceTemplate) => void
  favoritePending?: boolean
}) {
  const { t } = useTranslation()
  const {
    installs = 0,
    favorites = 0,
    faved = false,
  } = template.community ?? {}
  const heart = (
    <>
      <Heart
        className={cn('size-3.5', faved && 'fill-current')}
        strokeWidth={2}
      />
      {favorites}
    </>
  )
  return (
    <span className="flex shrink-0 items-center gap-2.5 text-xs text-muted-foreground tabular-nums">
      {onToggleFavorite ? (
        <button
          type="button"
          disabled={favoritePending}
          onClick={() => onToggleFavorite(template)}
          aria-pressed={faved}
          aria-label={t('workspaceStore.community.favorite')}
          className={cn(
            'relative z-[1] -my-1 inline-flex h-7 cursor-pointer items-center gap-1 rounded-pick px-1.5 outline-hidden transition-colors hover:bg-raised hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50',
            faved && 'text-foreground',
          )}
        >
          {heart}
        </button>
      ) : (
        <span
          className="inline-flex items-center gap-1"
          title={t('workspaceStore.community.favorites')}
        >
          {heart}
        </span>
      )}
      <span>{t('workspaceStore.copies', { count: installs })}</span>
    </span>
  )
}
