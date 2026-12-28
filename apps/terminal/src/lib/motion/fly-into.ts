// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A button that was pressed goes to where it can be found from now on. The big
 * Run on an empty chart becomes the small one in the top bar, so whoever
 * pressed it has seen where Run lives.
 *
 * Both are the same block all the way: the small one grows out of the big
 * one's outline while the big one's words fade. Only `transform` and `opacity`
 * move, because Python starts at the same moment and keeps the page busy.
 */
import { prefersReducedMotion } from './reduced-motion'
import { kick, liftOff } from './travel'

const MS = 560
const STEPS = 20

const nextFrame = () =>
  new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))

const settle = (at: number) => 1 - Math.pow(1 - at, 3)
const swing = (at: number) =>
  at < 0.5 ? 4 * at * at * at : 1 - Math.pow(-2 * at + 2, 3) / 2

/**
 * Call it in the press itself: `from` is about to leave the page. `to` is read
 * two frames later, when the page has answered.
 */
export async function flyInto(
  from: Element | null | undefined,
  to: () => Element | null | undefined,
): Promise<void> {
  if (!from || prefersReducedMotion()) return
  const big = liftOff(from)
  await nextFrame()
  await nextFrame()
  const target = to()
  if (!target) {
    big.node.remove()
    return
  }
  const small = liftOff(target)
  // The big one is on top until its words are gone.
  document.body.append(big.node)
  const hidden = target.animate([{ opacity: 0 }, { opacity: 0 }], {
    duration: MS * 2,
  })

  const a = big.box
  const b = small.box
  const dx = b.left + b.width / 2 - (a.left + a.width / 2)
  const dy = b.top + b.height / 2 - (a.top + a.height / 2)
  const grown: Array<Keyframe> = []
  const shrunk: Array<Keyframe> = []
  for (let i = 0; i <= STEPS; i++) {
    const at = i / STEPS
    // Up at once and over a little later, which is what bends the way.
    const x = dx * swing(at)
    const y = dy * settle(at)
    const size = settle(at)
    const width = a.width + (b.width - a.width) * size
    const height = a.height + (b.height - a.height) * size
    grown.push({
      transform: `translate(${x}px, ${y}px) scale(${width / a.width}, ${height / a.height})`,
    })
    shrunk.push({
      transform: `translate(${x - dx}px, ${y - dy}px) scale(${width / b.width}, ${height / b.height})`,
    })
  }
  const timing: KeyframeAnimationOptions = { duration: MS, fill: 'both' }
  big.node.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: MS * 0.4,
    delay: MS * 0.08,
    fill: 'both',
  })
  try {
    await Promise.all([
      big.node.animate(grown, timing).finished,
      small.node.animate(shrunk, timing).finished,
    ])
  } catch {
    // Cancelled on the way: the one in the bar is there anyway.
  }
  hidden.cancel()
  big.node.remove()
  small.node.remove()
  kick(target, 1.6)
}
