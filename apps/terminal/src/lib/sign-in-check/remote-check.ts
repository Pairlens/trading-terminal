// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import {
  BRIDGE_MESSAGE_TYPE,
  CHECK_TIMEOUT_MS,
  bridgeUrl,
  checkFailed,
  failureFromBridgeError,
  failureFromDesktopError,
  isPlausibleToken,
} from './config'
import type { CheckTheme, SignInCheckResult } from './config'

type RemoteCheckInput = {
  bridge: string
  siteKey: string
  theme: CheckTheme
  language: string
}

/**
 * Desktop: Rust opens the "Security check" window on the bridge page and
 * resolves with the token it intercepts from the page's last navigation
 * (`apps/desktop/src-tauri/src/security_check.rs`). The bridge URL is compiled
 * into the app, not passed from here, so this webview cannot point that
 * window anywhere else.
 */
export async function solveInDesktopWindow(
  input: Omit<RemoteCheckInput, 'bridge'> & { title: string },
): Promise<SignInCheckResult> {
  try {
    const { invoke } = await import('@tauri-apps/api/core')
    const token = await invoke<string>('security_check', {
      siteKey: input.siteKey,
      theme: input.theme,
      language: input.language,
      title: input.title,
    })
    return isPlausibleToken(token)
      ? { token, failure: null }
      : checkFailed('failed')
  } catch (error) {
    return checkFailed(failureFromDesktopError(error))
  }
}

/**
 * Localhost dev: the bridge page as a popup. It posts the token to
 * `window.opener` with our exact origin as the target, and only when that
 * origin is a loopback one, so no other site can borrow it to collect tokens.
 * Here the message must come from that popup and from the bridge's origin.
 */
export function solveInPopup(
  input: RemoteCheckInput,
): Promise<SignInCheckResult> {
  const url = bridgeUrl(input.bridge, {
    siteKey: input.siteKey,
    theme: input.theme,
    language: input.language,
    mode: 'popup',
    origin: window.location.origin,
  })
  const bridgeOrigin = new URL(url).origin
  const popup = window.open(
    url,
    'pairlens-security-check',
    'popup,width=440,height=520',
  )
  if (!popup) return Promise.resolve(checkFailed('blocked'))

  return new Promise((resolve) => {
    let settled = false
    const finish = (result: SignInCheckResult) => {
      if (settled) return
      settled = true
      window.removeEventListener('message', onMessage)
      window.clearInterval(closedPoll)
      window.clearTimeout(timeout)
      resolve(result)
    }

    function onMessage(event: MessageEvent) {
      if (event.origin !== bridgeOrigin || event.source !== popup) return
      const data = event.data as {
        type?: unknown
        token?: unknown
        error?: unknown
      } | null
      if (!data || data.type !== BRIDGE_MESSAGE_TYPE) return
      if (isPlausibleToken(data.token)) {
        finish({ token: data.token, failure: null })
      } else {
        finish(checkFailed(failureFromBridgeError(data.error)))
      }
    }

    window.addEventListener('message', onMessage)
    // The bridge posts and then closes itself, and `closed` can turn true
    // before the posted message is dispatched here. Give the message a beat
    // to land before reading a closed popup as the user closing it.
    const closedPoll = window.setInterval(() => {
      if (!popup.closed) return
      window.clearInterval(closedPoll)
      window.setTimeout(() => finish(checkFailed('closed')), 600)
    }, 400)
    const timeout = window.setTimeout(() => {
      popup.close()
      finish(checkFailed('timeout'))
    }, CHECK_TIMEOUT_MS)
  })
}
