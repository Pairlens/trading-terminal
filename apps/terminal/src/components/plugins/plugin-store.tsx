// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The front of the Plugin Store: four featured plugins, then a shelf per kind.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { WifiOff } from 'lucide-react'
import { useNavigate } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'
import { Skeleton } from '@pairlens/ui/components/ui/skeleton'

import { PluginTile, TILE_GAP, TILE_GRID, TILE_WIDTH } from './plugin-tile'
import { StoreHero, StoreHeroSkeleton } from './store-hero'
import { ThemeWall } from './theme-wall'
import { matchesPlugin } from './use-plugin-catalog'
import { usePluginDesk } from './use-plugin-desk'
import type { PluginCatalog, PluginShelf } from './use-plugin-catalog'
import type { RegistryPluginEntry } from '@pairlens/shared/registry-types'
import { HeaderSearch } from '@/components/chrome/header-search'
import { PICK, PICK_ON } from '@/components/chrome/picks'
import { useFittingColumns } from '@/hooks/use-room'

const ROWS = 2

export function PluginStore({
  catalog,
  slot,
}: {
  catalog: PluginCatalog
  /** Where the top bar takes this page's controls. */
  slot: HTMLElement | null
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const desk = usePluginDesk()
  const [search, setSearch] = useState('')
  const [shelfId, setShelfId] = useState<string | null>(null)
  const { shelves, featured, loading, featuredLoading, offline } = catalog

  const query = search.trim().toLowerCase()
  const shown = useMemo(
    () =>
      shelves
        .filter((shelf) => query || !shelfId || shelf.id === shelfId)
        .map((shelf) => ({
          ...shelf,
          entries: shelf.entries.filter((entry) =>
            matchesPlugin(entry, query, shelf.label),
          ),
        }))
        .filter((shelf) => shelf.entries.length > 0),
    [shelves, shelfId, query],
  )

  const install = async (entry: RegistryPluginEntry) => {
    const outcome = await desk.turnOn(entry.manifest, { entry })
    if (outcome === 'needs-setup') openPage(entry)
  }
  const openPage = (entry: RegistryPluginEntry) =>
    void navigate({
      to: '/plugins',
      search: (prev) => ({ ...prev, manage: entry.manifest.id }),
    })

  return (
    <>
      {slot
        ? createPortal(
            <HeaderSearch
              value={search}
              onChange={setSearch}
              placeholder={t('routes.plugins.searchPlaceholder')}
              clearLabel={t('routes.plugins.clearSearch')}
            />,
            slot,
          )
        : null}

      {offline ? (
        <p className="mb-2.5 flex items-center gap-2.5 rounded-board bg-card px-4 py-3 text-sm font-medium">
          <WifiOff className="size-[17px] text-muted-foreground" aria-hidden />
          {t('pluginStore.registryOffline')}
        </p>
      ) : null}

      {query ? null : featured.length > 0 ? (
        <StoreHero
          entries={featured}
          categoryLabel={catalog.categoryLabel}
          isInstalled={desk.isInstalled}
          busyId={desk.busyId}
          onManage={(entry) =>
            void navigate({
              to: '/plugins',
              search: { tab: 'installed', show: entry.manifest.id },
            })
          }
          onInstall={(entry) => void install(entry)}
          onDetails={openPage}
        />
      ) : featuredLoading ? (
        <StoreHeroSkeleton />
      ) : null}

      {query ? null : (
        <div
          role="group"
          aria-label={t('pluginStore.category')}
          className="flex flex-wrap gap-1 pt-[18px]"
        >
          {[{ id: null, label: t('pluginStore.all') }, ...shelves].map(
            ({ id, label }) => (
              <button
                key={id ?? 'all'}
                type="button"
                aria-pressed={shelfId === id}
                onClick={() => setShelfId(id)}
                className={cn(
                  PICK,
                  'h-9 rounded-[11px] px-3.5 text-sm',
                  shelfId === id && PICK_ON,
                )}
              >
                {label}
              </button>
            ),
          )}
        </div>
      )}

      {shown.map((shelf) => (
        <Shelf
          key={shelf.id}
          shelf={shelf}
          all={Boolean(query) || shelfId === shelf.id}
          filtered={Boolean(query)}
          onInstall={(entry) => void install(entry)}
        />
      ))}

      {loading && !query ? (
        <div className={cn(TILE_GRID, 'mt-[60px]')} aria-hidden>
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-[76px] rounded-board" />
          ))}
        </div>
      ) : null}

      {shown.length === 0 && !loading ? (
        <div className="grid justify-items-start gap-3.5 rounded-board bg-card px-9 py-11">
          <h2 className="font-display text-[34px] leading-none font-semibold tracking-[-0.05em]">
            {t('pluginStore.noMatches')}
          </h2>
          <Button size="lg" variant="secondary" onClick={() => setSearch('')}>
            {t('routes.plugins.clearSearch')}
          </Button>
        </div>
      ) : null}
    </>
  )
}

function Shelf({
  shelf,
  all,
  filtered,
  onInstall,
}: {
  shelf: PluginShelf
  /** Every plugin in it, and not just the first two rows. */
  all: boolean
  /** Looking for something: the themes are tiles then, like the rest. */
  filtered: boolean
  onInstall: (entry: RegistryPluginEntry) => void
}) {
  const { t } = useTranslation()
  const desk = usePluginDesk()
  const [open, setOpen] = useState(false)
  const [gridRef, columns] = useFittingColumns(TILE_WIDTH, TILE_GAP)
  const wall = shelf.id === 'themes' && !filtered
  const { entries } = shelf
  const room = columns * ROWS
  const folded = !wall && !all && !open && entries.length > room

  // "Try them", on the row of installed themes, points here.
  const section = useRef<HTMLElement>(null)
  useEffect(() => {
    if (window.location.hash === `#${shelf.id}`) {
      section.current?.scrollIntoView({ block: 'start' })
    }
  }, [shelf.id])

  return (
    <section
      ref={section}
      className="mt-[34px] scroll-mt-2"
      aria-label={shelf.label}
    >
      <div className="mx-1 mb-3 flex items-baseline gap-3">
        <h2 className="shrink-0 font-display text-[26px] leading-none font-semibold tracking-[-0.045em]">
          {shelf.label}
        </h2>
        {shelf.line ? (
          <p className="min-w-0 truncate text-[13.5px] text-muted-foreground">
            {shelf.line}
          </p>
        ) : null}
        {folded ? (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className={cn(PICK, 'ml-auto')}
          >
            {t('pluginStore.showAllOf', { total: entries.length })}
          </button>
        ) : null}
      </div>
      {wall ? (
        <ThemeWall entries={entries} />
      ) : (
        <div ref={gridRef} className={TILE_GRID}>
          {(folded ? entries.slice(0, room) : entries).map((entry) => {
            const { id } = entry.manifest
            return (
              <PluginTile
                key={id}
                entry={entry}
                installed={desk.isInstalled(id)}
                active={desk.isActive(id)}
                busy={desk.busyId === id}
                onInstall={onInstall}
              />
            )
          })}
        </div>
      )}
    </section>
  )
}
