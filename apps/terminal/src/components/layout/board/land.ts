// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Letting go: the panel flies into its place, and the neighbours feel it land.
 */
import type { Landing } from './hand'
import type { Rect } from './geometry'

/** Spring the panel from where it was in the hand to where it now lives. */
export function landPanel(
  panel: HTMLElement,
  place: Rect,
  { from, thud }: Landing,
  options: { onHit: () => void; onRest: () => void },
): () => void {
  const at = {
    x: from.cx - place.x - place.w / 2,
    y: from.cy - place.y - place.h / 2,
    k: Math.min(1, from.w / place.w, (from.h / place.h) * 1.3),
    r: from.r,
  }
  const speed = { x: from.vx * 0.5, y: 0, k: 0, r: 0 }
  const goal = { x: 0, y: 0, k: 1, r: 0 }
  const paint = () => {
    panel.style.transformOrigin = '50% 50%'
    panel.style.transform = `translate(${at.x}px, ${at.y}px) rotate(${at.r}deg) scale(${at.k})`
  }

  let frame = 0
  let last = performance.now()
  let hit = false
  let resting = 0
  const stop = () => {
    cancelAnimationFrame(frame)
    panel.style.transform = ''
    panel.style.transformOrigin = ''
  }
  const step = (time: number) => {
    const dt = Math.min(0.03, (time - last) / 1000)
    last = time
    // Three small steps: one big one at 30 ms is where a stiff spring breaks.
    for (let i = 0; i < 3; i++) {
      for (const axis of ['x', 'y', 'k', 'r'] as const) {
        speed[axis] +=
          (((goal[axis] - at[axis]) * 420 - speed[axis] * 30) * dt) / 3
        at[axis] += (speed[axis] * dt) / 3
      }
    }
    const far = Math.abs(at.x) + Math.abs(at.y) + Math.abs(1 - at.k) * 200
    if (!hit && far < 26) {
      hit = true
      if (thud) options.onHit()
    }
    resting = far < 0.7 ? resting + 1 : 0
    if (resting > 2) {
      stop()
      options.onRest()
      return
    }
    paint()
    frame = requestAnimationFrame(step)
  }
  paint()
  frame = requestAnimationFrame(step)
  return stop
}

/** Every other panel gives a little, away from where it landed. */
export function thud(surface: HTMLElement, place: Rect, paneId: string): void {
  const box = surface.getBoundingClientRect()
  const cx = box.left + place.x + place.w / 2
  const cy = box.top + place.y + place.h / 2
  for (const element of surface.querySelectorAll<HTMLElement>(
    '[data-pane-id], [data-cell]',
  )) {
    if (element.dataset.paneId === paneId) continue
    const own = element.getBoundingClientRect()
    const dx = own.left + own.width / 2 - cx
    const dy = own.top + own.height / 2 - cy
    const far = Math.hypot(dx, dy)
    if (far < 40) continue
    const give = Math.max(1.2, Math.min(5, 5 - far / 260))
    element.animate(
      [
        { translate: '0 0' },
        {
          translate: `${(dx / far) * give}px ${(dy / far) * give}px`,
          offset: 0.3,
        },
        { translate: '0 0' },
      ],
      {
        duration: 330,
        delay: far / 16,
        easing: 'cubic-bezier(.3,0,.3,1)',
      },
    )
  }
}

/** A name let go in a row slides into its spot, and gives its colour back. */
export function settleName(
  name: HTMLElement,
  surface: HTMLElement,
  from: { cx: number; cy: number },
): void {
  const box = name.getBoundingClientRect()
  const board = surface.getBoundingClientRect()
  name.animate(
    [
      {
        transform: `translate(${from.cx - (box.left - board.left)}px, ${from.cy - (box.top - board.top)}px)`,
        background: 'var(--field-cyan)',
        color: 'var(--ink)',
      },
      { transform: 'none' },
    ],
    { duration: 300, easing: 'cubic-bezier(.24,1.3,.36,1)' },
  )
}
