// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Everything there is to install, and how the store sorts it.
 *
 * Three lists become one: what the registry offers, what is installed, and the
 * bundled plugins somebody took out. Those last ones still ship in the app, so
 * the store is where they come back, registry or no registry.
 *
 * The shelves are the plugin families, the same groups the Installed tab
 * switches on and off, so a word means the same thing on both. Whatever has no
 * family goes under the registry's own category, and outside developers get a
 * shelf that says so.
 */
import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import {
  PLUGIN_FAMILY_MAP,
  pluginFamilyOf,
} from '@pairlens/shared/plugin-families'
import { useRegistryFeatured, useRegistryPlugins } from './use-registry'
import type { PluginFamilyId } from '@pairlens/shared/plugin-families'
import type { RegistryPluginEntry } from '@pairlens/shared/registry-types'
import { usePairlens } from '@/lib/pairlens-provider'
import { pluginDescription, pluginTitle } from '@/lib/plugin-text'
import { isCommunityEntry } from '@/lib/plugins/community-tier'
import { listOfferableBundledManifests } from '@/lib/plugins/offerable-bundled'
import { manifestToEntry } from '@/lib/plugins/plugin-entry'
import { isFamilyExcluded } from '@/lib/plugins/plugin-families'
import { getLedgerEntry } from '@/lib/plugins/plugin-ledger'

export type PluginShelf = {
  id: string
  label: string
  line?: string
  entries: Array<RegistryPluginEntry>
}

/** What people come for first, and what runs the terminal near the end. */
const FAMILY_ORDER: ReadonlyArray<PluginFamilyId> = [
  'cex-spot',
  'themes',
  'ai-byok',
  'dex',
  'cex-futures',
  'equities',
  'predictions',
  'memes',
  'nfts',
  'core',
  'intelligence',
]

const COMMUNITY = 'community'
const YOURS = 'yours'
const MAX_FEATURED = 4

function shelfIdOf(entry: RegistryPluginEntry): string {
  if (isCommunityEntry(entry)) return COMMUNITY
  const source = getLedgerEntry(entry.manifest.id)?.source
  if (source === 'url' || source === 'local') return YOURS
  return pluginFamilyOf(entry.manifest) ?? `category:${entry.category}`
}

export function usePluginCatalog() {
  const { t } = useTranslation()
  const { pluginManager, pluginStateVersion } = usePairlens()
  const registry = useRegistryPlugins()
  const featuredQuery = useRegistryFeatured()
  const offline = registry.isError

  // `pluginStateVersion` moves once per plugin while the app starts. The set
  // of ids rarely does, and re-reading sixty manifests each time is a waste.
  const installedIds = useMemo(
    () =>
      pluginManager
        .getInstalledPlugins()
        .map((p) => p.manifest.id)
        .sort()
        .join(','),
    // pluginStateVersion is the re-run trigger; pluginManager reads are non-reactive
    [pluginManager, pluginStateVersion],
  )

  const entries = useMemo<Array<RegistryPluginEntry>>(() => {
    const local = [
      ...pluginManager.getInstalledPlugins().map((p) => p.manifest),
      ...listOfferableBundledManifests({
        excludeIds: new Set(installedIds.split(',')),
      }),
    ].map(manifestToEntry)
    // The registry is shared by every deployment, so it still lists the
    // families this one leaves out.
    const listed = [
      ...(offline ? [] : (registry.data?.plugins ?? [])),
      ...local,
    ]
    const seen = new Set<string>()
    return listed.filter(({ manifest }) => {
      if (seen.has(manifest.id) || isFamilyExcluded(manifest)) return false
      seen.add(manifest.id)
      return true
    })
  }, [offline, registry.data, pluginManager, installedIds])

  const categories = registry.data?.categories
  /**
   * The registry sends its category names in English. They are our words, not
   * an author's, so the translations live with the rest of ours and the
   * registry's own string is the fallback.
   */
  const categoryLabel = useCallback(
    (entry: RegistryPluginEntry) => {
      const known = categories?.find((c) => c.id === entry.category)
      const family = pluginFamilyOf(entry.manifest)
      return t(`registryCategories.${entry.category}.label`, {
        defaultValue:
          known?.label ??
          (family
            ? t(PLUGIN_FAMILY_MAP[family].labelKey)
            : t('pluginStore.shelf.other')),
      })
    },
    [categories, t],
  )

  const shelves = useMemo<Array<PluginShelf>>(() => {
    const byShelf = new Map<string, Array<RegistryPluginEntry>>()
    for (const entry of entries) {
      const id = shelfIdOf(entry)
      const shelf = byShelf.get(id)
      if (shelf) shelf.push(entry)
      else byShelf.set(id, [entry])
    }
    const shelf = (
      id: string,
      label: string,
      line?: string,
    ): Array<PluginShelf> => {
      const inside = byShelf.get(id)
      return inside ? [{ id, label, line, entries: inside }] : []
    }
    return [
      ...FAMILY_ORDER.flatMap((id) => {
        const { labelKey, descriptionKey } = PLUGIN_FAMILY_MAP[id]
        const line =
          id === 'ai-byok'
            ? t('pluginStore.shelf.ai')
            : id === 'themes'
              ? t('pluginStore.shelf.themes', {
                  total: byShelf.get(id)?.length ?? 0,
                })
              : t(descriptionKey)
        return shelf(id, t(labelKey), line)
      }),
      ...[...byShelf.keys()]
        .filter((id) => id.startsWith('category:'))
        .flatMap((id) => {
          const category = id.slice('category:'.length)
          const known = categories?.find((c) => c.id === category)
          return shelf(
            id,
            t(`registryCategories.${category}.label`, {
              defaultValue: known?.label ?? t('pluginStore.shelf.other'),
            }),
            known
              ? t(`registryCategories.${category}.description`, {
                  defaultValue: known.description,
                })
              : undefined,
          )
        }),
      ...shelf(
        YOURS,
        t('pluginStore.shelf.yours'),
        t('pluginStore.shelf.yoursLine'),
      ),
      ...shelf(
        COMMUNITY,
        t('pluginStore.shelf.community'),
        t('pluginStore.shelf.communityLine'),
      ),
    ]
  }, [entries, categories, t])

  const featured = useMemo(
    () =>
      (featuredQuery.data?.plugins ?? [])
        .filter((e) => !isFamilyExcluded(e.manifest))
        .slice(0, MAX_FEATURED),
    [featuredQuery.data],
  )

  const find = useCallback(
    (pluginId: string) =>
      entries.find((entry) => entry.manifest.id === pluginId),
    [entries],
  )

  return {
    entries,
    shelves,
    featured,
    find,
    categoryLabel,
    offline,
    loading: registry.isLoading,
    featuredLoading: featuredQuery.isLoading,
  }
}

export type PluginCatalog = ReturnType<typeof usePluginCatalog>

/** Whether what somebody typed is anywhere in how a plugin presents itself. */
export function matchesPlugin(
  entry: RegistryPluginEntry,
  query: string,
  category: string,
): boolean {
  if (!query) return true
  const { manifest } = entry
  return [
    manifest.name,
    pluginTitle(manifest),
    pluginDescription(manifest),
    entry.tagline,
    entry.githubUser ?? '',
    category,
  ].some((text) => text.toLowerCase().includes(query))
}
