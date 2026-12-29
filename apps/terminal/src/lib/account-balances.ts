// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Reading what an account holds, and telling "nothing" from "no answer".
 *
 * An exchange that did not respond used to come back as an empty list, which
 * wiped the balances on screen: the account looked empty, and the position
 * size limit, a share of the portfolio, stopped applying to a portfolio of
 * zero. So a read either replaces the records or leaves them alone.
 */
import { isAccountKeyError } from '@pairlens/market-engine/errors'
import type { NormalizedBalance } from '@pairlens/market-engine/types'
import type { AccountNews } from '@/lib/orders/account-orders'

import i18n from '@/lib/i18n'
import { toast } from '@/lib/messages'
import {
  clearBalancesForScope,
  hasBalancesFor,
  upsertBalance,
} from '@/stores/balances-store'

export async function loadBalances({
  read,
  scope,
  market,
  venue,
}: {
  read: () => Promise<unknown>
  /** Where the records land in the store. */
  scope: string
  market: string
  /**
   * The venue as the user knows it, for the notice when it does not answer.
   * Leave it out where silence is normal: one key also signs in at the
   * exchange's futures side and one wallet on every chain, and most people
   * never opened an account there.
   */
  venue?: string
}): Promise<void> {
  try {
    const records = await read()
    if (!Array.isArray(records)) return
    // This account and nothing else: reading the spot side of a key must not
    // drop what its futures side holds.
    clearBalancesForScope(scope)
    for (const b of records as Array<NormalizedBalance>) {
      upsertBalance({
        currency: b.currency,
        available: b.available,
        frozen: b.frozen,
        total: b.total,
        market,
        credentialId: scope,
        updatedAt: Date.now(),
        sameAsSpot: b.sameAsSpot,
        settles: b.settles,
      })
    }
  } catch (err) {
    console.warn(`[market-data] Balance fetch failed for ${market}:`, err)
    // The last answer is still on screen. Only an empty one misleads.
    if (venue && !hasBalancesFor(scope)) tellAccountUnread(market, venue, err)
  }
}

/**
 * One notice per venue, whichever of its reads failed: orders and balances
 * usually fail together, and for the same reason.
 */
export function tellAccountUnread(
  market: string,
  venue: string,
  why?: unknown,
): void {
  toast.error(i18n.t('common.accountUnread', { venue }), {
    id: noticeOf(market),
    description: isAccountKeyError(why)
      ? why.message
      : i18n.t('common.accountUnreadBody'),
  })
}

const noticeOf = (market: string) => `account-unread:${market}`

/** The accounts something is wrong with, per venue. */
const troubled = new Map<string, Set<string>>()

/**
 * How an account is doing. Two accounts at one venue share one notice, so the
 * good news waits for both.
 */
export function tellAccountNews(
  news: AccountNews,
  { market, venue, scope }: { market: string; venue: string; scope: string },
  why?: unknown,
): void {
  const accounts = troubled.get(market) ?? new Set()
  troubled.set(market, accounts)
  if (news === 'unread' || news === 'unheard') accounts.add(scope)
  else accounts.delete(scope)

  const id = noticeOf(market)
  if (news === 'unread') tellAccountUnread(market, venue, why)
  else if (news === 'unheard') {
    // It is true until it is over, and then the same notice says so.
    toast.warning(i18n.t('common.accountUnheard', { venue }), {
      id,
      description: i18n.t('common.accountUnheardBody', { venue }),
      duration: Infinity,
    })
  } else if (accounts.size > 0) return
  else if (news === 'gone') toast.dismiss(id)
  else {
    toast.success(i18n.t('common.accountBack', { venue }), {
      id,
      description: i18n.t('common.accountBackBody'),
    })
  }
}
