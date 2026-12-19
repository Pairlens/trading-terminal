// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * "Sign in with ChatGPT", as OpenAI documents it for apps that run on the
 * user's own machine: OAuth 2 with PKCE, no client secret, and a callback on
 * the loopback interface.
 *
 * This file is the protocol and nothing else. It builds the request, reads the
 * answer, and refuses anything that does not add up. Where the tokens live is
 * `chatgpt-session.ts`; who drives it is `chatgpt-sign-in.ts`.
 *
 * Two details that are easy to get wrong:
 *
 *   There is no registered client. The first sign-in is sent as
 *   `dynamic_agent_client` and the callback carries the id OpenAI issued for
 *   this user on this device. Everything after that, the code exchange
 *   included, uses the issued id.
 *
 *   A valid sign-in is not permission to use the plan. The user can sign in
 *   and leave plan usage off, so the granted scopes decide, not the token.
 *
 * Requests to auth.openai.com go through the desktop's native HTTP client,
 * which its capability file limits to the endpoints below.
 */
import { restFetch } from '@pairlens/market-engine/http'

const ISSUER = 'https://auth.openai.com'
const AUTHORIZE_URL = `${ISSUER}/api/accounts/authorize`
const TOKEN_URL = `${ISSUER}/api/accounts/oauth/token`
const REVOKE_URL = `${ISSUER}/api/accounts/oauth/revoke`
const JWKS_URL = `${ISSUER}/.well-known/jwks.json`
const RESOURCE = 'https://api.openai.com/v1'

const FIRST_SIGN_IN_CLIENT = 'dynamic_agent_client'
const APP_NAME = 'Pairlens'
export const PLAN_SCOPE = 'chatgpt.tokens.use.direct'
const SCOPES = [
  'openid',
  'profile',
  'email',
  'offline_access',
  'resource.invoke',
  PLAN_SCOPE,
].join(' ')

/** How far apart this clock and OpenAI's may be. */
const CLOCK_SKEW_S = 120

export type ChatGptSignInReason =
  /** The user said no on OpenAI's page. */
  | 'declined'
  /** Signed in, but with plan usage switched off. */
  | 'plan-off'
  /** The account or its workspace may not use a plan in other apps. */
  | 'ineligible'
  /** Someone else signed in than the account this device had. */
  | 'different-account'
  | 'timeout'
  | 'network'
  /** The stored sign-in is over: only a new one helps. */
  | 'signed-out'
  | 'failed'

export class ChatGptSignInError extends Error {
  constructor(
    readonly reason: ChatGptSignInReason,
    message: string,
  ) {
    super(message)
    this.name = 'ChatGptSignInError'
  }
}

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>

const nativeFetch: FetchLike = (url, init) => restFetch(url, init)

// ── Asking ──────────────────────────────────────────────────────────

export type AuthorizeRequest = {
  /** The id OpenAI issued before, or null for a first sign-in. */
  clientId: string | null
  hostId: string
  redirectUri: string
  state: string
  nonce: string
  challenge: string
  /** Ask for consent again: only when the user turns plan usage back on. */
  reconsent?: boolean
}

export function authorizeUrl(request: AuthorizeRequest): string {
  const params = new URLSearchParams({
    client_id: request.clientId ?? FIRST_SIGN_IN_CLIENT,
    ext_agent_host_id: request.hostId,
    response_type: 'code',
    redirect_uri: request.redirectUri,
    scope: SCOPES,
    resource: RESOURCE,
    state: request.state,
    nonce: request.nonce,
    code_challenge: request.challenge,
    code_challenge_method: 'S256',
  })
  if (!request.clientId) params.set('agent_name_hint', APP_NAME)
  if (request.reconsent) params.set('prompt', 'consent')
  return `${AUTHORIZE_URL}?${params.toString()}`
}

// ── The callback ────────────────────────────────────────────────────

/** What the browser came back with. `state` is checked here a second time. */
export function readCallback(
  query: string,
  expected: { state: string; clientId: string | null },
): { code: string; clientId: string } {
  const params = new URLSearchParams(query)
  const one = (name: string): string | null => {
    const values = params.getAll(name)
    if (values.length > 1) {
      throw new ChatGptSignInError('failed', `callback repeats ${name}`)
    }
    return values[0] || null
  }

  if (one('state') !== expected.state) {
    throw new ChatGptSignInError('failed', 'callback state does not match')
  }
  const error = one('error')
  if (error) {
    throw new ChatGptSignInError(
      error === 'access_denied' ? 'declined' : 'failed',
      `OpenAI answered ${error}`,
    )
  }
  const issued = one('client_id')
  if (expected.clientId && issued && issued !== expected.clientId) {
    throw new ChatGptSignInError(
      'different-account',
      'callback names another client',
    )
  }
  const clientId = expected.clientId ?? issued
  const code = one('code')
  if (!code || !clientId || clientId === FIRST_SIGN_IN_CLIENT) {
    throw new ChatGptSignInError('failed', 'the sign-in came back incomplete')
  }
  return { code, clientId }
}

// ── Tokens ──────────────────────────────────────────────────────────

export type ChatGptTokens = {
  accessToken: string
  /** Absent when a refresh did not rotate it. */
  refreshToken: string | null
  idToken: string | null
  scopes: Array<string>
  /** Wall clock, milliseconds. */
  expiresAt: number
}

/** Answers that mean the refresh token is finished, not that a call failed. */
const REFRESH_IS_OVER = new Set([
  'invalid_grant',
  'invalid_refresh_token',
  'token_expired',
  'refresh_token_expired',
  'refresh_token_invalidated',
  'refresh_token_reused',
])

async function post(
  url: string,
  form: Record<string, string>,
  fetchImpl: FetchLike,
): Promise<Response> {
  try {
    return await fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: new URLSearchParams(form).toString(),
    })
  } catch {
    throw new ChatGptSignInError('network', 'could not reach OpenAI')
  }
}

/** Both shapes in use: `{error: "code"}` and `{error: {code: "code"}}`. */
async function errorCode(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as {
    error?: unknown
  } | null
  const error = body?.error
  if (typeof error === 'string') return error
  if (typeof error === 'object' && error !== null && 'code' in error) {
    return String(error.code)
  }
  return `http_${response.status}`
}

async function readTokens(response: Response): Promise<ChatGptTokens> {
  const body = (await response.json().catch(() => null)) as Record<
    string,
    unknown
  > | null
  const text = (name: string): string | null => {
    const value = body?.[name]
    return typeof value === 'string' && value ? value : null
  }
  const accessToken = text('access_token')
  if (!accessToken || text('token_type')?.toLowerCase() !== 'bearer') {
    throw new ChatGptSignInError('failed', 'OpenAI returned no access token')
  }
  const lifetime = Number(body?.['expires_in'])
  return {
    accessToken,
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    scopes: (text('scope') ?? '').split(' ').filter(Boolean),
    expiresAt:
      Date.now() +
      (Number.isFinite(lifetime) && lifetime > 0 ? lifetime : 3600) * 1000,
  }
}

export async function exchangeCode(
  request: {
    clientId: string
    code: string
    verifier: string
    redirectUri: string
  },
  fetchImpl: FetchLike = nativeFetch,
): Promise<ChatGptTokens> {
  const response = await post(
    TOKEN_URL,
    {
      grant_type: 'authorization_code',
      client_id: request.clientId,
      code: request.code,
      code_verifier: request.verifier,
      redirect_uri: request.redirectUri,
      resource: RESOURCE,
    },
    fetchImpl,
  )
  if (!response.ok) {
    throw new ChatGptSignInError(
      response.status >= 500 ? 'network' : 'failed',
      `code exchange failed: ${await errorCode(response)}`,
    )
  }
  return readTokens(response)
}

export async function refreshTokens(
  request: { clientId: string; refreshToken: string },
  fetchImpl: FetchLike = nativeFetch,
): Promise<ChatGptTokens> {
  const response = await post(
    TOKEN_URL,
    {
      grant_type: 'refresh_token',
      client_id: request.clientId,
      refresh_token: request.refreshToken,
      resource: RESOURCE,
    },
    fetchImpl,
  )
  if (!response.ok) {
    const code = await errorCode(response)
    throw new ChatGptSignInError(
      REFRESH_IS_OVER.has(code)
        ? 'signed-out'
        : response.status >= 500 || response.status === 429
          ? 'network'
          : 'failed',
      `refresh failed: ${code}`,
    )
  }
  return readTokens(response)
}

/**
 * End the session at OpenAI. True once OpenAI has confirmed it. Tries a few
 * times, because the caller is about to forget the only copy of the token.
 */
export async function revokeSession(
  request: { clientId: string; refreshToken: string },
  fetchImpl: FetchLike = nativeFetch,
  pause: (ms: number) => Promise<void> = (ms) =>
    new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<boolean> {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await pause(400 * 2 ** attempt)
    try {
      const response = await post(
        REVOKE_URL,
        {
          token: request.refreshToken,
          token_type_hint: 'refresh_token',
          client_id: request.clientId,
        },
        fetchImpl,
      )
      if (response.ok) return true
      if (response.status < 500) return false
    } catch {
      // Offline. Try again, then say so.
    }
  }
  return false
}

// ── Who signed in ───────────────────────────────────────────────────

export type ChatGptIdentity = { subject: string; email: string | null }

function base64UrlBytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/'))
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes
}

function decodeSegment(segment: string): Record<string, unknown> {
  const value = JSON.parse(
    new TextDecoder().decode(base64UrlBytes(segment)),
  ) as unknown
  if (typeof value !== 'object' || value === null) throw new Error('not JSON')
  return value as Record<string, unknown>
}

/**
 * Check an ID token and say who it is about. Signature against OpenAI's
 * published keys, then issuer, audience, expiry and the nonce of this attempt.
 */
export async function verifyIdToken(
  idToken: string | null,
  expected: { clientId: string; nonce: string; now?: number },
  fetchImpl: FetchLike = nativeFetch,
): Promise<ChatGptIdentity> {
  const refuse = (why: string): never => {
    throw new ChatGptSignInError('failed', `ID token refused: ${why}`)
  }
  const parts = (idToken ?? '').split('.')
  if (parts.length !== 3) return refuse('malformed')
  let header: Record<string, unknown>
  let claims: Record<string, unknown>
  let signature: Uint8Array<ArrayBuffer>
  try {
    header = decodeSegment(parts[0])
    claims = decodeSegment(parts[1])
    signature = base64UrlBytes(parts[2])
  } catch {
    return refuse('malformed')
  }
  // Named, never taken from the token: `alg` is the attacker's to write.
  if (header['alg'] !== 'RS256') return refuse('algorithm')

  let keys: Array<JsonWebKey & { kid?: string }>
  try {
    const response = await fetchImpl(JWKS_URL)
    const body = (await response.json()) as { keys?: unknown }
    keys = Array.isArray(body.keys) ? (body.keys as typeof keys) : []
  } catch {
    throw new ChatGptSignInError('network', 'could not fetch signing keys')
  }
  const jwk = keys.find(
    (key) =>
      key.kid === header['kid'] &&
      key.kty === 'RSA' &&
      (key.use === undefined || key.use === 'sig'),
  )
  if (!jwk) return refuse('unknown key')
  const algorithm = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }
  let genuine = false
  try {
    const key = await crypto.subtle.importKey(
      'jwk',
      { kty: 'RSA', n: jwk.n, e: jwk.e },
      algorithm,
      false,
      ['verify'],
    )
    genuine = await crypto.subtle.verify(
      algorithm,
      key,
      signature,
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
    )
  } catch {
    return refuse('bad key')
  }
  if (!genuine) return refuse('signature')

  const now = Math.floor((expected.now ?? Date.now()) / 1000)
  const audience = claims['aud']
  const audiences = Array.isArray(audience) ? audience : [audience]
  if (claims['iss'] !== ISSUER) return refuse('issuer')
  if (!audiences.includes(expected.clientId)) return refuse('audience')
  if (audiences.length > 1 && claims['azp'] !== expected.clientId) {
    return refuse('authorized party')
  }
  if (typeof claims['exp'] !== 'number' || claims['exp'] + CLOCK_SKEW_S < now) {
    return refuse('expired')
  }
  if (claims['nonce'] !== expected.nonce) return refuse('nonce')
  const subject = claims['sub']
  if (typeof subject !== 'string' || !subject) return refuse('no subject')
  const email = claims['email']
  return { subject, email: typeof email === 'string' && email ? email : null }
}
