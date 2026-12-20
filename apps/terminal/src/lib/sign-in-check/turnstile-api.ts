// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { TURNSTILE_SCRIPT_URL } from './config'

/** The subset of Turnstile's render options the inline check uses. */
export type TurnstileRenderOptions = {
  sitekey: string
  action?: string
  theme?: 'light' | 'dark' | 'auto'
  language?: string
  appearance?: 'always' | 'execute' | 'interaction-only'
  execution?: 'render' | 'execute'
  size?: 'normal' | 'flexible' | 'compact'
  'refresh-expired'?: 'auto' | 'manual' | 'never'
  retry?: 'auto' | 'never'
  callback?: (token: string) => void
  'error-callback'?: (code: string) => boolean | void
  'expired-callback'?: () => void
  'timeout-callback'?: () => void
  'unsupported-callback'?: () => void
}

export type TurnstileApi = {
  render: (
    container: HTMLElement | string,
    options: TurnstileRenderOptions,
  ) => string | null | undefined
  reset: (widgetId?: string) => void
  remove: (widgetId?: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

/** How long the script may take before the check counts as blocked. */
const SCRIPT_TIMEOUT_MS = 15_000

let loading: Promise<TurnstileApi> | null = null

/**
 * Loads Cloudflare's script once per page. A failure (a content blocker, no
 * network) clears the memo, so the next sign-in attempt tries again instead
 * of inheriting a rejection.
 */
export function loadTurnstile(): Promise<TurnstileApi> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('no window'))
  }
  if (window.turnstile) return Promise.resolve(window.turnstile)
  if (loading) return loading

  loading = new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = TURNSTILE_SCRIPT_URL
    script.async = true
    const timer = window.setTimeout(() => fail('timeout'), SCRIPT_TIMEOUT_MS)

    function fail(reason: string) {
      window.clearTimeout(timer)
      script.remove()
      loading = null
      reject(new Error(`Turnstile script ${reason}`))
    }

    script.addEventListener('load', () => {
      window.clearTimeout(timer)
      if (window.turnstile) resolve(window.turnstile)
      else fail('loaded without an API')
    })
    script.addEventListener('error', () => fail('failed to load'))
    document.head.appendChild(script)
  })
  return loading
}
