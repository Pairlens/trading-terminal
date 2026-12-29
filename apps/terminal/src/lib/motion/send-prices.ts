// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The prices of a drawing on their way into the order ticket. Each leaves from
 * its own line on the chart and turns into the field it fills, so nobody has to
 * wonder where the numbers in the ticket came from.
 *
 * Only `transform` and `opacity` move, and nothing does for someone who asked
 * for less movement: the fields are filled either way.
 */
import { prefersReducedMotion } from './reduced-motion'
import { kick, liftOff } from './travel'

const MS = 520
/** One after the other, the way they are read. */
const APART = 90
const STEPS = 18
/** How much of its field a price is while it is still a line on the chart. */
const SMALL = 0.32

type Point = { x: number; y: number }

export async function sendPrices(
  ways: ReadonlyArray<{ from: Point | null; to: Element | null }>,
): Promise<void> {
  if (prefersReducedMotion()) return
  await Promise.all(
    ways.map(async ({ from, to }, index) => {
      if (!from || !to) return
      const { node, box } = liftOff(to)
      const dx = from.x - (box.left + box.width / 2)
      const dy = from.y - (box.top + box.height / 2)
      const arc = Math.min(70, Math.hypot(dx, dy) * 0.12)
      const frames: Array<Keyframe> = []
      for (let i = 0; i <= STEPS; i++) {
        const at = i / STEPS
        // Off at once, and slow where it lands.
        const left = Math.pow(1 - at, 3)
        const size = SMALL + (1 - SMALL) * (1 - left)
        frames.push({
          opacity: Math.min(1, at * 6),
          transform: `translate(${dx * left}px, ${dy * left - arc * Math.sin(Math.PI * at)}px) scale(${size})`,
        })
      }
      const options = {
        duration: MS,
        delay: index * APART,
        fill: 'both',
      } as const
      // The field waits for its price.
      const waiting = to.animate([{ opacity: 0 }, { opacity: 0 }], {
        duration: MS + index * APART,
      })
      try {
        await node.animate(frames, options).finished
      } catch {
        // Cancelled on the way: the field has the price already.
      }
      waiting.cancel()
      node.remove()
      kick(to, 0.8)
    }),
  )
}
