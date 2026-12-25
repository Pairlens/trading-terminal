// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Reading a provider's refusal.
 *
 * With hosted AI the only errors worth naming were ours (the two billing
 * 402s). With the user's own provider, the failures that matter are the
 * provider's: a revoked key, an empty balance, a free tier's rate limit, a
 * model id that was retired. "Something went wrong. Try again." is wrong for
 * all four, because trying again does nothing and the fix is somewhere else.
 *
 * This turns whatever the AI SDK threw into one of a few kinds the interface
 * has a sentence and a next step for. It reads the HTTP status when the error
 * carries one and falls back to the text, because third-party providers and
 * proxies are not consistent about either.
 */
import type { AiProviderErrorKind } from '@/lib/analytics-events'

export type { AiProviderErrorKind }

/** How `providerErrorMessage` writes a status in front of a message. */
const STATUS_PREFIX = /^HTTP (\d{3}): ?/

function statusOf(error: unknown): number | null {
  const message =
    typeof error === 'string'
      ? error
      : (error as { message?: unknown } | null | undefined)?.message
  if (typeof message === 'string') {
    const written = STATUS_PREFIX.exec(message)
    if (written) return Number(written[1])
  }
  if (!error || typeof error !== 'object') return null
  const record = error as Record<string, unknown>
  // `code` is where a refusal sent in the middle of an answer carries it.
  for (const key of ['statusCode', 'status', 'code']) {
    const value = record[key]
    if (typeof value === 'number' && value >= 100 && value < 600) return value
  }
  return null
}

/** The provider's answer inside the SDK's wrappers (a retry, a cause). */
function unwrap(error: unknown): unknown {
  let current = error
  for (let depth = 0; depth < 5; depth++) {
    if (statusOf(current) !== null) return current
    if (!current || typeof current !== 'object') break
    const record = current as { lastError?: unknown; cause?: unknown }
    current = record.lastError ?? record.cause
  }
  return error
}

/**
 * An error as the one string the chat stream carries.
 *
 * The stream takes text only, and the status is what tells an empty balance
 * from a broken request, so it travels in front of the message.
 */
export function providerErrorMessage(error: unknown): string {
  const refusal = unwrap(error)
  const own =
    typeof refusal === 'string'
      ? refusal
      : (refusal as { message?: unknown } | null | undefined)?.message
  const message = typeof own === 'string' ? own.trim() : ''
  const status = statusOf(refusal)
  if (status === null) return message || 'Unknown error'
  return STATUS_PREFIX.test(message) ? message : `HTTP ${status}: ${message}`
}

const MAX_REASON = 240

/**
 * What the provider itself said, to show under our own sentence. Null when the
 * error did not come from a provider's answer, since an internal message helps
 * nobody.
 */
export function providerErrorReason(error: unknown): string | null {
  if (statusOf(error) === null) return null
  const own =
    typeof error === 'string' ? error : (error as { message?: unknown }).message
  if (typeof own !== 'string') return null
  const reason = own.replace(STATUS_PREFIX, '').replace(/\s+/g, ' ').trim()
  if (!reason) return null
  return reason.length > MAX_REASON
    ? `${reason.slice(0, MAX_REASON - 1).trimEnd()}…`
    : reason
}

function textOf(error: unknown): string {
  if (typeof error === 'string') return error
  if (!error || typeof error !== 'object') return ''
  const record = error as Record<string, unknown>
  const parts: Array<string> = []
  for (const key of ['message', 'responseBody']) {
    const value = record[key]
    if (typeof value === 'string') parts.push(value)
  }
  return parts.join(' ')
}

const QUOTA =
  /insufficient[_ ]quota|insufficient[_ ](balance|credits?|funds)|exceeded your current quota|billing|payment required|credit balance|out of credits|no credits|spend(ing)? limit/i
const RATE =
  /rate[_ -]?limit|too many requests|resource[_ ]exhausted|quota exceeded|overloaded|try again in/i
const AUTH =
  /invalid[_ ]api[_ ]key|incorrect api key|invalid x-api-key|unauthorized|authentication|api key not valid|pass a valid api key|permission[_ ]denied|invalid[_ ]authentication|no auth credentials/i
const MODEL =
  /model[_ ]not[_ ]found|model .{0,80}(does not exist|not found|is not supported|has been deprecated|was not found)|no such model|unknown model|not a valid model|no model selected|not found for api version/i
/** Refused for what was asked, or by a rule on the account: the key is fine. */
const POLICY =
  /moderation|flagged|guardrail|content[_ ](policy|filter)|data policy/i
const NETWORK =
  /failed to fetch|networkerror|load failed|fetch failed|network request failed|econnrefused|enotfound|timed? ?out|err_connection/i

/**
 * ChatGPT plan usage names its refusals. These come before everything else:
 * the same statuses mean a bad key or an empty balance on an API key, and the
 * fix for a plan is neither.
 */
const PLAN_CODES: Array<[RegExp, AiProviderErrorKind]> = [
  [/\bchatgpt_signed_out\b/, 'signed-out'],
  [/\bsubscription_sharing_invalid_user\b/, 'signed-out'],
  [/\bsubscription_sharing_usage_limit_exceeded\b/, 'plan-limit'],
  [
    /\b(?:subscription_sharing_user_not_eligible|chatpass_v2_\w+)\b/,
    'plan-ineligible',
  ],
  [/\bsubscription_sharing_us(?:age|er)_unavailable\b/, 'rate-limit'],
]

export function classifyProviderError(error: unknown): AiProviderErrorKind {
  const status = statusOf(error)
  const text = textOf(error)

  for (const [pattern, kind] of PLAN_CODES) if (pattern.test(text)) return kind

  // Text first for the two that share status codes: OpenAI answers both an
  // empty balance and a rate limit with 429, and a retired model is a 404 or
  // a 400 depending on the vendor.
  if (QUOTA.test(text) || status === 402) return 'quota'
  if (POLICY.test(text)) return 'unknown'
  if (MODEL.test(text)) return 'model'
  if (status === 401 || status === 403 || AUTH.test(text)) return 'auth'
  if (status === 429 || RATE.test(text)) return 'rate-limit'
  if (status === 404) return 'model'
  if (NETWORK.test(text)) return 'network'
  return 'unknown'
}
