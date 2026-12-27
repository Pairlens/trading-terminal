// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * When the asset classes nobody is looking at get their data.
 *
 * One at a time, after the board on screen has had its turn, and again before
 * what they fetched is thrown away. The timing is here and nothing else, so it
 * can be tested without a board: what a class asks for is in
 * `discovery-warmers.tsx`.
 */
import type { DiscoverySectionId } from '@/lib/layout/workspaces/discovery-sections'

/** The board on screen comes first: its panels ask in the first seconds. */
export const SETTLE_MS = 2_500
/** Between one class and the next, so six of them are not one burst. */
export const GAP_MS = 1_500
/**
 * Between one round and the next. Most of these answers are kept for ten
 * minutes, and that is also as old as a price may be on a board that is about to
 * replace it.
 */
export const ROUND_MS = 9 * 60_000
/** How often a hidden window looks whether somebody is back. */
const HIDDEN_MS = 5_000

/**
 * The slowest class first, measured from the click on its tab to the last
 * number on the board: on-chain is paced to one request every 1.2 seconds, and
 * perps ask every exchange.
 */
const SLOWEST_FIRST: ReadonlyArray<DiscoverySectionId> = [
  'dex',
  'perp',
  'prediction',
  'stocks',
  'memecoin',
  'spot',
  'nft',
]

export function warmOrder(
  sections: ReadonlyArray<DiscoverySectionId>,
): Array<DiscoverySectionId> {
  return SLOWEST_FIRST.filter((id) => sections.includes(id))
}

/** When the last round began, so that leaving Discovery and coming back is not
 *  a reason for another one. */
let lastRoundAt = Number.NEGATIVE_INFINITY

export type WarmRoundsOptions = {
  /** Read at the start of each round. */
  sections: () => ReadonlyArray<DiscoverySectionId>
  /** The one on screen, read at each step: it needs nobody to ask for it. */
  active: () => DiscoverySectionId
  hidden: () => boolean
  warm: (section: DiscoverySectionId) => void
  /** After the last class of a round. */
  onRoundEnd?: () => void
  now?: () => number
}

/** Returns what stops it. */
export function startWarmRounds({
  sections,
  active,
  hidden,
  warm,
  onRoundEnd,
  now = Date.now,
}: WarmRoundsOptions): () => void {
  let timer: ReturnType<typeof setTimeout>
  const after = (ms: number, run: () => void) => {
    timer = setTimeout(() => (hidden() ? after(HIDDEN_MS, run) : run()), ms)
  }

  const round = () => {
    lastRoundAt = now()
    const queue = warmOrder(sections())
    const next = () => {
      const section = queue.shift()
      if (!section) {
        onRoundEnd?.()
        after(ROUND_MS, round)
        return
      }
      if (section === active()) {
        next()
        return
      }
      warm(section)
      after(GAP_MS, next)
    }
    next()
  }

  after(Math.max(SETTLE_MS, lastRoundAt + ROUND_MS - now()), round)
  return () => clearTimeout(timer)
}

/** Test seam: rounds remember across mounts, so tests need to forget. */
export function resetWarmRoundsForTests(): void {
  lastRoundAt = Number.NEGATIVE_INFINITY
}
