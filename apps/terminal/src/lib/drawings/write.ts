// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What somebody writes in a drawing: the text of a note, or the name of a
 * line. The computer types it on the chart, the phone in a sheet below it.
 */
import type {
  ChartCommand,
  DrawingObject,
} from '@pairlens/fast-financial-charts/types'

type Note = Extract<DrawingObject, { type: 'text' | 'callout' }>

/** Words are all there is to it. Any other drawing can have a name. */
export const isNote = (drawing: DrawingObject): drawing is Note =>
  drawing.type === 'text' || drawing.type === 'callout'

/** What is in the field to begin with. A new note says nothing of its own. */
export const wordsOf = (drawing: DrawingObject, isNew: boolean): string =>
  (isNote(drawing) ? !isNew && drawing.content : drawing.label) || ''

/** What to tell the chart once somebody is done, or nothing. */
export function commandForWords(
  drawing: DrawingObject,
  before: string,
  written: string,
): ChartCommand | null {
  const { id } = drawing
  const next = written.trim()
  if (isNote(drawing) && next === '') {
    // Nothing to read, so nothing that could be found again.
    return { type: 'removeDrawing', payload: { id } }
  }
  if (next === before) return null
  return {
    type: 'updateDrawing',
    payload: {
      id,
      patch: isNote(drawing) ? { content: next } : { label: next || undefined },
    },
  }
}
