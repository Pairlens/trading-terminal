// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// How the demo changes from one chart into another. The old one stays where it
// was and is taken away: from left to right, the way a chart is read, or by the
// new look, that pours out of the button somebody pressed.
import { reducedMotion } from '@pairlens/design-system/behaviors'
import type { ChartEngine } from '@pairlens/fast-financial-charts'

const SWEEP = 620
const FLOOD = 760
/** Quick to start, gentle to end. */
const pour = (at: number) => 1 - (1 - at) ** 2.6

const running = new WeakMap<HTMLElement, () => void>()

/** A WebGL canvas forgets its picture as soon as it has been shown, so it is
 * painted once more, right before it is copied. The engine has no public way to
 * do that short of a whole PNG. */
function paint(engine: ChartEngine) {
  engine.executeCommand({
    type: 'setViewport',
    payload: engine.getSnapshot().viewport,
  })
  engine['renderFrame']()
}

/** Calls `draw` with 0 to 1 and then `stop`. The first two frames are left out,
 * so the new chart is there before anything of it shows. */
function run(
  box: HTMLElement,
  length: number,
  draw: (at: number) => void,
  stop: () => void,
) {
  let frame = 0
  let skipped = 0
  let started = 0
  const end = () => {
    cancelAnimationFrame(frame)
    running.delete(box)
    stop()
  }
  running.set(box, end)
  const step = (now: number) => {
    if (skipped < 2) {
      skipped += 1
      started = now
    } else {
      const at = (now - started) / length
      if (at >= 1) return end()
      draw(pour(at))
    }
    frame = requestAnimationFrame(step)
  }
  draw(0)
  frame = requestAnimationFrame(step)
}

/** The old chart is wiped off from left to right. Call it just before the chart
 * changes. `box` is the whole demo, `plot` the chart in it. */
export function sweep(
  box: HTMLElement,
  plot: HTMLElement,
  engine: ChartEngine,
  { ground, edge }: { ground: string; edge: string },
) {
  running.get(box)?.()
  if (reducedMotion()) return
  const all = box.getBoundingClientRect()
  const area = plot.getBoundingClientRect()
  const scale = Math.min(2, window.devicePixelRatio || 1)
  const old = document.createElement('canvas')
  const pen = old.getContext('2d')
  if (!pen) return
  old.className = 'charts-wash'
  old.width = Math.round(area.width * scale)
  old.height = Math.round(area.height * scale)
  Object.assign(old.style, {
    left: `${area.left - all.left}px`,
    top: `${area.top - all.top}px`,
    width: `${area.width}px`,
    height: `${area.height}px`,
  })
  pen.scale(scale, scale)
  pen.fillStyle = ground
  pen.fillRect(0, 0, area.width, area.height)
  paint(engine)
  for (const layer of plot.querySelectorAll('canvas')) {
    const { left, top, width, height } = layer.getBoundingClientRect()
    if (width && height)
      pen.drawImage(layer, left - area.left, top - area.top, width, height)
  }
  box.append(old)
  run(
    box,
    SWEEP,
    (at) => {
      const to = (area.width + 6) * at - 3
      pen.clearRect(0, 0, to, area.height)
      pen.fillStyle = edge
      pen.fillRect(to, 0, 3, area.height)
    },
    () => old.remove(),
  )
}

/** The whole demo as it is now, only to look at. */
function photograph(box: HTMLElement, engine: ChartEngine): HTMLElement {
  const old = box.cloneNode(true) as HTMLElement
  old.dataset.old = ''
  old.inert = true
  old.setAttribute('aria-hidden', 'true')
  for (const named of old.querySelectorAll('[id], [name]')) {
    // Two radio buttons of one name cannot both be chosen.
    named.removeAttribute('id')
    named.removeAttribute('name')
  }
  paint(engine)
  const copies = old.querySelectorAll('canvas')
  box.querySelectorAll('canvas').forEach((layer, at) => {
    if (layer.width && layer.height)
      copies[at].getContext('2d')?.drawImage(layer, 0, 0)
  })
  return old
}

/** The new look pours over the old one, out of `from`, a place in the window.
 * Call it just before the look changes. */
export function flood(
  box: HTMLElement,
  engine: ChartEngine,
  from: { x: number; y: number },
  edge: string,
) {
  running.get(box)?.()
  if (reducedMotion()) return
  const old = photograph(box, engine)
  box.before(old)
  // Only what is in the document can be scrolled.
  const scrolled = old.querySelectorAll('.charts-toys-body, .charts-types')
  box
    .querySelectorAll('.charts-toys-body, .charts-types')
    .forEach(({ scrollTop, scrollLeft }, at) =>
      Object.assign(scrolled[at], { scrollTop, scrollLeft }),
    )
  box.dataset.pouring = ''
  const ring = document.createElement('i')
  ring.className = 'charts-ring'
  ring.style.borderColor = edge
  box.after(ring)

  const { left, top, width, height } = box.getBoundingClientRect()
  const x = from.x - left
  const y = from.y - top
  const far = Math.max(
    ...[0, width].flatMap((right) =>
      [0, height].map((bottom) => Math.hypot(right - x, bottom - y)),
    ),
  )
  const stage = box.offsetParent?.getBoundingClientRect() ?? { left: 0, top: 0 }
  run(
    box,
    FLOOD,
    (at) => {
      const size = (far + 8) * at
      box.style.clipPath = `circle(${size}px at ${x}px ${y}px)`
      Object.assign(ring.style, {
        left: `${from.x - stage.left - size}px`,
        top: `${from.y - stage.top - size}px`,
        width: `${size * 2}px`,
        height: `${size * 2}px`,
      })
    },
    () => {
      box.style.clipPath = ''
      delete box.dataset.pouring
      old.remove()
      ring.remove()
    },
  )
}
