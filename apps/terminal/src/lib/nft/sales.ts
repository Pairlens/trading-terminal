// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a collection's own tape says it clears at.
 */
import type { NftSale } from '@pairlens/shared/nft-types'

/** Wrapped ether is ether: the same coin in the form an offer needs. */
export function sameMoney(currency: string): string {
  const ticker = currency.toUpperCase()
  return ticker === 'WETH' ? 'ETH' : ticker
}

/**
 * The average price of the sales, in the money most of them were paid in.
 *
 * A tape mixes currencies: an NFT bought with 5,000 USDC between fifty bought
 * for two ether would put the "average" in the hundreds. The few in other
 * money are left out rather than converted at a rate nobody quoted.
 */
export function averageSale(
  sales: ReadonlyArray<Pick<NftSale, 'price' | 'priceCurrency'>>,
): { price: number; currency: string; count: number } | null {
  const totals = new Map<string, { sum: number; count: number }>()
  for (const sale of sales) {
    const currency = sameMoney(sale.priceCurrency)
    const total = totals.get(currency) ?? { sum: 0, count: 0 }
    totals.set(currency, {
      sum: total.sum + sale.price,
      count: total.count + 1,
    })
  }
  const [top] = [...totals].sort((a, b) => b[1].count - a[1].count)
  if (!top) return null
  const [currency, { sum, count }] = top
  return { price: sum / count, currency, count }
}
