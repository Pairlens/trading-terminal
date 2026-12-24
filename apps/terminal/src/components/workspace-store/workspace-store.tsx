// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The Workspace Store: one sentence that says what you are looking for, and a
 * wall of every desk that fits it, each drawn from its own layout.
 *
 * A desk's own page lies over the wall instead of replacing it, so going back
 * finds the wall, the sentence and the scroll where they were. The address says
 * which desk is open (`?template=`), which is also what "Copy link" copies.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Share2, Store } from 'lucide-react'
import { Link, useNavigate } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'

import { ASK_ANYTHING, AskDesks } from './ask-desks'
import { DeskWall } from './desk-wall'
import { landCard } from './land-card'
import { ShareWorkspaceDialog } from './share-workspace-dialog'
import { WorkspaceProductPage } from './workspace-product-page'
import { useAddDesk } from './use-add-desk'
import { useSharedDesks } from './use-shared-desks'
import type { DeskAsk } from './ask-desks'
import type { TemplateDependencyReport } from '@/lib/workspace-store/dependency-analysis'
import type { AssetClass, WorkspaceTemplate } from '@/lib/workspace-store/types'
import { ABOUT, toast } from '@/lib/messages'
import { track } from '@/lib/analytics-events'
import { HEADER_CHIP, HEADER_GROUP } from '@/components/chrome/header-chrome'
import { PageHeader } from '@/components/page-header'
import { PageTab } from '@/components/chrome/page-tab'
import { StoreSearchChip } from '@/components/store/store-shell'
import { usePaneRegistry } from '@/lib/layout/pane-registry'
import { usePairlens } from '@/lib/pairlens-provider'
import { analyzeTemplateDependencies } from '@/lib/workspace-store/dependency-analysis'
import { storeOrder } from '@/lib/workspace-store/store-order'
import {
  templateDescription,
  templateName,
  templateTagline,
} from '@/lib/workspace-store/template-labels'
import { useWorkspaceTemplates } from '@/lib/workspace-store/use-workspace-templates'
import { useCustomWorkspacesStore } from '@/stores/custom-workspaces-store'
import { webTerminalUrl } from '@/lib/web-terminal'

export function WorkspaceStore({
  templateId,
  initialAssetClass,
}: {
  /** The desk whose page is open. */
  templateId?: string
  /** What the sentence starts on (links from a pair page's menu). */
  initialAssetClass?: AssetClass
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { templates, registry } = useWorkspaceTemplates()
  const { pluginManager, pluginStateVersion } = usePairlens()
  const paneRegistry = usePaneRegistry()
  const registryVersion = paneRegistry.getSnapshot()
  const desk = useAddDesk(registry)
  const shared = useSharedDesks(registry)

  // Guard against clobbering the persisted list before it's hydrated.
  const loadWorkspaces = useCustomWorkspacesStore((s) => s.load)
  useEffect(() => {
    loadWorkspaces()
  }, [loadWorkspaces])

  const [search, setSearch] = useState('')
  const [ask, setAsk] = useState<DeskAsk>({
    ...ASK_ANYTHING,
    ...(initialAssetClass ? { asset: initialAssetClass } : {}),
  })
  const [scroller, setScroller] = useState<HTMLElement | null>(null)
  const [shareOpen, setShareOpen] = useState(false)
  // Shared a moment ago: it takes the first place on the wall.
  const [justShared, setJustShared] = useState<string | null>(null)

  useEffect(() => {
    if (templateId) {
      track('workspace_template_viewed', { template_id: templateId })
    }
  }, [templateId])

  // One dependency report per template, refreshed when plugin state changes.
  const reports = useMemo(() => {
    void pluginStateVersion
    void registryVersion
    const installed = pluginManager.getInstalledPlugins()
    return new Map<string, TemplateDependencyReport>(
      templates.map((template) => [
        template.id,
        analyzeTemplateDependencies(template, installed, (paneType) =>
          paneRegistry.getPluginForPane(paneType),
        ),
      ]),
    )
  }, [
    templates,
    pluginManager,
    paneRegistry,
    pluginStateVersion,
    registryVersion,
  ])

  const query = search.trim().toLowerCase()
  const shown = useMemo(() => {
    const fits = storeOrder(templates).filter((template) => {
      const { traderTypes, assetClasses, screenSizes } = template.facets
      if (ask.trader !== 'any' && !traderTypes.includes(ask.trader)) {
        return false
      }
      if (ask.asset !== 'any' && !assetClasses.includes(ask.asset)) return false
      if (ask.screen !== 'any' && !screenSizes.includes(ask.screen)) {
        return false
      }
      const community = template.origin === 'community'
      if (ask.source === 'pairlens' && community) return false
      if (ask.source === 'community' && !community) return false
      if (ask.source === 'mine' && !template.community?.mine) return false
      if (!query) return true
      return [
        templateName(t, template),
        templateTagline(t, template),
        templateDescription(t, template),
        template.author,
        ...(template.tags ?? []),
      ]
        .join(' ')
        .toLowerCase()
        .includes(query)
    })
    const first = fits.findIndex((template) => template.id === justShared)
    if (first > 0) fits.unshift(...fits.splice(first, 1))
    return fits
  }, [templates, ask, query, justShared, t])

  const open = templateId
    ? (templates.find((template) => template.id === templateId) ?? null)
    : null

  const openDesk = useCallback(
    (template: WorkspaceTemplate) =>
      void navigate({
        to: '/workspace-store',
        search: { template: template.id },
      }),
    [navigate],
  )
  const closeDesk = useCallback(
    () => void navigate({ to: '/workspace-store', search: {} }),
    [navigate],
  )

  const copyLink = useCallback(async () => {
    if (!templateId) return
    const url = webTerminalUrl(
      `/workspace-store?template=${encodeURIComponent(templateId)}`,
    )
    try {
      await navigator.clipboard.writeText(url)
      toast.success(t('workspaceStore.linkCopied'), ABOUT.workspaceStore)
    } catch {
      toast.error(t('workspaceStore.linkNotCopied'), { description: url })
    }
  }, [templateId, t])

  const readinessOf = useCallback(
    (id: string) => reports.get(id)?.readiness ?? 'ready',
    [reports],
  )
  const canFavorite = useCallback(
    (template: WorkspaceTemplate) =>
      registry.providerFor(template)?.capabilities.favorite ?? false,
    [registry],
  )
  const nothingAsked = ask === ASK_ANYTHING && !query

  return (
    <>
      <PageHeader
        actions={
          <div className={HEADER_GROUP}>
            {open ? (
              <>
                <Link to="/workspace-store" search={{}} className={HEADER_CHIP}>
                  <ArrowLeft className="size-[15px]" />
                  {t('workspaceStore.backToTheStore')}
                </Link>
                <button
                  type="button"
                  className={HEADER_CHIP}
                  onClick={() => void copyLink()}
                >
                  <Share2 className="size-[15px]" />
                  {t('workspaceStore.copyLink')}
                </button>
              </>
            ) : (
              <>
                <StoreSearchChip
                  value={search}
                  onChange={setSearch}
                  placeholder={t('workspaceStore.searchPlaceholder')}
                  clearLabel={t('common.clear')}
                />
                <button
                  type="button"
                  className={HEADER_CHIP}
                  onClick={() => setShareOpen(true)}
                >
                  <Share2 className="size-[15px]" />
                  {t('workspaceStore.share.cta')}
                </button>
              </>
            )}
          </div>
        }
      >
        <PageTab section="workspace-store" icon={Store}>
          {t('nav.workspaceStore')}
        </PageTab>
      </PageHeader>

      <div className="relative min-h-0 flex-1">
        <div
          ref={setScroller}
          inert={open !== null}
          className={cn(
            'h-full overflow-y-auto pr-2.5 pb-2.5',
            open && 'invisible',
          )}
        >
          <AskDesks ask={ask} onChange={setAsk} />

          <div className="mx-1 mt-[22px] mb-2.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 className="font-display text-[26px] leading-none font-semibold tracking-[-0.045em]">
              {t('workspaceStore.count', { count: shown.length })}
            </h2>
            <p className="text-[13.5px] text-muted-foreground">
              {t('workspaceStore.copiesIn')}
            </p>
          </div>

          {shown.length > 0 ? (
            <DeskWall
              templates={shown}
              readinessOf={readinessOf}
              scroller={scroller}
              desk={desk}
              onOpen={openDesk}
              canFavorite={canFavorite}
              favoritePending={shared.favoritePending}
              onToggleFavorite={shared.toggleFavorite}
            />
          ) : (
            <div className="grid justify-items-start gap-3.5 rounded-board bg-card px-9 py-11">
              <h2 className="font-display text-[34px] leading-none font-semibold tracking-[-0.05em]">
                {t('workspaceStore.noResultsTitle')}
              </h2>
              <p className="text-[15px] text-muted-foreground">
                {ask.source === 'mine'
                  ? t('workspaceStore.noneShared')
                  : t('workspaceStore.noResults')}
              </p>
              {nothingAsked ? null : (
                <Button
                  size="lg"
                  variant="secondary"
                  onClick={() => {
                    setAsk(ASK_ANYTHING)
                    setSearch('')
                  }}
                >
                  {t('workspaceStore.clearFilters')}
                </Button>
              )}
            </div>
          )}
        </div>

        {open ? (
          <WorkspaceProductPage
            key={open.id}
            template={open}
            report={reports.get(open.id) ?? null}
            others={storeOrder(templates)}
            desk={desk}
            {...(canFavorite(open)
              ? { onToggleFavorite: () => shared.toggleFavorite(open) }
              : {})}
            favoritePending={shared.favoritePending.has(open.id)}
            {...(open.community?.mine &&
            registry.providerFor(open)?.capabilities.delete
              ? {
                  onRemove: () =>
                    shared.remove.mutate(open, { onSuccess: closeDesk }),
                }
              : {})}
            removing={shared.remove.isPending}
          />
        ) : null}
      </div>

      <ShareWorkspaceDialog
        open={shareOpen}
        onOpenChange={setShareOpen}
        onShared={(template, card) => {
          setAsk(ASK_ANYTHING)
          setSearch('')
          setJustShared(template.id)
          scroller?.scrollTo({ top: 0 })
          void landCard(card, template.id, scroller)
        }}
      />
      {desk.dialog}
    </>
  )
}
