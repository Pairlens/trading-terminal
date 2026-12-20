// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { SIGN_IN_CHECK_HEADER } from './config'
import { describeSendRefusal } from './refusal'
import type { SignInCheckMode, SignInCheckResult } from './config'
import { track } from '@/lib/analytics-events'
import { authClient } from '@/lib/auth-client'
import i18n from '@/lib/i18n'

/**
 * Asks the App Server to email a sign-in code, with the security check's token
 * when there is one. The single send path for every sign-in surface, so none
 * of them can forget the token. Throws with a user-facing message.
 */
export async function sendSignInCode(
  email: string,
  check: {
    mode: SignInCheckMode
    obtain: () => Promise<SignInCheckResult>
  },
  fallbackMessage = 'Failed to send OTP',
): Promise<void> {
  const result = await check.obtain()
  if (result.failure) {
    track('sign_in_check_failed', {
      reason: result.failure,
      mode: check.mode,
    })
  }

  // Tell the App Server which language to write the email in. The browser's
  // own Accept-Language is the wrong answer on its own: someone running the
  // terminal in Japanese on an English-locale machine should get a Japanese
  // code. Accept-Language is CORS-safelisted, so overriding it costs no
  // preflight. The check header is not safelisted, and the App Server's CORS
  // allows it by name.
  const baseHeaders: Record<string, string> = {
    'Accept-Language': i18n.language,
  }
  const headers = result.token
    ? { ...baseHeaders, [SIGN_IN_CHECK_HEADER]: result.token }
    : baseHeaders

  const send = (withHeaders: Record<string, string>) =>
    authClient.emailOtp.sendVerificationOtp(
      { email, type: 'sign-in' },
      { headers: withHeaders },
    )

  let response: Awaited<ReturnType<typeof send>>
  try {
    response = await send(headers)
  } catch (error) {
    // A server that predates the check refuses the header in its CORS
    // preflight, which surfaces as a bare network error. Ask once more
    // without it, so a terminal deployed ahead of its App Server (or pointed
    // at an older self-hosted one) can still sign in. A real outage fails
    // the second request the same way.
    if (!result.token) throw error
    response = await send(baseHeaders)
  }
  if (response.error) {
    throw new Error(
      describeSendRefusal(response.error, result.failure, (key) =>
        i18n.t(key),
      ) ??
        response.error.message ??
        fallbackMessage,
    )
  }
}
