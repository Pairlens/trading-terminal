// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Tearing a receipt off its slot.
 *
 * The paper is copied into 25 vertical strips laid over the original. As the
 * tear runs across, each strip lets go in turn and sags from the edge that is
 * still held, so the sheet hangs the way paper does. Once the last one is
 * free the whole sheet falls out of the picture and `next` runs: the ticket
 * underneath is ready as soon as the paper lets go, never after it has landed.
 *
 * Purely decorative. The copies are `aria-hidden`, nothing waits on a frame to
 * do its job, and two timers make sure `next` runs and the copies are removed
 * even if the page is hidden halfway through.
 */

/** Half teeth along a torn edge, matching the zigzag in order-receipt.css. */
const HALF_TEETH = 25
const TEAR_MS = 230

export type Tear = {
  /** Tear it off in one go. */
  go: () => void
  /** Pull it down by this many pixels; it tears as far as you pull. */
  pull: (distance: number) => void
  /** Torn off and still in the hand: follow it. */
  follow: (dx: number, dy: number) => void
  /** Let go of a torn sheet. */
  drop: (vx: number, vy: number) => void
  /** Let go too early: it swings back. */
  back: () => void
  readonly off: boolean
  readonly progress: number
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)
  )
}

export function createTear(
  paper: HTMLElement,
  fromRight: boolean,
  next: () => void,
): Tear {
  const tray = paper.parentElement as HTMLElement
  const slot = tray.previousElementSibling as HTMLElement | null
  const width = paper.offsetWidth
  const height = paper.offsetHeight
  const teeth =
    parseFloat(getComputedStyle(paper).getPropertyValue('--teeth')) || 9
  /** Where the paper tears, just below the slot. */
  const tearY = teeth * 2 + 1
  const box = tray.getBoundingClientRect()

  const layer = document.createElement('div')
  layer.setAttribute('aria-hidden', 'true')
  layer.style.cssText =
    'position:fixed;inset:0;z-index:60;overflow:hidden;pointer-events:none'

  const place = (node: HTMLElement, rect: DOMRect, h: number) => {
    node.style.cssText += `;position:absolute;margin:0;left:${rect.left}px;top:${rect.top}px;width:${rect.width}px;height:${h}px;transform-origin:0 0`
    return node
  }
  const copyInto = (parent: HTMLElement): HTMLElement => {
    const copy = paper.cloneNode(true) as HTMLElement
    copy.removeAttribute('role')
    copy.style.cssText = `position:absolute;left:0;top:0;margin:0;width:${width}px;height:${height}px;animation:none;opacity:1`
    parent.append(copy)
    return copy
  }
  /** The same teeth as the foot, so what stays is the foot of the next one. */
  const toothAt = (x: number): number => {
    const at = (Math.min(x, width - 0.01) / width) * HALF_TEETH
    const tooth = Math.floor(at)
    const share = at - tooth
    const down = tooth % 2 ? 0 : 1
    return tearY - teeth * (1 - (down + (1 - 2 * down) * share))
  }

  const cuts = Array.from({ length: HALF_TEETH + 1 }, (_, i) =>
    Math.round((width * i) / HALF_TEETH),
  )

  // What stays behind in the slot.
  const stub = place(document.createElement('div'), box, tearY)
  stub.style.overflow = 'hidden'
  const stubPaper = copyInto(stub)
  stub.style.clipPath = `polygon(0 0,${width}px 0,${[...cuts]
    .reverse()
    .map((x) => `${x}px ${toothAt(x)}px`)
    .join(',')})`
  const slotCopy = slot
    ? place(
        slot.cloneNode() as HTMLElement,
        slot.getBoundingClientRect(),
        slot.offsetHeight,
      )
    : null

  const sheet = place(document.createElement('div'), box, height)
  const strips = cuts.slice(0, HALF_TEETH).map((x, i) => {
    const node = document.createElement('div')
    const stripWidth = (cuts[i + 1] ?? width) - x
    // A hair of overlap, or the seams show as the sheet bends.
    const overlap = i < HALF_TEETH - 1 ? 3 : 0
    node.style.cssText = `position:absolute;top:0;left:${x}px;width:${stripWidth + overlap}px;height:${height}px;overflow:hidden;transform-origin:0 0;will-change:transform`
    copyInto(node).style.left = `${-x}px`
    sheet.append(node)
    const left = toothAt(x)
    const right = toothAt(cuts[i + 1] ?? width)
    const from = x / width
    const to = (cuts[i + 1] ?? width) / width
    return {
      node,
      width: stripWidth,
      from: fromRight ? 1 - from : from,
      to: fromRight ? 1 - to : to,
      cut: `polygon(0 ${left}px,${stripWidth}px ${right}px,${stripWidth + overlap}px ${right}px,${stripWidth + overlap}px 100%,0 100%)`,
      torn: false,
    }
  })

  if (slotCopy) layer.append(slotCopy)
  layer.append(stub, sheet)
  document.body.append(layer)
  paper.style.opacity = '0'

  const direction = fromRight ? 1 : -1
  const sag = Math.min(38, width * 0.11)
  const heldX = fromRight ? 0 : width

  let mode: 'rest' | 'pull' | 'tear' | 'back' | 'held' | 'fall' = 'rest'
  let progress = 0
  let off = false
  let over = false
  let startedAt = 0
  let lastFrame = 0
  let frame = 0
  let bend = 1
  let x = 0
  let y = 0
  let vx = 0
  let vy = 0
  let angle = 0
  let spin = 0
  let handX = 0
  let handY = 0

  const hang = (at: number) =>
    sag * Math.pow(Math.max(0, progress - at), 1.35) * bend

  const draw = () => {
    for (const strip of strips) {
      const a = hang(strip.from)
      const b = hang(strip.to)
      const torn = progress > Math.min(strip.from, strip.to)
      if (torn !== strip.torn) {
        strip.torn = torn
        strip.node.style.clipPath = torn ? strip.cut : ''
      }
      strip.node.style.transform =
        a || b
          ? `translateY(${a}px) skewY(${Math.atan((b - a) / strip.width)}rad)`
          : ''
    }
    sheet.style.transform =
      mode === 'fall' || mode === 'held'
        ? `translate(${x + width / 2}px,${y + height / 2}px) rotate(${angle}rad) translate(${heldX - width / 2}px,${tearY - height / 2}px) rotate(${((direction * sag) / width) * (1 - bend)}rad) translate(${-heldX}px,${-tearY}px)`
        : ''
  }

  const end = () => {
    if (over) return
    over = true
    cancelAnimationFrame(frame)
    layer.remove()
    if (!off && paper.isConnected) paper.style.opacity = ''
  }

  const letGo = () => {
    if (off) return
    off = true
    progress = 1
    startedAt = performance.now()
    spin = direction * 0.95
    vy = sag * 4.4
    // The slot takes its end of the paper back in and closes.
    stubPaper.animate(
      [{ transform: 'none' }, { transform: `translateY(${-tearY}px)` }],
      { duration: 140, delay: 10, easing: 'ease-in', fill: 'both' },
    )
    slotCopy?.animate(
      [
        { transform: 'none', opacity: 1 },
        { transform: 'scaleY(.2)', opacity: 0 },
      ],
      { duration: 130, delay: 100, easing: 'ease-in', fill: 'both' },
    )
    next()
  }

  const step = (now: number) => {
    if (over) return
    const dt = Math.min(0.032, Math.max(0.001, (now - lastFrame) / 1000))
    const elapsed = Math.max(0, now - startedAt)
    lastFrame = now
    if (mode === 'tear') {
      const share = Math.min(1, elapsed / TEAR_MS)
      progress = Math.max(progress, Math.pow(share, 1.5))
      if (share >= 1) {
        mode = 'fall'
        letGo()
      }
    } else if (mode === 'back') {
      progress = Math.max(0, progress - dt * 5.5)
      if (progress === 0) {
        end()
        return
      }
    } else if (mode === 'held') {
      const near = 1 - Math.exp(-dt * 26)
      const beforeX = x
      const beforeY = y
      x += (handX - x) * near
      y += (handY - y) * near
      vx = (x - beforeX) / dt
      vy = (y - beforeY) / dt
      const lean = Math.max(-0.5, Math.min(0.5, direction * 0.05 + vx * 0.0004))
      angle += (lean - angle) * (1 - Math.exp(-dt * 12))
    } else if (mode === 'fall') {
      vy += 4600 * dt
      x += vx * dt
      y += vy * dt
      angle += spin * dt
    }
    if (off) {
      const t = (now - startedAt) / 1000
      bend = Math.exp(-9 * t) * Math.cos(17 * t)
    }
    draw()
    if (mode === 'fall' && box.top + y - width * 0.3 > window.innerHeight) {
      end()
      return
    }
    frame = requestAnimationFrame(step)
  }

  const run = (into: typeof mode) => {
    mode = into
    startedAt = lastFrame = performance.now()
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(step)
  }

  draw()

  return {
    get off() {
      return off
    },
    get progress() {
      return progress
    },
    go() {
      run('tear')
      // Whatever happens to the drawing, the new ticket comes and the paper goes.
      setTimeout(letGo, TEAR_MS + 30)
      setTimeout(end, 1900)
    },
    pull(distance) {
      if (off || mode === 'back') return
      progress = Math.max(0, Math.min(1, (distance - 8) / 150))
      mode = 'pull'
      draw()
      if (progress >= 1) {
        letGo()
        run('held')
      }
    },
    follow(dx, dy) {
      handX = dx
      handY = dy
    },
    drop(dropX, dropY) {
      vx = dropX
      vy = dropY
      spin = direction * 0.7 + dropX * 0.0012
      mode = 'fall'
      setTimeout(end, 1600)
    },
    back() {
      run('back')
    },
  }
}
