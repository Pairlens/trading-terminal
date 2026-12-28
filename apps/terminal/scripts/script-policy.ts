// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
//
// The Content-Security-Policy of the terminal in a browser.
//
// A browser profile keeps keys in the vault, and the vault opens for whoever
// runs code in this page. So the page says which code that may be: the files of
// this build, and the few scripts written into the shell, each named by the
// hash of its text. A script that gets in as text somewhere (a name, a post, an
// answer) is none of these, and the browser leaves it alone.
//
// It is written into the page and not sent by Vercel, because the hashes are
// only known once the shell is built. That also gives it to whoever hosts the
// build somewhere else. Two things do not work from inside a page and stay in
// vercel.json: `frame-ancestors`, and a policy for go.html and turnstile.html.
//
// It says nothing about where the terminal may CONNECT. A plugin names its own
// hosts, an AI can run at any address the user types, and a page cannot widen
// its policy after it has loaded. The desktop shell can, and has a policy of
// its own with a list of hosts (`src-tauri/src/csp.rs`), so its copy of the
// shell goes without this one (`apps/desktop/scripts/prepare-dist.ts`).
import { createHash } from 'node:crypto'

/** Cloudflare's check on a sign-in code: its script, and the frame it opens. */
const TURNSTILE = 'https://challenges.cloudflare.com'

const DIRECTIVES: Record<string, Array<string>> = {
  'default-src': ["'self'"],
  // `blob:` is how a plugin is loaded, `wasm-unsafe-eval` is Python.
  'script-src': ["'self'", "'wasm-unsafe-eval'", 'blob:', TURNSTILE],
  'worker-src': ["'self'", 'blob:'],
  'style-src': ["'self'", "'unsafe-inline'"],
  'font-src': ["'self'", 'data:'],
  'img-src': ["'self'", 'data:', 'blob:', 'https:', 'http:'],
  'connect-src': ["'self'", 'data:', 'blob:', 'https:', 'wss:', 'http:', 'ws:'],
  'frame-src': [TURNSTILE],
  'object-src': ["'none'"],
  'base-uri': ["'none'"],
  'form-action': ["'self'"],
}

const SCRIPT = /<script\b([^>]*)>([\s\S]*?)<\/script>/g
const POLICY = /<meta http-equiv="Content-Security-Policy"[^>]*>/g
const CHARSET = /<meta charset="utf-8"\s*\/?>/i

/** The scripts written into a page, by their text. */
const inlineScripts = (html: string): Array<string> =>
  [...html.matchAll(SCRIPT)]
    .filter(([, attributes]) => !/\ssrc=/.test(attributes))
    .map(([, , text]) => text)

const hashOf = (text: string): string =>
  `'sha256-${createHash('sha256').update(text).digest('base64')}'`

export function scriptPolicy(html: string): string {
  const hashes = [...new Set(inlineScripts(html).map(hashOf))]
  return Object.entries(DIRECTIVES)
    .map(([name, sources]) =>
      [name, ...sources, ...(name === 'script-src' ? hashes : [])].join(' '),
    )
    .join('; ')
}

/**
 * The page with its policy, as the last thing a build does to it: a script
 * that changes afterwards no longer runs. It holds for what comes behind it,
 * so it stands before the first script.
 */
export function withScriptPolicy(html: string): string {
  if (html.search(POLICY) !== -1)
    throw new Error('[shell] the page has a policy already')
  if (!CHARSET.test(html)) throw new Error('[shell] no charset in the page')
  const meta = `<meta http-equiv="Content-Security-Policy" content="${scriptPolicy(html)}"/>`
  const page = html.replace(CHARSET, (charset) => charset + meta)
  if (page.indexOf(meta) > page.indexOf('<script'))
    throw new Error('[shell] a script stands before the policy')
  return page
}

/** The page for a host that sends a policy of its own: the desktop shell. */
export function withoutScriptPolicy(html: string): string {
  const page = html.replace(POLICY, '')
  if (page === html) throw new Error('[shell] no policy to take out')
  return page
}
