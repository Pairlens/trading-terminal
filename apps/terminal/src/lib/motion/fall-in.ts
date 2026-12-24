// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** A title whose letters (`[data-letter]`) fall in one after another and land. */
import { prefersReducedMotion } from './reduced-motion'

const LETTER_MS = 640
const EACH_MS = 72

/** Resolves when the last letter has hit the ground. */
export async function fallIn(title: Element, delay = 0): Promise<void> {
  if (prefersReducedMotion()) return
  const letters = [...title.querySelectorAll('[data-letter]')]
  letters.forEach((letter, i) => {
    const side = i % 2 ? 1 : -1
    letter.animate(
      [
        {
          transform: `translateY(-3.6em) rotate(${side * 24}deg)`,
          easing: 'cubic-bezier(.5,0,.9,.6)',
        },
        {
          transform: 'translateY(0) scale(1.22, .62)',
          offset: 0.46,
          easing: 'cubic-bezier(.2,.7,.4,1)',
        },
        {
          transform: `translateY(-.2em) scale(.94, 1.1) rotate(${side * -4}deg)`,
          offset: 0.68,
          easing: 'ease-in',
        },
        { transform: 'scale(1.07, .93)', offset: 0.86 },
        { transform: 'none' },
      ],
      { duration: LETTER_MS, delay: delay + i * EACH_MS, fill: 'backwards' },
    )
  })
  const hit = delay + (letters.length - 1) * EACH_MS + LETTER_MS * 0.46
  await new Promise((done) => setTimeout(done, hit))
}

/** Whoever stands on that ground feels it. */
export function nod(element: Element | null | undefined): void {
  if (!element || prefersReducedMotion()) return
  element.animate(
    [
      { transform: 'none' },
      { transform: 'rotate(1.6deg) translateY(10px)', offset: 0.35 },
      { transform: 'rotate(-.5deg)', offset: 0.7 },
      { transform: 'none' },
    ],
    { duration: 620, easing: 'ease-out' },
  )
}
