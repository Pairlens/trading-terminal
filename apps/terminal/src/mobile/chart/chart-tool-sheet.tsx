// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the row under the chart opens: every drawing tool, or the indicators.
 *
 * Two sheets that take turns and never travel at the same time as the one of
 * Watchlist and Trade, because a tab that opens closes this first. The tools
 * go up to the price. The indicators stop halfway: what is picked in there is
 * drawn on the candles above it, and seeing that is the point.
 *
 * It stays in the DOM once it was opened, so it can leave the way it came.
 */
import { Suspense, memo, useCallback, useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { PRESS } from '../primitives/press'
import { listenForPull } from '../stage/sheet-pull'
import { useKeyboardInset } from '../lib/use-keyboard-inset'
import { useDrawingSlots } from './use-drawing-slots'
import type { CSSProperties, ReactNode } from 'react'
import { lazyChunk } from '@/lib/lazy-chunk'

const DrawingToolsPanel = lazyChunk(() => import('./drawing-tools-sheet'))
const MobileIndicators = lazyChunk(() => import('./indicators-sheet'))

export type ChartToolSheetView = 'tools' | 'indicators'

export default memo(function ChartToolSheet({
  view,
  onClose,
  onSetup,
}: {
  /** Which one is open, if any. */
  view: ChartToolSheetView | null
  onClose: () => void
  /** Open the settings of an indicator, on the chart. */
  onSetup: (id: string) => void
}) {
  return (
    <>
      <Sheet onClose={onClose} open={view === 'tools'} view="tools">
        <DrawingTools onClose={onClose} />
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

function DrawingTools({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const { promote } = useDrawingSlots()
  return (
    <>
      <header className="flex flex-none items-center gap-2 px-4 pt-2.5 pb-1.5">
        <h1 className="min-w-0 flex-1 truncate font-display text-[40px] leading-[1.1] font-bold tracking-[-0.055em]">
          {t('mobile.chart.draw')}
        </h1>
        <button
          aria-label={t('mobile.shell.dismiss')}
          className="pl-press flex size-11 flex-none items-center justify-center rounded-[12px] bg-well"
          onClick={onClose}
          type="button"
          {...PRESS}
        >
          <X size={21} />
        </button>
      </header>
      <div className="pl-pane-scroll min-h-0 flex-1 px-4 pb-4">
        <DrawingToolsPanel onClose={onClose} onPick={promote} />
      </div>
    </>
  )
}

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
      aria-label={
        view === 'tools'
          ? t('mobile.chart.drawingTools')
          : t('chart.toolbar.indicators')
      }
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
