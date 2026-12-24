// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What a theme looks like before it is on: where its colours come from. */
import { useEffect, useState } from 'react'

import type { PluginManifest } from '@pairlens/plugin-system'
import type { ThemeDefinition } from '@pairlens/plugins/themes'
import type { RegistryPluginEntry } from '@pairlens/shared/registry-types'
import { usePairlens } from '@/lib/pairlens-provider'
import { pluginTitle } from '@/lib/plugin-text'
import {
  loadBundledThemes,
  themeDefinitionOf,
} from '@/lib/theme/bundled-themes'
import { HOUSE_THEME_ID, byWallOrder } from '@/lib/theme/house-theme'

/** What a list of themes needs to know to be drawn. */
type ThemeSource = Pick<RegistryPluginEntry, 'manifest'>

export type ThemeLook<TEntry extends ThemeSource = RegistryPluginEntry> = {
  id: string
  name: string
  manifest?: PluginManifest
  entry?: TEntry
  definition: ThemeDefinition
}

/**
 * Every theme that can be worn: the bundled ones, installed or not, and the
 * ones somebody added. A theme only the registry has is not here, because
 * there is no palette to show until its code is on the device.
 */
export function useThemeLooks<TEntry extends ThemeSource>(
  entries: Array<TEntry>,
): Array<ThemeLook<TEntry>> | null {
  const { pluginManager, pluginStateVersion } = usePairlens()
  const [looks, setLooks] = useState<Array<ThemeLook<TEntry>> | null>(null)

  useEffect(() => {
    let current = true
    const load = async () => {
      const bundled = await loadBundledThemes()
      const out: Array<ThemeLook<TEntry>> = []
      for (const { id, name, definition } of bundled) {
        const entry = entries.find((e) => e.manifest.id === id)
        // A deployment can leave the whole family out.
        if (!entry && id !== HOUSE_THEME_ID) continue
        out.push({
          id,
          name: entry ? pluginTitle(entry.manifest) : name,
          manifest: entry?.manifest,
          entry,
          definition,
        })
      }
      for (const entry of entries) {
        const { manifest } = entry
        if (out.some((look) => look.id === manifest.id)) continue
        const plugin = pluginManager
          .getActivePlugins()
          .find((p) => p.manifest.id === manifest.id)
        if (!plugin) continue
        try {
          out.push({
            id: manifest.id,
            name: pluginTitle(manifest),
            manifest,
            entry,
            definition: await themeDefinitionOf(plugin),
          })
        } catch {
          // A theme that cannot say what it paints cannot be shown.
        }
      }
      if (current) setLooks(out.sort((a, b) => byWallOrder(a.id, b.id)))
    }
    void load().catch(() => {
      if (current) setLooks([])
    })
    return () => {
      current = false
    }
    // pluginStateVersion is the re-run trigger; pluginManager reads are non-reactive
  }, [entries, pluginManager, pluginStateVersion])

  return looks
}
