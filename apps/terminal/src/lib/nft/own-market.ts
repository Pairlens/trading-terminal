// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Collections that are bought and sold on a contract of their own.
 *
 * CryptoPunks are older than the token standards the NFT markets settle, so
 * their listings and bids live in the punks contract itself. OpenSea answers
 * with a floor and with sales, and with an empty list for both sides of the
 * book (checked 2026-12-24: floor 28.4 ETH, 0 listings, 0 offers). "Nothing is
 * for sale" would be a false reading of that.
 */
const OWN_MARKET: ReadonlySet<string> = new Set([
  '0xb47e3cd837ddf8e4c57f05d70ab865de6e193bbb',
])

export function hasOwnMarket(contract: string): boolean {
  return OWN_MARKET.has(contract.toLowerCase())
}
