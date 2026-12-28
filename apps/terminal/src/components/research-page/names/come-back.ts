// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Whoever pressed a name comes back to the line it stands in, and not to the
 * top of the report.
 */
let left: { place: string; top: number } | null = null

const placeOf = (scroller: HTMLElement) => scroller.dataset.place ?? ''

/** They are on their way to the chart of something named in it. */
export function comeBackTo(name: Element): void {
  const scroller = name.closest<HTMLElement>('.rs')
  left = scroller && { place: placeOf(scroller), top: scroller.scrollTop }
}

/** Where `scroller` starts: where they left it, or at its top. */
export function startOf(scroller: HTMLElement): number {
  // Another screen in between, and they are on a way of their own.
  if (left?.place !== placeOf(scroller)) left = null
  return left?.top ?? 0
}
