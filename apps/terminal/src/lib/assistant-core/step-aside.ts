// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * When the assistant's window covers most of what it is about to show, the
 * window moves next to it. A window that covers a corner of a chart stays
 * where it is: moving it would be the bigger surprise.
 */
import type { AssistantWindowPosition } from '@/stores/assistant-store'
import { useAssistantStore } from '@/stores/assistant-store'

type Rect = { left: number; top: number; right: number; bottom: number }

const GAP = 14
/** Past this share of the target, it cannot be read any more. */
const TOO_MUCH = 0.45

const between = (low: number, high: number) => Math.max(0, high - low)

/** Where the window goes, or null when it can stay. */
export function asidePosition(
  frame: Rect,
  target: Rect,
  screenWidth: number,
): AssistantWindowPosition | null {
  const covered =
    between(
      Math.max(frame.left, target.left),
      Math.min(frame.right, target.right),
    ) *
    between(
      Math.max(frame.top, target.top),
      Math.min(frame.bottom, target.bottom),
    )
  const size =
    between(target.left, target.right) * between(target.top, target.bottom)
  if (size === 0 || covered / size < TOO_MUCH) return null

  const width = frame.right - frame.left
  if (target.right + GAP + width <= screenWidth - 8) {
    return { x: target.right + GAP, y: frame.top }
  }
  if (target.left - GAP - width >= 68) {
    return { x: target.left - GAP - width, y: frame.top }
  }
  return null
}

export function stepAsideFor(target: HTMLElement): void {
  const { isOpen, setWindowPosition } = useAssistantStore.getState()
  const frame = document.querySelector<HTMLElement>('.assistant-window')
  if (!isOpen || !frame) return
  const from = frame.getBoundingClientRect()
  const to = asidePosition(
    from,
    target.getBoundingClientRect(),
    window.innerWidth,
  )
  if (!to) return
  setWindowPosition(to)
  // It is placed by its offset, so the way there is drawn from the old spot.
  frame.animate(
    [{ translate: `${from.left - to.x}px 0` }, { translate: '0 0' }],
    { duration: 500, easing: 'cubic-bezier(.3,1.12,.4,1)' },
  )
}
