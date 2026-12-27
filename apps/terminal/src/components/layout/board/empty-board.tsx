// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A board with nothing on it: one you just made, or one whose last panel was
 * closed.
 *
 * It offers a first panel instead of telling you to go and find one. On a board
 * that came with an arrangement those are its own panels; on one of yours they
 * are what most boards open with.
 */
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Plus } from 'lucide-react'

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@pairlens/ui/components/ui/popover'

import { AddPanel } from '../add-panel'
import { PanePreview, resolvePreviewArchetype } from '../pane-preview'
import type { PlacedCell } from './geometry'
import { canAddPane } from '@/lib/layout/reducer'
import { defaultLayoutOf } from '@/lib/layout/default-layout'
import { isStandalone } from '@/lib/platform'
import { useLayout } from '@/lib/layout/context'
import { usePaneNames } from '@/hooks/use-pane-names'
import { usePaneRegistry } from '@/lib/layout/pane-registry'
import { useWorkspace } from '@/lib/layout/workspace-context'

const FIRST_PANELS = [
  'chart',
  'orderbook',
  'trade-entry',
  'watchlist',
  'movers',
  'news',
]

export function EmptyBoard({ placed }: { placed: PlacedCell }) {
  const { t } = useTranslation()
  const { layout, dispatch } = useLayout()
  const workspace = useWorkspace()
  const nameOf = usePaneNames()
  const defs = usePaneRegistry().getDefinitions()
  const [listOpen, setListOpen] = useState(false)

  const offered = useMemo(() => {
    const own = defaultLayoutOf(workspace)
      .columns.flatMap((column) => column.cells)
      .flatMap((cell) => cell.panes)
      .map((pane) => pane.type)
      .filter((type) => type !== 'empty')
    return [...new Set([...own, ...FIRST_PANELS])]
      .filter(
        (type) =>
          type in defs &&
          !(defs[type].requiresDesktop && !isStandalone) &&
          canAddPane(type, defs, workspace, layout),
      )
      .slice(0, 6)
  }, [defs, workspace, layout])

  const add = (paneType: string, overrides?: Record<string, unknown>) =>
    dispatch({
      type: 'ADD_PANE',
      paneType,
      targetCellId: placed.cell.id,
      overrides,
    })

  return (
    <div
      className="board-frame overflow-y-auto [container-type:size]"
      data-cell={placed.cell.id}
      style={{
        left: placed.x,
        top: placed.y,
        width: placed.w,
        height: placed.h,
      }}
    >
      <div className="mx-auto flex min-h-full w-full max-w-[1040px] flex-col justify-center px-3 py-8">
        <h2 className="font-display text-[clamp(28px,5cqw,52px)] leading-[0.95] font-bold tracking-[-0.06em] text-balance">
          {t('layout.emptyBoard.title')}
        </h2>
        <p className="mt-3 max-w-[52ch] text-[15px] leading-[1.42] text-pretty text-muted-foreground">
          {t('layout.emptyBoard.text')}
        </p>
        <div className="mt-7 grid grid-cols-[repeat(auto-fill,minmax(min(100%,190px),1fr))] gap-2.5 @min-[640px]:grid-cols-3">
          {offered.map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => add(type)}
              className="group/first flex cursor-pointer flex-col rounded-board bg-well p-2.5 text-left outline-hidden transition-[transform,background-color] duration-200 ease-settle hover:-translate-y-1 hover:bg-raised focus-visible:ring-2 focus-visible:ring-ring motion-reduce:hover:translate-y-0"
            >
              <PanePreview
                archetype={resolvePreviewArchetype(defs[type])}
                title={nameOf(type).name}
                className="h-[clamp(118px,19cqh,190px)]"
              />
              <span className="mt-2.5 flex items-center justify-between gap-2 px-1 pb-0.5">
                <span className="truncate font-display text-[16px] leading-tight font-semibold tracking-[-0.03em]">
                  {nameOf(type).name}
                </span>
                <Plus className="size-4 shrink-0 text-muted-foreground transition-colors group-hover/first:text-foreground" />
              </span>
            </button>
          ))}
        </div>
        <Popover open={listOpen} onOpenChange={setListOpen}>
          <PopoverTrigger
            render={
              <button
                type="button"
                className="mt-5 inline-flex h-[42px] w-fit cursor-pointer items-center gap-2 rounded-[12px] bg-solid px-4 text-[14.5px] font-semibold text-solid-foreground outline-hidden transition-colors hover:bg-solid/90 focus-visible:ring-2 focus-visible:ring-ring"
              />
            }
          >
            {t('layout.emptyBoard.all')}
          </PopoverTrigger>
          <PopoverContent
            align="start"
            className="block max-h-[min(640px,calc(var(--available-height)-10px))] w-auto bg-transparent p-0 shadow-none"
          >
            <AddPanel
              onTake={(type, _at, overrides) => {
                setListOpen(false)
                add(type, overrides)
              }}
            />
          </PopoverContent>
        </Popover>
      </div>
    </div>
  )
}
