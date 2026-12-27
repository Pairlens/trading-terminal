// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What somebody typed in the address row, and what an address is.
 *
 * Typed words are searched where the talk is (X, YouTube, Reddit, the news)
 * before the web at large, because that is what this panel is open for.
 */
import { SITES } from './sites'
import type { Site, SiteId } from './sites'

const WEB_SEARCH = 'https://duckduckgo.com/?q='

/** "x.com", "www.reddit.com/r/dogecoin", "localhost:3000". */
const LOOKS_LIKE_ADDRESS =
  /^(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?\.)+\p{L}{2,}(?::\d+)?(?:[/?#]\S*)?$/u
const LOOKS_LIKE_LOCAL =
  /^(?:localhost|\d{1,3}(?:\.\d{1,3}){3})(?::\d+)?(?:[/?#]\S*)?$/i

/** The address, when that is what was typed. Only websites. */
export function typedAddress(typed: string): string | null {
  const text = typed.trim()
  if (!text || /\s/.test(text)) return null
  const full = /^https?:\/\//i.test(text)
    ? text
    : LOOKS_LIKE_LOCAL.test(text)
      ? `http://${text}`
      : LOOKS_LIKE_ADDRESS.test(text)
        ? `https://${text}`
        : null
  if (!full) return null
  try {
    const url = new URL(full)
    return url.hostname ? url.href : null
  } catch {
    return null
  }
}

export type Suggestion =
  | { kind: 'address'; url: string }
  | { kind: 'site'; site: Site; words: string; url: string }
  | { kind: 'web'; words: string; url: string }

const SEARCHED: ReadonlyArray<SiteId> = [
  'x',
  'youtube',
  'google-news',
  'reddit',
]

/**
 * Where typed words can go. The site that is open comes first, so typing over
 * YouTube searches YouTube.
 */
export function suggestionsFor(
  typed: string,
  open: SiteId | null,
): Array<Suggestion> {
  const words = typed.trim()
  if (!words) return []
  const address = typedAddress(words)
  if (address) return [{ kind: 'address', url: address }]
  const order =
    open && SEARCHED.includes(open)
      ? [open, ...SEARCHED.filter((id) => id !== open)]
      : SEARCHED
  return [
    ...order.flatMap((id): Array<Suggestion> => {
      const site = SITES[id]
      return site.search
        ? [{ kind: 'site', site, words, url: site.search(words) }]
        : []
    }),
    { kind: 'web', words, url: `${WEB_SEARCH}${encodeURIComponent(words)}` },
  ]
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^(?:www|m|mobile)\./, '')
  } catch {
    return ''
  }
}

/**
 * The step of Google's sign-in that waits for a security key or a passkey. A
 * Mac hands those only to apps that Apple approved as a web browser, and the
 * Linux engine has no way to use them, so nothing would ever happen there.
 */
export function asksForKey(url: string): boolean {
  return /^https:\/\/accounts\.google\.com\/(?:[\w-]+\/)*challenge\/[sp]k(?:\/|\?|$)/.test(
    url,
  )
}

/** Which of our sites an address is, if it is one. */
export function siteAt(url: string): Site | null {
  const host = hostOf(url)
  if (!host) return null
  return (
    Object.values(SITES).find((site) =>
      site.hosts.some((name) => host === name || host.endsWith(`.${name}`)),
    ) ?? null
  )
}

/**
 * The page's name without what every site puts around it: the count of unread
 * things in front, the site's own name behind.
 */
export function pageName(title: string, url: string): string {
  const site = siteAt(url)
  let name = title.replace(/^\(\d[\d,.]*\+?\)\s*/, '').trim()
  // A page without a title of its own goes by its address.
  if (/^https?:\/\//i.test(name)) name = ''
  const host = hostOf(url)
  const own = [site?.name, host, host.split('.')[0]].filter(
    (word): word is string => Boolean(word),
  )
  const cut = /\s+[-–—|/·:•]\s+/g
  const parts = [...name.matchAll(cut)]
  const last = parts.at(-1)
  if (last?.index !== undefined) {
    const tail = name
      .slice(last.index + last[0].length)
      .trim()
      .toLowerCase()
    if (own.some((word) => tail === word.toLowerCase())) {
      name = name.slice(0, last.index).trim()
    }
  }
  return name || site?.name || host
}

/**
 * Whether two addresses are the same place. Sites add their own marks to an
 * address after it opens (`&src=typed_query`), and that is not somewhere else.
 */
export function samePlace(a: string, b: string): boolean {
  try {
    const one = new URL(a)
    const two = new URL(b)
    const path = (url: URL) => url.pathname.replace(/\/+$/, '')
    if (hostOf(a) !== hostOf(b) || path(one) !== path(two)) return false
    return [...two.searchParams].every(
      ([key, value]) =>
        !one.searchParams.has(key) || one.searchParams.get(key) === value,
    )
  } catch {
    return false
  }
}
