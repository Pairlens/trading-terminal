// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** How the Accounts page writes amounts: in full, the way a statement does. */

export function money(symbol: string, value: number, digits = 2): string {
  return `${symbol}${value.toLocaleString(undefined, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`
}

/** The whole part, and the cents with their separator, to set them smaller. */
export function moneyParts(symbol: string, value: number): [string, string] {
  const parts = new Intl.NumberFormat(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).formatToParts(value)
  const cut = parts.findIndex((part) => part.type === 'decimal')
  const text = (from: number, to?: number) =>
    parts
      .slice(from, to)
      .map((part) => part.value)
      .join('')
  return cut < 0
    ? [`${symbol}${text(0)}`, '']
    : [`${symbol}${text(0, cut)}`, text(cut)]
}

/** A holding's amount: cents for a dollar coin, what matters for the rest. */
export function holdingAmount(amount: number, dollars: boolean): string {
  if (dollars) {
    return amount.toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  }
  return amount.toLocaleString(
    undefined,
    amount >= 1
      ? { maximumFractionDigits: 4 }
      : { maximumSignificantDigits: 4 },
  )
}
