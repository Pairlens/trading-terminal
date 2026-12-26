// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Looks at the user's ideas each time a candle they wait for closes, for as
 * long as the terminal is open, and catches up on what closed while it was
 * not. One request per instrument, straight to its own venue.
 */
import { isVenueBoundClass, parseMarketRef } from '@pairlens/shared/market-ref'
import { TIMEFRAME_TO_MS } from '@pairlens/shared/timeframe'
import { applyJudged, judge, nextClose, overdue } from './idea-check'
import type { IdeaMemory } from './memory'
import type { Candle } from '@pairlens/shared/types'
import type { ProbeHistoryOptions } from '@/lib/market-data-provider'
import {
  storedMemory,
  useAssistantMemoryStore,
} from '@/stores/assistant-memory-store'

/** Its entries in the notification log, which the assistant itself announces. */
export const IDEA_EVENT = 'assistant-idea'

/** A venue needs a moment to settle a candle that has just closed. */
const SETTLE_MS = 5_000
/** First wait when a venue had no answer. It doubles from there. */
const RETRY_MS = 60_000
const PAGE = 300
/** Enough for a month of quarter hours, the longest an idea can be behind. */
const MAX_PAGES = 12
/** What a timer can count to. */
const LONGEST_WAIT_MS = 2 ** 31 - 1

export type IdeaWatchOptions = {
  /** One venue and no other: a price from elsewhere proves nothing. */
  history: (
    market: string,
    pair: string,
    timeframe: string,
    limit: number,
    options?: ProbeHistoryOptions,
  ) => Promise<Array<Candle>> | null
  /** An idea turned on, or was proven wrong. */
  onTurned: (item: IdeaMemory) => void
  now?: () => number
}

/** Every candle since the oldest look, newest page first. */
async function candlesSince(
  { history }: IdeaWatchOptions,
  { ref, timeframe }: IdeaMemory['idea'],
  since: number,
  now: number,
): Promise<Array<Candle>> {
  const market = parseMarketRef(ref)
  if (!market) return []
  const length = TIMEFRAME_TO_MS[timeframe]
  const all: Array<Candle> = []
  let endTs: number | undefined
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const missing = Math.ceil(((endTs ?? now) - since) / length) + 2
    const got = await history(
      market.market,
      market.id,
      timeframe,
      Math.min(missing, PAGE),
      {
        allowWildcardProvider: isVenueBoundClass(market.cls),
        ...(endTs === undefined ? {} : { endTs }),
      },
    )
    const older = (got ?? []).filter(({ ts }) => ts < (endTs ?? Infinity))
    if (older.length === 0) break
    all.push(...older)
    endTs = Math.min(...older.map(({ ts }) => ts))
    // The one before it closed when this one opened, so it was looked at.
    if (endTs <= since) break
  }
  // A venue without this size of candle answers with another one, and those
  // close at other prices.
  const starts = [...new Set(all.map(({ ts }) => ts))].sort((a, b) => a - b)
  const shortest = Math.min(
    ...starts.slice(1).map((ts, i) => ts - (starts[i] ?? 0)),
  )
  return shortest < length ? [] : all
}

/** Look at everything that is due. Answers whether all of it could be. */
export async function checkIdeas(options: IdeaWatchOptions): Promise<boolean> {
  const now = options.now?.() ?? Date.now()
  const groups = new Map<string, Array<IdeaMemory>>()
  for (const item of overdue(storedMemory(), now)) {
    const key = `${item.idea.ref} ${item.idea.timeframe}`
    groups.set(key, [...(groups.get(key) ?? []), item])
  }
  for (const group of groups.values()) {
    const [first] = group
    if (!first) continue
    const since = Math.min(...group.map(({ checkedTo }) => checkedTo))
    const candles = await candlesSince(options, first.idea, since, now).catch(
      () => [],
    )
    for (const item of group) {
      const judged = judge(item, candles, now)
      if (judged === item) continue
      const { change } = useAssistantMemoryStore.getState()
      change((memory) => applyJudged(memory, judged, now))
      // Forgotten or changed while the venue was answering: then it is not
      // news any more.
      const kept = storedMemory().items.find(({ id }) => id === item.id)
      if (
        judged.state !== item.state &&
        kept?.kind === 'idea' &&
        kept.checkedTo === judged.checkedTo
      )
        options.onTurned(kept)
    }
  }
  return overdue(storedMemory(), now).length === 0
}

/** One window looks for all of them, so that nothing is asked twice. */
async function alone(look: () => Promise<boolean>): Promise<boolean> {
  const locks = (globalThis.navigator as Navigator | undefined)?.locks
  if (!locks) return look()
  return locks.request('pairlens:ideas', { ifAvailable: true }, (lock) =>
    lock ? look() : true,
  )
}

/** Keep looking until the returned function is called. */
export function watchIdeas(options: IdeaWatchOptions): () => void {
  const clock = options.now ?? Date.now
  let timer: ReturnType<typeof setTimeout> | undefined
  let retry = RETRY_MS
  let looking = false
  let stopped = false

  const plan = (allDone: boolean) => {
    clearTimeout(timer)
    if (stopped) return
    const now = clock()
    const next = nextClose(storedMemory(), now)
    if (next === null) return
    const untilNext = next - now + SETTLE_MS
    timer = setTimeout(
      () => void look(),
      Math.min(
        allDone ? untilNext : Math.min(retry, untilNext),
        LONGEST_WAIT_MS,
      ),
    )
    retry = allDone ? RETRY_MS : retry * 2
  }

  const look = async () => {
    if (looking || stopped) return
    looking = true
    const allDone = await alone(() => checkIdeas(options)).catch(() => false)
    looking = false
    plan(allDone)
  }

  // A new idea may close sooner than the one the timer was set for.
  const unsubscribe = useAssistantMemoryStore.subscribe(() => {
    if (!looking) plan(true)
  })
  void look()
  return () => {
    stopped = true
    clearTimeout(timer)
    unsubscribe()
  }
}
