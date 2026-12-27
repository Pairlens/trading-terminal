// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Where each asset's logo is, kept from one start to the next.
 *
 * A logo costs two requests: one to learn its address and one for the picture.
 * The picture stays in the browser's own cache for good, the address did not,
 * so every start asked for the addresses of everything on screen before it
 * could draw pictures it already had. Fifty of them, on a Discovery board.
 *
 * An address holds for a week. "There is no logo for this" holds for a day,
 * because that is the answer that changes.
 */

const STORAGE_KEY = 'pairlens:symbol-logos'
const DAY_MS = 24 * 60 * 60_000
export const LOGO_HOLDS_MS = 7 * DAY_MS
export const NO_LOGO_HOLDS_MS = DAY_MS
/** The ones looked up last win. A few bytes each, and far more than a screen. */
const MAX_KEPT = 500

type KeptLogo = { url: string | null; at: number }

let kept: Map<string, KeptLogo> | null = null
let saving: ReturnType<typeof setTimeout> | null = null

/** What an asset's logo is kept as: the same ticker can be a coin and a stock. */
export const logoKey = (symbol: string, assetClass = 'crypto'): string =>
  `${assetClass}:${symbol.toLowerCase()}`

/** How long an answer is good for, whichever of the two it is. */
export const logoHoldsMs = (url: string | null | undefined): number =>
  url ? LOGO_HOLDS_MS : NO_LOGO_HOLDS_MS

function load(): Map<string, KeptLogo> {
  if (kept) return kept
  kept = new Map()
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]') as unknown
    if (!Array.isArray(raw)) return kept
    for (const row of raw as Array<unknown>) {
      if (!Array.isArray(row)) continue
      const [key, url, at] = row as Array<unknown>
      if (typeof key !== 'string' || typeof at !== 'number') continue
      if (url !== null && typeof url !== 'string') continue
      kept.set(key, { url, at })
    }
  } catch {
    // Storage refused, or something else wrote there: every logo is looked up.
  }
  return kept
}

/** What was found the last time, unless that was too long ago. */
export function keptLogo(key: string, now = Date.now()): KeptLogo | undefined {
  const logo = load().get(key)
  if (!logo || now - logo.at >= logoHoldsMs(logo.url)) return undefined
  return logo
}

export function keepLogo(
  key: string,
  url: string | null,
  now = Date.now(),
): void {
  const logos = load()
  // Out and in again, so the map stays in the order they were looked up.
  logos.delete(key)
  logos.set(key, { url, at: now })
  // They arrive by the dozen.
  saving ??= setTimeout(save, 1_000)
}

/**
 * A list of coins from the App Server says where their logos are, so no row
 * that shows one of them has to ask. Only what the server itself names: the
 * public source it falls back to has pictures of its own, and those are no
 * answer for the next start.
 */
export function keepLogosOf(
  coins: ReadonlyArray<{ symbol: string; logoUrl: string | null }>,
  now = Date.now(),
): void {
  for (const { symbol, logoUrl } of coins) {
    if (!logoUrl?.startsWith('/')) continue
    const key = logoKey(symbol)
    if (!keptLogo(key, now)?.url) keepLogo(key, logoUrl, now)
  }
}

function save(): void {
  saving = null
  const rows = [...load()]
    .slice(-MAX_KEPT)
    .map(([key, { url, at }]) => [key, url, at])
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rows))
  } catch {
    // Full, or refused. The logos of this session are still in memory.
  }
}

/** Test seams: forget what is in memory, and write without the wait. */
export function resetLogosForTests(): void {
  if (saving) clearTimeout(saving)
  saving = null
  kept = null
}
export function saveLogosForTests(): void {
  if (saving) clearTimeout(saving)
  save()
}
