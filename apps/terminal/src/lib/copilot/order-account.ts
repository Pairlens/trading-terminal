// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { credentialsForMarket } from '../venues/credential-alias'

/**
 * Which account an assistant order goes to, and in which mode its card starts.
 *
 * An exchange account IS paper or live: a connector signs with the account's
 * mode and never with the one on the order. So the choice on the card has to
 * pick the account. Taking the first account for the venue instead sent orders
 * confirmed as paper to a live account.
 */

type OrderMode = 'paper' | 'live'
type Account = { market: string; mode: OrderMode }

/**
 * Whether this venue is traded from a wallet: a swap, Polymarket, an NFT.
 *
 * The assistant does not place those. A wallet has no paper mode, the card does
 * not say which wallet would sign, and a swap buy is sized in the token spent
 * while the assistant sizes in the token bought. The trade ticket handles all
 * three.
 */
export function tradesFromWallet(
  markets: Array<{ marketId: string; walletChain?: string }>,
  market: string,
): boolean {
  return markets.some((info) => info.marketId === market && !!info.walletChain)
}

/** The account that trades this venue in this mode, or undefined. */
export function accountForOrder<T extends Account>(
  accounts: Array<T>,
  market: string,
  mode: OrderMode,
): T | undefined {
  return credentialsForMarket(accounts, market).find(
    (account) => account.mode === mode,
  )
}

/**
 * Paper, unless every account for the venue is live. Someone with only a live
 * account has nothing for a paper order to go to, and a card that says paper
 * would be the wrong promise.
 */
export function startingOrderMode(
  accounts: Array<Account>,
  market: string,
): OrderMode {
  const own = credentialsForMarket(accounts, market)
  return own.length > 0 && own.every((account) => account.mode === 'live')
    ? 'live'
    : 'paper'
}

/**
 * The mode an order may run in without asking, or null to wait for the person.
 *
 * "Don't ask again" is given for one mode, so it only covers an account of that
 * mode. Paper consent with a live account waits on the card like any other, and
 * so does every order once text from the web is in the conversation.
 */
export function unattendedOrderMode(input: {
  defaultMode: OrderMode
  paperConsent: boolean
  liveConsent: boolean
  readOutside: boolean
  accounts: Array<Account>
  market: string
}): OrderMode | null {
  const { defaultMode, accounts, market } = input
  if (input.readOutside) return null
  const consent =
    defaultMode === 'paper' ? input.paperConsent : input.liveConsent
  if (!consent) return null
  return accountForOrder(accounts, market, defaultMode) ? defaultMode : null
}
