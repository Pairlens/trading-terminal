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
import type { NormalizedBalance } from '@pairlens/market-engine/types'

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
      })
    }
  } catch (err) {
    console.warn(`[market-data] Balance fetch failed for ${market}:`, err)
    // The last answer is still on screen. Only an empty one misleads.
    if (venue && !hasBalancesFor(scope)) tellAccountUnread(market, venue)
  }
}

/**
 * One notice per venue, whichever of its reads failed: orders and balances
 * usually fail together, and for the same reason.
 */
export function tellAccountUnread(market: string, venue: string): void {
  toast.error(i18n.t('common.accountUnread', { venue }), {
    id: `account-unread:${market}`,
    description: i18n.t('common.accountUnreadBody'),
  })
}
