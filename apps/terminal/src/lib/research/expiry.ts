// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Notices when a report stops being true.
 *
 * A calendar and closed candles are all it takes, so it asks no AI and costs
 * nothing. It looks each time a candle that a report waits for closes, and
 * catches up on what closed while the terminal was not open. What happens then
 * is up to the user: they are told, and only a report they turned "Look again
 * by itself" on for starts another one.
 */
import { TIMEFRAME_TO_MS } from '@pairlens/shared/timeframe'
import { isVenueBoundClass } from '@pairlens/shared/market-ref'
import { nextCloseOf, outByDay, outByPrice } from './good-until'
import type { Candle } from '@pairlens/shared/types'
import type { GoodUntil, OutOfDate } from './report'
import type { ProbeHistoryOptions } from '@/lib/market-data-provider'
import type { ResearchEntry } from '@/stores/research-store'
import { researchEntry, useResearchStore } from '@/stores/research-store'

/** A venue needs a moment to settle a candle that has just closed. */
const SETTLE_MS = 5_000
/** First wait when a venue had no answer. It doubles from there. */
const RETRY_MS = 60_000
const PAGE = 300
const MAX_PAGES = 6
const LONGEST_WAIT_MS = 2 ** 31 - 1

export type ExpiryOptions = {
  /** One venue and no other: a price from elsewhere proves nothing. */
  history: (
    market: string,
    pair: string,
    timeframe: string,
    limit: number,
    options?: ProbeHistoryOptions,
  ) => Promise<Array<Candle>> | null
  onOut: (entry: ResearchEntry, out: OutOfDate) => void
  now?: () => number
}

/** The ones that still say something about today. */
const watched = () =>
  useResearchStore
    .getState()
    .items.filter(
      ({ status, good, out, next }) =>
        status === 'done' && good && !out && !next,
    )

const checkedOf = ({ checkedTo, finishedAt, askedAt }: ResearchEntry) =>
  checkedTo ?? finishedAt ?? askedAt

/** Null when the venue had no answer, or answered with other candles. */
async function closesSince(
  { history }: ExpiryOptions,
  { ref, pair, frame }: NonNullable<GoodUntil['price']>,
  since: number,
  now: number,
): Promise<Array<Candle> | null> {
  const length = TIMEFRAME_TO_MS[frame]
  const all: Array<Candle> = []
  let endTs: number | undefined
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const missing = Math.ceil(((endTs ?? now) - since) / length) + 2
    const got = await history(
      ref.market,
      pair,
      frame,
      Math.min(missing, PAGE),
      {
        allowWildcardProvider: isVenueBoundClass(ref.cls),
        ...(endTs === undefined ? {} : { endTs }),
      },
    )
    const older = (got ?? []).filter(({ ts }) => ts < (endTs ?? Infinity))
    if (older.length === 0) break
    all.push(...older)
    endTs = Math.min(...older.map(({ ts }) => ts))
    if (endTs <= since) break
  }
  if (all.length === 0) return null
  // A venue without this size of candle answers with a smaller one, and those
  // close at other prices.
  const starts = [...new Set(all.map(({ ts }) => ts))].sort((a, b) => a - b)
  const shortest = Math.min(
    ...starts.slice(1).map((ts, index) => ts - starts[index]),
  )
  return shortest < length ? null : all
}

/** Looks at everything that is due. Answers whether all of it could be. */
export async function checkReports(options: ExpiryOptions): Promise<boolean> {
  const now = options.now?.() ?? Date.now()
  let complete = true
  for (const { id } of watched()) {
    const entry = researchEntry(id)
    if (!entry?.good) continue
    const { good } = entry
    const since = checkedOf(entry)
    let out: OutOfDate | null = null
    let checkedTo = since
    const due = nextCloseOf(good, since)
    if (good.price && due !== null && due + SETTLE_MS <= now) {
      const candles = await closesSince(options, good.price, since, now).catch(
        () => null,
      )
      if (candles) {
        out = outByPrice(good, candles, since, now)
        checkedTo = now
      } else complete = false
    }
    // The price may have left before the day was over, so it is looked at
    // first: it is the more interesting of the two.
    out ??= outByDay(good, now)
    if (!out && checkedTo === since) continue
    useResearchStore
      .getState()
      .change(id, () => ({ checkedTo, ...(out ? { out } : {}) }))
    const kept = researchEntry(id)
    if (out && kept) options.onOut(kept, out)
  }
  return complete
}

/** One window looks for all of them, so that nothing starts twice. */
async function alone(look: () => Promise<boolean>): Promise<boolean> {
  const locks = (globalThis.navigator as Navigator | undefined)?.locks
  if (!locks) return look()
  return locks.request(
    'pairlens:research-expiry',
    { ifAvailable: true },
    (lock) => (lock ? look() : true),
  )
}

/** The next moment something could stop being true. */
function nextMoment(now: number): number | null {
  const moments = watched().flatMap((entry) => {
    const { good } = entry
    if (!good) return []
    const close = nextCloseOf(good, Math.max(checkedOf(entry), now))
    return [good.day + 1, ...(close === null ? [] : [close + SETTLE_MS])]
  })
  return moments.length > 0 ? Math.min(...moments) : null
}

/** Keeps looking until the returned function is called. */
export function watchReports(options: ExpiryOptions): () => void {
  const clock = options.now ?? Date.now
  let timer: ReturnType<typeof setTimeout> | undefined
  let retry = RETRY_MS
  let looking = false
  let stopped = false

  const plan = (complete: boolean) => {
    clearTimeout(timer)
    if (stopped) return
    const moment = nextMoment(clock())
    if (moment === null) return
    const wait = Math.max(0, moment - clock())
    timer = setTimeout(
      () => void look(),
      Math.min(complete ? wait : Math.min(retry, wait), LONGEST_WAIT_MS),
    )
    retry = complete ? RETRY_MS : retry * 2
  }

  const look = async () => {
    if (looking || stopped) return
    looking = true
    const complete = await alone(() => checkReports(options)).catch(() => false)
    looking = false
    plan(complete)
  }

  const unsubscribe = useResearchStore.subscribe((state, before) => {
    if (!looking && state.items !== before.items) plan(true)
  })
  void look()
  return () => {
    stopped = true
    clearTimeout(timer)
    unsubscribe()
  }
}
