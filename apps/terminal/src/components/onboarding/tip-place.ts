// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Where a section tip goes: beside the thing it talks about, never on top of
 * it unless there is no room anywhere else.
 */
export type Box = { x: number; y: number; w: number; h: number }
export type Corner = 'tl' | 'tr' | 'bl' | 'br'

const GAP = 14
const EDGE = 12
const INSET = 16

const between = (value: number, low: number, high: number) =>
  Math.max(low, Math.min(value, Math.max(low, high)))

/**
 * `corner` is the corner of the tip that touches what it points at, which is
 * drawn sharp, like the tail of a speech bubble. Null when it points at
 * nothing.
 */
export function placeTip(
  target: Box | null,
  tip: { w: number; h: number },
  screen: { w: number; h: number },
  /** Which corner of the target it sits in when it has to go on top of it. */
  inside: Corner = 'br',
): { x: number; y: number; corner: Corner | null } {
  const right = screen.w - tip.w - EDGE
  const bottom = screen.h - tip.h - EDGE
  if (!target) {
    return {
      x: between((screen.w - tip.w) / 2, EDGE, right),
      y: between((screen.h - tip.h) / 2, EDGE, bottom),
      corner: null,
    }
  }
  const alongX = between(target.x, EDGE, right)
  const alongY = between(target.y, EDGE, bottom)
  // Beside it, the corner that points is the one level with it.
  const upper = target.y + Math.min(target.h, tip.h) / 2 <= alongY + tip.h / 2

  const after = target.x + target.w + GAP
  if (after <= right) {
    return { x: after, y: alongY, corner: upper ? 'tl' : 'bl' }
  }
  const before = target.x - GAP - tip.w
  if (before >= EDGE) {
    return { x: before, y: alongY, corner: upper ? 'tr' : 'br' }
  }
  const above = target.y - GAP - tip.h
  if (above >= EDGE) return { x: alongX, y: above, corner: 'bl' }
  const below = target.y + target.h + GAP
  if (below <= bottom) return { x: alongX, y: below, corner: 'tl' }

  return {
    x: between(
      inside.endsWith('l')
        ? target.x + INSET
        : target.x + target.w - tip.w - INSET,
      EDGE,
      right,
    ),
    y: between(
      inside.startsWith('t')
        ? target.y + INSET
        : target.y + target.h - tip.h - INSET,
      EDGE,
      bottom,
    ),
    corner: inside,
  }
}
