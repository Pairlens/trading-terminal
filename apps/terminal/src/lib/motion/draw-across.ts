// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * New data comes in from left to right, the way a chart is read: the picture
 * as it was lies on top of the new one and is taken off it behind a line.
 */
import { prefersReducedMotion } from './reduced-motion'

const MS = 780
/** A chart works its lines out off the main thread and draws a frame later. */
const DRAWN_MS = 60

/**
 * Lay a copy of the canvases in `chart` over `area`, which holds it. Call it
 * while they still show the old picture and right after they were drawn: a
 * WebGL canvas is only readable until the browser has shown it. Returns what
 * takes the copy off again.
 */
export function coverWithCopy(
  chart: HTMLElement,
  area: HTMLElement,
): (() => void) | null {
  if (prefersReducedMotion()) return null
  const home = area.getBoundingClientRect()
  const drawn = [...chart.querySelectorAll('canvas')]
    .map((canvas) => ({ canvas, at: canvas.getBoundingClientRect() }))
    .filter(({ canvas, at }) => canvas.width * canvas.height * at.width > 0)
  if (drawn.length === 0) return null
  // The canvases still have the size of the old picture. The chart may have
  // made room for what comes with the new one already.
  const left = Math.min(...drawn.map(({ at }) => at.left))
  const top = Math.min(...drawn.map(({ at }) => at.top))
  const box = {
    left,
    top,
    width: Math.max(...drawn.map(({ at }) => at.right)) - left,
    height: Math.max(...drawn.map(({ at }) => at.bottom)) - top,
  }
  const density = window.devicePixelRatio || 1

  const copy = document.createElement('canvas')
  copy.width = Math.round(box.width * density)
  copy.height = Math.round(box.height * density)
  const pen = copy.getContext('2d')
  if (!pen) return null
  pen.scale(density, density)
  for (const { canvas, at } of drawn) {
    pen.drawImage(
      canvas,
      at.left - box.left,
      at.top - box.top,
      at.width,
      at.height,
    )
  }

  for (const before of area.querySelectorAll('[data-draw-across]')) {
    before.remove()
  }
  const cover = document.createElement('div')
  cover.setAttribute('aria-hidden', 'true')
  cover.dataset.drawAcross = ''
  Object.assign(cover.style, {
    position: 'absolute',
    left: `${box.left - home.left}px`,
    top: `${box.top - home.top}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
    overflow: 'hidden',
    pointerEvents: 'none',
    background: 'var(--card)',
    zIndex: '2',
  })
  Object.assign(copy.style, { width: '100%', height: '100%', display: 'block' })
  const line = document.createElement('i')
  Object.assign(line.style, {
    position: 'absolute',
    inset: '0 auto 0 0',
    width: '2px',
    background: 'var(--primary)',
  })
  cover.append(copy, line)
  area.append(cover)

  return () => {
    window.setTimeout(() => {
      const width = `${box.width}px`
      const timing: KeyframeAnimationOptions = {
        duration: MS,
        easing: 'cubic-bezier(0.45, 0.05, 0.25, 1)',
        fill: 'both',
      }
      // The window over the copy moves right and the copy stays where it is.
      copy.animate(
        [
          { transform: 'translateX(0)' },
          { transform: `translateX(-${width})` },
        ],
        timing,
      )
      cover
        .animate(
          [
            { transform: 'translateX(0)' },
            { transform: `translateX(${width})` },
          ],
          timing,
        )
        .finished.catch(() => undefined)
        .then(() => cover.remove())
    }, DRAWN_MS)
  }
}
