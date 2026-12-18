// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Checking a provider before it is saved.
 *
 * A provider plugin activates on any non-empty key: it has to, because
 * activation runs on every launch and must not depend on the network. So a
 * typo'd key used to "connect", toast success, and fail on the first question
 * with an error that named nothing. This asks the provider one cheap
 * authenticated question first.
 *
 * It is deliberately lenient about everything except a clear no:
 *   - A hosted vendor that answers 400/401/403 to a bare model list has
 *     rejected the key. That blocks the connect, with the vendor's own words.
 *   - Any other answer, a timeout, or a network failure is NOT a verdict on
 *     the key (offline, a proxy, a rate limit), so a hosted provider passes
 *     as `unverified` and the first question is the test.
 *   - A local server is the opposite: being unreachable IS the answer, since
 *     the address is the thing being configured. It also reports the models
 *     it has, because a local server has no default model to fall back on.
 */
import { AI_PROVIDER_INFO } from './provider-catalog'

export type VerifyOutcome =
  | { status: 'ok'; models: Array<string> }
  /** No probe for this provider, or the check was inconclusive. */
  | { status: 'unverified' }
  /** The provider refused the credential. `detail` is its own message. */
  | { status: 'rejected'; detail: string | null }
  /** Local server only: nothing answered at that address. */
  | { status: 'unreachable' }
  /** Local server only: it answered, but lists no models to run. */
  | { status: 'no-models' }

const TIMEOUT_MS = 8000

function vendorMessage(body: unknown): string | null {
  if (!body || typeof body !== 'object') return null
  const record = body as Record<string, unknown>
  const error = record['error']
  const candidates = [
    typeof error === 'string' ? error : null,
    error && typeof error === 'object'
      ? (error as Record<string, unknown>)['message']
      : null,
    record['message'],
  ]
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate.trim()) {
      // Vendors echo a masked key back; nothing here is the key itself, but
      // keep the line short enough to sit under a form field.
      return candidate.trim().slice(0, 200)
    }
  }
  return null
}

function modelIds(body: unknown): Array<string> {
  if (!body || typeof body !== 'object') return []
  const data = (body as Record<string, unknown>)['data']
  if (!Array.isArray(data)) return []
  const ids: Array<string> = []
  for (const row of data) {
    const id =
      row && typeof row === 'object' ? (row as { id?: unknown }).id : row
    if (typeof id === 'string' && id.trim()) ids.push(id.trim())
  }
  return ids
}

export async function verifyAiProvider(
  pluginId: string,
  config: Record<string, unknown>,
  fetchImpl: typeof fetch = fetch,
): Promise<VerifyOutcome> {
  const info = AI_PROVIDER_INFO[pluginId]
  const url = info?.probe?.url(config)
  if (!info?.probe || !url) return { status: 'unverified' }
  const local = info.local === true

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: info.probe.headers(config),
      signal: controller.signal,
    })
    const body: unknown = await response
      .clone()
      .json()
      .catch(() => null)

    if (response.status === 401 || response.status === 403) {
      return { status: 'rejected', detail: vendorMessage(body) }
    }
    // xAI and Gemini answer a bad key with 400 rather than 401. On a GET
    // that carries nothing but the credential, there is nothing else for a
    // 400 to be about.
    if (response.status === 400 && !local) {
      return { status: 'rejected', detail: vendorMessage(body) }
    }
    if (!response.ok)
      return local ? { status: 'unreachable' } : { status: 'unverified' }

    const models = modelIds(body)
    if (local && models.length === 0) return { status: 'no-models' }
    return { status: 'ok', models }
  } catch {
    return local ? { status: 'unreachable' } : { status: 'unverified' }
  } finally {
    clearTimeout(timer)
  }
}
