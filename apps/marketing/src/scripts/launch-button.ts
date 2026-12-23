// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Launch in browser is one button on Home, with two places to be: next to the
// first words, and in the top bar further down the page. There are two elements,
// one of them is always hidden, and when they take over from each other in sight
// the new one starts where the old one was. The styles are in home.css.
import { reducedMotion } from '@pairlens/design-system/behaviors'

export type Holder = 'hero' | 'bar'

/** The top bar is this tall. */
const BAR = 72
/** Scrolling back under the bar by less than this does not count. */
const SLACK = 8

/** Who has the button. `place` is the bar's `data-bar`, and `top` and `bottom`
 * are where the button of the hero is on the screen. */
export function holderOf(
  now: Holder,
  place: string | undefined,
  { top, bottom }: { top: number; bottom: number },
): Holder {
  if (place === undefined) return 'hero'
  if (bottom <= 0) return 'bar'
  // Without the bar over it, the hero shows its own.
  if (place !== 'in') return 'hero'
  return top >= (now === 'hero' ? BAR - SLACK : BAR) ? 'hero' : 'bar'
}

/** Where an element is on the page, whatever is moving it. */
function topOf(element: HTMLElement): number {
  const above = element.offsetParent
  return element.offsetTop + (above instanceof HTMLElement ? topOf(above) : 0)
}

function fly(to: HTMLElement, from: DOMRect) {
  const here = to.getBoundingClientRect()
  const x = from.left - here.left
  const y = from.top - here.top
  const wide = from.width / here.width
  const tall = from.height / here.height
  const start = `translate(${x}px, ${y}px) scale(${wide}, ${tall})`
  // Above the bar until it has landed.
  const shared = { transformOrigin: '0 0', zIndex: 11 }
  to.animate(
    [
      { ...shared, transform: start },
      { ...shared, transform: 'none' },
    ],
    // `--ease-settle`
    { duration: 520, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
  )
}

function watch(header: HTMLElement, hero: HTMLElement, bar: HTMLElement) {
  const buttons = { hero, bar }
  const stop = new AbortController()
  let now: Holder = 'hero'

  const follow = () => {
    const top = topOf(hero) - scrollY
    const bottom = top + hero.offsetHeight
    const next = holderOf(now, header.dataset.bar, { top, bottom })
    if (next === now) return
    const [old, taking] = [buttons[now], buttons[next]]
    now = next
    const from = old.getBoundingClientRect()
    const focused = document.activeElement === old
    for (const animation of old.getAnimations()) animation.cancel()
    header.toggleAttribute('data-launch', next === 'bar')
    if (focused) taking.focus({ preventScroll: true })
    const inSight = from.bottom > 0 && bottom > 0 && top < innerHeight
    if (inSight && !reducedMotion()) fly(taking, from)
  }

  // The bar moves on its own as well, for somebody with a keyboard.
  const observer = new MutationObserver(follow)
  observer.observe(header, { attributeFilter: ['data-bar'] })
  addEventListener('scroll', follow, { passive: true, signal: stop.signal })
  addEventListener('resize', follow, { signal: stop.signal })
  follow()
  return () => {
    observer.disconnect()
    stop.abort()
  }
}

/** Starts it on a page that has both buttons. */
export function startLaunchButton(): (() => void) | undefined {
  const header = document.querySelector<HTMLElement>('.pds-header')
  const bar = header?.querySelector<HTMLElement>('.site-launch-back')
  const hero = document.querySelector<HTMLElement>(
    '[data-launch-terminal="hero"]',
  )
  if (header && bar && hero) return watch(header, hero, bar)
}
