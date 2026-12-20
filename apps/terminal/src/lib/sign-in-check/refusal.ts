// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { SignInCheckFailure } from './config'

/** The App Server's refusal codes for a send that failed its security check. */
export type CheckRefusalCode = 'CAPTCHA_REQUIRED' | 'CAPTCHA_FAILED'

type Translate = (key: string) => string

/**
 * The message for a send the server refused over the security check, or null
 * when the refusal was about something else (its own message stands then).
 *
 * The server only knows the token was missing. This side knows why, so a
 * missing token reads as what actually happened (a content blocker, a closed
 * window) rather than as "update Pairlens", which is only true when this
 * build has no check at all.
 */
export function describeSendRefusal(
  error: { code?: unknown } | null | undefined,
  failure: SignInCheckFailure | null,
  t: Translate,
): string | null {
  const code = error?.code
  if (code === 'CAPTCHA_FAILED') return t('signIn.check.rejected')
  if (code !== 'CAPTCHA_REQUIRED') return null
  return failure ? t(`signIn.check.${failure}`) : t('signIn.check.required')
}
