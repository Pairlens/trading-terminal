// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The line on a row of a memecoin list, and what fills in its past.
 *
 * It needs no request to be there: the list draws it from what it reads
 * anyway. What that leaves out is everything between an hour ago and the
 * moment the board was opened, a pump and its fall included. So the coins that
 * are on screen get their real bars as well, a few at once when the board
 * opens and then one every four seconds. That is a third of the per-IP budget
 * the lists and the swap ticket live on, once per coin and not per refresh,
 * and the card of a coin whose bars are here opens with its chart drawn.
 */
import { useEffect, useMemo, useRef } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { QueryClient } from '@tanstack/react-query'
import type { RefObject } from 'react'
import type {
  LaunchpadStage,
  LaunchpadToken,
} from '@pairlens/shared/instrument-types'

import type { CoinTrend } from '@/lib/memecoins/coin-trend'
import { coinChartQuery } from '@/hooks/use-coin-preview'
import { coinKey } from '@/lib/memecoins/coin-key'
import { trendOf } from '@/lib/memecoins/coin-trend'
import { usePairlens } from '@/lib/pairlens-provider'
import { useCoinPoints } from '@/stores/coin-points-store'

export function useCoinTrend(token: LaunchpadToken): CoinTrend | null {
  const { pluginManager } = usePairlens()
  const seen = useCoinPoints(coinKey(token))
  // Only looks at what is there. The asking is done below and by the card.
  const { data, dataUpdatedAt } = useQuery({
    ...coinChartQuery(pluginManager, token),
    enabled: false,
  })
  return useMemo(
    () => trendOf(token, seen, data ?? null, dataUpdatedAt),
    [token, seen, data, dataUpdatedAt],
  )
}

// ── Asking, slowly ───────────────────────────────────────────────────

/** How many can go out together after a quiet while. */
const AT_ONCE = 10
/** What that fills up again at. */
const EVERY_MS = 4_000
/** Between two of those that go out together. */
const APART_MS = 250
const IDLE_MS = 1_000
/** A coin nobody had bars for yet, or a source that did not answer. */
const ASK_AGAIN_MS = 60_000
/** The points of its list go on from the bars, so they last. */
const BARS_LAST_MS = 15 * 60_000

/** Asks for one coin of its list. False when none of them needs it. */
type Asker = () => boolean

const askers = new Set<Asker>()
let timer: ReturnType<typeof setTimeout> | undefined
let left = AT_ONCE
let countedAt = 0

function ask(): void {
  const now = Date.now()
  left = Math.min(AT_ONCE, left + (now - countedAt) / EVERY_MS)
  countedAt = now
  let asked = false
  if (left >= 1 && !document.hidden) {
    for (const asker of askers) {
      if (!asker()) continue
      asked = true
      left -= 1
      // The other lists go first the next time.
      askers.delete(asker)
      askers.add(asker)
      break
    }
  }
  timer = setTimeout(ask, asked ? APART_MS : IDLE_MS)
}

function join(asker: Asker): () => void {
  askers.add(asker)
  timer ??= setTimeout(ask, IDLE_MS)
  return () => {
    askers.delete(asker)
    if (askers.size > 0) return
    clearTimeout(timer)
    timer = undefined
  }
}

function isDue(client: QueryClient, queryKey: ReadonlyArray<unknown>): boolean {
  const state = client.getQueryState<{ bars: Array<unknown> } | null>(queryKey)
  if (!state) return true
  if (state.fetchStatus !== 'idle') return false
  const last = Math.max(state.dataUpdatedAt, state.errorUpdatedAt)
  const lasts = state.data?.bars.length ? BARS_LAST_MS : ASK_AGAIN_MS
  return Date.now() - last > lasts
}

function onScreen(list: HTMLElement): Array<string> {
  const box = list.getBoundingClientRect()
  if (box.height === 0) return []
  const coins: Array<string> = []
  for (const row of list.querySelectorAll<HTMLElement>('[data-coin]')) {
    const { bottom, top } = row.getBoundingClientRect()
    if (top >= box.bottom) break
    if (bottom > box.top && row.dataset.coin) coins.push(row.dataset.coin)
  }
  return coins
}

/** Fills in the past of the coins of a list that can be seen, top first. */
export function useTrendBars(
  list: RefObject<HTMLElement | null>,
  rows: ReadonlyArray<LaunchpadToken>,
  stage: LaunchpadStage,
): void {
  const { pluginManager, pluginsReady } = usePairlens()
  const queryClient = useQueryClient()
  const latest = useRef(rows)
  useEffect(() => {
    latest.current = rows
  }, [rows])
  // A new mint is off its list in a minute, and a large coin brings its own.
  const wanted =
    pluginsReady && (stage === 'graduating' || stage === 'graduated')

  useEffect(() => {
    if (!wanted) return
    return join(() => {
      if (!list.current) return false
      for (const coin of onScreen(list.current)) {
        const token = latest.current.find((row) => coinKey(row) === coin)
        if (!token) continue
        const query = coinChartQuery(pluginManager, token)
        if (!isDue(queryClient, query.queryKey)) continue
        void queryClient.prefetchQuery({ ...query, staleTime: 0 })
        return true
      }
      return false
    })
  }, [list, pluginManager, queryClient, wanted])
}
