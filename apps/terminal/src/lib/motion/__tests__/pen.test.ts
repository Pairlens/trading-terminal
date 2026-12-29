// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import { holdPen } from '../pen'
import type { Point } from '../light-up'

const RATES = [240, 120, 60, 50, 30, 20, 12, 8, 4]

const swing = (t: number) => (1 - Math.cos(Math.PI * t)) / 2

/** What the hand does while something is drawn, frame by frame. */
function watch(nibAt: (share: number) => Point, ms: number, rate: number) {
  const passed = 1000 / rate
  const hold = holdPen(nibAt(0))
  const frames: Array<{ share: number; nib: Point; hand: Point }> = []
  for (let t = 0; t < 1;) {
    t = Math.min(1, t + passed / ms)
    const share = swing(t)
    const nib = nibAt(share)
    frames.push({ share, nib, hand: hold(nib, share, passed) })
  }
  return frames
}

const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

/** A line across a wide chart. */
const line = (share: number): Point => ({ x: 112 + 1600 * share, y: 300 })

/** Its name is written first, and then the pen goes back to where it starts. */
const lineWithName = (share: number): Point =>
  share < 0.34
    ? { x: 200 + (60 * share) / 0.34, y: 290 }
    : { x: 112 + (905 * (share - 0.34)) / 0.66, y: 300 }

/** Seven lines, each from the left to the right. */
const levels = (share: number): Point => {
  const level = Math.min(6, Math.floor(share * 7))
  return { x: 200 + 700 * (share * 7 - level), y: 100 + 40 * level }
}

describe('the hand that draws', () => {
  test.each(RATES)('is at the end of a quick line, at %i frames', (rate) => {
    for (const { nib, hand } of watch(line, 600, rate))
      expect(apart(nib, hand)).toBeLessThan(1)
  })

  test.each(RATES)('goes along after it wrote a name, at %i frames', (rate) => {
    const frames = watch(lineWithName, 607, rate)
    // Over from the name, and soon there.
    for (const { share, nib, hand } of frames)
      if (share > 0.75) expect(apart(nib, hand)).toBeLessThan(30)
    const end = frames[frames.length - 1]
    expect(apart(end.nib, end.hand)).toBeLessThan(8)
  })

  test.each([240, 120, 60])(
    'goes over from one line to the next, at %i frames',
    (rate) => {
      const frames = watch(levels, 1500, rate)
      const back = frames.flatMap(({ hand }, at) =>
        at > 0 && hand.x < frames[at - 1].hand.x
          ? [frames[at - 1].hand.x - hand.x]
          : [],
      )
      // 700 pixels back, six times, and never in one frame.
      expect(back.length).toBeGreaterThan(12)
      expect(Math.max(...back)).toBeLessThan(200)
    },
  )

  test('takes as long to go over on any screen', () => {
    const halfway = [240, 120, 60].map((rate) => {
      const hold = holdPen({ x: 0, y: 0 })
      const passed = 1000 / rate
      hold({ x: 0, y: 0 }, 0, passed)
      hold({ x: 1, y: 0 }, 0.01, passed)
      let hand = hold({ x: 500, y: 0 }, 0.02, passed)
      let ms = passed
      for (; hand.x < 250; ms += passed)
        hand = hold({ x: 500, y: 0 }, 0.02, passed)
      return ms
    })
    expect(Math.max(...halfway) - Math.min(...halfway)).toBeLessThan(17)
  })
})
