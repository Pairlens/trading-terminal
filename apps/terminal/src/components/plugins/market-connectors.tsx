// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The Markets tab: where every price in the terminal comes from.
 *
 * The same tiles as the store, one shelf for each kind of market, with a switch
 * where the store has its button. This is where a board sends you when its
 * market is switched off, so the switch is all there is to find.
 */
import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { pluginFamilyOf } from '@pairlens/shared/plugin-families'

import { Button, Switch, cn } from '@pairlens/ui'

import { familyDot } from './plugin-field'
import { PluginMark } from './plugin-mark'
import { needsDesktop, pluginLine, pluginShortName } from './plugin-names'
import { PluginTile, TILE, TILE_GRID } from './plugin-tile'
import { usePluginDesk } from './use-plugin-desk'
import { matchesPlugin } from './use-plugin-catalog'
import type { PluginManifest } from '@pairlens/plugin-system'
import type { RegistryPluginEntry } from '@pairlens/shared/registry-types'
import type { PluginCatalog } from './use-plugin-catalog'
import { HeaderSearch } from '@/components/chrome/header-search'
import { sectionFill } from '@/components/chrome/rail-chrome'
import { missingConfigHint } from '@/lib/plugins/config-requirements'

/** A plugin that can fill a chart is a place prices come from. */
const bringsPrices = (manifest: PluginManifest) =>
  manifest.capabilities.some(({ id }) => id === 'market-data:candles')

/** A shelf is one family, so any of its plugins knows the colour. */
function dotOf({ manifest }: RegistryPluginEntry): string | undefined {
  const family = pluginFamilyOf(manifest)
  return family ? familyDot(family) : undefined
}

export function MarketConnectors({
  catalog,
  slot,
}: {
  catalog: PluginCatalog
  /** The end of the page's bar, for the search. */
  slot: HTMLElement | null
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const desk = usePluginDesk()
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()

  const shelves = useMemo(
    () =>
      catalog.shelves
        .map((shelf) => ({
          ...shelf,
          entries: shelf.entries.filter(({ manifest }) =>
            bringsPrices(manifest),
          ),
        }))
        .filter((shelf) => shelf.entries.length > 0),
    [catalog.shelves],
  )
  const shown = shelves
    .map((shelf) => ({
      ...shelf,
      entries: shelf.entries.filter((entry) =>
        matchesPlugin(entry, query, shelf.label),
      ),
    }))
    .filter((shelf) => shelf.entries.length > 0)
  const on = shelves
    .flatMap(({ entries }) => entries)
    .filter(
      ({ manifest }) => desk.isActive(manifest.id) && !needsDesktop(manifest),
    ).length

  const install = async (entry: RegistryPluginEntry) => {
    const outcome = await desk.turnOn(entry.manifest, { entry })
    if (outcome === 'needs-setup') {
      void navigate({
        to: '/plugins',
        search: (prev) => ({ ...prev, manage: entry.manifest.id }),
      })
    }
  }

  return (
    <>
      {slot
        ? createPortal(
            <HeaderSearch
              value={search}
              onChange={setSearch}
              placeholder={t('pluginStore.markets.search')}
              clearLabel={t('routes.plugins.clearSearch')}
            />,
            slot,
          )
        : null}

      <section
        className={cn(
          'grid grid-cols-[minmax(0,1fr)_auto] items-end gap-10 rounded-board px-9 pt-7 pb-[30px] max-lg:grid-cols-[minmax(0,1fr)] max-lg:gap-4',
          sectionFill('plugins'),
        )}
      >
        <div>
          <h1 className="font-display text-[clamp(44px,5.3vw,76px)] leading-[0.86] font-bold tracking-[-0.065em]">
            {t('pluginStore.markets.title')}
          </h1>
          <p className="mt-4 max-w-[62ch] text-[16.5px] leading-[1.4] font-medium">
            {t('pluginStore.markets.text')}
          </p>
        </div>
        <p className="flex items-baseline gap-2 text-base font-medium whitespace-nowrap">
          <b className="font-display text-[64px] leading-[0.8] font-bold tracking-[-0.06em] tabular-nums">
            {on}
          </b>
          {t('pluginStore.markets.on')}
        </p>
      </section>

      {shown.map((shelf) => (
        <section key={shelf.id} aria-label={shelf.label} className="mt-[30px]">
          <h2 className="mx-1 mb-3 flex items-center gap-2.5 font-display text-[26px] leading-none font-semibold tracking-[-0.045em]">
            <i
              className={cn('size-2.5 rounded-full', dotOf(shelf.entries[0]))}
              aria-hidden
            />
            {shelf.label}
          </h2>
          <div className={TILE_GRID}>
            {shelf.entries.map((entry) =>
              desk.isInstalled(entry.manifest.id) ? (
                <MarketTile key={entry.manifest.id} entry={entry} />
              ) : (
                <PluginTile
                  key={entry.manifest.id}
                  entry={entry}
                  installed={false}
                  active={false}
                  busy={desk.busyId === entry.manifest.id}
                  onInstall={(one) => void install(one)}
                />
              ),
            )}
          </div>
        </section>
      ))}

      {shown.length === 0 && !catalog.loading ? (
        <div className="mt-2.5 grid justify-items-start gap-3.5 rounded-board bg-card px-9 py-11">
          <h2 className="font-display text-[34px] leading-none font-semibold tracking-[-0.05em]">
            {t(
              query
                ? 'pluginStore.noMatches'
                : 'pluginStore.noConnectorsInstalled',
            )}
          </h2>
          {query ? (
            <Button size="lg" variant="secondary" onClick={() => setSearch('')}>
              {t('routes.plugins.clearSearch')}
            </Button>
          ) : (
            <Button
              size="lg"
              variant="secondary"
              nativeButton={false}
              render={<Link to="/plugins" search={{ tab: 'store' }} />}
            >
              {t('pluginStore.browseStore')}
            </Button>
          )}
        </div>
      ) : null}
    </>
  )
}

function MarketTile({ entry }: { entry: RegistryPluginEntry }) {
  const { t } = useTranslation()
  const desk = usePluginDesk()
  const { manifest } = entry
  const { id } = manifest
  const name = pluginShortName(manifest)
  const active = desk.isActive(id)
  // On without the key it asks for is not working, and has to say so.
  const missing = missingConfigHint(manifest)
  const works = active && !missing && !needsDesktop(manifest)

  return (
    <article
      className={cn(
        TILE,
        'transition-colors hover:bg-well has-[a:focus-visible]:ring-2 has-[a:focus-visible]:ring-ring',
      )}
    >
      <PluginMark
        id={id}
        icon={manifest.icon}
        size={44}
        className={cn('transition-opacity', !works && 'opacity-45')}
      />
      <span className="min-w-0">
        <b className="flex items-center gap-2 font-display text-[17px] leading-[1.1] font-semibold tracking-[-0.03em]">
          <Link
            to="/plugins"
            search={(prev) => ({ ...prev, manage: id })}
            className="truncate outline-hidden after:absolute after:inset-0"
          >
            {name}
          </Link>
        </b>
        <span
          className={cn(
            'mt-[3px] line-clamp-2 text-[13px] leading-tight text-muted-foreground',
            missing && 'text-caution',
          )}
        >
          {missing ?? (pluginLine(manifest, t) || entry.tagline)}
        </span>
      </span>
      <Switch
        className="relative z-1"
        checked={active}
        disabled={desk.busyId === id}
        onCheckedChange={(next) =>
          void (next
            ? desk.turnOn(manifest, { entry })
            : desk.turnOff(manifest))
        }
        aria-label={t('pluginStore.toggleAria', { name })}
      />
    </article>
  )
}
