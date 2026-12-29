// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The hand and the nib of its pen. The nib is where the line ends, so the hand
 * is there too. Only where one line ends and the next one starts somewhere
 * else is the pen lifted, and then the hand goes over instead of being there.
 *
 * How many frames a machine manages must not show. A quick line on a slow
 * machine goes as far in one frame as a lift does, so a lift is told by the
 * pace: much further than the pen went a moment ago, for the same share.
 */
import type { Point } from './light-up'

/** One frame, where the numbers below come from. */
const FRAME_MS = 1000 / 60
/** Nearer than this and nobody sees that it was lifted. */
const LIFTED = 28
const QUICKER = 2.5
/** What is left after a frame of the way it still has to go. */
const LEFT = 0.78

/** How many frames of a usual screen went by in this time. */
export const framesIn = (ms: number): number => ms / FRAME_MS

const apart = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y)

/**
 * Tell it where the nib is, how much is drawn (0 to 1) and how long ago it was
 * told before. It answers where the hand is.
 */
export function holdPen(from: Point) {
  let hand = from
  let nib: Point | null = null
  let drawn = 0
  /** How far it goes for a share of the drawing. */
  let pace: number | null = null

  return (next: Point, share: number, ms: number): Point => {
    if (!nib) {
      hand = next
    } else {
      const far = apart(next, nib)
      const now = share > drawn ? far / (share - drawn) : pace
      const isLifted =
        far > LIFTED && pace !== null && now !== null && now > pace * QUICKER
      const start = isLifted ? nib : next
      const left = LEFT ** framesIn(ms)
      // Still on its way over from the last lift, or on its way from now on.
      const behind = {
        x: hand.x - nib.x + start.x - next.x,
        y: hand.y - nib.y + start.y - next.y,
      }
      hand = { x: next.x + behind.x * left, y: next.y + behind.y * left }
      pace = now
    }
    nib = next
    drawn = share
    return hand
  }
}
