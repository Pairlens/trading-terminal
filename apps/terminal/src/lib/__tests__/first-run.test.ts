// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The first launch: a blocking analytics question for everyone who has not
 * answered, then a Get started checklist for a profile that is genuinely new.
 */
import { beforeEach, describe, expect, test } from 'bun:test'

import { installBrowserGlobals } from '@/lib/security/vault/__tests__/test-globals'

installBrowserGlobals()

const {
  answerConsent,
  dismissGetStarted,
  hasAnalyticsAnswer,
  isConsentDue,
  isFirstRunSettled,
  isGetStartedDismissed,
  isNewProfile,
} = await import('@/lib/first-run')
const { analyticsSetting } = await import('@/lib/analytics')
const { ONBOARDING_KEY } = await import('@/lib/onboarding-state')

beforeEach(() => {
  localStorage.clear()
})

describe('the consent dialog', () => {
  test('is due on a fresh profile and holds section tours back', () => {
    expect(hasAnalyticsAnswer()).toBe(false)
    expect(isConsentDue()).toBe(true)
    expect(isFirstRunSettled()).toBe(false)
  })

  test('either answer retires it and writes the Settings value', () => {
    answerConsent(false)
    expect(hasAnalyticsAnswer()).toBe(true)
    expect(analyticsSetting.get()).toBe(false)
    expect(isConsentDue()).toBe(false)
    expect(isFirstRunSettled()).toBe(true)
  })

  test('an answer from the old onboarding counts, so upgrades never see it', () => {
    localStorage.setItem('pairlens:analytics-enabled', 'true')
    expect(isConsentDue()).toBe(false)
  })

  test('only an answer retires it, on this launch and every later one', () => {
    // It blocks, so there is no close to count. A profile that closed the
    // old corner card is asked again, because closing was never an answer.
    localStorage.setItem(
      'pairlens:analytics-consent-prompt',
      JSON.stringify({ dismissals: 2 }),
    )
    expect(isConsentDue()).toBe(true)
    expect(isFirstRunSettled()).toBe(false)

    answerConsent(true)
    expect(analyticsSetting.get()).toBe(true)
    expect(isConsentDue()).toBe(false)
    expect(isFirstRunSettled()).toBe(true)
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
