// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Writing on the chart itself, where the words are going to be: the text of a
 * note, or the name of a line. Enter keeps them, Escape leaves them as they
 * were.
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import type { RefObject } from 'react'
import type {
  Chart,
  DrawingObject,
  DrawingPlace,
} from '@pairlens/fast-financial-charts/types'

import type { ChartEvents } from '@/components/terminal/indicators/chart-readings'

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
  const isNote = drawing.type === 'text' || drawing.type === 'callout'
  const [before] = useState(
    () =>
      (isNote ? !isNew && (drawing.content) : drawing.label) || '',
  )
  const [words, setWords] = useState(before)
  const fieldRef = useRef<HTMLInputElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)
  const isDone = useRef(false)
  const id = drawing.id

  const follow = useCallback((place: DrawingPlace | null) => {
    const box = boxRef.current
    if (!box) return
    const at = place?.words
    box.style.visibility = at ? '' : 'hidden'
    if (!at) return
    box.dataset.align = at.align
    box.style.left = `${at.align === 'left' ? at.x : at.align === 'right' ? at.x + at.width : at.x + at.width / 2}px`
    box.style.top = `${at.y + at.height / 2}px`
    box.style.fontSize = `${at.fontSize}px`
    box.style.color = at.color
    box.style.backgroundColor = at.background
  }, [])

  useLayoutEffect(() => {
    const chart = chartRef.current
    chart?.executeCommand({ type: 'writeInDrawing', payload: { id } })
    const answer = chart?.executeCommand({
      type: 'getDrawingPlace',
      payload: { id },
    })
    follow((answer?.result as DrawingPlace | null | undefined) ?? null)
    fieldRef.current?.focus({ preventScroll: true })
    fieldRef.current?.select()
    const stop = events.subscribe((event) => {
      if (event.type === 'drawingPlaceChange' && event.payload) {
        if (event.payload.drawingId === id) follow(event.payload)
      }
    })
    return () => {
      stop()
      chart?.executeCommand({ type: 'writeInDrawing', payload: { id: null } })
    }
  }, [chartRef, events, follow, id])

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
    const next = written.trim()
    const chart = chartRef.current
    if (isNote && next === '') {
      // Nothing to read, so nothing that could be found again.
      chart?.executeCommand({ type: 'removeDrawing', payload: { id } })
    } else if (next !== before) {
      chart?.executeCommand({
        type: 'updateDrawing',
        payload: {
          id,
          patch: isNote ? { content: next } : { label: next || undefined },
        },
      })
    }
    onDone()
  }

  const placeholder = t(
    isNote ? 'chart.drawing.typeHere' : 'chart.drawing.nameIt',
  )
  return (
    <div
      ref={boxRef}
      className="draw-words"
      data-note={isNote || undefined}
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
