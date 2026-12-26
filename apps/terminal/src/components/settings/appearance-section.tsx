// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useMemo } from 'react'
import { useTheme } from 'next-themes'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Skeleton } from '@pairlens/ui/components/ui/skeleton'
import { Switch } from '@pairlens/ui/components/ui/switch'

import {
  Choice,
  Choices,
  SettingsBlock,
  SettingsPage,
  SettingsRow,
  SettingsRows,
  SettingsTitle,
} from './settings-kit'
import type { ThemeDefinition } from '@pairlens/plugins/themes'
import type { ColorMode } from '@/lib/settings/color-mode'
import { BoardStamp } from '@/components/plugins/board-in-miniature'
import { useThemeLooks } from '@/components/plugins/theme-look'
import { usePersistedState } from '@/hooks/use-persisted-state'
import { useThemePluginContext } from '@/hooks/use-theme-plugin'
import { track } from '@/lib/analytics-events'
import {
  HAPTICS_PREF_KEY,
  haptic,
  hapticsAvailable,
  setHapticsEnabled,
} from '@/lib/haptics'
import { useRecentTickersMarqueeEnabled } from '@/lib/recent-tickers'
import { COLOR_MODES } from '@/lib/settings/color-mode'
import {
  HOUSE_THEME_ID,
  shownThemeId,
  themeToKeep,
} from '@/lib/theme/house-theme'
import { themeScope } from '@/lib/theme/theme-scope'

export function AppearanceSection() {
  const { t } = useTranslation()
  const { resolvedTheme, setTheme, theme } = useTheme()
  const { activeThemeId, availableThemes, selectTheme } =
    useThemePluginContext()
  const [marqueeEnabled, setMarqueeEnabled] = useRecentTickersMarqueeEnabled()
  const mode = resolvedTheme === 'light' ? 'light' : 'dark'
  const colorMode = (
    theme === 'system' ? 'system' : (resolvedTheme ?? 'system')
  ) as ColorMode

  const entries = useMemo(
    () => availableThemes.map(({ manifest }) => ({ manifest })),
    [availableThemes],
  )
  const looks = useThemeLooks(entries)
  const house = looks?.find((look) => look.id === HOUSE_THEME_ID)?.definition
  const wornId = shownThemeId(activeThemeId)
  const worn = looks?.find((look) => look.id === wornId)?.definition ?? house

  return (
    <SettingsPage>
      <SettingsTitle
        title={t('settings.appearance.colorMode')}
        description={t('settings.appearance.colorModeDescription')}
      />
      <Choices
        label={t('settings.appearance.colorMode')}
        className="mt-5 grid-cols-3"
        value={colorMode}
        onChange={(next) => {
          setTheme(next)
          track('theme_changed', { theme: next })
        }}
      >
        {COLOR_MODES.map(({ value, labelKey }) => (
          <Choice
            key={value}
            value={value}
            className="px-2 pt-2 @[640px]/set:px-4 @[640px]/set:pt-3.5"
            before={<ModePicture mode={value} worn={worn} house={house} />}
            title={t(labelKey)}
          />
        ))}
      </Choices>

      <SettingsBlock
        title={t('settings.appearance.theme')}
        description={t('settings.appearance.themeDescription')}
      >
        {looks ? (
          <Choices
            label={t('settings.appearance.theme')}
            className="grid-cols-2 @[480px]/set:grid-cols-3 @[680px]/set:grid-cols-4 @[840px]/set:grid-cols-6"
            value={wornId}
            onChange={(id) => selectTheme(themeToKeep(id))}
          >
            {looks.map((look) => {
              const scope = themeScope(look.definition, house, mode)
              return (
                <Choice
                  key={look.id}
                  value={look.id}
                  className="rounded-xl px-1.5 pt-1.5 pb-[9px]"
                >
                  <span
                    style={scope.style}
                    className={cn(
                      scope.className,
                      'block w-full overflow-hidden rounded-[7px]',
                    )}
                  >
                    <BoardStamp />
                  </span>
                  <b className="mx-1 mt-[7px] max-w-[calc(100%-8px)] truncate font-display text-[13px] leading-[1.15] font-semibold tracking-[-0.025em]">
                    {look.name}
                  </b>
                </Choice>
              )
            })}
          </Choices>
        ) : (
          <div className="mt-3.5 grid grid-cols-2 gap-2 @[480px]/set:grid-cols-3 @[680px]/set:grid-cols-4 @[840px]/set:grid-cols-6">
            {Array.from({ length: 18 }, (_, i) => (
              <Skeleton key={i} className="h-[111px] rounded-xl" />
            ))}
          </div>
        )}
      </SettingsBlock>

      <SettingsRows className="mt-[18px]">
        <SettingsRow
          title={t('settings.appearance.recentTickers')}
          description={t('settings.appearance.recentTickersDescription')}
          labelFor="recent-tickers"
        >
          <Switch
            id="recent-tickers"
            checked={marqueeEnabled}
            onCheckedChange={setMarqueeEnabled}
          />
        </SettingsRow>
        <HapticsRow />
      </SettingsRows>
    </SettingsPage>
  )
}

/** A board in light, in dark, or half and half, in the theme you wear. */
function ModePicture({
  mode,
  worn,
  house,
}: {
  mode: ColorMode
  worn: ThemeDefinition | undefined
  house: ThemeDefinition | undefined
}) {
  const half = (side: 'light' | 'dark', className?: string) => {
    const scope = worn ? themeScope(worn, house, side) : { className: side }
    return (
      <span
        style={'style' in scope ? scope.style : undefined}
        className={cn(scope.className, 'block', className)}
      >
        <svg viewBox="0 0 240 92" aria-hidden className="block w-full">
          <rect width="240" height="92" className="fill-(--background)" />
          <rect
            x="8"
            y="8"
            width="158"
            height="84"
            rx="7"
            className="fill-(--card)"
          />
          <rect
            x="173"
            y="8"
            width="60"
            height="84"
            rx="7"
            className="fill-(--card)"
          />
          <path
            d="M20 68l22-10 20 7 24-26 20 6 26-22 24 10"
            fill="none"
            strokeWidth={3}
            strokeLinejoin="round"
            strokeLinecap="round"
            className="stroke-(--foreground)"
          />
          <rect
            x="181"
            y="70"
            width="44"
            height="14"
            rx="4"
            className="fill-(--up)"
          />
        </svg>
      </span>
    )
  }
  return (
    <span className="relative mb-[13px] block w-full overflow-hidden rounded-[9px]">
      {half(mode === 'light' ? 'light' : 'dark')}
      {mode === 'system'
        ? half('light', 'absolute inset-0 [clip-path:inset(0_0_0_50%)]')
        : null}
    </span>
  )
}

/**
 * Haptic feedback, the one row in Settings that is absent on most machines.
 *
 * `hapticsAvailable()` is a HARDWARE question, not an API one: desktop Chrome
 * defines `navigator.vibrate` on a laptop with nothing to vibrate, so a row
 * gated on the API alone would appear on every desktop browser attached to a
 * switch that could never do anything. See `isHandheld` in lib/haptics.ts.
 *
 * Rendering nothing rather than disabling the switch: a greyed-out control
 * invites the user to go looking for what would enable it, and on a laptop the
 * answer is "buy a phone".
 */
function HapticsRow() {
  const { t } = useTranslation()
  const [enabled, setEnabled] = usePersistedState(HAPTICS_PREF_KEY, true)

  if (!hapticsAvailable()) return null

  return (
    <SettingsRow
      title={t('settings.appearance.haptics')}
      description={t('settings.appearance.hapticsDescription')}
      labelFor="haptics"
    >
      <Switch
        id="haptics"
        checked={enabled}
        onCheckedChange={(next) => {
          setEnabled(next)
          // Both, and in this order. `setEnabled` persists and syncs but only
          // reaches `haptic()` a microtask later (`usePersistedState` defers
          // `emitWrite`), which is after the tick below, so turning haptics
          // ON would be silent, reading exactly like a switch that is broken.
          setHapticsEnabled(next)
          // Only on the way ON, and it is the whole demonstration: it is also
          // the only way to find out whether the device's own System Haptics
          // setting is letting anything through, which no web API reports.
          if (next) haptic('selection')
        }}
      />
    </SettingsRow>
  )
}
