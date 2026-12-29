// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the row under the chart opens: every drawing tool, what is drawn on the
 * chart, or the indicators.
 *
 * Three sheets that take turns and never travel at the same time as the one of
 * Watchlist and Trade, because a tab that opens closes this first. The tools
 * go up to the price. The two others stop halfway: what is picked in them is
 * seen on the chart above, and seeing that is the point.
 *
 * It stays in the DOM once it was opened, so it can leave the way it came.
 */
import { Suspense, memo, useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { listenForPull } from '../stage/sheet-pull'
import { useKeyboardInset } from '../lib/use-keyboard-inset'
import type { CSSProperties, ReactNode } from 'react'
import { lazyChunk } from '@/lib/lazy-chunk'

const DrawingToolsPanel = lazyChunk(() => import('./drawing-tools-sheet'))
const DrawingsSheet = lazyChunk(() => import('./drawings-sheet'))
const MobileIndicators = lazyChunk(() => import('./indicators-sheet'))

export type ChartToolSheetView = 'tools' | 'drawings' | 'indicators'

const LABEL_KEY: Record<ChartToolSheetView, string> = {
  tools: 'mobile.chart.drawingTools',
  drawings: 'chart.drawing.list.open',
  indicators: 'chart.toolbar.indicators',
}

export default memo(function ChartToolSheet({
  view,
  onView,
  onSetup,
}: {
  /** Which one is open, if any. */
  view: ChartToolSheetView | null
  onView: (view: ChartToolSheetView | null) => void
  /** Open the settings of an indicator, on the chart. */
  onSetup: (id: string) => void
}) {
  const onClose = useCallback(() => onView(null), [onView])
  const onDraw = useCallback(() => onView('tools'), [onView])
  return (
    <>
      <Sheet onClose={onClose} open={view === 'tools'} view="tools">
        <DrawingToolsPanel onClose={onClose} open={view === 'tools'} />
      </Sheet>
      <Sheet onClose={onClose} open={view === 'drawings'} view="drawings">
        <DrawingsSheet
          onClose={onClose}
          onDraw={onDraw}
          open={view === 'drawings'}
        />
      </Sheet>
      <Sheet onClose={onClose} open={view === 'indicators'} view="indicators">
        <MobileIndicators
          onClose={onClose}
          onSetup={onSetup}
          open={view === 'indicators'}
        />
      </Sheet>
    </>
  )
})

function Sheet({
  view,
  open,
  onClose,
  children,
}: {
  view: ChartToolSheetView
  open: boolean
  onClose: () => void
  children: ReactNode
}) {
  const { t } = useTranslation()
  const ref = useRef<HTMLElement | null>(null)
  const [opened, setOpened] = useState(open)
  if (open && !opened) setOpened(true)
  // Entering needs one frame at the bottom; leaving needs none.
  const [up, setUp] = useState(false)
  if (!open && up) setUp(false)
  useEffect(() => {
    if (!open) return
    const frame = requestAnimationFrame(() => setUp(true))
    return () => cancelAnimationFrame(frame)
  }, [open])

  const keyboard = useKeyboardInset(open && view === 'indicators')

  const drop = useCallback(() => {
    const sheet = ref.current
    if (!sheet) return
    sheet.style.transition = ''
    sheet.style.translate = ''
  }, [])
  useEffect(() => {
    const sheet = ref.current
    if (!sheet || !open) return
    const stop = listenForPull(sheet, {
      onStart: () => {
        sheet.style.transition = 'none'
      },
      onPull: (by) => {
        sheet.style.translate = `0 ${by}px`
      },
      onEnd: (_, gone) => {
        drop()
        if (gone) onClose()
      },
    })
    return () => {
      stop()
      drop()
    }
  }, [open, onClose, drop])

  if (!opened) return null
  return (
    <section
      aria-label={t(LABEL_KEY[view])}
      className="pl-tool-sheet"
      data-keyboard={keyboard > 0 ? '' : undefined}
      data-up={up ? '' : undefined}
      data-view={view}
      inert={!open || undefined}
      ref={ref}
      style={{ '--pl-keyboard': `${keyboard}px` } as CSSProperties}
    >
      <div aria-hidden className="pl-grip" />
      <Suspense fallback={null}>{children}</Suspense>
    </section>
  )
}
