// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// What /affiliates asks the App Server: a sign-in code by email, and the
// affiliate link that belongs to that account.
//
// The session is a bearer token held by the page and nowhere else. It is never
// written to storage, so closing the tab signs out.
import type { AffiliateTier, ReferralParams } from '@pairlens/shared/affiliates'

const SERVER = (
  import.meta.env.PUBLIC_APP_SERVER_URL ?? 'https://api.pairlens.finance'
).replace(/\/+$/, '')

export interface VenueCodes {
  venue: string
  params: ReferralParams
}

export interface AffiliateProfile {
  /** The name in the link, after `?ref=`. */
  code: string
  tier: AffiliateTier
  /** A pending link attributes nothing until somebody here has seen it. */
  status: 'active' | 'pending' | 'suspended'
  links: ReadonlyArray<VenueCodes>
}

/** A refusal, by the code the server gives it. `UNREACHABLE` never got there. */
export class Refusal extends Error {
  constructor(
    readonly code: string,
    message = '',
  ) {
    super(message)
  }
}

async function call(
  path: string,
  {
    token,
    body,
    headers,
    ...init
  }: { token?: string; body?: unknown } & Omit<RequestInit, 'body'> = {},
): Promise<Response> {
  let response: Response
  try {
    response = await fetch(SERVER + path, {
      ...init,
      credentials: 'omit',
      headers: {
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` }),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new Refusal('UNREACHABLE')
  }
  if (response.ok) return response
  const answer: { code?: string; message?: string } = await response
    .json()
    .catch(() => ({}))
  throw new Refusal(answer.code ?? `HTTP_${response.status}`, answer.message)
}

/** Whether links can be made without us. Asked before an email is sent, so
 * nobody types a code for something that is switched off. */
export async function isSelfService(): Promise<boolean> {
  try {
    await call('/api/affiliate/me')
    return true
  } catch (error) {
    // Signed out is the answer of a server that has it.
    if (error instanceof Refusal && error.code === 'HTTP_401') return true
    if (error instanceof Refusal && error.code === 'HTTP_404') return false
    throw error
  }
}

export async function emailCode(
  email: string,
  humanCheck: string | undefined,
): Promise<void> {
  await call('/api/auth/email-otp/send-verification-otp', {
    method: 'POST',
    headers: humanCheck ? { 'X-Captcha-Response': humanCheck } : undefined,
    body: { email, type: 'sign-in' },
  })
}

/** Trades the emailed code for a session. */
export async function signIn(email: string, otp: string): Promise<string> {
  const response = await call('/api/auth/sign-in/email-otp', {
    method: 'POST',
    body: { email, otp },
  })
  const token = response.headers.get('set-auth-token')
  if (!token) throw new Refusal('NO_SESSION')
  return token
}

async function profile(response: Response): Promise<AffiliateProfile | null> {
  return (await response.json()).affiliate
}

/** The link this account already has, if any. */
export async function readProfile(
  token: string,
): Promise<AffiliateProfile | null> {
  return profile(await call('/api/affiliate/me', { token }))
}

export interface NewLink {
  code: string
  invite?: string
  links: ReadonlyArray<VenueCodes>
}

export async function makeLink(
  token: string,
  link: NewLink,
): Promise<AffiliateProfile> {
  const made = await call('/api/affiliate/register', {
    method: 'POST',
    token,
    body: link,
  })
  return (await profile(made))!
}

export async function saveLink(
  token: string,
  link: Omit<NewLink, 'code'>,
): Promise<AffiliateProfile> {
  const saved = await call('/api/affiliate/links', {
    method: 'PUT',
    token,
    body: link,
  })
  return (await profile(saved))!
}
