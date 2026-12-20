// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0

/**
 * The security check in front of sign-in code sends: a Cloudflare Turnstile
 * token the App Server verifies before it spends an email.
 *
 * Why it exists: on 2026-12-20 one host scripted the send endpoint and burned
 * the email provider's daily quota in seconds, so nobody else could get a
 * code. Rate limits bound that per IP; a solved challenge is what makes a
 * script pay for every email.
 *
 * Turnstile only runs on an http(s) page whose hostname the widget lists, and
 * the widget lists exactly one: terminal.pairlens.finance. So the token is
 * always solved there, in one of three ways:
 *
 * - `inline`: the hosted web terminal renders the widget in the sign-in form,
 *   invisible unless Cloudflare wants a click.
 * - `window`: the desktop app's page is `tauri://localhost`, which Turnstile
 *   refuses. Rust opens a small "Security check" window on the bridge page
 *   (`public/turnstile.html`) and reads the token from the page's final
 *   navigation, so the remote page never gets IPC. Exempting the desktop
 *   instead would be an exemption anyone could claim: Origin and User-Agent
 *   are just headers to a script.
 * - `popup`: localhost dev opens the same bridge page as a popup, which
 *   posts the token back to loopback openers only.
 *
 * Nothing here ever blocks a send. A check that could not run sends without a
 * token and the server decides: in `report` mode it logs and sends anyway, in
 * `enforce` mode it refuses with a code `describeSendRefusal` explains.
 */

/** Request header the App Server reads the token from (allowed by its CORS). */
export const SIGN_IN_CHECK_HEADER = 'X-Captcha-Response'

/** Turnstile action; the server rejects a token solved for anything else. */
export const SIGN_IN_CHECK_ACTION = 'sign-in-code'

/** Pairlens Cloud's App Server, the one the bundled site key belongs to. */
export const PAIRLENS_CLOUD_APP_SERVER = 'https://api.pairlens.finance'

/**
 * Public site key of the "Pairlens sign-in" widget (hostname
 * terminal.pairlens.finance). Site keys are public by design: the secret half
 * lives only on the App Server.
 */
export const PAIRLENS_CLOUD_SITE_KEY = '0x4AAAAAAG5XQdFrCUurS7Rt'

/** Where every out-of-page check is solved. */
export const DEFAULT_BRIDGE_URL =
  'https://terminal.pairlens.finance/turnstile.html'

export const TURNSTILE_SCRIPT_URL =
  'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

/** postMessage type the popup bridge answers with. */
export const BRIDGE_MESSAGE_TYPE = 'pairlens:turnstile'

/**
 * How long an out-of-page check may take, interaction included. Turnstile's
 * own tokens live 300 s, so waiting longer would only hand back a dead one.
 */
export const CHECK_TIMEOUT_MS = 5 * 60_000

/** Turnstile's documented maximum token length. */
export const MAX_TOKEN_LENGTH = 2048

export type SignInCheckMode = 'off' | 'inline' | 'popup' | 'window'

/** Why a check produced no token. Mirrored by the `sign_in_check_failed` event. */
export type SignInCheckFailure =
  'blocked' | 'closed' | 'failed' | 'timeout' | 'unsupported'

export type SignInCheckResult =
  | { token: string; failure: null }
  | { token: null; failure: SignInCheckFailure | null }

export const NO_CHECK: SignInCheckResult = { token: null, failure: null }

export function checkFailed(failure: SignInCheckFailure): SignInCheckResult {
  return { token: null, failure }
}

/**
 * The site key this build checks with. An explicit `VITE_TURNSTILE_SITE_KEY`
 * wins (empty turns the check off, for a self-hosted App Server without
 * Turnstile); otherwise a build that talks to Pairlens Cloud uses the cloud
 * widget, and anything else has no check.
 */
export function resolveSiteKey(env: {
  siteKey?: string
  appServerUrl?: string
}): string | null {
  if (env.siteKey !== undefined) {
    const explicit = env.siteKey.trim()
    return isValidSiteKey(explicit) ? explicit : null
  }
  const server = (env.appServerUrl ?? '').trim().replace(/\/+$/, '')
  return server === PAIRLENS_CLOUD_APP_SERVER ? PAIRLENS_CLOUD_SITE_KEY : null
}

export function isValidSiteKey(value: string): boolean {
  return /^[0-9A-Za-z_-]{1,64}$/.test(value)
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1'])

export function isLoopbackHost(hostname: string): boolean {
  return LOOPBACK_HOSTS.has(hostname.toLowerCase())
}

/**
 * Which way this page solves the check. Desktop always uses the native window;
 * a page on a real https host renders inline (the hosted terminal, or a
 * self-hosted one with its own widget); a loopback page cannot be on any
 * widget's hostname list, so it borrows the bridge as a popup.
 */
export function resolveSignInCheckMode(input: {
  siteKey: string | null
  isDesktop: boolean
  location: { protocol: string; hostname: string } | null
}): SignInCheckMode {
  if (!input.siteKey) return 'off'
  if (input.isDesktop) return 'window'
  if (!input.location) return 'off'
  const { protocol, hostname } = input.location
  if (protocol !== 'http:' && protocol !== 'https:') return 'off'
  if (isLoopbackHost(hostname)) return 'popup'
  return protocol === 'https:' ? 'inline' : 'off'
}

/**
 * Turnstile's own language code for an i18n language. Our 17 locales are all
 * supported; Traditional Chinese is the one that needs renaming.
 */
const TURNSTILE_LANGUAGES = new Set([
  'ar',
  'bg',
  'cs',
  'da',
  'de',
  'el',
  'en',
  'es',
  'fa',
  'fi',
  'fr',
  'he',
  'hi',
  'hr',
  'hu',
  'id',
  'it',
  'ja',
  'ko',
  'lt',
  'ms',
  'nb',
  'nl',
  'pl',
  'pt',
  'ro',
  'ru',
  'sk',
  'sl',
  'sr',
  'sv',
  'sw',
  'th',
  'tl',
  'tr',
  'uk',
  'vi',
  'zh',
])

export function turnstileLanguage(language: string | undefined): string {
  const value = (language ?? '').trim().toLowerCase()
  if (value === 'zh-hant' || value === 'zh-tw' || value === 'zh-hk') {
    return 'zh-tw'
  }
  const primary = value.split('-')[0] ?? ''
  return TURNSTILE_LANGUAGES.has(primary) ? primary : 'auto'
}

export type CheckTheme = 'light' | 'dark'

/** The bridge page URL for an out-of-page check. */
export function bridgeUrl(
  base: string,
  params: {
    siteKey: string
    theme: CheckTheme
    language: string
    mode: 'popup' | 'window'
    /** Popup only: the loopback origin the token is posted back to. */
    origin?: string
  },
): string {
  const url = new URL(base)
  url.searchParams.set('sitekey', params.siteKey)
  url.searchParams.set('theme', params.theme)
  url.searchParams.set('lang', params.language)
  url.searchParams.set('mode', params.mode)
  if (params.origin) url.searchParams.set('origin', params.origin)
  return url.toString()
}

/** A token as Turnstile issues it: printable ASCII, no whitespace. */
export function isPlausibleToken(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= MAX_TOKEN_LENGTH &&
    /^[\x21-\x7e]+$/.test(value)
  )
}

/** Maps the desktop command's error string onto a failure reason. */
export function failureFromDesktopError(error: unknown): SignInCheckFailure {
  const text = String(
    error instanceof Error ? error.message : (error ?? ''),
  ).trim()
  if (text === 'closed') return 'closed'
  if (text === 'timeout') return 'timeout'
  if (text === 'unsupported') return 'unsupported'
  if (text === 'blocked') return 'blocked'
  return 'failed'
}

/** Maps a bridge `error` value (ours or a Turnstile error code) the same way. */
export function failureFromBridgeError(error: unknown): SignInCheckFailure {
  if (error === 'unsupported') return 'unsupported'
  if (error === 'timeout') return 'timeout'
  if (error === 'blocked') return 'blocked'
  return 'failed'
}
