// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A screen grows out of the thing you pressed, and goes back into it.
 *
 * The pressed block says so on its way out (`openFrom(event.currentTarget)`),
 * and the next screen that mounts asks where it came from. Neither knows the
 * other: a screen opened any other way just rises.
 */

/** How long a screen takes to grow. A long list waits for it with the rows
 *  nobody sees yet (`use-filling-in.ts`). */
export const GROW_MS = 420
/** A chunk that is still on its way does not lose the place. */
const KEPT_FOR = 1500

type Opener = { element: HTMLElement; fill: string; at: number }

let opener: Opener | null = null

export function openFrom(element: HTMLElement): void {
  opener = {
    element,
    fill: getComputedStyle(element).backgroundColor,
    at: performance.now(),
  }
}

/** Where the screen that is mounting now came from. */
export function openedFrom(): Pick<Opener, 'element' | 'fill'> | null {
  if (!opener || performance.now() - opener.at > KEPT_FOR) return null
  return opener
}

/**
 * The block as a hole in the screen, or null when it is no longer there to go
 * back to: its list was scrolled away, or its tab is hidden.
 */
export function holeFor(element: HTMLElement, screen: DOMRect): string | null {
  if (!element.isConnected) return null
  const box = element.getBoundingClientRect()
  if (box.width === 0 || box.bottom <= screen.top || box.top >= screen.bottom) {
    return null
  }
  const px = (n: number) => `${Math.max(0, Math.round(n))}px`
  return `inset(${px(box.top - screen.top)} ${px(screen.right - box.right)} ${px(
    screen.bottom - box.bottom,
  )} ${px(box.left - screen.left)} round ${getComputedStyle(element).borderTopLeftRadius})`
}

export const WHOLE_SCREEN = 'inset(0px 0px 0px 0px round 0px)'
