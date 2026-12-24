// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * How wide a price is in the display face, in ems, with the tight setting the
 * hero has. Prices are digits and a handful of signs, so counting is exact
 * enough to size the number by, and nothing has to be measured on a tick.
 */
const DIGIT = 0.565
const THIN = 0.215
const WIDE = 0.8
const OTHER = 0.52

export function priceEms(text: string): number {
  let ems = 0
  for (const letter of text) {
    if (letter >= '0' && letter <= '9') ems += DIGIT
    else if (letter === '.' || letter === ',' || letter === '’') ems += THIN
    else if (letter === '%') ems += WIDE
    else ems += OTHER
  }
  return Math.max(1, Math.round(ems * 1000) / 1000)
}
