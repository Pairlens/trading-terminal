// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The money an NFT order is paid in.
 *
 * Both chains the ticket signs on pay in ether: a sweep sends ETH, an offer
 * stands in WETH, and a listing asks for ETH. A collection priced in dollars
 * looks the same on the ladder, and an offer of "5" on it would be five ether
 * for a five dollar item. So the ticket stands down for those until it can pay
 * in what the collection asks for.
 *
 * Undefined is a price that has not loaded yet, which is not a reason to
 * refuse anything.
 */
export function pricedInOtherMoney(currency: string | undefined): boolean {
  return currency !== undefined && !/^w?eth$/i.test(currency)
}
