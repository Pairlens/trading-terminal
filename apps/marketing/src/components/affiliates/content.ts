// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Everything that can be counted on /affiliates comes from the catalog that
// checks the codes and builds the links, so the page cannot promise a venue or
// a number that the routing does not know.
import {
  AFFILIATE_TIER_LIMITS,
  AFFILIATE_VENUES,
  AFFILIATE_VENUE_MAP,
  validateReferralParams,
} from '@pairlens/shared/affiliates'
import type {
  AffiliateTier,
  ReferralParams,
  VenueReferralSchema,
} from '@pairlens/shared/affiliates'

export interface ClaimableVenue {
  id: string
  label: string
  referral: VenueReferralSchema
}

/** The venues that run a program with codes. */
export const CLAIMABLE: ReadonlyArray<ClaimableVenue> =
  AFFILIATE_VENUES.flatMap(({ id, label, referral }) =>
    referral ? [{ id, label, referral }] : [],
  )

/** The rest, named on the page so nobody looks for them. */
export const NOT_CLAIMABLE = AFFILIATE_VENUES.filter(
  ({ referral }) => !referral,
).map(({ label }) => label)

export interface Tier {
  id: AffiliateTier
  name: string
  venues: number
  who: string
  needs: string
}

export const TIERS: ReadonlyArray<Tier> = [
  {
    id: 'bronze',
    name: 'Bronze',
    venues: AFFILIATE_TIER_LIMITS.bronze,
    who: 'For anybody with a link worth sharing.',
    needs: 'You need nothing. No code, no number of followers.',
  },
  {
    id: 'silver',
    name: 'Silver',
    venues: AFFILIATE_TIER_LIMITS.silver,
    who: 'For creators and communities that already send traders our way.',
    needs: 'You need a Silver code. Ask @pairlens on X for one.',
  },
  {
    id: 'gold',
    name: 'Gold',
    venues: AFFILIATE_TIER_LIMITS.gold,
    who: 'For audiences of 100,000 followers and up.',
    needs: 'You need a Gold code. Ask @pairlens on X for one.',
  },
]

export const PATH = [
  {
    promise: 'You claim it.',
    proof: 'A venue, with the referral code it gave you.',
  },
  {
    promise: 'We build the link.',
    proof:
      'From a fixed address per venue, so your code can never send anybody anywhere else.',
  },
  {
    promise: 'They pay you.',
    proof:
      'Under the referral program of the venue, on its terms and on its schedule.',
  },
] as const

/** What a visitor has filled in so far. */
export interface Claim {
  tier: Tier
  /** The Pairlens code that unlocks Silver and Gold. */
  code: string
  venues: ReadonlyArray<string>
  params: Readonly<Record<string, ReferralParams | undefined>>
}

/** The first thing that is still missing, said as the next thing to do. */
export function nextStep(claim: Claim): string | undefined {
  if (claim.tier.id !== 'bronze' && !claim.code.trim()) {
    return `Next, paste your ${claim.tier.name} code.`
  }
  if (claim.venues.length === 0) return 'Next, pick a venue.'
  const open = claim.venues.find(
    (id) => !validateReferralParams(id, claim.params[id] ?? {}).ok,
  )
  return open && `Next, paste your ${AFFILIATE_VENUE_MAP[open].label} code.`
}

/** The message a visitor sends. It grows as the form fills up, and it holds
 * nothing that was not typed into it. */
export function claimMessage(claim: Claim): string {
  const { tier, venues, params } = claim
  const count =
    venues.length === 0
      ? 'some venues'
      : `${venues.length} ${venues.length === 1 ? 'venue' : 'venues'}`
  const code = claim.code.trim()
  return [
    `Hi Pairlens, I would like to claim ${count} on ${tier.name}.`,
    ...(tier.id !== 'bronze' && code ? [`My Pairlens code is ${code}.`] : []),
    ...venues.map((id) => {
      const { label, referral } = AFFILIATE_VENUE_MAP[id]
      const values = referral?.fields.map(({ key }) => params[id]?.[key] || '…')
      return `${label}: ${values?.join(' / ')}`
    }),
  ].join('\n')
}
