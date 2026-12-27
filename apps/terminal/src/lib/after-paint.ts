// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0

/** A page nobody sees draws no frames, and the work still has to happen. */
const NO_FRAME_MS = 120

/**
 * Runs `work` once what is on screen now has been drawn.
 *
 * For a press that builds a whole board: the button answers in the next frame,
 * and the building starts after it. In one go, the button would only answer
 * when the board is done. Returns a function that calls it off.
 */
export function afterPaint(work: () => void): () => void {
  let done = false
  const run = () => {
    if (done) return
    done = true
    clearTimeout(waiting)
    work()
  }
  const waiting = setTimeout(run, NO_FRAME_MS)
  // The frame callback runs before the drawing, a task posted from it after.
  requestAnimationFrame(() => setTimeout(run, 0))
  return () => {
    done = true
    clearTimeout(waiting)
  }
}
