// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * OpenRouter sign-in (OAuth PKCE): the one-click way to bring an AI.
 *
 * OpenRouter lets any app send a user to its consent page and get back a key
 * that bills the user's own OpenRouter account. No client registration, no
 * client secret, so nothing of Pairlens sits between the user and the
 * provider: the code is exchanged from this device and the key is stored like
 * a pasted one.
 *
 * Two shapes, because the two shells differ in what can receive a redirect:
 *
 *   Browser. The consent page opens in a NEW TAB and redirects that tab to
 *   `/connect/openrouter` on our own origin. The terminal tab stays alive
 *   (that is the point: a question typed before connecting is still on
 *   screen), and the callback tab hands the code back over a
 *   BroadcastChannel. If the terminal tab is gone (a phone that reclaimed
 *   it), the callback tab navigates into the terminal itself and the pending
 *   record below finishes the job on boot.
 *
 *   Desktop. `tauri://localhost` cannot be a callback, so the request omits
 *   `callback_url` and OpenRouter shows the code for the user to paste. PKCE
 *   is mandatory in that mode.
 *
 * The pending record (state + verifier, then the code) lives in localStorage
 * for at most ten minutes, the lifetime of the code. A verifier is useless
 * without its code and a code without its verifier, both are single-use, and
 * the record is deleted the moment the exchange is attempted.
 */

const AUTH_URL = 'https://openrouter.ai/auth'
const EXCHANGE_URL = 'https://openrouter.ai/api/v1/auth/keys'
const KEY_INFO_URL = 'https://openrouter.ai/api/v1/key'
/** OpenRouter's own router over its free models that fit the request. */
export const OPENROUTER_FREE_MODEL = 'openrouter/free'
const KEY_INFO_TIMEOUT_MS = 8000
export const OPENROUTER_PENDING_KEY = 'pairlens:openrouter-oauth'
export const OPENROUTER_CHANNEL = 'pairlens:openrouter-oauth'
export const OPENROUTER_CALLBACK_PATH = '/connect/openrouter'
/** OpenRouter's own limit on a code's life. */
const PENDING_TTL_MS = 10 * 60_000

export type OpenRouterPending = {
  state: string
  verifier: string
  startedAt: number
  /** Present once the callback tab has received it. */
  code?: string
}

export type OpenRouterChannelMessage =
  { type: 'code'; state: string } | { type: 'ack'; state: string }

function base64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function randomToken(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength)
  crypto.getRandomValues(bytes)
  return base64Url(bytes)
}

/** S256 challenge for a verifier (RFC 7636). */
export async function codeChallenge(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(verifier),
  )
  return base64Url(new Uint8Array(digest))
}

export function readPending(
  now: number = Date.now(),
): OpenRouterPending | null {
  try {
    const raw = globalThis.localStorage?.getItem(OPENROUTER_PENDING_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<OpenRouterPending>
    if (
      typeof parsed.state !== 'string' ||
      typeof parsed.verifier !== 'string' ||
      typeof parsed.startedAt !== 'number'
    ) {
      clearPending()
      return null
    }
    if (now - parsed.startedAt > PENDING_TTL_MS) {
      clearPending()
      return null
    }
    return {
      state: parsed.state,
      verifier: parsed.verifier,
      startedAt: parsed.startedAt,
      code: typeof parsed.code === 'string' ? parsed.code : undefined,
    }
  } catch {
    return null
  }
}

function writePending(pending: OpenRouterPending): void {
  try {
    globalThis.localStorage?.setItem(
      OPENROUTER_PENDING_KEY,
      JSON.stringify(pending),
    )
  } catch {
    // No storage: the in-memory copy the caller holds still works for the
    // paste flow, and the redirect flow reports that it could not start.
  }
}

export function clearPending(): void {
  try {
    globalThis.localStorage?.removeItem(OPENROUTER_PENDING_KEY)
  } catch {
    // Nothing to clear.
  }
}

/**
 * Begin a sign-in. Returns the consent URL to open and the record to keep.
 * `callbackUrl` omitted means the paste flow.
 */
export async function beginOpenRouterSignIn(opts: {
  callbackUrl?: string
  now?: number
}): Promise<{ url: string; pending: OpenRouterPending }> {
  const pending: OpenRouterPending = {
    state: randomToken(16),
    verifier: randomToken(48),
    startedAt: opts.now ?? Date.now(),
  }
  writePending(pending)

  const params = new URLSearchParams()
  if (opts.callbackUrl) {
    // OpenRouter returns `state` unchanged on the callback. It rides in the
    // callback URL as well, because that is the copy we fully control.
    const callback = new URL(opts.callbackUrl)
    callback.searchParams.set('state', pending.state)
    params.set('callback_url', callback.toString())
  }
  params.set('code_challenge', await codeChallenge(pending.verifier))
  params.set('code_challenge_method', 'S256')
  params.set('state', pending.state)
  params.set('key_label', 'Pairlens')
  return { url: `${AUTH_URL}?${params.toString()}`, pending }
}

/**
 * Called by the callback tab: remember the code against the pending record.
 * Returns false when the state does not match what this browser started,
 * which is the CSRF check.
 */
export function recordCallbackCode(
  code: string,
  state: string | null,
): boolean {
  const pending = readPending()
  if (!pending) return false
  if (!state || state !== pending.state) return false
  writePending({ ...pending, code })
  return true
}

export class OpenRouterSignInError extends Error {
  constructor(
    readonly reason: 'expired' | 'rejected' | 'network',
    message: string,
  ) {
    super(message)
    this.name = 'OpenRouterSignInError'
  }
}

/** Accept a bare code or a whole pasted callback URL. */
export function extractCode(input: string): string {
  const trimmed = input.trim()
  if (!trimmed) return ''
  try {
    const url = new URL(trimmed)
    return url.searchParams.get('code')?.trim() ?? ''
  } catch {
    return trimmed
  }
}

/**
 * Exchange a code for the user's key. The pending record is cleared first:
 * the code is single-use, so a second attempt with the same record could
 * only fail.
 */
export async function exchangeOpenRouterCode(
  code: string,
  verifier: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  clearPending()
  let response: Response
  try {
    response = await fetchImpl(EXCHANGE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code,
        code_verifier: verifier,
        code_challenge_method: 'S256',
      }),
    })
  } catch {
    throw new OpenRouterSignInError('network', 'Could not reach OpenRouter')
  }
  if (!response.ok) {
    throw new OpenRouterSignInError(
      response.status === 403 ? 'expired' : 'rejected',
      `OpenRouter answered ${response.status}`,
    )
  }
  const body = (await response.json().catch(() => null)) as {
    key?: unknown
  } | null
  const key = typeof body?.key === 'string' ? body.key.trim() : ''
  if (!key) {
    throw new OpenRouterSignInError('rejected', 'OpenRouter returned no key')
  }
  return key
}

/**
 * The model a fresh sign-in starts on, or null for the plugin's own default.
 *
 * The default (`openrouter/auto`) bills credit, so on an account that never
 * bought any the first question failed with a 402. Any doubt (offline, a slow
 * or odd answer) keeps the default: a paying account must not be moved to
 * weaker models by a guess.
 */
export async function openRouterStartingModel(
  key: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string | null> {
  try {
    const response = await fetchImpl(KEY_INFO_URL, {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(KEY_INFO_TIMEOUT_MS),
    })
    if (!response.ok) return null
    const body = (await response.json()) as {
      data?: { is_free_tier?: unknown }
    } | null
    return body?.data?.is_free_tier === true ? OPENROUTER_FREE_MODEL : null
  } catch {
    return null
  }
}
