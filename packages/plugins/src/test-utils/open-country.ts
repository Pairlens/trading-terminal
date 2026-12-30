// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { whyNot } from '../venue-countries'

/**
 * A country where this venue takes orders. No country has them all: Bitvavo is
 * for Europe, and half of the others are closed there.
 */
export function openCountryFor(market: string): string {
  const open = ['CL', 'NL'].find((country) => whyNot(market, country) === null)
  if (!open) throw new Error(`${market} is closed in Chile and in Holland`)
  return open
}
