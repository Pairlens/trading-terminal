// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Keeps the line somebody reads where it is while something above it grows:
 * an answer under a block further up, or a drawing that takes its place.
 *
 * Browsers do that by themselves, except for Safari's engine before 27, which
 * is also what the desktop app runs in on an older Mac and on Linux.
 */
const byItself = () => CSS.supports('overflow-anchor', 'auto')

/** What is made of lines. Anything else is held by its upper edge. */
const OF_LINES = '.rs-follow-up, .rs-reply, .rs-answer'
/** Somebody who is still moving the page does not see that it moved. */
const MOVING_MS = 120

/** The upmost of `boxes` that is on the screen, or the first line of it. */
function firstBelow(
  boxes: Iterable<Element>,
  edge: number,
): HTMLElement | null {
  let first: { box: HTMLElement; top: number } | null = null
  for (const box of boxes) {
    if (!(box instanceof HTMLElement) || box.matches('.rs-question')) continue
    const { top, bottom, height } = box.getBoundingClientRect()
    if (height === 0 || bottom <= edge) continue
    if (!first || top < first.top) first = { box, top }
  }
  if (!first) return null
  const { box, top } = first
  return (
    (top < edge && box.matches(OF_LINES)
      ? firstBelow(box.children, edge)
      : null) ?? box
  )
}

/** What a report is made of. In one column its sides stand between the rest. */
function boxesOf(report: HTMLElement): Iterable<Element> {
  const main = report.querySelector('.rs-main')
  if (!main) return []
  return getComputedStyle(main).display === 'contents'
    ? report.querySelectorAll('.rs-main > *, .rs-side > *')
    : main.children
}

/** Where it is on the page, however far that is scrolled or it is animated. */
function placeOf(element: HTMLElement): number {
  let place = 0
  for (
    let at: HTMLElement | null = element;
    at;
    at = at.offsetParent as HTMLElement | null
  )
    place += at.offsetTop
  return place
}

/**
 * The `ref` of a report. A ref, because it has to watch the page before any
 * effect does: the page is put right first, and then goes where it goes.
 */
export function keepsPlace(
  report: HTMLElement | null,
): (() => void) | undefined {
  const scroller = report?.closest('.rs')
  if (!report || !scroller || byItself()) return
  let held: { line: HTMLElement; at: number } | null = null
  let ours = scroller.scrollTop
  let moved = 0
  const hold = () => {
    const line =
      scroller.scrollTop > 0
        ? firstBelow(boxesOf(report), scroller.getBoundingClientRect().top)
        : null
    held = line && { line, at: placeOf(line) }
  }
  const onScroll = () => {
    // Ours is told later, when the page may have grown again already.
    if (Math.abs(scroller.scrollTop - ours) <= 1) return
    ours = scroller.scrollTop
    moved = performance.now()
    hold()
  }
  const sizes = new ResizeObserver(() => {
    const way = held?.line.isConnected ? placeOf(held.line) - held.at : 0
    if (Math.abs(way) >= 1 && performance.now() - moved > MOVING_MS) {
      scroller.scrollTop += way
      ours = scroller.scrollTop
    }
    hold()
  })
  sizes.observe(report)
  scroller.addEventListener('scroll', onScroll, { passive: true })
  return () => {
    sizes.disconnect()
    scroller.removeEventListener('scroll', onScroll)
  }
}
