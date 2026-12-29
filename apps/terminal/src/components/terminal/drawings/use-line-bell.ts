// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** "Tell me when the price gets here", for what is drawn on a chart. */
import { useCallback, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type {
  ChartOptions,
  DrawingObject,
} from '@pairlens/fast-financial-charts/types'

import { useChartActions, useChartConfig } from '@/lib/chart-terminal-context'
import { chartBucketMs } from '@/lib/chart-defaults'
import { linesInAlerts } from '@/lib/drawings/follow-alerts'
import { canBeWatched, towardsNow, watchedOf } from '@/lib/drawings/watched'
import { ABOUT, toast } from '@/lib/messages'
import { useNotificationStore } from '@/stores/notification-store'

export type LineBell = { on: boolean; onToggle: () => void }

/** The drawings that somebody hears about, for the sign the chart puts on them. */
export function useDrawingMarks(): ChartOptions['drawingMarks'] {
  const rules = useNotificationStore((s) => s.rules)
  return useMemo(() => {
    const armed = rules.filter(({ enabled }) => enabled !== false)
    return Object.fromEntries(
      [...linesInAlerts(armed).keys()].map((id) => [id, 'bell' as const]),
    )
  }, [rules])
}

/** Null for a drawing without a price that could be reached. */
export function useLineBell(
  pairKey: string,
): (drawing: DrawingObject) => LineBell | undefined {
  const { t } = useTranslation()
  const { market, isTradedAllDay, priceScaleMode, timeframe, chartRef } =
    useChartConfig()
  const { runCommand } = useChartActions()
  const rules = useNotificationStore((s) => s.rules)
  const watched = useMemo(() => linesInAlerts(rules), [rules])

  return useCallback(
    (drawing) => {
      if (!canBeWatched(drawing, isTradedAllDay)) return undefined
      const { id } = drawing
      const on = watched.has(id)
      const onToggle = () => {
        const store = useNotificationStore.getState()
        if (on) {
          store.forgetLine(id)
          toast.info(t('chart.drawing.bell.off'), ABOUT.notifications)
          return
        }
        const patch = towardsNow(drawing, Date.now())
        const line = watchedOf({ ...drawing, ...patch } as DrawingObject, {
          bars: chartRef.current?.data() ?? [],
          step: chartBucketMs(timeframe) || 60_000,
          isLog: priceScaleMode === 'logarithmic',
        })
        if (!line) return
        if (patch) runCommand({ type: 'updateDrawing', payload: { id, patch } })
        store.createLineAlert({ pair: pairKey, market, line })
        toast.success(
          t(
            drawing.type === 'fibonacci'
              ? 'chart.drawing.bell.onLevels'
              : 'chart.drawing.bell.on',
          ),
          ABOUT.notifications,
        )
      }
      return { on, onToggle }
    },
    [
      chartRef,
      isTradedAllDay,
      market,
      pairKey,
      priceScaleMode,
      runCommand,
      t,
      timeframe,
      watched,
    ],
  )
}
