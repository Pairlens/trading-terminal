// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the bar does when you press it: the block under the tab you were on
 * stretches over to the new one, the icons make room, and the tab you pressed
 * does one small thing of its own. The star spins, the two trade arrows cross,
 * the candles jump against each other, the bubble squashes and hops, and the
 * compass needle swings until it settles.
 */
import type { MobileTab } from '../mobile-focus-context'
import { prefersReducedMotion } from '@/lib/motion/reduced-motion'

export type BarMeasure = {
  pill: { left: number; width: number; color: string } | null
  icons: Map<string, number>
}

const ICONS = '[data-tab-icon]'

export function measureBar(nav: HTMLElement): BarMeasure {
  const bar = nav.getBoundingClientRect()
  const pill = nav.querySelector<HTMLElement>('.pl-tabs-pill')
  const icons = new Map<string, number>()
  for (const icon of nav.querySelectorAll<HTMLElement>(ICONS)) {
    icons.set(
      icon.dataset.tabIcon ?? '',
      icon.getBoundingClientRect().left - bar.left,
    )
  }
  if (!pill) return { pill: null, icons }
  const box = pill.getBoundingClientRect()
  return {
    pill: {
      left: box.left - bar.left,
      width: box.width,
      color: getComputedStyle(pill).backgroundColor,
    },
    icons,
  }
}

const go = (
  element: Element | null | undefined,
  frames: Array<Keyframe>,
  duration = 460,
): void => {
  element?.animate(frames, {
    duration,
    easing: 'cubic-bezier(.3,.9,.3,1)',
    fill: 'backwards',
  })
}

/** The tab's own icon does its thing. */
export function playTabIcon(nav: HTMLElement, tab: MobileTab): void {
  if (prefersReducedMotion()) return
  const icon = nav.querySelector<HTMLElement>(`[data-tab-icon="${tab}"]`)
  if (!icon) return
  const drawing = icon.firstElementChild
  const parts = [...icon.querySelectorAll('svg *')]
  switch (tab) {
    case 'watchlist':
      go(
        drawing,
        [
          { transform: 'rotate(-150deg) scale(.7)' },
          { transform: 'rotate(14deg) scale(1.28)', offset: 0.6 },
          { transform: 'none' },
        ],
        520,
      )
      return
    case 'trade':
      parts.forEach((part, i) => {
        const side = i < 2 ? 1 : -1
        go(part, [
          { transform: `translateX(${9 * side}px)` },
          { transform: `translateX(${-5 * side}px)`, offset: 0.5 },
          { transform: 'none' },
        ])
      })
      return
    case 'chart': {
      const middle = icon.getBoundingClientRect().left + icon.offsetWidth / 2
      for (const part of parts) {
        const side = part.getBoundingClientRect().left > middle ? -1 : 1
        go(
          part,
          [
            { transform: 'none' },
            { transform: `translateY(${side * 5}px)`, offset: 0.3 },
            { transform: `translateY(${side * -4}px)`, offset: 0.62 },
            { transform: 'none' },
          ],
          560,
        )
      }
      return
    }
    case 'copilot':
      go(
        drawing,
        [
          { transform: 'none' },
          { transform: 'scale(1.35,.6) translateY(5px)', offset: 0.22 },
          { transform: 'scale(.82,1.28) translateY(-7px)', offset: 0.5 },
          { transform: 'scale(1.12,.88)', offset: 0.78 },
          { transform: 'none' },
        ],
        560,
      )
      return
    case 'discover':
      go(
        parts.find((part) => part.tagName !== 'circle'),
        [
          { transform: 'rotate(-250deg)' },
          { transform: 'rotate(38deg)', offset: 0.55 },
          { transform: 'rotate(-18deg)', offset: 0.78 },
          { transform: 'none' },
        ],
        680,
      )
  }
}

/** Walk the block from where it was measured to where it now is. */
export function walkBar(
  nav: HTMLElement,
  tab: MobileTab,
  before: BarMeasure,
): void {
  if (prefersReducedMotion()) return
  const now = measureBar(nav)
  const pill = nav.querySelector<HTMLElement>('.pl-tabs-pill')
  if (pill && before.pill && now.pill) {
    const a = before.pill
    const b = now.pill
    const right = b.left > a.left
    const left = Math.min(a.left, b.left)
    const reach = Math.max(a.left + a.width, b.left + b.width) - left
    pill.animate(
      [
        {
          transform: `translateX(${a.left}px)`,
          width: `${a.width}px`,
          top: '12px',
          height: '52px',
          backgroundColor: a.color,
        },
        {
          transform: `translateX(${right ? a.left + (b.left - a.left) * 0.35 : b.left}px)`,
          width: `${reach * 0.8}px`,
          top: '16px',
          height: '44px',
          backgroundColor: b.color,
          offset: 0.4,
        },
        {
          transform: `translateX(${b.left + (right ? 5 : -5)}px)`,
          width: `${b.width}px`,
          top: '11px',
          height: '54px',
          backgroundColor: b.color,
          offset: 0.74,
        },
        {
          transform: `translateX(${b.left}px)`,
          width: `${b.width}px`,
          top: '12px',
          height: '52px',
          backgroundColor: b.color,
        },
      ],
      { duration: 440, easing: 'ease-out' },
    )
  }
  for (const icon of nav.querySelectorAll<HTMLElement>(ICONS)) {
    const id = icon.dataset.tabIcon ?? ''
    const by = (before.icons.get(id) ?? 0) - (now.icons.get(id) ?? 0)
    if (Math.abs(by) < 0.5) continue
    icon.animate([{ translate: `${by}px 0` }, { translate: '0 0' }], {
      duration: 400,
      easing: 'cubic-bezier(.3,1.4,.45,1)',
    })
  }
  nav
    .querySelectorAll(`[data-tab="${tab}"] .pl-tab-name i`)
    .forEach((letter, i) => {
      letter.animate(
        [
          { transform: 'translateY(22px) rotate(20deg)', opacity: 0 },
          { transform: 'translateY(-4px)', opacity: 1, offset: 0.65 },
          { transform: 'none' },
        ],
        {
          duration: 300,
          delay: 90 + i * 20,
          easing: 'ease-out',
          fill: 'backwards',
        },
      )
    })
  playTabIcon(nav, tab)
}
