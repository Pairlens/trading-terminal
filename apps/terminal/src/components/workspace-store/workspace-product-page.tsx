// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One desk: its layout drawn large with every panel named, and beside it what
 * it is for, what it opens on, what it needs and the button that copies it.
 */
import { useMemo, useState } from 'react'
import {
  AppWindow,
  Check,
  Heart,
  Layers,
  LineChart,
  Loader2,
  Monitor,
  Store,
  Trash2,
  User,
  Wallet,
} from 'lucide-react'
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'

import { DeskDrawing, NamedDeskDrawing } from './desk-drawing'
import { DeskFact } from './desk-fact'
import { DeskMaker } from './desk-maker'
import { PluginRequirements } from './plugin-requirements'
import type { AddDesk } from './use-add-desk'
import type { TemplateDependencyReport } from '@/lib/workspace-store/dependency-analysis'
import type { WorkspaceTemplate } from '@/lib/workspace-store/types'
import { deskClass } from '@/lib/workspace-store/desk-hue'
import { useAvailableMarkets } from '@/hooks/use-available-markets'
import { usePaneNames } from '@/hooks/use-pane-names'
import { useMissingInBrowser } from '@/lib/layout/desktop-panels'
import {
  assetClassLabel,
  screenSizeLabel,
  templateDescription,
  templateName,
  templateTagline,
  traderTypeLabel,
} from '@/lib/workspace-store/template-labels'

const MORE = 4

/** Desks like this one: same class first, then the same kind of trader. */
function similarTo(
  template: WorkspaceTemplate,
  all: Array<WorkspaceTemplate>,
): Array<WorkspaceTemplate> {
  const cls = deskClass(template.facets.assetClasses)
  const near = (other: WorkspaceTemplate) =>
    (deskClass(other.facets.assetClasses) === cls ? 2 : 0) +
    (other.facets.traderTypes.some((type) =>
      template.facets.traderTypes.includes(type),
    )
      ? 1
      : 0)
  return all
    .filter((other) => other.id !== template.id && near(other) > 0)
    .sort((a, b) => near(b) - near(a))
    .slice(0, MORE)
}

function OpensOn({ template }: { template: WorkspaceTemplate }) {
  const { t } = useTranslation()
  const { markets } = useAvailableMarkets()
  const venue = (market = '') =>
    markets.find((option) => option.value === market)?.label ?? market
  return template.variables.map((variable) => {
    if (variable.type === 'pair') {
      const start = variable.defaultValue as
        { pairKey?: string; market?: string } | undefined
      return (
        <DeskFact
          key={variable.name}
          icon={LineChart}
          title={
            start?.pairKey
              ? t('workspaceStore.opensOn', {
                  pair: start.pairKey,
                  market: venue(start.market),
                })
              : t('workspaceStore.picksPair')
          }
          {...(start?.pairKey ? { note: t('workspaceStore.changePair') } : {})}
        />
      )
    }
    if (variable.type === 'wallet') {
      return (
        <DeskFact
          key={variable.name}
          icon={Wallet}
          title={t('workspaceStore.picksAccount')}
        />
      )
    }
    return <DeskFact key={variable.name} icon={Layers} title={variable.label} />
  })
}

/** In a browser: the panels of this board that will have nothing to show. */
function DesktopPanels({ layout }: { layout: WorkspaceTemplate['layout'] }) {
  const { t } = useTranslation()
  const names = usePaneNames()
  const missing = useMissingInBrowser(layout)
  if (missing.length === 0) return null
  return (
    <DeskFact
      caution
      icon={AppWindow}
      title={t('workspaceStore.needsDesktop')}
      note={missing.map((type) => names(type).name).join(' · ')}
    />
  )
}

export function WorkspaceProductPage({
  template,
  report,
  others,
  desk,
  onToggleFavorite,
  favoritePending,
  onRemove,
  removing,
}: {
  template: WorkspaceTemplate
  report: TemplateDependencyReport | null
  /** Every desk in the store, in store order. */
  others: Array<WorkspaceTemplate>
  desk: AddDesk
  onToggleFavorite?: () => void
  favoritePending?: boolean
  /** Set when the reader shared this desk and can take it back. */
  onRemove?: () => void
  removing?: boolean
}) {
  const { t, i18n } = useTranslation()
  const { community, facets } = template
  const owned = desk.owned.has(template.id)
  const adding = desk.adding === template.id
  // Next to a desk you shared, your other ones; next to anything else, and
  // when it is your only one, desks like it.
  const yours = useMemo(
    () =>
      community?.mine
        ? others.filter((o) => o.community?.mine && o.id !== template.id)
        : [],
    [others, template.id, community?.mine],
  )
  const similar = useMemo(
    () =>
      yours.length > 0 ? yours.slice(0, MORE) : similarTo(template, others),
    [yours, template, others],
  )
  const tagline = templateTagline(t, template)
  const description = templateDescription(t, template)

  const panels = template.layout.columns.reduce(
    (sum, column) =>
      sum + column.cells.reduce((all, cell) => all + cell.panes.length, 0),
    0,
  )

  return (
    <div className="absolute inset-0 grid grid-cols-[minmax(0,1fr)_404px] gap-2.5 pr-2.5 pb-2.5 duration-300 animate-in fade-in-0 slide-in-from-bottom-3 motion-reduce:animate-none max-lg:grid-cols-1 max-lg:overflow-y-auto">
      <section className="flex min-h-0 flex-col gap-[18px] rounded-board bg-card p-3.5">
        <NamedDeskDrawing
          layout={template.layout}
          classes={facets.assetClasses}
          seed={template.id}
          className="min-h-[260px] flex-1"
        />
        {similar.length > 0 ? (
          <div className="shrink-0 px-1 pb-1">
            <h2 className="mb-2.5 text-[13px] font-semibold">
              {yours.length > 0
                ? t('workspaceStore.yourOthers')
                : t('workspaceStore.moreLikeThis')}
            </h2>
            <div className="grid grid-cols-4 gap-3">
              {similar.map((other) => (
                <Link
                  key={other.id}
                  to="/workspace-store"
                  search={{ template: other.id }}
                  className="group rounded-xl outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <DeskDrawing
                    layout={other.layout}
                    classes={other.facets.assetClasses}
                    seed={other.id}
                    className="transition-transform duration-200 ease-settle group-hover:-translate-y-1 motion-reduce:transform-none"
                  />
                  <span className="mt-2 block truncate font-display text-[15px] leading-[1.15] font-semibold tracking-[-0.03em]">
                    {templateName(t, other)}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        ) : null}
      </section>

      <aside className="flex min-h-0 flex-col rounded-board bg-card">
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pt-6 pb-3">
          <h1 className="font-display text-[clamp(38px,4cqi,56px)] leading-[0.96] font-bold tracking-[-0.055em] text-balance break-words">
            {templateName(t, template)}
          </h1>
          <p className="mt-3.5 font-display text-[18px] leading-[1.25] font-semibold tracking-[-0.03em]">
            {tagline}
          </p>
          {description && description !== tagline ? (
            <p className="mt-3 text-[14.5px] leading-[1.45] text-pretty text-muted-foreground">
              {description}
            </p>
          ) : null}
          <DeskMaker template={template} className="mt-4 h-6" />

          {community ? (
            <div className="mt-4 grid grid-cols-2 gap-2">
              <Stat
                value={community.installs}
                label={t('workspaceStore.copiesLabel', {
                  count: community.installs,
                })}
              />
              <Stat
                value={community.favorites}
                label={t('workspaceStore.community.favorites')}
                {...(onToggleFavorite
                  ? {
                      onPress: onToggleFavorite,
                      pressed: community.faved,
                      disabled: favoritePending,
                      pressLabel: t('workspaceStore.community.favorite'),
                    }
                  : {})}
              />
            </div>
          ) : null}

          <div className="mt-3">
            {community?.mine ? (
              <>
                <DeskFact
                  icon={Store}
                  title={t('workspaceStore.since', {
                    date: new Date(community.createdAt).toLocaleDateString(
                      i18n.language,
                      { day: 'numeric', month: 'long', year: 'numeric' },
                    ),
                  })}
                  note={t('workspaceStore.everyoneCanCopy')}
                />
                <DeskFact
                  icon={Layers}
                  title={t('workspaceStore.ownCopyTitle')}
                  note={t('workspaceStore.ownCopyBody')}
                />
              </>
            ) : null}
            <OpensOn template={template} />
            <DesktopPanels layout={template.layout} />
            <DeskFact
              icon={Monitor}
              title={
                facets.screenSizes
                  .map((size) => screenSizeLabel(t, size))
                  .join(' · ') || t('workspaceStore.anyScreen')
              }
              note={t('workspaceStore.panelsInColumns', {
                panels,
                count: template.layout.columns.length,
              })}
            />
            <DeskFact
              icon={User}
              title={
                facets.traderTypes
                  .map((type) => traderTypeLabel(t, type))
                  .join(' · ') || t('workspaceStore.anyTrader')
              }
              {...(facets.assetClasses.length > 0
                ? {
                    note: facets.assetClasses
                      .map((cls) => assetClassLabel(t, cls))
                      .join(' · '),
                  }
                : {})}
            />
            {report ? <PluginRequirements report={report} /> : null}
          </div>
        </div>

        <div className="grid shrink-0 gap-2 px-6 pt-2 pb-5">
          <Button
            variant={owned ? 'solid' : 'default'}
            className="h-[52px] rounded-xl text-[17px]"
            disabled={adding}
            onClick={() =>
              owned ? desk.open(template) : void desk.add(template)
            }
          >
            {adding ? (
              <Loader2 className="size-[19px] animate-spin" />
            ) : owned ? (
              <Check className="size-[19px]" strokeWidth={2.5} />
            ) : null}
            {owned
              ? t('workspaceStore.openCopy')
              : t('workspaceStore.addToMine')}
          </Button>
          {onRemove ? (
            <RemoveFromStore
              name={templateName(t, template)}
              copies={community?.installs ?? 0}
              onRemove={onRemove}
              removing={removing ?? false}
            />
          ) : null}
        </div>
      </aside>
    </div>
  )
}

/** A number people gave this desk. */
function Stat({
  value,
  label,
  onPress,
  pressed,
  pressLabel,
  disabled,
}: {
  value: number
  label: string
  onPress?: () => void
  pressed?: boolean
  pressLabel?: string
  disabled?: boolean | undefined
}) {
  const inside = (
    <>
      <span className="font-display text-[34px] leading-none font-semibold tracking-[-0.05em] tabular-nums">
        {value}
      </span>
      <span className="mt-1.5 flex items-center gap-1.5 text-[13px] text-muted-foreground">
        {onPress ? (
          <Heart className={cn('size-3.5', pressed && 'fill-current')} />
        ) : null}
        {label}
      </span>
    </>
  )
  const look = 'flex flex-col items-start rounded-xl bg-well px-3.5 py-3'
  return onPress ? (
    <button
      type="button"
      onClick={onPress}
      disabled={disabled}
      aria-pressed={pressed}
      aria-label={pressLabel}
      className={cn(
        look,
        'cursor-pointer outline-hidden transition-colors hover:bg-raised focus-visible:ring-2 focus-visible:ring-ring',
        pressed && 'bg-raised',
      )}
    >
      {inside}
    </button>
  ) : (
    <div className={look}>{inside}</div>
  )
}

/** Taking a desk back asks first, and says what happens to the copies. */
function RemoveFromStore({
  name,
  copies,
  onRemove,
  removing,
}: {
  name: string
  copies: number
  onRemove: () => void
  removing: boolean
}) {
  const { t } = useTranslation()
  const [asking, setAsking] = useState(false)

  if (!asking) {
    return (
      <Button
        variant="secondary"
        size="lg"
        onClick={() => setAsking(true)}
        disabled={removing}
      >
        <Trash2 className="size-4" />
        {t('workspaceStore.share.remove')}
      </Button>
    )
  }
  return (
    <div
      role="alertdialog"
      aria-label={t('workspaceStore.share.remove')}
      className="rounded-board bg-raised p-4 duration-200 animate-in fade-in-0 slide-in-from-bottom-2 motion-reduce:animate-none"
    >
      <p className="font-display text-[18px] leading-[1.15] font-semibold tracking-[-0.035em]">
        {t('workspaceStore.share.removeAsk', { name })}
      </p>
      <p className="mt-1.5 text-sm leading-[1.4] text-muted-foreground">
        {t('workspaceStore.share.removeMeans', { count: copies })}
      </p>
      <div className="mt-3.5 flex gap-2">
        <Button
          variant="solid"
          size="lg"
          className="flex-1"
          onClick={onRemove}
          disabled={removing}
        >
          {removing ? <Loader2 className="size-4 animate-spin" /> : null}
          {t('workspaceStore.share.removeYes')}
        </Button>
        <Button
          autoFocus
          size="lg"
          className="bg-key"
          variant="secondary"
          onClick={() => setAsking(false)}
        >
          {t('workspaceStore.share.keep')}
        </Button>
      </div>
    </div>
  )
}
