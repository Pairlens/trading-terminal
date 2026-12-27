// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A write to the App Server with nobody signed in is answered here, never sent.
 *
 * Every write the App Server takes belongs to an account, so it could only
 * answer 401, and a run of those from one address looks like abuse to it.
 * Callers cannot be the ones to check: they ask whether cloud sync is on, it
 * is by default, and that says nothing about a session. So the check sits
 * under them, in `authFetch`. The sync coordinator has a transport of its own
 * and sends nothing without a session either.
 *
 * The caller gets the 401 it would have got, so whatever it does about a
 * refused save (nothing, a toast, undoing the click) stays as it was.
 */

const READ_METHODS: ReadonlySet<string> = new Set(['GET', 'HEAD', 'OPTIONS'])

/** The answer to a write without a session, or null when it may be sent. */
export function refuseSignedOutWrite(
  method: string | undefined,
  headers: Headers,
): Response | null {
  if (READ_METHODS.has((method ?? 'GET').toUpperCase())) return null
  if (headers.has('Authorization')) return null
  return new Response(JSON.stringify({ error: 'Unauthorized' }), {
    status: 401,
    statusText: 'Unauthorized',
    headers: { 'content-type': 'application/json' },
  })
}
