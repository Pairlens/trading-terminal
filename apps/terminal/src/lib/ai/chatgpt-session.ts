// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The ChatGPT sign-in this device holds, and the token it yields.
 *
 * What is kept, and where:
 *
 *   OS keychain (and the vault, when there is one): the refresh token with
 *   the account it belongs to, as one secret field of the `chatgpt-inference`
 *   plugin. The same store as every other AI key.
 *
 *   Memory: the access token. It lives an hour and is one refresh away, so
 *   there is no reason to write it down. The ID token is checked once at
 *   sign-in and dropped.
 *
 *   localStorage: the id OpenAI issued for this device's registration, the
 *   account it is bound to (an opaque subject) and this device's own random
 *   id. None of them is a credential, and they outlive a sign-out so the next
 *   sign-in is a return rather than one more entry in the user's ChatGPT
 *   settings.
 *
 * A refresh token works once: each refresh replaces it. Every terminal window
 * is its own page with its own copy of this module, so refreshes take a lock
 * shared by all of them and read the keychain inside it. Two windows sending
 * the same token would end the session for both.
 */
import { CHATGPT_SIGNED_OUT } from '@pairlens/plugins/chatgpt-inference'

import {
  ChatGptSignInError,
  refreshTokens,
  revokeSession,
} from './chatgpt-oauth'
import { CHATGPT_PLUGIN_ID } from './provider-catalog'
import type { ChatGptTokens } from './chatgpt-oauth'
import { getCredential } from '@/lib/keychain'
import { writePluginSecrets } from '@/lib/plugins/plugin-secrets'
import { pluginSecretSlot } from '@/lib/plugins/plugin-secret-fields'

/** The plugin's one secret field. */
export const SESSION_FIELD = 'session'
const HOST_KEY = 'pairlens:chatgpt.host'
const REGISTRATION_KEY = 'pairlens:chatgpt.registration'
const LOCK = 'pairlens:chatgpt-session'
/** Refresh this long before the hour is up, so no request starts on a token
 *  that dies under it. */
const EARLY_MS = 2 * 60_000

export type ChatGptSession = {
  clientId: string
  subject: string
  email: string | null
  refreshToken: string
}

export function parseSession(raw: unknown): ChatGptSession | null {
  if (typeof raw !== 'string' || !raw) return null
  try {
    const value = JSON.parse(raw) as Partial<ChatGptSession> | null
    if (
      typeof value?.clientId !== 'string' ||
      typeof value.subject !== 'string' ||
      typeof value.refreshToken !== 'string' ||
      !value.refreshToken
    ) {
      return null
    }
    return {
      clientId: value.clientId,
      subject: value.subject,
      email: typeof value.email === 'string' ? value.email : null,
      refreshToken: value.refreshToken,
    }
  } catch {
    return null
  }
}

// ── This device ─────────────────────────────────────────────────────

/** The client id OpenAI issued here. `subject` is null until it is proven. */
export type ChatGptRegistration = { clientId: string; subject: string | null }

/** A stable, meaningless name for this device, made before the first sign-in. */
export function chatGptHostId(): string {
  const stored = localStorage.getItem(HOST_KEY)
  if (stored) return stored
  const id = `urn:uuid:${crypto.randomUUID()}`
  localStorage.setItem(HOST_KEY, id)
  return id
}

export function readRegistration(): ChatGptRegistration | null {
  try {
    const value = JSON.parse(
      localStorage.getItem(REGISTRATION_KEY) ?? 'null',
    ) as Partial<ChatGptRegistration> | null
    if (typeof value?.clientId !== 'string' || !value.clientId) return null
    return {
      clientId: value.clientId,
      subject: typeof value.subject === 'string' ? value.subject : null,
    }
  } catch {
    return null
  }
}

export function saveRegistration(registration: ChatGptRegistration): void {
  localStorage.setItem(REGISTRATION_KEY, JSON.stringify(registration))
}

// ── The token ───────────────────────────────────────────────────────

let access: { token: string; expiresAt: number } | null = null
/**
 * A rotated refresh token the keychain refused to store. The old one is spent,
 * so this copy is the session until a write succeeds.
 */
let unsaved: ChatGptSession | null = null
let refreshing: Promise<string> | null = null

/**
 * One holder at a time, across every window. A sign-in takes it too: a refresh
 * finishing late must not write the previous account over the new one.
 */
export function underSessionLock<T>(work: () => Promise<T>): Promise<T> {
  // Missing only where there is a single page anyway (tests).
  const locks = (globalThis.navigator as Navigator | undefined)?.locks
  return locks ? locks.request(LOCK, work) : work()
}

async function storedSession(): Promise<ChatGptSession | null> {
  // The keychain, not the in-memory copy: another window may have rotated it.
  return parseSession(
    await getCredential(pluginSecretSlot(CHATGPT_PLUGIN_ID, SESSION_FIELD)),
  )
}

async function store(session: ChatGptSession): Promise<void> {
  try {
    await writePluginSecrets(CHATGPT_PLUGIN_ID, {
      [SESSION_FIELD]: JSON.stringify(session),
    })
    unsaved = null
  } catch {
    unsaved = session
  }
}

function signedOut(): ChatGptSignInError {
  // The code leads the message: the assistant only ever receives that string.
  return new ChatGptSignInError(
    'signed-out',
    `${CHATGPT_SIGNED_OUT}: sign in to ChatGPT again`,
  )
}

async function refresh(): Promise<string> {
  return underSessionLock(async () => {
    const session = unsaved ?? (await storedSession())
    if (!session) throw signedOut()
    let tokens: ChatGptTokens
    try {
      tokens = await refreshTokens(session)
    } catch (err) {
      // Only OpenAI's word ends a session. A network failure keeps it.
      if (!(err instanceof ChatGptSignInError) || err.reason !== 'signed-out') {
        throw err
      }
      access = null
      unsaved = null
      await writePluginSecrets(CHATGPT_PLUGIN_ID, { [SESSION_FIELD]: null })
      throw signedOut()
    }
    if (tokens.refreshToken) {
      await store({ ...session, refreshToken: tokens.refreshToken })
    }
    access = { token: tokens.accessToken, expiresAt: tokens.expiresAt }
    return tokens.accessToken
  })
}

/** A token that works now. This is what the plugin is given. */
export function chatGptAccessToken(
  options: { force?: boolean } = {},
): Promise<string> {
  if (!options.force && access && access.expiresAt - Date.now() > EARLY_MS) {
    return Promise.resolve(access.token)
  }
  refreshing ??= refresh().finally(() => {
    refreshing = null
  })
  return refreshing
}

/** Start using the tokens of a sign-in, or with null stop using any. */
export function adoptTokens(tokens: ChatGptTokens | null): void {
  unsaved = null
  access = tokens && {
    token: tokens.accessToken,
    expiresAt: tokens.expiresAt,
  }
}

/**
 * Sign out: end the session at OpenAI, then forget it here. Resolves false
 * when OpenAI never confirmed, which the user is owed, because then the only
 * place left to end it is their ChatGPT settings.
 */
export function endChatGptSession(): Promise<boolean> {
  return underSessionLock(async () => {
    const session = unsaved ?? (await storedSession())
    access = null
    unsaved = null
    const confirmed = session ? await revokeSession(session) : true
    await writePluginSecrets(CHATGPT_PLUGIN_ID, { [SESSION_FIELD]: null })
    return confirmed
  })
}

/** @internal Test hook. */
export function __resetChatGptSessionForTests(): void {
  access = null
  unsaved = null
  refreshing = null
}
