// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Writing in a drawing on the phone: a field in the sheet, and the words on
 * the chart as they are typed. Not a field on the chart: iOS zooms the page
 * into any that is smaller than 16px, and never back.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { BigButton } from '../primitives/phone-kit'
import type { RefObject } from 'react'
import type {
  Chart,
  DrawingObject,
} from '@pairlens/fast-financial-charts/types'

import type { ChartEvents } from '@/components/terminal/indicators/chart-readings'
import { useWordsPlace } from '@/components/terminal/drawings/use-words-place'
import { commandForWords, isNote, wordsOf } from '@/lib/drawings/write'

const placeholderOf = (drawing: DrawingObject): string =>
  isNote(drawing) ? 'chart.drawing.typeHere' : 'chart.drawing.nameIt'

export function WordsFace({
  chartRef,
  events,
  drawing,
  isNew,
  words,
  onWords,
  onDone,
}: {
  chartRef: RefObject<Chart | null>
  events: ChartEvents
  drawing: DrawingObject
  /** It was put there a moment ago and says nothing of its own. */
  isNew: boolean
  words: string
  onWords: (words: string) => void
  onDone: () => void
}) {
  const { t } = useTranslation()
  const [before] = useState(() => wordsOf(drawing, isNew))
  const fieldRef = useRef<HTMLInputElement>(null)
  const { id } = drawing
  const placeholder = t(placeholderOf(drawing))

  // In the same breath as the press that led here, or iOS shows no keyboard.
  useLayoutEffect(() => fieldRef.current?.focus({ preventScroll: true }), [])

  // The drawing went away under it: undone, or by the assistant.
  useEffect(
    () =>
      events.subscribe((event) => {
        if (event.type !== 'drawingsChange') return
        if (!event.payload.drawings.some((one) => one.id === id)) onDone()
      }),
    [events, id, onDone],
  )

  const finish = (written: string) => {
    const command = commandForWords(drawing, before, written)
    if (command) chartRef.current?.executeCommand(command)
    onDone()
  }

  return (
    <form
      className="pl-desk-face"
      onSubmit={(event) => {
        event.preventDefault()
        finish(words)
      }}
    >
      <input
        aria-label={placeholder}
        autoComplete="off"
        className="h-16 w-full min-w-0 bg-transparent font-display text-[40px] font-semibold tracking-[-0.055em] text-foreground caret-[var(--draw)] outline-none placeholder:text-raised placeholder:opacity-100"
        enterKeyHint="done"
        onChange={(event) => onWords(event.target.value)}
        placeholder={placeholder}
        ref={fieldRef}
        spellCheck={false}
        value={words}
      />
      <div className="flex gap-2">
        <BigButton
          className="w-auto"
          onClick={() => finish(before)}
          type="button"
        >
          {t('mobile.drawing.cancel')}
        </BigButton>
        <BigButton
          className="flex-1 bg-(--draw) text-(--draw-ink)"
          type="submit"
        >
          {t('mobile.drawing.done')}
        </BigButton>
      </div>
    </form>
  )
}

/** The same words where they are going to be. */
export function WordsOnChart({
  chartRef,
  events,
  drawing,
  words,
  onPlace,
}: {
  chartRef: RefObject<Chart | null>
  events: ChartEvents
  drawing: DrawingObject
  words: string
  /** How far down the chart they are, in px. */
  onPlace: (y: number) => void
}) {
  const { t } = useTranslation()
  const ref = useRef<HTMLDivElement>(null)
  useWordsPlace(chartRef, events, drawing.id, ref)
  useLayoutEffect(() => {
    const box = ref.current
    if (box) onPlace(box.offsetTop)
  }, [onPlace])
  return (
    <div
      aria-hidden
      className="draw-words pl-draw-words"
      data-empty={words === '' || undefined}
      ref={ref}
    >
      {words || t(placeholderOf(drawing))}
    </div>
  )
}
