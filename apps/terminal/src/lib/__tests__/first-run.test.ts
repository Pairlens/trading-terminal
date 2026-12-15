// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The first-launch card: the analytics question for everyone who has not
 * answered, then a Get started checklist for a profile that is genuinely new.
 */
import { beforeEach, describe, expect, test } from 'bun:test'

import { installBrowserGlobals } from '@/lib/security/vault/__tests__/test-globals'

installBrowserGlobals()

const {
  answerConsent,
  dismissConsent,
  dismissGetStarted,
  hasAnalyticsAnswer,
  isConsentCardDue,
  isFirstRunSettled,
  isGetStartedDismissed,
  isNewProfile,
  resetFirstRunSessionForTests,
} = await import('@/lib/first-run')
const { analyticsSetting } = await import('@/lib/analytics')
const { ONBOARDING_KEY } = await import('@/lib/onboarding-state')

beforeEach(() => {
  localStorage.clear()
  resetFirstRunSessionForTests()
})

describe('the consent card', () => {
  test('is due on a fresh profile and holds section tours back', () => {
    expect(hasAnalyticsAnswer()).toBe(false)
    expect(isConsentCardDue()).toBe(true)
    expect(isFirstRunSettled()).toBe(false)
  })

  test('either answer retires it and writes the Settings value', () => {
    answerConsent(false)
    expect(hasAnalyticsAnswer()).toBe(true)
    expect(analyticsSetting.get()).toBe(false)
    expect(isConsentCardDue()).toBe(false)
    expect(isFirstRunSettled()).toBe(true)
  })

  test('an answer from the old onboarding counts, so upgrades never see it', () => {
    localStorage.setItem('pairlens:analytics-enabled', 'true')
    expect(isConsentCardDue()).toBe(false)
  })

  test('a close hides it for the session and asks once more, then stops', () => {
    dismissConsent()
    expect(isConsentCardDue()).toBe(false)

    resetFirstRunSessionForTests() // next launch
    expect(isConsentCardDue()).toBe(true)
    dismissConsent()

    resetFirstRunSessionForTests() // the launch after
    expect(isConsentCardDue()).toBe(false)
    // Closing is not consent: nothing was written for the setting.
    expect(hasAnalyticsAnswer()).toBe(false)
  })
})

describe('the Get started checklist', () => {
  test('is for new profiles only', () => {
    expect(isNewProfile()).toBe(true)
    localStorage.setItem(ONBOARDING_KEY, '1')
    expect(isNewProfile()).toBe(false)
  })

  test('stays dismissed', () => {
    expect(isGetStartedDismissed()).toBe(false)
    dismissGetStarted()
    expect(isGetStartedDismissed()).toBe(true)
  })
})
