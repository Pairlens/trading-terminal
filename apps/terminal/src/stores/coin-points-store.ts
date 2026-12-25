// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the memecoin lists have said about each coin, read after read.
 *
 * Written once per read and kept for as long as the coin is on a list, so that
 * a line keeps growing when its coin moves from Graduating to Graduated, and
 * while the board is behind another page. Memory only: an hour of prices is
 * worth nothing tomorrow.
 */
import { useSyncExternalStore } from 'react'

import type { LaunchpadToken } from '@pairlens/shared/instrument-types'

import type { CoinPoint } from '@/lib/memecoins/coin-trend'
import { addPoint } from '@/lib/memecoins/coin-trend'
import { coinKey } from '@/lib/memecoins/coin-key'

/** Off every list for this long, and it is not coming back. */
const FORGET_MS = 10 * 60_000

type Points = ReadonlyArray<CoinPoint>

const NONE: Points = []
const known = new Map<string, Points>()
const listeners = new Set<() => void>()

/** One read of a list. */
export function noteCoins(
  tokens: ReadonlyArray<LaunchpadToken>,
  at: number,
): void {
  for (const token of tokens) {
    // Its history comes with it.
    if (token.stage === 'legendary') continue
    const coin = coinKey(token)
    known.set(coin, addPoint(known.get(coin) ?? NONE, token, at))
  }
  for (const [coin, points] of known) {
    const last = points.at(-1)
    if (!last || at - last[0] > FORGET_MS) known.delete(coin)
  }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useCoinPoints(coin: string): Points {
  const read = () => known.get(coin) ?? NONE
  return useSyncExternalStore(subscribe, read, read)
}
