// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A colour that spreads over a card from the place where it started, the way
 * the order button fills, and the letters that jump as its edge passes them.
 */
import { prefersReducedMotion } from './reduced-motion'

export type Point = { x: number; y: number }

const SPREAD_MS = 460

/** The middle of an element inside another one, in the other one's pixels. */
export function middleWithin(element: Element, box: Element): Point {
  const a = element.getBoundingClientRect()
  const b = box.getBoundingClientRect()
  return {
    x: a.left + a.width / 2 - b.left,
    y: a.top + a.height / 2 - b.top,
  }
}

/** Uncover `element` in a circle from a point in it, a lighter tint first. */
export function spreadFrom(element: HTMLElement, { x, y }: Point): void {
  if (prefersReducedMotion()) return
  // Asked twice (as React does in development), it starts over: the colour it
  // ends on is read below, and halfway through it is still the tint.
  for (const before of element.getAnimations()) before.cancel()
  const reach =
    Math.hypot(
      Math.max(x, element.offsetWidth - x),
      Math.max(y, element.offsetHeight - y),
    ) + 20
  element.animate(
    [
      { clipPath: `circle(0px at ${x}px ${y}px)` },
      { clipPath: `circle(${reach}px at ${x}px ${y}px)` },
    ],
    { duration: SPREAD_MS, easing: 'cubic-bezier(.45,.05,.25,1)' },
  )
  const colour = getComputedStyle(element).backgroundColor
  const tint = `color-mix(in srgb, ${colour} 46%, #fff)`
  element.animate(
    [
      { backgroundColor: tint },
      { backgroundColor: tint, offset: 0.3 },
      { backgroundColor: colour },
    ],
    { duration: SPREAD_MS * 1.7, easing: 'ease-out' },
  )
}

/** The letters (`[data-letter]`) of a title jump as the colour gets to them. */
export function jumpLetters(
  title: HTMLElement,
  box: HTMLElement,
  from: Point,
): void {
  if (prefersReducedMotion()) return
  const reach = Math.hypot(box.offsetWidth, box.offsetHeight)
  const up = parseFloat(getComputedStyle(title).fontSize) * 0.62
  for (const letter of title.querySelectorAll('[data-letter]')) {
    const at = middleWithin(letter, box)
    const far = Math.hypot(at.x - from.x, at.y - from.y) / reach
    letter.animate(
      [
        { translate: `0 ${up}px`, rotate: '9deg', opacity: 0 },
        {
          translate: `0 ${-up * 0.2}px`,
          rotate: '-4deg',
          opacity: 1,
          offset: 0.55,
        },
        { translate: '0 0', rotate: '0deg', opacity: 1 },
      ],
      {
        duration: 420,
        delay: 60 + far * SPREAD_MS,
        easing: 'ease-out',
        fill: 'backwards',
      },
    )
  }
}

/** Something drops onto the card and settles. */
export function dropIn(element: Element | null, delay = 0): void {
  if (!element || prefersReducedMotion()) return
  element.animate(
    [
      { translate: '0 -64px', rotate: '-16deg', scale: '.6', opacity: 0 },
      {
        translate: '0 6px',
        rotate: '3deg',
        scale: '1.08 .93',
        opacity: 1,
        offset: 0.58,
      },
      { translate: '0 0', rotate: '0deg', scale: '1' },
    ],
    { duration: 460, delay, easing: 'ease-out', fill: 'backwards' },
  )
}

/** The card closes around one thing in it, which is what stays behind. */
export async function closeAround(
  card: HTMLElement,
  thing: HTMLElement,
): Promise<void> {
  if (prefersReducedMotion()) return
  const { x, y } = middleWithin(thing, card)
  const reach = Math.hypot(card.offsetWidth, card.offsetHeight)
  await card
    .animate(
      [
        { clipPath: `circle(${reach}px at ${x}px ${y}px)` },
        { clipPath: `circle(${thing.offsetWidth * 0.3}px at ${x}px ${y}px)` },
      ],
      {
        duration: 270,
        easing: 'cubic-bezier(.6,0,.7,.4)',
        fill: 'forwards',
      },
    )
    .finished.catch(() => undefined)
}
