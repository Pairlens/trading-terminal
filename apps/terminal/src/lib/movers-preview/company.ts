// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What can be said about a company without a broker who quotes it. */
import type { CompanyFundamentals } from '@pairlens/shared/instrument-types'

/**
 * About what a share costs: all of it, divided by how many there are. Only for
 * the dot between the lowest and the highest price of a year, and never as a
 * figure, because it is as old as the size of the company. With two kinds of
 * shares it comes out wrong, and then it lies outside of that year.
 */
export function roughPrice({
  marketCap,
  sharesOutstanding: shares,
  week52High: high,
  week52Low: low,
}: Pick<
  CompanyFundamentals,
  'marketCap' | 'sharesOutstanding' | 'week52High' | 'week52Low'
>): number | null {
  if (!marketCap || !shares || !high || !low) return null
  const price = marketCap / shares
  return price >= low * 0.97 && price <= high * 1.03 ? price : null
}
