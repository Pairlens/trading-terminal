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
import type { AffiliateProfile, VenueCodes } from '@/lib/affiliate-api'
import { Refusal } from '@/lib/affiliate-api'
import { SITE } from '@/lib/site'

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
    needs: 'You need nothing: no code from us, no number of followers.',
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
  /** The Pairlens code that unlocks Silver or Gold. */
  invite: string
  venues: ReadonlyArray<string>
  params: Readonly<Record<string, ReferralParams | undefined>>
}

export const NOTHING_YET: Claim = {
  tier: TIERS[0],
  invite: '',
  venues: [],
  params: {},
}

export function tierNamed(id: AffiliateTier): Tier {
  return TIERS.find((tier) => tier.id === id)!
}

/** Whether the picked tier has to be unlocked first. A link that already is on
 * it, or above it, needs no second code. */
export function needsInvite(claim: Claim, has?: AffiliateTier): boolean {
  return claim.tier.venues > tierNamed(has ?? 'bronze').venues
}

/** A claim that shows the link somebody already has. */
export function claimOf(profile: AffiliateProfile): Claim {
  return {
    tier: tierNamed(profile.tier),
    invite: '',
    venues: profile.links.map(({ venue }) => venue),
    params: Object.fromEntries(
      profile.links.map(({ venue, params }) => [venue, params]),
    ),
  }
}

export function linksOf({ venues, params }: Claim): Array<VenueCodes> {
  return venues.map((venue) => ({ venue, params: params[venue] ?? {} }))
}

/** Whether the form says something else than the link does. */
export function isChanged(claim: Claim, profile: AffiliateProfile): boolean {
  return (
    needsInvite(claim, profile.tier) ||
    JSON.stringify(linksOf(claim)) !== JSON.stringify(linksOf(claimOf(profile)))
  )
}

/** The first thing that is still missing, said as the next thing to do. */
export function nextStep({ venues, params }: Claim): string | undefined {
  if (venues.length === 0) return 'Next, pick a venue.'
  const open = venues.find(
    (id) => !validateReferralParams(id, params[id] ?? {}).ok,
  )
  return open && `Next, paste your ${AFFILIATE_VENUE_MAP[open].label} code.`
}

/** What people type becomes a name that fits in a link: "@Crypto Jane" is
 * `crypto-jane`. */
export function linkName(typed: string): string {
  return typed
    .trimStart()
    .toLowerCase()
    .replace(/^@/, '')
    .replace(/[\s_.]+/g, '-')
}

export function shareLink(name: string): string {
  return `${SITE.launchUrl}/?ref=${name}`
}

/** For somebody who wants Silver or Gold and has no code yet. */
export function askMessage({ name }: Tier): string {
  return `Hi Pairlens, I would like a ${name} code for the affiliate program. You can see what I do on this account.`
}

/** The whole claim as a message, for the day the page cannot make the link
 * itself. It holds nothing that was not typed into the form. */
export function claimMessage(claim: Claim, name: string): string {
  const { tier, venues, params } = claim
  const invite = claim.invite.trim()
  return [
    `Hi Pairlens, I would like a ${tier.name} affiliate link${name && ` called ${name}`}.`,
    ...(invite ? [`My Pairlens code is ${invite}.`] : []),
    ...venues.map((id) => {
      const { label, referral } = AFFILIATE_VENUE_MAP[id]
      const values = referral?.fields.map(({ key }) => params[id]?.[key] || '…')
      return `${label}: ${values?.join(' / ')}`
    }),
  ].join('\n')
}

/** What to say when the server refuses. Its own words stand for the rest: they
 * are written for the sign-in form of the terminal. */
const REFUSALS: Record<string, string> = {
  UNREACHABLE:
    'We could not reach our server. Check your connection and try again.',
  INVALID_OTP: 'That is not the code we sent. Check it and try again.',
  OTP_EXPIRED: 'That code is too old. Ask for a new one.',
  TOO_MANY_ATTEMPTS: 'Too many tries with that code. Ask for a new one.',
  CAPTCHA_REQUIRED:
    'We could not check that you are a person. A content blocker can be the reason.',
  HTTP_401: 'That took a while, so you are signed out. Enter your email again.',
  HTTP_429: 'Too many tries. Wait a few minutes and try again.',
  NAME_TAKEN: 'Somebody already has that name. Pick another one.',
  NAME_RESERVED:
    'That name sounds like us, or like a venue. Pick one that sounds like you.',
  INVITE_INVALID:
    'We do not know that Pairlens code, or somebody already used it. Check it, or ask us on X.',
  INVITE_EXPIRED: 'That Pairlens code is too old. Ask us for a new one on X.',
  SUSPENDED: 'This link is switched off. Write to @pairlens on X.',
}

/** The ones where trying again changes nothing, so X is the way. */
const BY_HAND = new Set([
  'CAPTCHA_REQUIRED',
  'CAPTCHA_FAILED',
  'SENDS_PAUSED',
  'EMAIL_SEND_FAILED',
])

export function explain(error: unknown): { text: string; byHand: boolean } {
  const { code, message } =
    error instanceof Refusal ? error : new Refusal('UNKNOWN')
  return {
    text: REFUSALS[code] ?? (message || 'That did not work. Try again.'),
    byHand: BY_HAND.has(code),
  }
}
