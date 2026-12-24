// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The symbol this chart is of, and the way to change it — for THIS chart.
 *
 * The top bar's pair switcher moves the whole board: chart, book, ticket and
 * every other pane reading the page's pair. That is right for a one-chart desk
 * and useless on a Dual/Triple/Quad board, where the second and third charts
 * exist precisely to hold something else. Before this chip they could not: a
 * pane's pair override had no way in, so every chart on a multi-chart board
 * drew the same tape.
 *
 * The rule is the plain one, and the chip states it: the bar changes the
 * board, this changes this chart. Picking a pair here writes the pane's own
 * override (or the workspace variable the pane is bound to, which is the same
 * promise one level up), the pane header badges the pinned symbol, and "Follow
 * the board" hands the pane back.
 */
import { useCallback, useContext, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChevronDown, Link2 } from 'lucide-react'

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@pairlens/ui/components/ui/popover'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@pairlens/ui/components/ui/tooltip'

import type { PickedPair } from '@/components/pair-picker/pair-finder'
import { PairLogo, PairSymbol } from '@/components/pair-picker/pair-avatar'
import { PairFinder } from '@/components/pair-picker/pair-finder'
import { LayoutContext } from '@/lib/layout/context'
import { PaneContext } from '@/lib/layout/pane-context'
import { track } from '@/lib/analytics-events'
import {
  lookupPredictionEvent,
  lookupPredictionOutcome,
} from '@/stores/prediction-directory-store'

/** Prediction keys carry no base or quote, and the directory is what knows. */
function chipAssetClass(pairKey: string): string | undefined {
  return lookupPredictionEvent(pairKey) || lookupPredictionOutcome(pairKey)
    ? 'prediction'
    : undefined
}

/** How many charts are on this board. Zero where there is no board. */
function useChartPaneCount(): number {
  const board = useContext(LayoutContext)
  return useMemo(() => {
    if (!board) return 0
    return board.layout.columns
      .flatMap((column) => column.cells)
      .flatMap((cell) => cell.panes)
      .filter((p) => p.type === 'chart').length
  }, [board])
}

/**
 * Rendered by the chart toolbar. Returns null outside a pane — the phone
 * mounts the chart without one, and there is nothing to pin there.
 */
export function ChartSymbolChip() {
  const { t } = useTranslation()
  const pane = useContext(PaneContext)
  const [open, setOpen] = useState(false)
  const chartCount = useChartPaneCount()

  const resolved = pane?.resolvedPair ?? null
  const source = pane?.pairSource ?? null
  const pinned = source === 'override' || source === 'variable'

  const pick = useCallback(
    (value: PickedPair) => {
      if (!pane) return
      if (pane.boundVariableName) pane.setVariableValue(value)
      else pane.setPaneOverride('active-pair', value)
      track('chart_pane_pair_pinned', {
        scope: pane.boundVariableName ? 'variable' : 'pane',
      })
      setOpen(false)
    },
    [pane],
  )

  const handleFollowBoard = useCallback(() => {
    pane?.clearPaneOverride('active-pair')
    setOpen(false)
  }, [pane])

  if (!pane || !resolved) return null
  // One chart that follows the board is of what the page is of, and the price
  // over it says so in 42px. The chip earns its place once there is a second
  // chart, or once this one was pointed somewhere else.
  if (!pinned && chartCount < 2) return null

  const [base = '', quote = ''] = resolved.pairKey.split('-')
  const assetClass = chipAssetClass(resolved.pairKey)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger
          render={
            <PopoverTrigger
              render={
                <button
                  type="button"
                  // `shrink-0`: on a four-chart board the toolbar runs out
                  // of room, and what a chart is OF is the last thing that
                  // may be given up — squeezed with the rest it collapsed
                  // to a bare chevron.
                  className="flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-pick px-2 text-[13px] font-medium outline-hidden select-none hover:bg-well focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-raised"
                  aria-label={t('chart.symbolChip.aria')}
                />
              }
            />
          }
        >
          <PairLogo
            base={base}
            quote={quote}
            assetClass={assetClass}
            market={resolved.market}
            size="xs"
          />
          <PairSymbol
            symbol={resolved.pairKey}
            assetClass={assetClass}
            className="min-w-0 max-w-28 text-xs font-semibold tracking-[-0.01em]"
          />
          {pinned && (
            // The one thing a glance has to answer on a four-chart board:
            // which of these still follows the bar above them.
            <span className="rounded-[5px] bg-well px-1.5 text-[11.5px] leading-[18px] text-muted-foreground">
              {t('chart.symbolChip.pinnedBadge')}
            </span>
          )}
          <ChevronDown className="size-3 shrink-0 text-muted-foreground" />
        </TooltipTrigger>
        <TooltipContent>{t('chart.symbolChip.tooltip')}</TooltipContent>
      </Tooltip>

      <PopoverContent align="start" className="w-80 gap-0 p-0">
        <PairFinder
          className="max-h-[400px] p-2"
          onPick={pick}
          startMarket={resolved.market}
        />

        <div className="px-3 pb-3 text-[12.5px] leading-snug text-muted-foreground">
          {source === 'variable' ? (
            <p className="flex items-center gap-1.5">
              <Link2 aria-hidden className="size-3.5" />
              {t('chart.symbolChip.boundTo', {
                variable: pane.boundVariableLabel ?? pane.boundVariableName,
              })}
            </p>
          ) : pinned ? (
            <button
              type="button"
              className="flex cursor-pointer items-center gap-1.5 transition-colors hover:text-foreground"
              onClick={handleFollowBoard}
            >
              <Link2 aria-hidden className="size-3.5" />
              {t('chart.symbolChip.followBoard')}
            </button>
          ) : (
            <p>{t('chart.symbolChip.followingBoard')}</p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
