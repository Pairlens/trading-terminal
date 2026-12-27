// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Whether anything of the terminal lies over a page.
 *
 * A page is a window of the system, so it is on top of every menu, dialog and
 * toast the terminal draws, whatever their z-index. The panel used to keep a
 * list of the things that can open and hide the page for those, and every new
 * kind of window had to remember to be on it. This asks the browser what is on
 * top at a grid of points instead, so there is no list to forget.
 */

export type Box = { left: number; top: number; right: number; bottom: number }

/** Points per side. A 200px menu cannot fall between them in a panel. */
const ACROSS = 7
const DOWN = 9
const EDGE = 4

export function isCovered(
  element: Element,
  box: Box,
  at: (x: number, y: number) => Element | null = (x, y) =>
    document.elementFromPoint(x, y),
): boolean {
  const width = box.right - box.left - EDGE * 2
  const height = box.bottom - box.top - EDGE * 2
  for (let i = 0; i < ACROSS; i++) {
    for (let j = 0; j < DOWN; j++) {
      const hit = at(
        box.left + EDGE + (width * i) / (ACROSS - 1),
        box.top + EDGE + (height * j) / (DOWN - 1),
      )
      if (hit && hit !== element && !element.contains(hit)) return true
    }
  }
  return false
}

/** Everything around an element that cuts off what sticks out of it. */
export function clippersOf(element: Element): Array<Element> {
  const found: Array<Element> = []
  for (
    let parent = element.parentElement;
    parent;
    parent = parent.parentElement
  ) {
    const { overflowX, overflowY } = getComputedStyle(parent)
    if (overflowX !== 'visible' || overflowY !== 'visible') found.push(parent)
  }
  return found
}

/**
 * The part of a page that shows. Cut from below or the right it is a smaller
 * page. Cut from above or the left it cannot be one, because a page starts at
 * its own top corner, so `whole` is false and a still picture takes its place.
 */
export function visiblePart(
  own: Box,
  around: ReadonlyArray<Box>,
): { box: Box; whole: boolean } {
  const box = around.reduce<Box>(
    (inner, outer) => ({
      left: Math.max(inner.left, outer.left),
      top: Math.max(inner.top, outer.top),
      right: Math.min(inner.right, outer.right),
      bottom: Math.min(inner.bottom, outer.bottom),
    }),
    { left: own.left, top: own.top, right: own.right, bottom: own.bottom },
  )
  return {
    box,
    whole: box.left - own.left < 1 && box.top - own.top < 1,
  }
}
