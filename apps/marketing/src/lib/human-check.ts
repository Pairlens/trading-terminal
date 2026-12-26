// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The check that a person, not a script, asks for a sign-in code: Cloudflare
// Turnstile, the same widget the terminal signs in with. It stays invisible
// unless Cloudflare wants a click, and its script loads when it is needed.

/** The public half of the "Pairlens sign-in" widget. */
const SITE_KEY = '0x4AAAAAAG5XQdFrCUurS7Rt'
const SCRIPT =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
/** Long enough for somebody who has to tick a box. */
const PATIENCE_MS = 2 * 60_000

interface Turnstile {
  render: (holder: HTMLElement, options: Record<string, unknown>) => string
  remove: (id: string) => void
}

declare global {
  interface Window {
    turnstile?: Turnstile
  }
}

function load(): Promise<Turnstile> {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = SCRIPT
    script.onload = () =>
      window.turnstile ? resolve(window.turnstile) : reject()
    script.onerror = () => {
      script.remove()
      reject()
    }
    document.head.append(script)
  })
}

/**
 * Solves one check inside `holder`. Without a token (a content blocker, a page
 * on localhost) the email is still asked for, and the server decides.
 */
export async function humanCheck(
  holder: HTMLElement,
): Promise<string | undefined> {
  if (location.protocol !== 'https:') return undefined
  const turnstile = await load().catch(() => undefined)
  if (!turnstile) return undefined

  return new Promise((resolve) => {
    let timer = 0
    const finish = (token?: string) => {
      clearTimeout(timer)
      turnstile.remove(widget)
      resolve(token)
    }
    timer = window.setTimeout(finish, PATIENCE_MS)
    const widget = turnstile.render(holder, {
      sitekey: SITE_KEY,
      action: 'sign-in-code',
      appearance: 'interaction-only',
      theme: 'light',
      callback: finish,
      'timeout-callback': () => finish(),
      'unsupported-callback': () => finish(),
      // `true` says it is dealt with, or Turnstile throws in the console.
      'error-callback': () => {
        finish()
        return true
      },
    })
  })
}
