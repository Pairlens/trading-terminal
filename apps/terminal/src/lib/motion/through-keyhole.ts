// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { prefersReducedMotion } from './reduced-motion'
import { liftOff } from './travel'

const GROW_MS = 620
const FADE_DELAY_MS = 400
const FADE_MS = 300

/**
 * Go in through the keyhole: it grows until it is the whole screen, then
 * clears over the terminal, which was running behind the lock all along.
 *
 * The lock itself is gone at once. What moves is a picture of it that nobody
 * can click, so an unlocked terminal answers from the first moment.
 */
export function throughKeyhole(lock: HTMLElement): void {
  if (prefersReducedMotion() || !lock.isConnected) return
  const { node } = liftOff(lock)
  node.classList.add('entry-still')
  // A password is never part of a picture.
  for (const field of node.querySelectorAll('input')) {
    field.removeAttribute('value')
    field.value = ''
  }
  for (const words of node.querySelectorAll<HTMLElement>('[data-leaves]')) {
    words.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 110,
      fill: 'forwards',
    })
  }
  node
    .querySelector('[data-keyhole]')
    ?.animate([{ transform: 'none' }, { transform: 'scale(9)' }], {
      duration: GROW_MS,
      easing: 'cubic-bezier(.7,0,.3,1)',
      fill: 'forwards',
    })
  const leaving = node.animate([{ opacity: 1 }, { opacity: 0 }], {
    delay: FADE_DELAY_MS,
    duration: FADE_MS,
    fill: 'forwards',
  })
  const remove = () => node.remove()
  leaving.finished.then(remove, remove)
}
