// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0

/** A price for a person to read, with enough of it left on a small one. */
export function priceText(price: number): string {
  if (price >= 1000) return price.toFixed(2)
  if (price >= 1) return price.toFixed(4)
  if (price <= 0) return '0'
  // Four digits that say something, however many zeros come first.
  const zeros = Math.floor(-Math.log10(price))
  return price.toFixed(Math.min(20, zeros + 4))
}
