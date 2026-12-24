// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The six digits of a sign-in code. They hop while the code is being checked,
 * drop out when it is wrong, and when it is right they jump down and become
 * the loading bar of the next page, a sixth each.
 */
import { prefersReducedMotion } from './reduced-motion'
import { jumpTo, kick, liftOff } from './travel'

const HOP_EVERY_MS = 1000

/** The digits hop one after another, for as long as the check really takes. */
export function hopWhileWaiting(tiles: ReadonlyArray<Element>): () => void {
  if (prefersReducedMotion()) return () => {}
  const hop = () =>
    tiles.forEach((tile, i) =>
      tile.animate(
        [
          { translate: '0 0' },
          { translate: '0 -13px', offset: 0.4 },
          { translate: '0 2px', offset: 0.75 },
          { translate: '0 0' },
        ],
        { duration: 330, delay: i * 55, easing: 'ease-out' },
      ),
    )
  hop()
  const again = setInterval(hop, HOP_EVERY_MS)
  return () => clearInterval(again)
}

/** A wrong code: the digits tip over and fall off the page. */
export function dropOut(tiles: ReadonlyArray<Element>): void {
  if (prefersReducedMotion()) return
  tiles.forEach((tile, i) => {
    const { node } = liftOff(tile)
    const side = i % 2 ? 1 : -1
    void node
      .animate(
        [
          { translate: '0 0', rotate: '0deg' },
          {
            translate: `${side * 7}px -26px`,
            rotate: `${side * 7}deg`,
            offset: 0.3,
            easing: 'cubic-bezier(.5,0,.9,.5)',
          },
          {
            translate: `${side * 34}px ${window.innerHeight * 0.7}px`,
            rotate: `${side * 74}deg`,
          },
        ],
        { duration: 620, delay: i * 26, fill: 'both', easing: 'ease-out' },
      )
      .finished.finally(() => node.remove())
  })
}

/**
 * The digits land in the bar and fill it. The last one only fills its part
 * once `ready` is done, so a full bar means that it really is.
 */
export async function packInto(
  tiles: ReadonlyArray<HTMLElement>,
  bar: HTMLElement,
  fill: HTMLElement,
  ready: Promise<unknown>,
): Promise<void> {
  const parts = tiles.length
  const fillTo = (count: number) => {
    fill.style.width = `${(count / parts) * 100}%`
  }
  if (parts === 0 || prefersReducedMotion()) {
    await ready
    fill.style.width = '100%'
    return
  }
  let landed = 0
  const jumps = tiles.map(async (tile, i) => {
    const jump = jumpTo(tile, bar, {
      ms: 400,
      delay: i * 62,
      lift: 46,
      spin: 0,
      stay: 0,
      slice: [i, parts],
    })
    // Its picture is already on the way.
    tile.style.visibility = 'hidden'
    await jump
    landed += 1
    if (landed === parts) return
    fillTo(landed)
    bar.animate(
      [{ scale: '1 1.7' }, { scale: '1 0.9', offset: 0.6 }, { scale: '1 1' }],
      { duration: 170, easing: 'ease-out' },
    )
  })
  await Promise.all([...jumps, ready])
  fillTo(parts)
  kick(bar, 1.5)
}
