// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * How this phone puts a website on its Home Screen.
 *
 * Android can be asked: Chrome hands the page a prompt. An iPhone cannot, and
 * where Safari keeps "Add to Home Screen" moved twice in two years, so the
 * guide has to name the button that is really there:
 *
 *   iOS 27+     the menu left of the address, then Share
 *   iOS 26      the three dots right of the address, then Share
 *   before      Share, in Safari's bar
 *
 * (https://support.apple.com/guide/iphone/iphea86e5236/ios, checked against
 * iOS 27 in December 2026.) Safari froze the system's version in its user
 * agent with 26, so `Version/` is the one number to read.
 */

export type InstallWay =
  | 'safari-menu'
  | 'safari-dots'
  | 'safari-share'
  /** Chrome and Firefox on an iPhone: Share is in the address bar. */
  | 'ios-share'
  /** Every other browser on an iPhone: Share is in its menu. */
  | 'ios-menu'
  /** The browser hands us its own prompt, so one button does it. */
  | 'android-prompt'
  | 'android-menu'
  /** A page inside another app, which cannot install anything. */
  | 'in-app'

export type InstallDevice = {
  userAgent: string
  /** An iPad says it is a Mac. No Mac has a touch screen. */
  touchPoints: number
  /** The browser has offered its install prompt. */
  canPrompt: boolean
}

const SHARE_IN_ADDRESS = /CriOS|FxiOS/
const OTHER_IOS_BROWSER = /EdgiOS|OPiOS|OPT\/|OPX\/|DuckDuckGo|Ddg\/|YaBrowser/
const INSIDE_AN_APP =
  /FBAN|FBAV|Instagram|Line\/|MicroMessenger|Snapchat|TikTok|musical_ly|Twitter|LinkedInApp|GSA\/|; wv\)/

/** Null where there is no Home Screen to put it on: a narrow desktop window. */
export function installWay({
  userAgent,
  touchPoints,
  canPrompt,
}: InstallDevice): InstallWay | null {
  const iPad = /iPad/.test(userAgent) || isMacWithTouch(userAgent, touchPoints)
  if (iPad || /iPhone|iPod/.test(userAgent)) {
    if (INSIDE_AN_APP.test(userAgent)) return 'in-app'
    if (SHARE_IN_ADDRESS.test(userAgent)) return 'ios-share'
    if (OTHER_IOS_BROWSER.test(userAgent)) return 'ios-menu'
    // Only a browser says Safari. A page inside another app does not.
    if (!/Safari\//.test(userAgent)) return 'in-app'
    if (iPad) return 'safari-share'
    const version = Number(/Version\/(\d+)/.exec(userAgent)?.[1] ?? 0)
    if (version >= 27) return 'safari-menu'
    return version === 26 ? 'safari-dots' : 'safari-share'
  }
  if (!/Android/.test(userAgent)) return null
  if (canPrompt) return 'android-prompt'
  return INSIDE_AN_APP.test(userAgent) ? 'in-app' : 'android-menu'
}

function isMacWithTouch(userAgent: string, touchPoints: number): boolean {
  return /Macintosh/.test(userAgent) && touchPoints > 1
}

/** An iPhone keeps the app's storage apart from the browser's. Android shares it. */
export function startsEmpty(way: InstallWay): boolean {
  return way.startsWith('safari') || way.startsWith('ios')
}

/** Safari deletes what a site saved after seven days without a visit. */
export function isSafari(way: InstallWay): boolean {
  return way.startsWith('safari')
}
