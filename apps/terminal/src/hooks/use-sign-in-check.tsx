// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'

import type {
  CheckTheme,
  SignInCheckFailure,
  SignInCheckMode,
  SignInCheckResult,
} from '@/lib/sign-in-check/config'
import type { TurnstileApi } from '@/lib/sign-in-check/turnstile-api'
import i18n from '@/lib/i18n'
import { isStandalone } from '@/lib/platform'
import {
  DEFAULT_BRIDGE_URL,
  NO_CHECK,
  SIGN_IN_CHECK_ACTION,
  checkFailed,
  resolveSignInCheckMode,
  resolveSiteKey,
  turnstileLanguage,
} from '@/lib/sign-in-check/config'
import {
  solveInDesktopWindow,
  solveInPopup,
} from '@/lib/sign-in-check/remote-check'
import { loadTurnstile } from '@/lib/sign-in-check/turnstile-api'

const SITE_KEY = resolveSiteKey({
  siteKey: import.meta.env.VITE_TURNSTILE_SITE_KEY,
  appServerUrl: import.meta.env.VITE_APP_SERVER_URL,
})

/** How this build solves the check; see `lib/sign-in-check/config.ts`. */
export const SIGN_IN_CHECK_MODE: SignInCheckMode = resolveSignInCheckMode({
  siteKey: SITE_KEY,
  isDesktop: isStandalone,
  location: typeof window === 'undefined' ? null : window.location,
})

const BRIDGE_URL =
  import.meta.env.VITE_TURNSTILE_BRIDGE_URL?.trim() || DEFAULT_BRIDGE_URL

/**
 * How long a send waits for the inline widget, a click included, before it
 * goes without a token and lets the server decide.
 */
const INLINE_WAIT_MS = 2 * 60_000

function currentTheme(): CheckTheme {
  return typeof document !== 'undefined' &&
    document.documentElement.classList.contains('dark')
    ? 'dark'
    : 'light'
}

type Waiter = {
  resolve: (result: SignInCheckResult) => void
  timer: ReturnType<typeof setTimeout>
}

type InlineState = {
  api: TurnstileApi | null
  widgetId: string | null
  token: string | null
  failure: SignInCheckFailure | null
  waiter: Waiter | null
}

export type SignInCheck = {
  mode: SignInCheckMode
  /**
   * Resolves with a token, or with why there is none. Never rejects and never
   * blocks a send: a missing token is the server's call.
   */
  obtain: () => Promise<SignInCheckResult>
  /**
   * Where the inline widget lives. Mount it for the whole sign-in flow (it
   * solves ahead of the first send and again after each one, for resends).
   * Invisible unless Cloudflare asks for a click. Null outside `inline` mode.
   */
  slot: ReactNode
}

/**
 * The security check in front of every sign-in code send. One per sign-in
 * surface: `useSignInFlow` and the onboarding account step each hold one.
 */
export function useSignInCheck(): SignInCheck {
  const mode = SIGN_IN_CHECK_MODE
  const stateRef = useRef<InlineState>({
    api: null,
    widgetId: null,
    token: null,
    failure: null,
    waiter: null,
  })
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  // Bumped to load the script again after it failed to load.
  const [loadAttempt, setLoadAttempt] = useState(0)

  /** Hands the waiting send a token or a failure, once there is one. */
  const deliver = useCallback(() => {
    const state = stateRef.current
    const waiter = state.waiter
    if (!waiter) return
    if (state.token) {
      const token = state.token
      state.token = null
      state.waiter = null
      clearTimeout(waiter.timer)
      waiter.resolve({ token, failure: null })
      // Tokens are single-use: start solving the next one now, for a resend.
      if (state.api && state.widgetId) state.api.reset(state.widgetId)
      return
    }
    if (state.failure) {
      const failure = state.failure
      state.failure = null
      state.waiter = null
      clearTimeout(waiter.timer)
      waiter.resolve(checkFailed(failure))
    }
  }, [])

  useEffect(() => {
    if (mode !== 'inline' || !SITE_KEY || !container) return
    const state = stateRef.current
    let disposed = false

    loadTurnstile()
      .then((api) => {
        if (disposed) return
        state.api = api
        state.widgetId =
          api.render(container, {
            sitekey: SITE_KEY,
            action: SIGN_IN_CHECK_ACTION,
            theme: currentTheme(),
            language: turnstileLanguage(i18n.language),
            appearance: 'interaction-only',
            execution: 'render',
            'refresh-expired': 'auto',
            callback: (token) => {
              state.token = token
              state.failure = null
              deliver()
            },
            'error-callback': () => {
              state.token = null
              state.failure = 'failed'
              deliver()
              // Handled: keeps Turnstile from throwing into the console.
              return true
            },
            'expired-callback': () => {
              state.token = null
            },
            'timeout-callback': () => {
              state.token = null
              state.failure = 'timeout'
              deliver()
              if (state.api && state.widgetId) state.api.reset(state.widgetId)
            },
            'unsupported-callback': () => {
              state.failure = 'unsupported'
              deliver()
            },
          }) ?? null
      })
      .catch(() => {
        if (disposed) return
        state.failure = 'blocked'
        deliver()
      })

    return () => {
      disposed = true
      if (state.api && state.widgetId) {
        try {
          state.api.remove(state.widgetId)
        } catch {
          // Already gone with its container.
        }
      }
      state.api = null
      state.widgetId = null
      state.token = null
      state.failure = null
      const waiter = state.waiter
      if (waiter) {
        state.waiter = null
        clearTimeout(waiter.timer)
        waiter.resolve(checkFailed('closed'))
      }
    }
  }, [mode, container, loadAttempt, deliver])

  const obtain = useCallback(async (): Promise<SignInCheckResult> => {
    if (mode === 'off' || !SITE_KEY) return NO_CHECK
    const language = turnstileLanguage(i18n.language)
    if (mode === 'window') {
      return solveInDesktopWindow({
        siteKey: SITE_KEY,
        theme: currentTheme(),
        language,
        title: i18n.t('signIn.check.windowTitle'),
      })
    }
    if (mode === 'popup') {
      return solveInPopup({
        bridge: BRIDGE_URL,
        siteKey: SITE_KEY,
        theme: currentTheme(),
        language,
      })
    }

    const state = stateRef.current
    if (state.failure === 'blocked' && !state.api) {
      // The script never loaded. Report it for this send and try again for
      // the next one.
      state.failure = null
      setLoadAttempt((n) => n + 1)
      return checkFailed('blocked')
    }
    return new Promise<SignInCheckResult>((resolve) => {
      const previous = state.waiter
      if (previous) {
        clearTimeout(previous.timer)
        previous.resolve(checkFailed('failed'))
      }
      const waiter: Waiter = {
        resolve,
        timer: setTimeout(() => {
          if (state.waiter !== waiter) return
          state.waiter = null
          resolve(checkFailed('timeout'))
        }, INLINE_WAIT_MS),
      }
      state.waiter = waiter
      deliver()
    })
  }, [mode, deliver])

  const slot =
    mode === 'inline' ? (
      <div
        ref={setContainer}
        className="flex justify-center [&>div]:mt-3"
        data-sign-in-check=""
      />
    ) : null

  return { mode, obtain, slot }
}
