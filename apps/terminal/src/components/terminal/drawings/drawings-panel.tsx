// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** The list of drawings, beside the chart they are on. */
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Kbd } from '@pairlens/ui/components/ui/kbd'

import { DrawingList, DrawingListFoot } from './drawing-list'
import { useDrawings } from './use-drawings'
import { useListActions } from './use-list-actions'
import type { Chart } from '@pairlens/fast-financial-charts/types'
import type { KeyboardEvent, RefObject } from 'react'
import type { ChartEvents } from '@/components/terminal/indicators/chart-readings'
import {
  ChartSide,
  ChartSidePanel,
} from '@/components/terminal/chart-side/chart-side'

type DrawingsPanelProps = {
  open: boolean
  onClose: () => void
  chartRef: RefObject<Chart | null>
  events: ChartEvents
  formatPrice: (value: number) => string
}

export function DrawingsPanel(props: DrawingsPanelProps) {
  return (
    <ChartSide open={props.open} slim>
      <Panel {...props} />
    </ChartSide>
  )
}

function Panel({
  open,
  onClose,
  chartRef,
  events,
  formatPrice,
}: DrawingsPanelProps) {
  const { t } = useTranslation()
  const { drawings, selectedId } = useDrawings(chartRef, events)
  const actions = useListActions(chartRef, drawings)
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (open) closeRef.current?.focus({ preventScroll: true })
    else actions.light(null)
  }, [actions, open])
  useEffect(() => () => actions.light(null), [actions])

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return
    event.preventDefault()
    event.stopPropagation()
    onClose()
  }

  return (
    <ChartSidePanel
      label={t('chart.drawing.list.title')}
      open={open}
      onKeyDown={onKeyDown}
    >
      <header className="draw-list-head">
        <h3>{t('chart.drawing.list.title')}</h3>
        <button
          ref={closeRef}
          type="button"
          aria-label={t('chart.drawing.list.close')}
          onClick={onClose}
        >
          <Kbd>Esc</Kbd>
        </button>
      </header>
      {drawings.length > 0 ? (
        <>
          <DrawingList
            drawings={drawings}
            selectedId={selectedId}
            actions={actions}
            formatPrice={formatPrice}
          />
          <DrawingListFoot drawings={drawings} actions={actions} />
        </>
      ) : (
        <p className="draw-list-none">{t('chart.drawing.list.empty')}</p>
      )}
    </ChartSidePanel>
  )
}
