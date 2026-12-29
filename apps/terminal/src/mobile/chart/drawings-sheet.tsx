// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Everything that is drawn on the chart, in a sheet under it: the list of the
 * computer, with rows for a finger. The chart stays in view above it, so a
 * drawing that is picked here can be seen there, and its row leads on to the
 * colours and lines.
 */
import { memo, useLayoutEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { useMobileFocus } from '../mobile-focus-context'
import { BigButton } from '../primitives/phone-kit'
import { SheetHead } from './sheet-head'
import { useLiveEvents } from './use-live-events'
import {
  DrawingList,
  DrawingListFoot,
} from '@/components/terminal/drawings/drawing-list'
import { useDrawings } from '@/components/terminal/drawings/use-drawings'
import { useListActions } from '@/components/terminal/drawings/use-list-actions'
import { useChartText } from '@/hooks/use-chart-text'
import { useIsPredictionPair } from '@/hooks/use-prediction-pair'
import { useChartActions, useChartConfig } from '@/lib/chart-terminal-context'

export default memo(function DrawingsSheet({
  open,
  onClose,
  onDraw,
}: {
  open: boolean
  onClose: () => void
  /** To the tools, when there is nothing here yet. */
  onDraw: () => void
}) {
  const { t } = useTranslation()
  const { chartRef } = useChartConfig()
  const { runCommand } = useChartActions()
  const { focusedPair, focusedVenue } = useMobileFocus()
  const { value } = useChartText(useIsPredictionPair(focusedPair, focusedVenue))
  const { drawings, selectedId } = useDrawings(chartRef, useLiveEvents())
  const actions = useListActions(chartRef, drawings)

  // Whoever closes the list is done with what was picked in it. Before the
  // chart is shown again, or the sheet of that drawing comes up for a moment.
  const goesOn = useRef(false)
  useLayoutEffect(() => {
    if (!open) return
    goesOn.current = false
    return () => {
      if (goesOn.current) return
      runCommand({ type: 'selectDrawing', payload: { id: null } })
    }
  }, [open, runCommand])

  return (
    <>
      <SheetHead onClose={onClose} title={t('chart.drawing.list.title')} />
      {drawings.length > 0 ? (
        <>
          <DrawingList
            actions={actions}
            drawings={drawings}
            formatPrice={value}
            onEdit={() => {
              goesOn.current = true
              onClose()
            }}
            phone
            selectedId={selectedId}
          />
          <DrawingListFoot actions={actions} drawings={drawings} phone />
        </>
      ) : (
        <div className="grid gap-4 px-4 pt-1">
          <p className="text-[15px] text-muted-foreground">
            {t('chart.drawing.list.empty')}
          </p>
          <BigButton onClick={onDraw}>{t('mobile.chart.draw')}</BigButton>
        </div>
      )}
    </>
  )
})
