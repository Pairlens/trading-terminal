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
 * override, the pane header badges the pinned symbol, and "Follow the board"
 * hands the pane back.
 *
 * On a workspace the one chart that shows its pair IS the board's pair: it is
 * the only place to change it that people look at, so picking there takes the
 * book and the ticket along. With a second chart on the same pair it is not
 * clear any more which of them speaks for the board, and a pick moves only the
 * chart it was made on.
 */
import { useCallback, useContext, useEffect, useMemo, useState } from 'react'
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
import { chartsFollowing, chartsOf } from '@/lib/layout/several-charts'
import { useActivePair } from '@/lib/active-pair-context'
import { useAskPairStore } from '@/stores/ask-pair-store'
import { useOptionalWorkspaceVariables } from '@/lib/layout/workspace-variables-context'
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

/** The other charts on this board. Zero where there is no board. */
function useOtherCharts(paneId: string | undefined, variable?: string) {
  const layout = useContext(LayoutContext)?.layout
  return useMemo(() => {
    if (!layout) return { count: 0, onSameVariable: 0 }
    const others = (panes: ReturnType<typeof chartsOf>) =>
      panes.filter((pane) => pane.id !== paneId).length
    return {
      count: others(chartsOf(layout)),
      onSameVariable: variable ? others(chartsFollowing(layout, variable)) : 0,
    }
  }, [layout, paneId, variable])
}

/**
 * Rendered by the chart toolbar. Returns null outside a pane — the phone
 * mounts the chart without one, and there is nothing to pin there.
 */
export function ChartSymbolChip() {
  const { t } = useTranslation()
  const pane = useContext(PaneContext)
  const [open, setOpen] = useState(false)
  const others = useOtherCharts(pane?.paneId, pane?.boundVariableName)
  const { activePair } = useActivePair()
  const variables = useOptionalWorkspaceVariables()?.variables

  const resolved = pane?.resolvedPair ?? null
  const source = pane?.pairSource ?? null
  /** What it would show without a pair of its own, if it would show any. */
  const boardVariable =
    pane?.boundVariableName ?? variables?.find((v) => v.type === 'pair')?.name
  const pinned = source === 'override' && Boolean(boardVariable ?? activePair)
  const speaksForTheBoard = source === 'variable' && others.onSameVariable === 0

  // Just put beside another chart: the first thing to say is what it is of.
  const asked = useAskPairStore(
    (state) => pane !== null && state.paneId === pane.paneId,
  )
  const ready = resolved !== null
  useEffect(() => {
    if (!asked || !ready) return
    useAskPairStore.getState().asked()
    setOpen(true)
  }, [asked, ready])

  const pick = useCallback(
    (value: PickedPair) => {
      if (!pane) return
      if (speaksForTheBoard) pane.setVariableValue(value)
      else pane.setPaneOverride('active-pair', value)
      track('chart_pane_pair_pinned', {
        scope: speaksForTheBoard ? 'variable' : 'pane',
      })
      setOpen(false)
    },
    [pane, speaksForTheBoard],
  )

  const handleFollowBoard = useCallback(() => {
    if (pane && !pane.boundVariableName && boardVariable) {
      pane.setPaneBinding('active-pair', boardVariable)
    } else pane?.clearPaneOverride('active-pair')
    setOpen(false)
  }, [pane, boardVariable])

  if (!pane || !resolved) return null
  // One chart that follows the board is of what the page is of, and the price
  // over it says so in 42px. The chip earns its place once there is a second
  // chart, or once this one was pointed somewhere else.
  if (source === 'global' && others.count === 0) return null

  const [base = ''] = resolved.pairKey.split('-')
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

        {(pinned || source !== 'override') && (
          <div className="px-3 pb-3 text-[12.5px] leading-snug text-muted-foreground">
            {pinned ? (
              <button
                type="button"
                className="flex cursor-pointer items-center gap-1.5 transition-colors hover:text-foreground"
                onClick={handleFollowBoard}
              >
                <Link2 aria-hidden className="size-3.5" />
                {t('chart.symbolChip.followBoard')}
              </button>
            ) : speaksForTheBoard ? (
              <p className="flex items-center gap-1.5">
                <Link2 aria-hidden className="size-3.5" />
                {t('chart.symbolChip.boundTo', {
                  variable: pane.boundVariableLabel ?? pane.boundVariableName,
                })}
              </p>
            ) : (
              <p>{t('chart.symbolChip.followingBoard')}</p>
            )}
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
