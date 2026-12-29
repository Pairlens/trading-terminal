// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The compared pairs in the row of names on the chart. Each says what the axis
 * says about it: how far it has moved, or its price on an axis of prices.
 */
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useClearCompare } from './use-clear-compare'
import { useComparedLines } from './use-compared-lines'
import { useLineMoves } from './use-line-moves'
import type { ReactNode, RefObject } from 'react'
import type { Chart } from '@pairlens/fast-financial-charts/types'

import type { ChartEvents } from '@/components/terminal/indicators/chart-readings'
import { ChartName } from '@/components/terminal/chart-name'
import {
  useOptionalChartActions,
  useOptionalChartConfig,
} from '@/lib/chart-terminal-context'
import { useChartText } from '@/hooks/use-chart-text'
import { formatMove } from '@/lib/format-move'
import {
  formatChartPrice,
  formatPredictionChartPrice,
} from '@/lib/format-price'

export function useCompareNames(
  chartRef: RefObject<Chart | null>,
  events: ChartEvents,
): Array<ReactNode> {
  const { t } = useTranslation()
  const config = useOptionalChartConfig()
  const actions = useOptionalChartActions()
  const clear = useClearCompare('chart')
  const lines = useComparedLines()
  const own = useChartText(false)
  const { moves } = useLineMoves({
    chartRef,
    events,
    lines,
    underPointer: true,
  })

  const drawn = config?.chartSeries ?? []
  // Nothing else is there yet: the chart still shows its own candles.
  if (drawn.length < 2) return []
  const moved = config?.compareScaleMode === 'indexed'

  const names = lines.flatMap(({ id, name, color, kind, chance }) => {
    if (drawn.every((series) => series.id !== id)) return []
    const move = moves.get(id)
    // The axis is the first line's, and so is a market cap.
    const price = chance
      ? formatPredictionChartPrice
      : kind === 'main'
        ? own.value
        : formatChartPrice
    return [
      <ChartName
        key={id}
        label={name}
        color={color}
        value={
          !move ? '' : moved ? formatMove(move.percent) : price(move.close)
        }
        solid={kind === 'looked'}
        removeByFinger
        remove={
          kind === 'added' && actions
            ? {
                label: t('chart.compare.remove', { name }),
                run: () => actions.removeCompareSymbol(id),
              }
            : undefined
        }
      />,
    ]
  })
  const added = lines.filter(({ kind }) => kind === 'added')
  // The toolbar has a button for it. A phone has no toolbar, and taking three
  // off one by one is three small targets.
  if (added.length < 2 || !actions) return names
  return [
    ...names,
    <button
      key="clear"
      type="button"
      className="pointer-events-auto hidden h-7 cursor-pointer items-center gap-1 rounded-pick bg-card/82 px-2 text-[13px] font-medium text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-hidden pointer-coarse:flex"
      onClick={(event) => {
        event.stopPropagation()
        clear()
      }}
    >
      <X className="size-3" />
      {t('indicators.picker.clearAll')}
    </button>,
  ]
}
