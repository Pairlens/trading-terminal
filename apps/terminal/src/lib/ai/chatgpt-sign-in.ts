// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * One ChatGPT sign-in, start to finish, and where it stands.
 *
 * The desktop opens a listener on 127.0.0.1, sends the user's own browser to
 * OpenAI, and waits for it to come back. Nothing is shown in the app's
 * webview: the password, the second factor and the consent all happen in a
 * browser the user already trusts.
 *
 * The state is the module's, not a component's, for the reason the OpenRouter
 * sign-in gives: the button that starts one is not the component that shows
 * it, and connecting a model removes the card the button was on.
 */
import { useSyncExternalStore } from 'react'

import {
  ChatGptSignInError,
  PLAN_SCOPE,
  authorizeUrl,
  exchangeCode,
  readCallback,
  revokeSession,
  verifyIdToken,
} from './chatgpt-oauth'
import {
  adoptTokens,
  chatGptHostId,
  readRegistration,
  saveRegistration,
  underSessionLock,
} from './chatgpt-session'
import { codeChallenge, randomToken } from './openrouter-oauth'
import type { ChatGptSignInReason, ChatGptTokens } from './chatgpt-oauth'
import type { ChatGptSession } from './chatgpt-session'
import i18n from '@/lib/i18n'
import { openExternalUrl } from '@/lib/platform'

export type ChatGptSignInState =
  | { phase: 'idle' }
  /** The browser has it. `url` is there to open the page again. */
  | { phase: 'waiting'; url: string | null }
  | { phase: 'finishing' }
  /** Done. The dialog takes it from here and goes back to idle. */
  | { phase: 'connected' }
  | { phase: 'error'; reason: ChatGptSignInReason }

const listeners = new Set<() => void>()
let state: ChatGptSignInState = { phase: 'idle' }
/** The attempt in charge. A newer one, or a cancel, takes the number away. */
let current = 0
let openListener: number | null = null

function setState(next: ChatGptSignInState): void {
  state = next
  for (const listener of listeners) listener()
}

export function useChatGptSignInState(): ChatGptSignInState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => state,
    () => state,
  )
}

async function invoke<T>(
  command: string,
  args: Record<string, unknown>,
): Promise<T> {
  const core = await import('@tauri-apps/api/core')
  return core.invoke<T>(command, args)
}

function closeListener(): void {
  if (openListener === null) return
  const id = openListener
  openListener = null
  void invoke('oauth_loopback_cancel', { id }).catch(() => {})
}

/** Give up on the sign-in under way, if any, and go back to the start. */
export function cancelChatGptSignIn(): void {
  current++
  closeListener()
  setState({ phase: 'idle' })
}

export type ChatGptSignInOptions = {
  /** Register a new account instead of returning to the one used before. */
  differentAccount?: boolean
  /** The user asked to turn plan usage back on. */
  reconsent?: boolean
}

export type ChatGptSignInResult = {
  session: ChatGptSession
  tokens: ChatGptTokens
}

class Superseded extends Error {}

async function run(
  attempt: number,
  options: ChatGptSignInOptions,
): Promise<ChatGptSignInResult> {
  const stillOurs = () => {
    if (attempt !== current) throw new Superseded()
  }
  const registration = options.differentAccount ? null : readRegistration()
  const requestState = randomToken(24)
  const nonce = randomToken(24)
  const verifier = randomToken(48)
  const challenge = await codeChallenge(verifier)
  stillOurs()

  // The listener first: the browser must never arrive before it.
  const { id, port } = await invoke<{ id: number; port: number }>(
    'oauth_loopback_start',
    {
      state: requestState,
      page: {
        lang: i18n.language,
        doneTitle: i18n.t('aiConnect.chatgpt.page.doneTitle'),
        doneBody: i18n.t('aiConnect.chatgpt.page.doneBody'),
        stoppedTitle: i18n.t('aiConnect.chatgpt.page.stoppedTitle'),
        stoppedBody: i18n.t('aiConnect.chatgpt.page.stoppedBody'),
      },
    },
  )
  openListener = id
  if (attempt !== current) closeListener()
  stillOurs()

  const redirectUri = `http://127.0.0.1:${port}/auth/callback`
  const url = authorizeUrl({
    clientId: registration?.clientId ?? null,
    hostId: chatGptHostId(),
    redirectUri,
    state: requestState,
    nonce,
    challenge,
    reconsent: options.reconsent,
  })
  setState({ phase: 'waiting', url })
  await openExternalUrl(url)

  let query: string
  try {
    query = await invoke<string>('oauth_loopback_wait', { id })
  } catch (err) {
    stillOurs()
    throw new ChatGptSignInError(
      err === 'timeout' ? 'timeout' : 'failed',
      `the local listener ended: ${String(err)}`,
    )
  }
  stillOurs()
  openListener = null

  const callback = readCallback(query, {
    state: requestState,
    clientId: registration?.clientId ?? null,
  })
  setState({ phase: 'finishing' })
  // Before the exchange: if that fails, the next attempt returns to the
  // registration the user just approved instead of making another.
  if (!registration) {
    saveRegistration({ clientId: callback.clientId, subject: null })
  }

  const tokens = await exchangeCode({
    clientId: callback.clientId,
    code: callback.code,
    verifier,
    redirectUri,
  })
  try {
    const identity = await verifyIdToken(tokens.idToken, {
      clientId: callback.clientId,
      nonce,
    })
    if (registration?.subject && registration.subject !== identity.subject) {
      throw new ChatGptSignInError(
        'different-account',
        'another account signed in',
      )
    }
    saveRegistration({
      clientId: callback.clientId,
      subject: identity.subject,
    })
    if (!tokens.scopes.includes(PLAN_SCOPE)) {
      throw new ChatGptSignInError('plan-off', 'plan usage was not granted')
    }
    if (!tokens.refreshToken) {
      throw new ChatGptSignInError('failed', 'OpenAI sent no refresh token')
    }
    stillOurs()
    return {
      session: {
        clientId: callback.clientId,
        subject: identity.subject,
        email: identity.email,
        refreshToken: tokens.refreshToken,
      },
      tokens,
    }
  } catch (err) {
    // These tokens are not going to be used, so they should not stay alive.
    discard(callback.clientId, tokens)
    throw err
  }
}

function discard(clientId: string, tokens: ChatGptTokens): void {
  if (!tokens.refreshToken) return
  void revokeSession({ clientId, refreshToken: tokens.refreshToken })
}

/**
 * Sign in, then hand the result to `connect`, which turns the provider on.
 * Resolves to null on success and when the attempt was cancelled or replaced,
 * otherwise to the reason it failed, which is also in the shared state.
 */
export async function signInWithChatGpt(
  options: ChatGptSignInOptions,
  connect: (result: ChatGptSignInResult) => Promise<void>,
): Promise<ChatGptSignInReason | null> {
  closeListener()
  const attempt = ++current
  setState({ phase: 'waiting', url: null })
  try {
    const result = await run(attempt, options)
    await underSessionLock(async () => {
      adoptTokens(result.tokens)
      try {
        await connect(result)
      } catch (err) {
        adoptTokens(null)
        discard(result.session.clientId, result.tokens)
        throw err
      }
    })
    if (attempt === current) setState({ phase: 'connected' })
    return null
  } catch (err) {
    if (err instanceof Superseded || attempt !== current) return null
    closeListener()
    const reason = err instanceof ChatGptSignInError ? err.reason : 'failed'
    // The message names the step, never a token or a URL that carries one.
    console.warn(
      '[chatgpt] sign-in did not finish:',
      err instanceof Error ? err.message : err,
    )
    setState({ phase: 'error', reason })
    return reason
  }
}
