// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The compared pairs in the row of names on the chart. Each says what the axis
 * says about it: how far it has moved, or its price on an axis of prices.
 */
import { useTranslation } from 'react-i18next'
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

  return lines.flatMap(({ id, name, color, kind, chance }) => {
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
}
