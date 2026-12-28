// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// Opt-in PostHog product analytics + error tracking.
//
// Analytics is OFF by default. The user opts in during onboarding (or later
// from Settings → Privacy) and can turn it off at any time; the flag lives in
// localStorage via the synced-setting bus so the settings dialog, onboarding,
// and any sibling windows stay in lockstep. posthog-js is dynamically
// imported only after opt-in — a declined or unset choice means the bundle is
// never even fetched. With no VITE_POSTHOG_KEY at build time the whole module
// is inert.
//
// Privacy posture: no autocapture and no session recording — only explicit
// events, SPA pageviews, and uncaught-exception capture. The consent flag is
// deliberately device-local (not in the cloud-sync tier): consent given on
// one device must not silently enable tracking on another.

import type { PostHog } from 'posthog-js'
import { createSyncedSetting } from '@/lib/settings/synced-setting'
import { usePersistedState } from '@/hooks/use-persisted-state'
import { isStandalone } from '@/lib/platform'
import { createAnalyticsLifecycle } from '@/lib/analytics-lifecycle'

export const ANALYTICS_ENABLED_KEY = 'analytics-enabled'
export const ANALYTICS_ENABLED_DEFAULT = false

/** Non-React accessor (onboarding finish, init in the root shell). */
export const analyticsSetting = createSyncedSetting<boolean>(
  ANALYTICS_ENABLED_KEY,
  ANALYTICS_ENABLED_DEFAULT,
)

/** React accessor for the settings toggle. */
export function useAnalyticsEnabled() {
  return usePersistedState<boolean>(
    ANALYTICS_ENABLED_KEY,
    ANALYTICS_ENABLED_DEFAULT,
  )
}

/** Whether this build ships with a PostHog key at all. */
export function isAnalyticsConfigured(): boolean {
  return Boolean(import.meta.env.VITE_POSTHOG_KEY)
}

/** The UI language persisted by use-language.ts / read by lib/i18n.ts. */
function storedAppLanguage(): string {
  try {
    const raw = localStorage.getItem('pairlens:language')
    if (raw) return JSON.parse(raw) as string
  } catch {
    // Ignore parse/storage errors.
  }
  return typeof navigator !== 'undefined' ? navigator.language : 'unknown'
}

const lifecycle = createAnalyticsLifecycle<PostHog>({
  hasConsent: () => isAnalyticsConfigured() && analyticsSetting.get() === true,
  load: async () => {
    const { posthog } = await import('posthog-js')
    return (loaded) => {
      const key = import.meta.env.VITE_POSTHOG_KEY
      if (!key) return
      posthog.init(key, {
        // EU ingest by default; see the privacy policy and marketing SDK.
        api_host:
          import.meta.env.VITE_POSTHOG_HOST || 'https://eu.i.posthog.com',
        defaults: '2026-06-25',
        // The Tauri webview is tauri://localhost, not an internal/test user.
        internal_or_test_user_hostname: null,
        capture_pageview: 'history_change',
        capture_pageleave: true,
        capture_exceptions: true,
        // A switch over at PostHog could make the SDK fetch more of its code
        // from there. None of that runs in the page that holds the keys
        // (`scripts/script-policy.ts`), so it need not try.
        disable_external_dependency_loading: true,
        // A trading terminal renders balances, orders, and API-key forms.
        autocapture: false,
        disable_session_recording: true,
        persistence: 'localStorage',
        opt_out_capturing_by_default: true,
        before_send: (event) => (lifecycle.canCapture() ? event : null),
        // The SDK calls this before its automatic pageview.
        loaded: () => loaded(posthog),
      })
      if (isStandalone) {
        void import('@tauri-apps/api/app')
          .then((app) => app.getVersion())
          .then((version) => lifecycle.register({ app_version: version }))
          .catch(() => undefined)
      }
    }
  },
})

let initialized = false

/** Start once from the app shell and follow later consent changes. */
export function initAnalytics(): void {
  if (!isAnalyticsConfigured() || initialized) return
  initialized = true
  lifecycle.register({
    platform: isStandalone ? 'desktop' : 'web',
    app_language: storedAppLanguage(),
    app_version: isStandalone ? 'desktop-unknown' : 'web',
  })
  analyticsSetting.subscribe((enabled) => {
    if (enabled === true) void lifecycle.start()
    else lifecycle.stop()
  })
  void lifecycle.start()
}

/**
 * The in-app survey needs the live SDK to fetch its definition.
 * No usable client means no survey, never a consent bypass.
 */
export function getPostHogClient(): Promise<PostHog | null> {
  return lifecycle.getClient()
}

/**
 * Observe the opaque account id, not email or other account data.
 * null is a confirmed local session or sign-out; undefined is pending auth.
 */
export function identifyAnalyticsUser(userId: string | null | undefined): void {
  lifecycle.setIdentity(userId)
}

/** Register device/app properties, never account or financial data. */
export function registerAnalyticsProperties(
  props: Record<string, unknown>,
): void {
  lifecycle.register(props)
}

/**
 * Set person properties for segmentation (e.g. onboarding persona).
 * Rides the same consent gate and pre-init queue as events.
 */
export function setPersonProperties(props: Record<string, unknown>): void {
  captureEvent('$set', { $set: props })
}

/** Fire-and-forget product event; no-op unless the user opted in. */
export function captureEvent(
  name: string,
  properties?: Record<string, unknown>,
): void {
  lifecycle.capture(name, properties)
}
