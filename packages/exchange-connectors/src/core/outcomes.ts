// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: MIT
/**
 * Outcomes by the exchange's own name for them, for an exchange that has too
 * many to list. Each one is looked up once and kept, and what a file may answer
 * for others along the way is kept too.
 */

import type { Market } from '../types'

const MINUTE_MS = 60_000
const HOUR_MS = 3_600_000

type Kept = { market: Market | null; until: number }

/**
 * How long what we know of it holds. One that has paid stays as it is, and one
 * whose time is up may pay at any moment.
 */
function goodFor(market: Market | null, now: number): number {
  if (!market) return now + MINUTE_MS
  const { paid = null, endsAt = null } = market.outcome ?? {}
  if (paid !== null) return Infinity
  const end = endsAt ?? Infinity
  return Math.max(now + MINUTE_MS, Math.min(now + HOUR_MS, end))
}

export type Outcomes = {
  /** The one we know, as long as that holds. */
  known: (id: string) => Market | null
  /** Those there are, in this order. What the exchange does not have is missing. */
  find: (ids: Array<string>) => Promise<Array<Market>>
}

export function createOutcomes(
  places: Array<(ids: Array<string>) => Promise<Array<Market>>>,
): Outcomes {
  const kept = new Map<string, Kept>()
  const underway = new Map<string, Promise<void>>()

  const isGood = (id: string): boolean =>
    (kept.get(id)?.until ?? 0) > Date.now()

  const lookUp = async (ids: Array<string>): Promise<void> => {
    let missing = ids
    for (const place of places) {
      if (missing.length === 0) break
      const found = await place(missing)
      const now = Date.now()
      for (const market of found) {
        kept.set(market.id, { market, until: goodFor(market, now) })
      }
      const names = new Set(found.map(({ id }) => id))
      missing = missing.filter((id) => !names.has(id))
    }
    for (const id of missing) {
      kept.set(id, { market: null, until: goodFor(null, Date.now()) })
    }
  }

  return {
    known: (id) => (isGood(id) ? (kept.get(id)?.market ?? null) : null),
    async find(ids) {
      const old = [...new Set(ids)].filter((id) => !isGood(id))
      const fresh = old.filter((id) => !underway.has(id))
      if (fresh.length > 0) {
        const mine = lookUp(fresh).finally(() => {
          for (const id of fresh) underway.delete(id)
        })
        for (const id of fresh) underway.set(id, mine)
      }
      try {
        await Promise.all(old.map((id) => underway.get(id)))
      } catch (error) {
        // What we knew an hour ago beats nothing.
        if (old.some((id) => !kept.get(id)?.market)) throw error
      }
      return ids.flatMap((id) => kept.get(id)?.market ?? [])
    },
  }
}
