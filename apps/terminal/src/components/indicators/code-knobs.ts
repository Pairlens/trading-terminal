// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Numbers you can drag, inside the code.
 *
 * The default of every input and the settings of a strategy are drawn as solid
 * blocks. Dragging one sideways types the new number into the document, so
 * undo, saving and everything that reads the code just work. A press without a
 * drag puts the cursor there, as anywhere else.
 */
import type * as StateModule from '@codemirror/state'
import type * as ViewModule from '@codemirror/view'
import type { DecorationSet, EditorView } from '@codemirror/view'
import type { Extension } from '@codemirror/state'
import type { ScriptKnob } from '@/lib/indicators/script-knobs'
import { knobChange, readKnobs, stepKnob } from '@/lib/indicators/script-knobs'

/** How far the pointer goes for one step of the number. */
export const PIXELS_PER_STEP = 7

type Modules = {
  view: typeof ViewModule
  state: typeof StateModule
}

export function codeKnobs(
  { view: { Decoration, EditorView: View }, state: { StateField } }: Modules,
  options: { title: () => string; onDragged: () => void },
): Extension {
  const decorate = (source: string): DecorationSet =>
    Decoration.set(
      [...readKnobs(source).knobs.values()]
        .filter((knob) => typeof knob.value === 'number')
        .map((knob) =>
          Decoration.mark({
            class: 'cm-knob',
            attributes: { 'data-knob': knob.id, title: options.title() },
          }).range(knob.from, knob.to),
        ),
      true,
    )

  const field = StateField.define<DecorationSet>({
    create: (state) => decorate(state.doc.toString()),
    update: (marks, tr) =>
      tr.docChanged ? decorate(tr.newDoc.toString()) : marks,
    provide: (self) => View.decorations.from(self),
  })

  return [
    field,
    View.domEventHandlers({
      mousedown(event, view) {
        const hit = (event.target as Element).closest<HTMLElement>('.cm-knob')
        if (!hit?.dataset.knob || event.button !== 0 || event.shiftKey) {
          return false
        }
        event.preventDefault()
        drag(view, hit.dataset.knob, event.clientX, options.onDragged)
        return true
      },
    }),
  ]
}

function drag(
  view: EditorView,
  id: string,
  startX: number,
  onDragged: () => void,
): void {
  const knob = readKnobs(view.state.doc.toString()).knobs.get(id)
  if (typeof knob?.value !== 'number') return
  const start = knob.value
  // A value written past the end keeps its place as the end of this drag.
  const from: ScriptKnob = {
    ...knob,
    max: knob.max === undefined ? undefined : Math.max(knob.max, start),
  }
  let moved = false
  // The block under the pointer is redrawn with every step, so the drag lives
  // on the window and not on the block.
  const root = document.documentElement
  const move = (event: PointerEvent) => {
    const steps = Math.round((event.clientX - startX) / PIXELS_PER_STEP)
    if (!moved && steps === 0) return
    if (!moved) root.dataset.scrubbing = ''
    moved = true
    const next = stepKnob(from, start, event.shiftKey ? steps * 10 : steps)
    const change = knobChange(view.state.doc.toString(), id, next)
    if (change) view.dispatch({ changes: change, userEvent: 'input.drag' })
  }
  const stop = () => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', stop)
    delete root.dataset.scrubbing
    if (moved) onDragged()
  }
  const up = (event: PointerEvent) => {
    stop()
    if (moved) return
    const at = view.posAtCoords({ x: event.clientX, y: event.clientY })
    if (at !== null) view.dispatch({ selection: { anchor: at } })
    view.focus()
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', stop)
}
