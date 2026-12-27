// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The ready-made boards of this page, in the Workspaces menu: each one drawn
 * from its own layout, so you choose by looking and not by guessing what a
 * name stands for. The one on screen says so.
 */
import { Check } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
} from '@pairlens/ui/components/ui/dropdown-menu'
import { cn } from '@pairlens/ui'
import { normalizeInstrumentClass } from '@pairlens/shared/market-ref'

import type { RoutePreset } from '@/lib/workspace-store/catalog'
import type { TerminalLayout } from '@/lib/layout/types'
import { DeskDrawing } from '@/components/workspace-store/desk-drawing'
import { STORE_ASSET_CLASS_FOR } from '@/lib/workspace-store/catalog'
import {
  templateMenuLabel,
  templateTagline,
} from '@/lib/workspace-store/template-labels'
import { boardFor } from '@/lib/layout/default-layout'
import { layoutShape } from '@/lib/layout/retired-defaults'
import { normalizeLayout } from '@/lib/layout/utils'
import { useApplyPreset } from '@/lib/layout/use-apply-preset'
import { useLayout } from '@/lib/layout/context'
import { useWorkspace } from '@/lib/layout/workspace-context'

/** Down the first column, then down the second, the way the arrows walk. */
const TWO_COLUMNS = 'grid grid-flow-col grid-cols-2 gap-x-1'

export function ReadyBoards({
  presets,
}: {
  presets: Record<string, RoutePreset>
}) {
  const { t } = useTranslation()
  const { layout } = useLayout()
  const applyPreset = useApplyPreset()
  const cls = normalizeInstrumentClass(useWorkspace().assetClass)
  const entries = Object.entries(presets)

  // By its panels and their sizes only. What the charts are pinned to differs
  // with the page the board was put on.
  const now = layoutShape(layout)
  const isNow = (board: TerminalLayout | undefined) =>
    board !== undefined && layoutShape(normalizeLayout(board)) === now
  const current = entries.find(
    ([, preset]) => isNow(preset.layout) || isNow(preset.wide),
  )?.[0]

  return (
    <DropdownMenuGroup>
      <DropdownMenuLabel>{t('layout.presets')}</DropdownMenuLabel>
      <div
        className={TWO_COLUMNS}
        style={{
          gridTemplateRows: `repeat(${Math.ceil(entries.length / 2)}, auto)`,
        }}
      >
        {entries.map(([id, preset]) => {
          const here = id === current
          return (
            <DropdownMenuItem
              key={id}
              aria-current={here || undefined}
              onClick={() => applyPreset(id, preset)}
              className={cn('gap-3 p-1.5 pr-2.5', here && 'bg-raised')}
            >
              <DeskDrawing
                layout={boardFor(preset)}
                classes={cls ? [STORE_ASSET_CLASS_FOR[cls]] : []}
                seed={id}
                // `size-` keeps the menu from treating it as an icon.
                className="size-auto w-[104px] shrink-0"
              />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5">
                  <span className="truncate">
                    {templateMenuLabel(t, id, preset.label)}
                  </span>
                  {here ? (
                    <Check className="size-3.5" strokeWidth={2.6} aria-hidden />
                  ) : null}
                </span>
                {preset.tagline ? (
                  <span className="mt-0.5 line-clamp-3 text-xs leading-[1.3] font-normal text-muted-foreground">
                    {templateTagline(t, { id, tagline: preset.tagline })}
                  </span>
                ) : null}
              </span>
            </DropdownMenuItem>
          )
        })}
      </div>
    </DropdownMenuGroup>
  )
}
