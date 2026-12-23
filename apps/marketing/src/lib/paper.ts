// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** The torn bottom edge of a sheet of paper, as a clip-path with `teeth`
 * points. The receipt in the design system has its own; this is for sheets of
 * another width. */
export function tear(teeth: number): string {
  const points = Array.from({ length: teeth * 2 + 1 }, (_, index) => {
    const x = 100 - (index * 50) / teeth
    return `${x.toFixed(2)}% ${index % 2 ? 100 : 0}%`
  })
  return `polygon(0 0, ${points.join(', ')})`
}
