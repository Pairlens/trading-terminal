// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A key goes into its lock.
 *
 * Every dot of what was typed leaves its field and drops through the keyhole.
 * The shackle is open while they arrive and snaps shut on the last one. The
 * saving starts the moment you press: this covers the wait and never adds to
 * it by much. If saving failed, the lock opens and the fields get their dots
 * back.
 *
 * Only the NUMBER of characters is ever read here, never the characters.
 */
import { prefersReducedMotion } from './reduced-motion'
import { middleWithin } from './spread'
import { shake } from './travel'
import type { Point } from './spread'
import { haptic } from '@/lib/haptics'

type Dots = { row: number; at: Array<Point> }

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

/** Where every dot of every filled field is, inside `box`. */
export function dotsOf(
  fields: ReadonlyArray<HTMLInputElement>,
  box: HTMLElement,
): Array<Dots> {
  const pen = document.createElement('canvas').getContext('2d')
  if (!pen) return []
  return fields.map((field, row) => {
    const style = getComputedStyle(field)
    pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
    const step =
      pen.measureText('•').width + (parseFloat(style.letterSpacing) || 0)
    const inset = parseFloat(style.paddingLeft)
    const middle = middleWithin(field, box)
    const left = middle.x - field.offsetWidth / 2 + inset + step / 2
    // A key longer than its field shows only the part that fits.
    const room = Math.floor(
      (field.offsetWidth - inset - parseFloat(style.paddingRight)) / step,
    )
    return {
      row,
      at: Array.from(
        { length: Math.min(field.value.length, room) },
        (_, i) => ({
          x: left + i * step,
          y: middle.y,
        }),
      ),
    }
  })
}

/** Resolves when the last dot is in and the shackle is shut. */
export async function pourInto(
  lock: SVGElement,
  hole: Element,
  layer: HTMLElement,
  fields: ReadonlyArray<HTMLInputElement>,
  dots: ReadonlyArray<Dots>,
): Promise<void> {
  if (prefersReducedMotion() || dots.every((d) => d.at.length === 0)) return
  const to = middleWithin(hole, layer)
  let last = 0

  lock.dataset.open = ''
  lock.animate([{ scale: '1' }, { scale: '1.32' }], {
    duration: 200,
    easing: 'cubic-bezier(.3,1.55,.5,1)',
    fill: 'forwards',
  })
  for (const field of fields) {
    field.style.color = 'transparent'
    field.style.caretColor = 'transparent'
  }

  for (const { row, at } of dots) {
    at.forEach((from, i) => {
      const dot = document.createElement('i')
      dot.className =
        'absolute top-0 left-0 -m-[3px] size-1.5 rounded-full bg-foreground'
      layer.append(dot)
      const bend = {
        x: from.x + (to.x - from.x) * 0.55,
        y: Math.min(from.y, to.y) - 34 - (i % 5) * 9,
      }
      const frames = [0, 0.2, 0.4, 0.6, 0.8, 1].map((time) => {
        const t = time * time * (1.6 - 0.6 * time)
        const u = 1 - t
        const x = u * u * from.x + 2 * u * t * bend.x + t * t * to.x
        const y = u * u * from.y + 2 * u * t * bend.y + t * t * to.y
        return {
          transform: `translate(${x}px, ${y}px) scale(${time < 0.85 ? 1 : 0.6})`,
        }
      })
      // The end nearest to the lock goes first.
      const delay = 20 + row * 36 + (at.length - 1 - i) * (140 / at.length)
      const flight = dot.animate(frames, { duration: 310, delay, fill: 'both' })
      const gone = () => dot.remove()
      flight.finished.then(gone, gone)
      last = Math.max(last, delay + 310)
    })
  }

  const gulp = setInterval(
    () =>
      lock.animate(
        ['0deg', '-7deg', '6deg', '0deg'].map((rotate) => ({ rotate })),
        { duration: 110 },
      ),
    120,
  )
  await wait(last - 20)
  clearInterval(gulp)
  delete lock.dataset.open
  haptic('impact')
  lock.animate(
    [
      { scale: '1.32', translate: '0 0' },
      { scale: '1.5 1.2', translate: '0 4px', offset: 0.35 },
      { scale: '1.26 1.42', translate: '0 -3px', offset: 0.65 },
      { scale: '1.32', translate: '0 0' },
    ],
    { duration: 260, easing: 'ease-out' },
  )
  await wait(30)
}

/** Still saving: the shut lock gives a small tug now and then. */
export function tug(lock: Element): () => void {
  if (prefersReducedMotion()) return () => undefined
  const timer = setInterval(
    () =>
      lock.animate(
        [
          { translate: '0 0' },
          { translate: '0 -3px', offset: 0.3 },
          { translate: '0 1px', offset: 0.6 },
          { translate: '0 0' },
        ],
        { duration: 300, easing: 'ease-out' },
      ),
    620,
  )
  return () => clearInterval(timer)
}

/** It was not saved: the lock opens, and every field has its dots again. */
export function giveBack(
  lock: SVGElement | null,
  fields: ReadonlyArray<HTMLInputElement>,
): void {
  const still = prefersReducedMotion()
  if (lock) {
    for (const animation of lock.getAnimations()) animation.cancel()
    if (!still) {
      lock.dataset.open = ''
      shake(lock)
      setTimeout(() => delete lock.dataset.open, 420)
    }
  }
  haptic('error')
  fields.forEach((field, i) => {
    field.style.color = ''
    field.style.caretColor = ''
    if (still) return
    field.animate(
      [{ clipPath: 'inset(0 0 0 100%)' }, { clipPath: 'inset(0)' }],
      {
        duration: 240,
        delay: i * 50,
        easing: 'cubic-bezier(.2,.8,.2,1)',
        fill: 'backwards',
      },
    )
  })
}
