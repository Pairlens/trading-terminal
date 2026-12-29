// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Writing on the chart itself, where the words are going to be: the text of a
 * note, or the name of a line. Enter keeps them, Escape leaves them as they
 * were.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useWordsPlace } from './use-words-place'
import type { RefObject } from 'react'
import type {
  Chart,
  DrawingObject,
} from '@pairlens/fast-financial-charts/types'

import type { ChartEvents } from '@/components/terminal/indicators/chart-readings'
import { commandForWords, isNote, wordsOf } from '@/lib/drawings/write'

export function WordsField({
  chartRef,
  events,
  drawing,
  isNew,
  onDone,
}: {
  chartRef: RefObject<Chart | null>
  events: ChartEvents
  drawing: DrawingObject
  /** It was put there a moment ago and says nothing of its own. */
  isNew: boolean
  onDone: () => void
}) {
  const { t } = useTranslation()
  const isText = isNote(drawing)
  const [before] = useState(() => wordsOf(drawing, isNew))
  const [words, setWords] = useState(before)
  const fieldRef = useRef<HTMLInputElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const isDone = useRef(false)
  const id = drawing.id

  useWordsPlace(chartRef, events, id, boxRef)
  useLayoutEffect(() => {
    fieldRef.current?.focus({ preventScroll: true })
    fieldRef.current?.select()
  }, [])

  // The drawing went away under it: undone, or cleared from the list.
  useEffect(
    () =>
      events.subscribe((event) => {
        if (
          event.type === 'drawingsChange' &&
          !event.payload.drawings.some((one) => one.id === id)
        ) {
          isDone.current = true
          onDone()
        }
      }),
    [events, id, onDone],
  )

  const finish = (written: string) => {
    if (isDone.current) return
    isDone.current = true
    const command = commandForWords(drawing, before, written)
    if (command) chartRef.current?.executeCommand(command)
    onDone()
  }

  const placeholder = t(
    isText ? 'chart.drawing.typeHere' : 'chart.drawing.nameIt',
  )
  return (
    <div
      ref={boxRef}
      className="draw-words"
      data-note={isText || undefined}
      // As wide as what is in it.
      data-words={words || placeholder}
    >
      <input
        ref={fieldRef}
        // No wider than what is in it. The words behind it make the room.
        size={1}
        value={words}
        placeholder={placeholder}
        aria-label={placeholder}
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => setWords(event.target.value)}
        onBlur={() => finish(words)}
        onKeyDown={(event) => {
          // An IME confirms its word with Enter too.
          if (event.nativeEvent.isComposing) return
          if (event.key === 'Enter') finish(words)
          else if (event.key === 'Escape') finish(before)
          else return
          event.preventDefault()
          event.stopPropagation()
        }}
        onPointerDown={(event) => event.stopPropagation()}
      />
    </div>
  )
}
