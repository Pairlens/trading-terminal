// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Pulling the sheet of Watchlist and Trade, and the one of a coin.
 *
 * It follows the finger one to one on the way down and resists on the way up,
 * because there is nothing up there. The edge of it can be taken hold of
 * anywhere, a list only once it is at its top: before that, a finger going
 * down is reading.
 *
 * Touch events rather than pointer events, on purpose: a browser that starts
 * scrolling the list cancels the pointer, and `preventDefault` on the first
 * `touchmove` is the one way to say "this one is mine" in time.
 */

/** How far the sheet's edge reaches down, for a finger. */
const EDGE = 78
const SLOP = 7
/** Past this it goes, and so does a quick flick. */
const FAR = 130
const FLICK = 0.55

const HANDS_OFF =
  'input, textarea, select, [contenteditable], [data-no-pull], [role="slider"]'

export function pullLimit(by: number): number {
  return by < 0 ? by * 0.18 : by
}

export function letsGo(by: number, ms: number): boolean {
  return by > FAR || (by > 24 && by / Math.max(1, ms) > FLICK)
}

export function listenForPull(
  sheet: HTMLElement,
  {
    onStart,
    onPull,
    onEnd,
  }: {
    onStart: () => void
    onPull: (by: number) => void
    onEnd: (by: number, gone: boolean) => void
  },
): () => void {
  let start: {
    x: number
    y: number
    at: number
    edge: boolean
    list: HTMLElement | null
  } | null = null
  let pulling = false
  let by = 0

  const begin = (target: EventTarget | null, x: number, y: number) => {
    start = null
    pulling = false
    by = 0
    if (!(target instanceof Element) || target.closest(HANDS_OFF)) return
    const edge = y - sheet.getBoundingClientRect().top < EDGE
    const list = target.closest<HTMLElement>(
      '.pl-pane-scroll, [data-pull-list]',
    )
    start = { x, y, at: performance.now(), edge, list }
  }

  /** True once this finger moves the sheet. */
  const follow = (x: number, y: number): boolean => {
    if (!start) return false
    const dx = x - start.x
    const dy = y - start.y
    if (!pulling) {
      if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return false
      const mine =
        Math.abs(dy) > Math.abs(dx) &&
        (start.edge || (dy > 0 && (start.list?.scrollTop ?? 0) <= 0))
      if (!mine) {
        start = null
        return false
      }
      pulling = true
      start.y = y
      start.at = performance.now()
      onStart()
      return true
    }
    by = pullLimit(dy)
    onPull(by)
    return true
  }

  const end = () => {
    const at = start?.at ?? 0
    const was = pulling
    start = null
    pulling = false
    if (was) onEnd(by, letsGo(by, performance.now() - at))
  }

  const touchStart = (event: TouchEvent) => {
    const touch = event.touches[0]
    if (event.touches.length > 1) {
      end()
      return
    }
    begin(event.target, touch.clientX, touch.clientY)
  }
  const touchMove = (event: TouchEvent) => {
    const touch = event.touches[0]
    if (follow(touch.clientX, touch.clientY) && event.cancelable) {
      event.preventDefault()
    }
  }

  // A narrow window on a computer has a mouse.
  const mouseMove = (event: PointerEvent) => {
    follow(event.clientX, event.clientY)
  }
  const mouseUp = () => {
    window.removeEventListener('pointermove', mouseMove)
    window.removeEventListener('pointerup', mouseUp)
    if (pulling) {
      // The press that ends a pull is not a press on what is under it.
      const swallow = (event: MouseEvent) => {
        event.stopPropagation()
        event.preventDefault()
      }
      window.addEventListener('click', swallow, { capture: true, once: true })
      setTimeout(() => window.removeEventListener('click', swallow, true), 0)
    }
    end()
  }
  const mouseDown = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return
    begin(event.target, event.clientX, event.clientY)
    window.addEventListener('pointermove', mouseMove)
    window.addEventListener('pointerup', mouseUp)
  }

  sheet.addEventListener('touchstart', touchStart, { passive: true })
  sheet.addEventListener('touchmove', touchMove, { passive: false })
  sheet.addEventListener('touchend', end)
  sheet.addEventListener('touchcancel', end)
  sheet.addEventListener('pointerdown', mouseDown)
  return () => {
    sheet.removeEventListener('touchstart', touchStart)
    sheet.removeEventListener('touchmove', touchMove)
    sheet.removeEventListener('touchend', end)
    sheet.removeEventListener('touchcancel', end)
    sheet.removeEventListener('pointerdown', mouseDown)
    window.removeEventListener('pointermove', mouseMove)
    window.removeEventListener('pointerup', mouseUp)
  }
}
