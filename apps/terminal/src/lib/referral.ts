// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// ---------------------------------------------------------------------------
// Referral attribution
//
// When a Pairlens affiliate shares the app (a link carrying `?ref=<code>`), we
// persist the code locally. The Accounts page then asks the App Server to
// resolve venue signup links with that code, so the affiliate's own referral
// URLs are honored for the venues they claimed. Purely additive: no code →
// Pairlens' own links → untagged defaults.
//
// The desktop app never sees such a link: it is opened in a browser, which
// keeps the code in storage of its own. But a venue's sign-up page opens in
// that same browser, so the desktop app does not need the code. It opens
// `public/go.html` on the hosted terminal, the origin that holds the code, and
// that page resolves the link and moves on to the venue.
// ---------------------------------------------------------------------------

import { AFFILIATE_CODE_PATTERN } from '@pairlens/shared/affiliates'
import { PAIRLENS_CLOUD_APP_SERVER } from '@/lib/sign-in-check/config'

const STORAGE_KEY = 'pairlens.referral-code'

export function getReferralCode(): string | null {
  if (typeof window === 'undefined') return null
  try {
    const code = window.localStorage.getItem(STORAGE_KEY)
    return code && AFFILIATE_CODE_PATTERN.test(code) ? code : null
  } catch {
    return null
  }
}

export function setReferralCode(raw: string): boolean {
  const code = raw.trim().toLowerCase()
  if (!AFFILIATE_CODE_PATTERN.test(code)) return false
  try {
    window.localStorage.setItem(STORAGE_KEY, code)
    return true
  } catch {
    return false
  }
}

/**
 * Captures `?ref=<code>` from the address the app was opened at (first-touch:
 * an already-stored code is kept). Call once on app mount.
 */
export function captureReferral(search: string): void {
  const ref = new URLSearchParams(search).get('ref')
  if (ref && !getReferralCode()) setReferralCode(ref)
}

/**
 * Whether this build leaves finding the sign-up page to the browser. A browser
 * build has the code at hand, and a desktop app with an App Server of its own
 * has links the hosted terminal does not know, so both resolve it themselves.
 */
export function handsOffSignUps(build: {
  isDesktop: boolean
  appServerUrl: string
}): boolean {
  return build.isDesktop && build.appServerUrl === PAIRLENS_CLOUD_APP_SERVER
}

/** What such a build opens instead of the venue's own page. */
export function signUpHandOffUrl(venue: string): string {
  return `https://terminal.pairlens.finance/go.html?venue=${encodeURIComponent(venue)}`
}
