// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One tile per kind of market, in that kind's own colour. Pressing one opens
 * its list out of the tile.
 *
 * Which tiles there are is the desktop Discovery's own answer, so a build or a
 * user that dropped a family has no tile for it. NFTs have no phone panels.
 */
import { memo, useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { openFrom } from '../lib/open-from'
import { useMobileActions, useMobileFocus } from '../mobile-focus-context'
import { PRESS } from '../primitives/press'
import type { MouseEvent } from 'react'
import type { InstrumentClass } from '@pairlens/shared/market-ref'
import { useDiscoverySections } from '@/hooks/use-discovery-sections'
import { assetClassIcon } from '@/lib/asset-class/icons'
import { assetClassVisual } from '@/lib/asset-class/visuals'
import { fitTitle } from '@/lib/fit-title'
import { haptic } from '@/lib/haptics'

export const TILE_ORDER: ReadonlyArray<InstrumentClass> = [
  'spot',
  'stocks',
  'perp',
  'dex',
  'prediction',
  'memecoin',
]

/** The kinds of market this phone can list, in the order they are shown. */
export function useListedClasses(): Array<InstrumentClass> {
  const { sections } = useDiscoverySections()
  return TILE_ORDER.filter((cls) => sections.some((s) => s.id === cls))
}

export const ClassTiles = memo(function ClassTiles() {
  const { t } = useTranslation()
  const { focusedClass } = useMobileFocus()
  const { pushOverlay } = useMobileActions()
  const classes = useListedClasses()

  const open = useCallback(
    (cls: InstrumentClass, event: MouseEvent<HTMLElement>) => {
      haptic('selection')
      openFrom(event.currentTarget)
      pushOverlay(
        cls === 'prediction' ? { kind: 'events' } : { kind: 'markets', cls },
      )
    },
    [pushOverlay],
  )

  // One size for every tile, the one the longest name needs.
  const size = useMemo(() => {
    const width = (Math.min(window.innerWidth, 480) - 40) / 2 - 30
    return Math.min(
      ...classes.map((cls) =>
        fitTitle(t(assetClassVisual(cls).nameKey), {
          size: 25,
          width,
          height: 26,
          leading: 1,
        }),
      ),
    )
  }, [classes, t])

  return (
    <nav
      aria-label={t('mobile.discover.classes')}
      className="grid grid-cols-2 gap-2"
    >
      {classes.map((cls, i) => {
        const Icon = assetClassIcon(cls)
        const { fill, nameKey } = assetClassVisual(cls)
        return (
          <button
            className={cn(
              'pl-press relative flex h-[86px] items-end rounded-2xl px-[15px] pb-[15px] text-left',
              fill,
              i === classes.length - 1 && i % 2 === 0 && 'col-span-2',
            )}
            data-move-tile={cls === focusedClass ? 'on' : ''}
            key={cls}
            onClick={(event) => open(cls, event)}
            type="button"
            {...PRESS}
          >
            <span
              className="min-w-0 truncate py-0.5 font-display leading-none font-bold tracking-[-0.05em]"
              style={{ fontSize: size }}
            >
              {t(nameKey)}
            </span>
            <Icon
              aria-hidden
              className="absolute top-[13px] right-[13px] size-6"
              strokeWidth={2}
            />
          </button>
        )
      })}
    </nav>
  )
})
