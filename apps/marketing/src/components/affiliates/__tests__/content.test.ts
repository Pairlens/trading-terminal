// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'
import {
  AFFILIATE_CODE_PATTERN,
  exampleReferralParams,
} from '@pairlens/shared/affiliates'
import {
  NOTHING_YET,
  claimMessage,
  claimOf,
  explain,
  isChanged,
  linkName,
  needsInvite,
  nextStep,
  tierNamed,
} from '../content'
import type { AffiliateProfile } from '@/lib/affiliate-api'
import { Refusal } from '@/lib/affiliate-api'

const LINK: AffiliateProfile = {
  code: 'cryptojane',
  tier: 'silver',
  status: 'active',
  links: ['okx', 'kraken'].map((venue) => ({
    venue,
    params: exampleReferralParams(venue),
  })),
}

describe('the name of a link', () => {
  test('what people type fits in an address', () => {
    for (const [typed, name] of [
      ['@Crypto Jane', 'crypto-jane'],
      ['jane_trades.tv', 'jane-trades-tv'],
      ['JANE', 'jane'],
    ]) {
      expect(linkName(typed)).toBe(name)
      expect(name).toMatch(AFFILIATE_CODE_PATTERN)
    }
  })
})

describe('what a claim still needs', () => {
  test('a venue, and then its codes', () => {
    expect(nextStep(NOTHING_YET)).toBe('Next, pick an exchange.')
    const picked = { ...NOTHING_YET, venues: ['kraken'] }
    expect(nextStep(picked)).toBe('Next, paste your Kraken code.')
    // Kraken takes two, so one of them is not enough.
    expect(
      nextStep({ ...picked, params: { kraken: { prefix: 'JDNW' } } }),
    ).toBe('Next, paste your Kraken code.')
    expect(nextStep(claimOf(LINK))).toBeUndefined()
  })

  test('a code from us only to go up', () => {
    const silver = { ...NOTHING_YET, tier: tierNamed('silver') }
    expect(needsInvite(NOTHING_YET)).toBe(false)
    expect(needsInvite(silver)).toBe(true)
    expect(needsInvite(silver, 'bronze')).toBe(true)
    expect(needsInvite(silver, 'silver')).toBe(false)
    expect(needsInvite(silver, 'gold')).toBe(false)
  })
})

describe('a link that comes back into the form', () => {
  test('is unchanged until somebody changes it', () => {
    const claim = claimOf(LINK)
    expect(isChanged(claim, LINK)).toBe(false)
    expect(isChanged({ ...claim, venues: ['okx'] }, LINK)).toBe(true)
    expect(isChanged({ ...claim, tier: tierNamed('gold') }, LINK)).toBe(true)
  })
})

describe('when the page cannot make the link', () => {
  test('the message holds the whole claim', () => {
    expect(claimMessage(claimOf(LINK), 'cryptojane')).toBe(
      'Hi Pairlens, I would like a Silver affiliate link called cryptojane.\nOKX: 47447298\nKraken: JDNW / geaibzr6',
    )
  })

  test('X is the way only where trying again changes nothing', () => {
    expect(explain(new Refusal('NAME_TAKEN')).byHand).toBe(false)
    expect(explain(new Refusal('CAPTCHA_FAILED', 'No.'))).toEqual({
      text: 'No.',
      byHand: true,
    })
    expect(explain(new Error('anything')).text).not.toContain('anything')
  })
})
