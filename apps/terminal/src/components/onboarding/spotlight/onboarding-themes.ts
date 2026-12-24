// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Theme picking on the onboarding route.
 *
 * The terminal shell applies `theme:override` plugins through
 * `useThemePlugin` (mounted by `_terminal`'s ThemePluginBridge), but the
 * onboarding route deliberately lives outside that shell — no PairlensProvider,
 * no plugin manager, no connectors. So the step reads the bundled theme
 * plugins directly (they are pure, side-effect-free variable maps), applies
 * the winning definition through the shell's own `applyTheme`, and persists
 * the choice under the exact key `useThemePlugin` reads on first launch
 * (`pairlens:theme.activePluginId`). Nothing here is a parallel mechanism:
 * the terminal picks the selection up unchanged once onboarding finishes.
 */

import { useCallback, useEffect, useRef, useState } from 'react'

import type { BundledTheme } from '@/lib/theme/bundled-themes'
import { applyTheme } from '@/lib/theme/apply-theme'
import { loadBundledThemes } from '@/lib/theme/bundled-themes'
import { HOUSE_THEME_ID, themeToKeep } from '@/lib/theme/house-theme'
import { STORAGE_PREFIX } from '@/hooks/use-persisted-state'
import { emitWrite } from '@/lib/sync/sync-channel'

/** The same persisted key `useThemePlugin` uses (via usePersistedState). */
const ACTIVE_THEME_KEY = 'theme.activePluginId'

export type OnboardingThemeOption = BundledTheme

function readActiveThemeId(): string | null {
  try {
    const raw = localStorage.getItem(`${STORAGE_PREFIX}${ACTIVE_THEME_KEY}`)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    return typeof parsed === 'string' ? themeToKeep(parsed) : null
  } catch {
    return null
  }
}

function writeActiveThemeId(id: string | null): void {
  try {
    localStorage.setItem(
      `${STORAGE_PREFIX}${ACTIVE_THEME_KEY}`,
      JSON.stringify(id),
    )
  } catch {
    // Ignore storage errors (quota, private browsing).
  }
  // Same broadcast usePersistedState emits, so a terminal window already open
  // in this browser/desktop session repaints with the new theme too.
  emitWrite(ACTIVE_THEME_KEY, id)
}

export type OnboardingThemesState = {
  themes: Array<OnboardingThemeOption>
  activeThemeId: string | null
  selectTheme: (id: string | null) => void
}

/**
 * Loads the bundled themes once the theme step is reached (the import is a
 * separate chunk — the welcome frame never pays for it) and applies the
 * user's pick live.
 */
export function useOnboardingThemes(enabled: boolean): OnboardingThemesState {
  const [themes, setThemes] = useState<Array<OnboardingThemeOption>>([])
  const [activeThemeId, setActiveThemeId] = useState<string | null>(() =>
    readActiveThemeId(),
  )
  const requested = useRef(false)

  useEffect(() => {
    if (!enabled || requested.current) return
    requested.current = true
    let cancelled = false
    void loadBundledThemes()
      .then((list) => {
        // The picker's first chip is the look of Pairlens itself.
        const others = list.filter((theme) => theme.id !== HOUSE_THEME_ID)
        if (!cancelled) setThemes(others)
      })
      .catch(() => {
        requested.current = false
      })
    return () => {
      cancelled = true
    }
  }, [enabled])

  const selectTheme = useCallback(
    (id: string | null) => {
      const definition = id
        ? (themes.find((theme) => theme.id === id)?.definition ?? null)
        : null
      if (id && !definition) return
      setActiveThemeId(id)
      applyTheme(definition)
      writeActiveThemeId(id)
    },
    [themes],
  )

  return { themes, activeThemeId, selectTheme }
}
