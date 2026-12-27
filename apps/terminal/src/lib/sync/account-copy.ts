// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Bringing one document of the account and what this device has together:
 * read the account's copy, compare, write here what is newer there, and only
 * then write there. A device never writes over what it has not read, which is
 * how a freshly signed-in one used to empty the account.
 *
 * There is no upload and no download, only `settle`, whatever the reason for
 * it was. What each document holds is in `boards.ts`, `chart-marks.ts`,
 * `automation.ts` and `watchlists.ts`.
 */
import { bringTogether } from './two-sides'
import type { SyncDomainId } from './sync-domains'
import type { Items, Seen, Verdict } from './two-sides'
import { printOf } from '@/lib/value-print'

export type AccountFetch = (
  path: string,
  init: RequestInit,
) => Promise<Response>

export type AccountDocument = {
  items: Items
  /** When each thing was last changed, on the clock of who changed it. */
  at: Record<string, number>
  /**
   * What this version cannot read, by name: something a newer one keeps, or
   * something damaged. It goes back the way it came.
   */
  foreign: Record<string, unknown>
  /**
   * What was deleted, by name, and when. Only where 0.12 and older write too:
   * they send the whole set as they know it, so what is missing there without
   * being in here was left out, not deleted.
   */
  deleted?: Record<string, number>
}

export type Conflict = {
  /**
   * `new-device` the first time a device that never synced meets the account,
   * `known-device` the first time one does that synced before both sides were
   * compared (0.12 and older), `later` ever after.
   */
  moment: 'new-device' | 'known-device' | 'later'
  hereAt: number
  thereAt: number
}

export type AccountCopy = {
  name: string
  /** The switch in Settings it goes by. */
  domain: SyncDomainId
  /** Whether a write under this key changes something in the document. */
  owns: (key: string) => boolean
  /**
   * What this device has, all of it: what is missing was deleted. `seen` tells
   * a default nobody touched from one somebody went back to. Null when it
   * cannot be said yet.
   */
  readHere: (seen: Seen, userId: string) => Items | null
  /** Writes and shows the changes. False when the device had no room. */
  writeHere: (changes: Items, userId: string) => boolean
  /** Null when the account has none yet. Throws when it cannot be read. */
  load: (fetch: AccountFetch) => Promise<AccountDocument | null>
  /**
   * What 0.12 and older left in the account, which wrote and never read. Asked
   * for once, by a device that meets an account without the document.
   */
  loadOld?: (fetch: AccountFetch) => Promise<AccountDocument>
  /** `before` is what was loaded. */
  save: (
    fetch: AccountFetch,
    document: AccountDocument,
    before: AccountDocument,
  ) => Promise<void>
  decide: (
    name: string,
    here: unknown,
    there: unknown,
    conflict: Conflict,
  ) => Verdict
  print?: (name: string, value: unknown) => string
}

export type SettleContext = {
  userId: string
  fetch: AccountFetch
  /** Asked again after every wait: the switch may have gone off meanwhile. */
  allowed: () => boolean
  /** Whether this device synced with a version that did not compare. */
  syncedBefore: boolean
}

const SEEN_PREFIX = 'pairlens:sync-seen:'
const CHANGED_PREFIX = 'pairlens:sync-ts:'

const printAny = (_name: string, value: unknown): string => printOf(value)

export const nothing = (): AccountDocument => ({
  items: {},
  at: {},
  foreign: {},
})

type SavedSeen = { user: string; seen: Seen }

function readSeen(name: string, user: string): Seen | null {
  try {
    const raw = localStorage.getItem(`${SEEN_PREFIX}${name}`)
    const saved = raw ? (JSON.parse(raw) as Partial<SavedSeen> | null) : null
    // Somebody else's account: nothing is known about this one.
    if (saved?.user === user && saved.seen) return saved.seen
  } catch {
    // Damaged. Starting over keeps what is on both sides.
  }
  return null
}

function writeSeen(name: string, user: string, seen: Seen): void {
  const saved: SavedSeen = { user, seen }
  localStorage.setItem(`${SEEN_PREFIX}${name}`, JSON.stringify(saved))
}

/** Remember that this device changed something just now. */
export function noteChangedHere(name: string): void {
  try {
    localStorage.setItem(`${CHANGED_PREFIX}${name}`, String(Date.now()))
  } catch {
    // Without it the account's copy counts as the newer one.
  }
}

function changedHereAt(name: string): number {
  return Number(localStorage.getItem(`${CHANGED_PREFIX}${name}`)) || 0
}

/**
 * What both sides had the last time, where the account says what was deleted.
 * What it only misses counts as new here, and goes back.
 */
function withDeleted(
  { items, deleted }: AccountDocument,
  known: Seen | null,
  here: Items,
  print: (name: string, value: unknown) => string,
): Seen {
  if (!deleted) return known ?? {}
  // The first time, nothing here can be told from what was made here since.
  const seen =
    known ??
    Object.fromEntries(
      Object.keys(deleted)
        .filter((name) => name in here)
        .map((name) => [name, print(name, here[name])]),
    )
  return Object.fromEntries(
    Object.entries(seen).filter(([name]) => name in items || name in deleted),
  )
}

/** One window at a time: they all read and write the same storage. */
async function alone<T>(name: string, run: () => Promise<T>): Promise<T> {
  const locks = (globalThis.navigator as Partial<Navigator> | undefined)?.locks
  if (!locks) return run()
  return await locks.request(`pairlens:sync:${name}`, run)
}

/**
 * Returns what this device had changed itself and lost to the account's copy,
 * so somebody can be offered to have it back.
 */
export function settle(
  copy: AccountCopy,
  context: SettleContext,
): Promise<Items> {
  return alone(copy.name, async () => {
    if (!context.allowed()) return {}
    const stored = await copy.load(context.fetch)
    const known = readSeen(copy.name, context.userId)
    const document =
      stored ??
      (known === null ? await copy.loadOld?.(context.fetch) : null) ??
      nothing()
    if (!context.allowed()) return {}

    // From here to the write there is no waiting, so nothing can change here
    // in between.

    // An account without the document has not deleted anything. It is a new
    // one, or its data is gone.
    const seenBefore = stored === null ? {} : (known ?? {})
    const here = copy.readHere(seenBefore, context.userId)
    if (here === null) return {}
    for (const name of Object.keys(document.foreign)) delete here[name]
    const moment =
      known !== null
        ? 'later'
        : context.syncedBefore
          ? 'known-device'
          : 'new-device'

    const result = bringTogether({
      here,
      there: document.items,
      seen:
        stored === null
          ? {}
          : withDeleted(stored, known, here, copy.print ?? printAny),
      print: copy.print,
      decide: (name, mine, theirs) =>
        copy.decide(name, mine, theirs, {
          moment,
          hereAt: changedHereAt(name),
          thereAt: document.at[name] ?? 0,
        }),
    })

    if (Object.keys(result.forHere).length > 0) {
      // Without this, what did not fit would look deleted the next time.
      if (!copy.writeHere(result.forHere, context.userId))
        throw new Error('no room here')
    }
    writeSeen(copy.name, context.userId, result.seenHere)

    // Saved the first time even when it is empty, so that the account has one.
    if (result.forThere === null && stored !== null) return result.lost
    const items = result.forThere ?? document.items
    const at: Record<string, number> = {}
    const now = Date.now()
    for (const [name, value] of Object.entries(items)) {
      at[name] =
        value === document.items[name]
          ? (document.at[name] ?? 0)
          : Math.min(changedHereAt(name) || now, now)
    }
    const { foreign } = document
    await copy.save(context.fetch, { items, at, foreign }, document)
    writeSeen(copy.name, context.userId, result.seenBoth)
    return result.lost
  })
}
