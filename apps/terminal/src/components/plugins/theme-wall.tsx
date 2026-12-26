// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Choosing a theme: one preview of a board, and a wall of palettes next to it.
 *
 * Pointing at a palette dresses the preview. Pressing one dresses the whole
 * terminal, and a bar at the bottom asks whether to keep it. Until then nothing
 * is stored, so leaving the page is the same as going back.
 */
import { useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import { useTheme } from 'next-themes'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Skeleton } from '@pairlens/ui/components/ui/skeleton'

import { BoardInMiniature } from './board-in-miniature'
import { useThemeLooks } from './theme-look'
import { usePluginDesk } from './use-plugin-desk'
import type { ThemeLook } from './theme-look'
import type { RegistryPluginEntry } from '@pairlens/shared/registry-types'
import { useThemePluginContext } from '@/hooks/use-theme-plugin'
import {
  HOUSE_THEME_ID,
  shownThemeId,
  themeToKeep,
} from '@/lib/theme/house-theme'
import { themeScope } from '@/lib/theme/theme-scope'

export function ThemeWall({
  entries,
}: {
  /** The themes the store knows about. */
  entries: Array<RegistryPluginEntry>
}) {
  const { t } = useTranslation()
  const desk = usePluginDesk()
  const { resolvedTheme } = useTheme()
  const mode = resolvedTheme === 'light' ? 'light' : 'dark'
  const { activeThemeId, triedThemeId, tryTheme } = useThemePluginContext()
  const looks = useThemeLooks(entries)
  const [pointedId, setPointedId] = useState<string | null>(null)
  const [triedId, setTriedId] = useState<string | null>(null)

  // Whoever leaves has not kept it.
  useEffect(() => () => tryTheme(undefined), [tryTheme])

  const wornId = shownThemeId(activeThemeId)
  // The search can put a theme on and take it off again meanwhile, and what is
  // on the page is what the bar has to be about.
  const trying =
    triedId !== null &&
    triedId !== wornId &&
    triedThemeId === themeToKeep(triedId)
      ? looks?.find((look) => look.id === triedId)
      : undefined

  const back = () => {
    setTriedId(null)
    tryTheme(undefined)
  }
  const putOn = async (look: ThemeLook) => {
    if (look.id === wornId) {
      back()
      return
    }
    if (look.manifest && !(await desk.readyTheme(look.manifest, look.entry))) {
      return
    }
    setTriedId(look.id)
    tryTheme(look.id)
  }
  const keep = () => {
    if (!trying) return
    if (trying.id === HOUSE_THEME_ID) desk.takeOffTheme()
    else if (trying.manifest) desk.keepTheme(trying.manifest)
    setTriedId(null)
  }

  if (!looks) {
    return (
      <div
        aria-hidden
        className="grid grid-cols-[minmax(0,1.32fr)_minmax(0,1fr)] gap-2.5"
      >
        <Skeleton className="h-[478px] rounded-board" />
        <Skeleton className="h-[478px] rounded-board" />
      </div>
    )
  }

  const house = looks.find((look) => look.id === HOUSE_THEME_ID)?.definition
  const shown =
    looks.find((look) => look.id === pointedId) ??
    trying ??
    looks.find((look) => look.id === wornId) ??
    looks.at(0)
  const preview = shown ? themeScope(shown.definition, house, mode) : null

  return (
    <div className="@container/wall">
      <div
        className="grid grid-cols-[minmax(0,1.32fr)_minmax(0,1fr)] gap-2.5 @max-[860px]/wall:grid-cols-[minmax(0,1fr)]"
        onPointerLeave={() => setPointedId(null)}
      >
        {shown && preview ? (
          <div
            style={preview.style}
            className={cn(
              preview.className,
              '@container/look grid h-[478px] grid-rows-[auto_minmax(0,1fr)] gap-2 overflow-hidden rounded-board bg-background px-3.5 pt-[18px] pb-3.5 text-foreground transition-colors duration-300 **:transition-[background-color,color,fill] **:duration-300',
            )}
          >
            <p
              aria-live="polite"
              className="truncate px-1.5 pb-1 text-sm font-medium text-muted-foreground"
            >
              {shown.id === wornId
                ? t('pluginStore.wall.now')
                : t('pluginStore.wall.would', { name: shown.name })}
            </p>
            <BoardInMiniature />
          </div>
        ) : null}

        <div className="grid auto-rows-fr grid-cols-[repeat(auto-fill,minmax(max(150px,15%),1fr))] gap-1.5">
          {looks.map((look) => {
            const scope = themeScope(look.definition, house, mode)
            const worn = look.id === wornId
            return (
              <button
                key={look.id}
                type="button"
                style={scope.style}
                aria-pressed={worn}
                disabled={desk.busyId === look.id}
                onClick={() => void putOn(look)}
                onPointerEnter={(event) => {
                  if (event.pointerType === 'mouse') setPointedId(look.id)
                }}
                onFocus={() => setPointedId(look.id)}
                onBlur={() => setPointedId(null)}
                className={cn(
                  scope.className,
                  'relative flex min-h-[74px] cursor-pointer flex-col justify-between rounded-xl bg-card px-3 pt-[11px] pb-2.5 text-left text-foreground transition-transform duration-150 ease-drop outline-hidden hover:z-1 hover:scale-[1.045] focus-visible:z-1 focus-visible:scale-[1.045] focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.98] motion-reduce:transition-none',
                  trying?.id === look.id && 'ring-2 ring-foreground',
                )}
              >
                <b className="truncate pr-5 font-display text-[15.5px] leading-[1.05] font-semibold tracking-[-0.035em]">
                  {look.name}
                </b>
                <span aria-hidden className="flex gap-1">
                  <i className="h-[18px] flex-[2] rounded-[5px] bg-primary" />
                  <i className="h-[18px] flex-1 rounded-[5px] bg-(--up)" />
                  <i className="h-[18px] flex-1 rounded-[5px] bg-(--down)" />
                </span>
                {worn ? (
                  <Check
                    aria-hidden
                    className="absolute top-[9px] right-[9px] size-[17px]"
                    strokeWidth={3}
                  />
                ) : null}
              </button>
            )
          })}
        </div>
      </div>

      {trying ? (
        <div
          role="status"
          className="pointer-events-none fixed inset-x-0 bottom-[22px] z-40 flex justify-center px-4"
        >
          <div className="pointer-events-auto flex h-16 animate-in items-center gap-2 rounded-[18px] bg-foreground pr-2.5 pl-[22px] font-display text-lg leading-none font-semibold tracking-[-0.03em] whitespace-nowrap text-background duration-300 fade-in slide-in-from-bottom-4 motion-reduce:animate-none">
            <span className="mr-3.5">{trying.name}</span>
            <button
              type="button"
              onClick={keep}
              className="h-11 cursor-pointer rounded-xl bg-primary px-[18px] font-sans text-[15px] font-semibold tracking-normal text-primary-foreground outline-hidden focus-visible:ring-2 focus-visible:ring-background"
            >
              {t('pluginStore.applyTheme')}
            </button>
            <button
              type="button"
              onClick={back}
              className="h-11 cursor-pointer rounded-xl px-[18px] font-sans text-[15px] font-semibold tracking-normal outline-hidden focus-visible:ring-2 focus-visible:ring-background"
            >
              {t('pluginStore.wall.goBack')}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
