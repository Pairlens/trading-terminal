// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The market or venue you picked flies into its place at the top, the one that
 * says what you are looking at, while the sheet goes down behind it.
 */
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'

const FLIGHT_MS = 440

export function flyToChip(
  from: HTMLElement,
  fill: string,
  to: 'pair' | 'venue' = 'pair',
): void {
  if (prefersReducedMotion()) return
  const chip = document.querySelector<HTMLElement>(
    `.pl-top [data-move="${to}"]`,
  )
  if (!chip) return
  const a = from.getBoundingClientRect()
  const b = chip.getBoundingClientRect()
  if (b.width === 0) return

  const flyer = document.createElement('div')
  flyer.setAttribute('aria-hidden', 'true')
  Object.assign(flyer.style, {
    position: 'fixed',
    zIndex: '70',
    overflow: 'hidden',
    pointerEvents: 'none',
    background: fill,
  })
  const face = from.querySelector<HTMLElement>('[data-glide-face]')
  const coin = face?.cloneNode(true) as HTMLElement | undefined
  if (coin && face) {
    const at = face.getBoundingClientRect()
    Object.assign(coin.style, {
      position: 'absolute',
      left: '0',
      top: '0',
      transformOrigin: '0 0',
    })
    flyer.append(coin)
    coin.animate(
      [
        { transform: `translate(${at.left - a.left}px,${at.top - a.top}px)` },
        { transform: `translate(10px,10px) scale(${26 / at.width})` },
      ],
      {
        duration: FLIGHT_MS,
        easing: 'cubic-bezier(.5,0,.15,1)',
        fill: 'forwards',
      },
    )
  }
  document.body.append(flyer)
  const box = (r: DOMRect, radius: number, background: string) => ({
    background,
    left: `${r.left}px`,
    top: `${r.top}px`,
    width: `${r.width}px`,
    height: `${r.height}px`,
    borderRadius: `${radius}px`,
  })
  // It lands as the chip it becomes, whatever colour it left in.
  const landed = getComputedStyle(chip).backgroundColor
  flyer.animate([box(a, 20, fill), box(b, 14, landed)], {
    duration: FLIGHT_MS,
    easing: 'cubic-bezier(.5,0,.15,1)',
    fill: 'forwards',
  }).onfinish = () => {
    flyer.remove()
    chip.animate(
      [
        { transform: 'scale(1.1,.88)' },
        { transform: 'scale(.97,1.05)', offset: 0.5 },
        { transform: 'none' },
      ],
      { duration: 260, easing: 'ease-out' },
    )
  }
}
