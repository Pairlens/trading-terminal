// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Registry authentication for gated download endpoints.
 *
 * A Bearer token is accepted if EITHER:
 *   1. it matches one of `REGISTRY_API_TOKENS` (comma-separated static tokens,
 *      for CI / service accounts), compared in constant time; or
 *   2. it validates as a live user session against the App Server
 *      (`APP_SERVER_URL/api/internal/verify-session`).
 *
 * Verdicts are cached briefly to avoid hammering the App Server. Verification
 * fails closed: any error, timeout, or missing config denies access.
 *
 * Every token the cache has not seen costs one round trip to the App Server,
 * made from the registry's own address. The App Server limits and auto-blocks
 * per client IP (300/min and 6000/h on its API routes), so a token spray
 * spread over a handful of hosts, each under the per-IP limit in
 * rate-limit.ts, used to be enough to get the REGISTRY blocked there for a
 * day, after which every download failed closed for every user. Two guards
 * stop that: a token that cannot be a session token is refused without a
 * round trip, and the round trips themselves share one budget per process
 * (`REGISTRY_VERIFY_BUDGET` per minute, 20x that per hour), set well under
 * the App Server's limits. Past the budget, a token that verified as valid in
 * the last half hour is still honored, and anything else gets `busy` (the
 * router answers 503 with Retry-After) instead of a check.
 */

const APP_SERVER_URL = (
  process.env.APP_SERVER_URL ?? 'http://localhost:4046'
).replace(/\/$/, '')
const REGISTRY_SHARED_SECRET = process.env.REGISTRY_SHARED_SECRET ?? ''
const VERIFY_TIMEOUT_MS = 5_000
const CACHE_TTL_MS = 60_000
/** How long a token that verified as valid still counts while over budget. */
const STALE_VALID_MS = 30 * 60_000
const MAX_CACHE_ENTRIES = 2_000

/**
 * better-auth bearer tokens are a session id, optionally followed by `.` and
 * a base64 signature, and clients may send them URL-encoded. Anything longer,
 * or with other characters, is not a session token.
 */
const MAX_TOKEN_LENGTH = 512
const TOKEN_SHAPE = /^[A-Za-z0-9._~+/=%-]+$/

const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const DEFAULT_VERIFY_BUDGET = 60
const VERIFY_BUDGET_PER_MINUTE = (() => {
  const parsed = Number.parseInt(process.env.REGISTRY_VERIFY_BUDGET ?? '', 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_VERIFY_BUDGET
})()
const VERIFY_BUDGET_PER_HOUR = VERIFY_BUDGET_PER_MINUTE * 20

const STATIC_TOKENS: Array<string> = (process.env.REGISTRY_API_TOKENS ?? '')
  .split(',')
  .map((t) => t.trim())
  .filter((t) => t.length > 0)

type CacheEntry = {
  valid: boolean
  /** Until then the verdict is answered without asking the App Server. */
  expiresAt: number
  /** Until then a valid verdict is still honored while over budget. */
  staleUntil: number
}
const verdictCache = new Map<string, CacheEntry>()

type BudgetWindow = { start: number; used: number }
// -Infinity: the first request always opens a fresh window.
const minuteBudget: BudgetWindow = { start: -Infinity, used: 0 }
const hourBudget: BudgetWindow = { start: -Infinity, used: 0 }

/** What a gated endpoint should do with a request. */
export type AuthVerdict = 'ok' | 'unauthorized' | 'busy'

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let mismatch = 0
  for (let i = 0; i < a.length; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return mismatch === 0
}

function matchesStaticToken(token: string): boolean {
  // Compare against every configured token (constant time per comparison).
  let matched = false
  for (const t of STATIC_TOKENS) {
    if (timingSafeEqual(token, t)) matched = true
  }
  return matched
}

async function verifyWithAppServer(token: string): Promise<boolean> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), VERIFY_TIMEOUT_MS)
  try {
    const res = await fetch(`${APP_SERVER_URL}/api/internal/verify-session`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...(REGISTRY_SHARED_SECRET
          ? { 'x-registry-secret': REGISTRY_SHARED_SECRET }
          : {}),
      },
      body: JSON.stringify({ token }),
      signal: controller.signal,
    })
    if (!res.ok) return false
    const data = (await res.json()) as { valid?: unknown }
    return data.valid === true
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

function extractBearer(req: Request): string | null {
  const auth = req.headers.get('Authorization')
  if (!auth) return null
  const [scheme, token] = auth.split(' ')
  if (scheme !== 'Bearer' || !token) return null
  return token
}

export function isWellFormedToken(token: string): boolean {
  return token.length <= MAX_TOKEN_LENGTH && TOKEN_SHAPE.test(token)
}

function windowHasRoom(
  window: BudgetWindow,
  length: number,
  limit: number,
  now: number,
): boolean {
  if (now - window.start >= length) {
    window.start = now
    window.used = 0
  }
  return window.used < limit
}

/** Spends one App Server round trip, or returns false when none is left. */
function takeVerifyBudget(now: number): boolean {
  const minuteOk = windowHasRoom(
    minuteBudget,
    MINUTE_MS,
    VERIFY_BUDGET_PER_MINUTE,
    now,
  )
  const hourOk = windowHasRoom(hourBudget, HOUR_MS, VERIFY_BUDGET_PER_HOUR, now)
  if (!minuteOk || !hourOk) return false
  minuteBudget.used += 1
  hourBudget.used += 1
  return true
}

function remember(token: string, valid: boolean, now: number): void {
  const expiresAt = now + CACHE_TTL_MS
  // Re-insert so Map order stays oldest-first for eviction below.
  verdictCache.delete(token)
  verdictCache.set(token, {
    valid,
    expiresAt,
    staleUntil: valid ? now + STALE_VALID_MS : expiresAt,
  })
  if (verdictCache.size <= MAX_CACHE_ENTRIES) return
  for (const [key, entry] of verdictCache) {
    if (entry.staleUntil <= now) verdictCache.delete(key)
  }
  // Still over the bound: drop the oldest entries.
  for (const key of verdictCache.keys()) {
    if (verdictCache.size <= MAX_CACHE_ENTRIES) break
    verdictCache.delete(key)
  }
}

/**
 * Decides whether the request carries a valid registry credential. Static
 * tokens are checked first (cheap); session tokens are verified against the
 * App Server with a short-lived cache and a shared budget of round trips.
 */
export async function authenticate(
  req: Request,
  now = Date.now(),
): Promise<AuthVerdict> {
  const token = extractBearer(req)
  if (!token) return 'unauthorized'

  if (matchesStaticToken(token)) return 'ok'
  if (!isWellFormedToken(token)) return 'unauthorized'

  const cached = verdictCache.get(token)
  if (cached && cached.expiresAt > now) {
    return cached.valid ? 'ok' : 'unauthorized'
  }

  if (!takeVerifyBudget(now)) {
    if (cached?.valid && cached.staleUntil > now) return 'ok'
    return 'busy'
  }

  const valid = await verifyWithAppServer(token)
  remember(token, valid, now)
  return valid ? 'ok' : 'unauthorized'
}

/** Test hook: forget every verdict and refill the budget. */
export function resetAuthState(): void {
  verdictCache.clear()
  minuteBudget.start = -Infinity
  minuteBudget.used = 0
  hourBudget.start = -Infinity
  hourBudget.used = 0
}
