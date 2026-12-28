// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * How big Discover's own words are on this phone. The page and the outline it
 * starts with (`boot/`) have to agree on it to the pixel.
 */
import { fitTitle } from '@/lib/fit-title'

/** The widest a phone's column gets. */
const column = () => Math.min(window.innerWidth, 480)

/** The title shares its line with the search key. */
export function discoverTitleSize(title: string): number {
  return fitTitle(title, {
    size: 56,
    width: column() - 90,
    height: 56,
    leading: 1,
  })
}

/** One size for every tile, the one the longest name needs. */
export function tileNameSize(names: Array<string>): number {
  const width = (column() - 40) / 2 - 30
  return Math.min(
    ...names.map((name) =>
      fitTitle(name, { size: 25, width, height: 26, leading: 1 }),
    ),
  )
}
