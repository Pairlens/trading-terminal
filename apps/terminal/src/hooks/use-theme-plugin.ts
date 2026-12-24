// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'

import type { PluginManifest } from '@pairlens/plugin-system'
import type { ThemeChartPalette } from '@pairlens/plugins/themes'

import { usePairlens } from '@/lib/pairlens-provider'
import { usePersistedState } from '@/hooks/use-persisted-state'
import { mayStillStart } from '@/lib/plugins/plugin-ledger'
import { applyTheme } from '@/lib/theme/apply-theme'
import { cleanTheme } from '@/lib/theme/clean-theme'
import { HOUSE_THEME_ID, themeToKeep } from '@/lib/theme/house-theme'

// Re-exported so existing callers keep one import path. New code outside the
// terminal shell should import `@/lib/theme/apply-theme` directly: reaching it
// through this module pulls the plugin provider in with it.
export { applyTheme }

type ThemePluginInfo = {
  id: string
  name: string
  author: string
  manifest: PluginManifest
}

/**
 * The active theme's chart palettes, one per color mode. `light: null` is a
 * meaningful state: the theme declared no light palette, and the chart hook
 * falls back to the ENGINE's light defaults — never to the dark palette.
 */
export type ActiveChartOverrides = {
  dark: ThemeChartPalette | null
  light: ThemeChartPalette | null
}

export type UseThemePluginReturn = {
  /** `null` is the look of Pairlens itself. */
  activeThemeId: string | null
  /** The ones to choose from besides that look. */
  availableThemes: Array<ThemePluginInfo>
  activeChartOverrides: ActiveChartOverrides | null
  selectTheme: (id: string | null) => void
  /**
   * Put a theme on without keeping it, `null` being the default one. Nothing
   * is stored; `undefined` puts the kept one back, and so does keeping one.
   */
  tryTheme: (id: string | null | undefined) => void
  /** The one being tried on, if any. */
  triedThemeId: string | null | undefined
}

const defaultThemePluginValue: UseThemePluginReturn = {
  activeThemeId: null,
  availableThemes: [],
  activeChartOverrides: null,
  selectTheme: () => {},
  tryTheme: () => {},
  triedThemeId: undefined,
}

export const ThemePluginContext = createContext<UseThemePluginReturn>(
  defaultThemePluginValue,
)

export function useThemePluginContext() {
  return useContext(ThemePluginContext)
}

export function useThemePlugin(): UseThemePluginReturn {
  const { pluginManager, pluginStateVersion } = usePairlens()
  const [keptThemeId, setActiveThemeId] = usePersistedState<string | null>(
    'theme.activePluginId',
    null,
  )
  // A profile from before the two were one can still hold its id.
  const activeThemeId = themeToKeep(keptThemeId)
  const [tried, setTried] = useState<string | null | undefined>(undefined)
  const trying = tried !== undefined && tried !== activeThemeId
  const wornThemeId = trying ? tried : activeThemeId
  const [chartOverrides, setChartOverrides] =
    useState<ActiveChartOverrides | null>(null)

  const availableThemes = useMemo<Array<ThemePluginInfo>>(() => {
    const plugins = pluginManager.getActivePlugins()
    return plugins
      .filter(
        (p) =>
          p.manifest.id !== HOUSE_THEME_ID &&
          p.manifest.capabilities.some((c) => c.id === 'theme:override'),
      )
      .map((p) => ({
        id: p.manifest.id,
        name: p.manifest.name,
        author: p.manifest.author,
        manifest: p.manifest,
      }))
    // pluginStateVersion is the re-run trigger; pluginManager reads are non-reactive
  }, [pluginManager, pluginStateVersion])

  // Clear selection when the active theme plugin is no longer available. One
  // from the Plugin Store starts after the bundled ones on every load, so it
  // gets to finish loading before anyone calls it gone.
  useEffect(() => {
    if (
      activeThemeId &&
      availableThemes.length > 0 &&
      !availableThemes.some((t) => t.id === activeThemeId) &&
      !mayStillStart(activeThemeId)
    ) {
      setActiveThemeId(null)
    }
  }, [activeThemeId, availableThemes, setActiveThemeId])

  // Apply / remove the <style> override tag.
  // Depends on pluginStateVersion so it re-runs after plugins load on refresh.
  useEffect(() => {
    if (!wornThemeId) {
      applyTheme(null, { trying })
      setChartOverrides(null)
      return
    }

    let cancelled = false

    const run = async () => {
      const plugin = pluginManager
        .getActivePlugins()
        .find((p) => p.manifest.id === wornThemeId)

      if (!plugin) {
        // Plugin not loaded yet — keep the cached style tag intact.
        // It will be replaced once plugins finish activating and
        // pluginStateVersion triggers a re-run of this effect.
        return
      }

      try {
        const answer = await plugin.execute({
          capability: 'theme:override',
          params: {},
          context: {
            pair: '',
            market: '',
            timeframe: '',
            mode: 'paper',
            country: '',
          },
        })

        if (cancelled) return

        const def = cleanTheme(wornThemeId, answer)
        applyTheme(def, { trying })
        setChartOverrides({
          dark: def?.chart ?? null,
          light: def?.chartLight ?? null,
        })
      } catch {
        if (!cancelled) {
          applyTheme(null, { trying })
          setChartOverrides(null)
        }
      }
    }

    void run()

    return () => {
      cancelled = true
    }
    // pluginStateVersion is the re-run trigger; pluginManager reads are non-reactive
  }, [wornThemeId, trying, pluginManager, pluginStateVersion])

  const selectTheme = useCallback(
    (id: string | null) => {
      setActiveThemeId(themeToKeep(id))
      setTried(undefined)
    },
    [setActiveThemeId],
  )
  const tryTheme = useCallback(
    (id: string | null | undefined) =>
      setTried(id === undefined ? undefined : themeToKeep(id)),
    [],
  )

  return {
    activeThemeId,
    availableThemes,
    activeChartOverrides: chartOverrides,
    selectTheme,
    tryTheme,
    triedThemeId: tried,
  }
}
