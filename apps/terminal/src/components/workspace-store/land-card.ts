// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A desk you just shared leaves the dialog and lands on the wall.
 *
 * `card` is the preview it had in the dialog. A copy of it flies to where the
 * real card is, and the others make room. Without motion the card is simply
 * there.
 */
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'

const nextFrame = () =>
  new Promise<void>((done) => requestAnimationFrame(() => done()))

export async function landCard(
  card: HTMLElement | null,
  id: string,
  wall: HTMLElement | null,
): Promise<void> {
  if (!card || !wall || prefersReducedMotion()) return

  const from = card.getBoundingClientRect()
  if (from.width === 0) return
  const places = new Map<string, DOMRect>()
  for (const el of wall.querySelectorAll<HTMLElement>('[data-desk]')) {
    places.set(el.dataset.desk ?? '', el.getBoundingClientRect())
  }
  const flying = card.cloneNode(true) as HTMLElement
  Object.assign(flying.style, {
    position: 'fixed',
    zIndex: '60',
    margin: '0',
    left: `${from.left}px`,
    top: `${from.top}px`,
    width: `${from.width}px`,
    height: `${from.height}px`,
    transformOrigin: '0 0',
    pointerEvents: 'none',
  })
  document.body.appendChild(flying)

  try {
    // The wall draws the new card on the next render.
    let target: HTMLElement | null = null
    for (let frame = 0; frame < 20 && !target; frame++) {
      await nextFrame()
      target = wall.querySelector(`[data-desk="${CSS.escape(id)}"]`)
    }
    if (!target) return
    target.style.visibility = 'hidden'
    const to = target.getBoundingClientRect()

    let i = 0
    for (const el of wall.querySelectorAll<HTMLElement>('[data-desk]')) {
      const was = places.get(el.dataset.desk ?? '')
      if (el === target || !was) continue
      const is = el.getBoundingClientRect()
      if (is.top > window.innerHeight) break
      el.animate(
        [
          { translate: `${was.left - is.left}px ${was.top - is.top}px` },
          { translate: '0 0' },
        ],
        {
          duration: 460,
          delay: 60 + i++ * 22,
          easing: 'cubic-bezier(.3,1.25,.4,1)',
          fill: 'backwards',
        },
      )
    }

    await flying.animate(
      [
        { transform: 'none' },
        {
          transform: 'translate(0,-22px) rotate(-3deg) scale(1.03)',
          offset: 0.28,
          easing: 'cubic-bezier(.5,0,.2,1)',
        },
        {
          transform: `translate(${to.left - from.left}px,${to.top - from.top}px) rotate(0) scale(${to.width / from.width})`,
        },
      ],
      { duration: 760, easing: 'ease-out', fill: 'forwards' },
    ).finished
    target.style.visibility = ''
    target.animate([{ scale: '1.035' }, { scale: '.985' }, { scale: '1' }], {
      duration: 300,
      easing: 'ease-out',
    })
  } finally {
    flying.remove()
    wall
      .querySelector<HTMLElement>(`[data-desk="${CSS.escape(id)}"]`)
      ?.style.removeProperty('visibility')
  }
}
