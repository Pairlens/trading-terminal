// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Venues that may not be used where the person says they live.
 *
 * The lists and the reasons are in `packages/plugins/src/venue-countries.ts`.
 * Here they meet the declared country, the words and the paths that can open
 * something: a new account, and an order that buys or opens. Closing, selling
 * and cancelling never ask, or somebody would be locked inside a position.
 */
import {
  mayPractise,
  opensSomething,
  whyNot,
} from '@pairlens/plugins/venue-countries'

import type { Closed } from '@pairlens/plugins/venue-countries'
import type { TFunction } from 'i18next'
import i18n from '@/lib/i18n'
import { getCountrySetting } from '@/lib/region-settings'

type Asked = {
  /** Leave it out for the venue as a whole. */
  mode?: 'paper' | 'live'
  /** The one they declared, unless a screen has another in hand. */
  country?: string
}

/** Why the venue is closed to them, or null. */
export function closedHere(
  market: string,
  { mode, country = getCountrySetting() }: Asked = {},
): Closed | null {
  const not = whyNot(market, country)
  return not !== null && mode === 'paper' && mayPractise(not) ? null : not
}

export type OrderInHand = {
  market: string
  pair: string
  side: 'buy' | 'sell'
  mode: 'paper' | 'live'
  reduceOnly?: boolean
}

/** Why this order may not go to its venue, or null. */
export const closedToOrder = (
  order: OrderInHand,
  country?: string,
): Closed | null =>
  opensSomething(order)
    ? closedHere(order.market, { mode: order.mode, country })
    : null

/** The reason as a sentence. */
export function sayClosed(t: TFunction, { venue, ...not }: Closed): string {
  switch (not.why) {
    case 'sanctions':
      return t(
        not.by === 'EU'
          ? 'venueClosed.reason.sanctionsEu'
          : 'venueClosed.reason.sanctionsUk',
        { venue },
      )
    case 'blocked':
      return not.by
        ? t('venueClosed.reason.blockedBy', { venue, by: not.by })
        : t('venueClosed.reason.blocked', { venue })
    case 'elsewhere':
      return t('venueClosed.reason.elsewhere', { name: not.name })
    case 'licence':
      return t('venueClosed.reason.licence', { venue })
    case 'terms':
      return t('venueClosed.reason.terms', { venue })
    case 'noFutures':
      return t('venueClosed.reason.noFutures', { venue })
  }
}

/** The reason in two or three words, for a tile. */
export function closedInShort(t: TFunction, not: Closed): string {
  switch (not.why) {
    case 'sanctions':
      return t(
        not.by === 'EU'
          ? 'venueClosed.short.sanctionsEu'
          : 'venueClosed.short.sanctionsUk',
      )
    case 'elsewhere':
      return t('venueClosed.short.elsewhere', { name: not.name })
    case 'blocked':
      return t('venueClosed.short.blocked')
    case 'licence':
      return t('venueClosed.short.licence')
    case 'terms':
      return t('venueClosed.short.terms')
    case 'noFutures':
      return t('venueClosed.short.noFutures')
  }
}

/** A new account or a new order at a venue that is closed to them. */
export class VenueClosedError extends Error {
  readonly code = 'venue-closed'
  constructor(message: string) {
    super(message)
    this.name = 'VenueClosedError'
  }
}

export const isVenueClosed = (error: unknown): error is VenueClosedError =>
  error instanceof VenueClosedError

const refuse = (
  key: 'venueClosed.order' | 'venueClosed.account',
  not: Closed,
): never => {
  throw new VenueClosedError(
    i18n.t(key, { venue: not.venue, reason: sayClosed(i18n.t, not) }),
  )
}

/** Before an order leaves. */
export function assertMayOrder(order: OrderInHand): void {
  const not = closedToOrder(order)
  if (not) refuse('venueClosed.order', not)
}

/** Before a key is stored. */
export function assertMayConnect(market: string, mode: 'paper' | 'live'): void {
  const not = closedHere(market, { mode })
  if (not) refuse('venueClosed.account', not)
}
