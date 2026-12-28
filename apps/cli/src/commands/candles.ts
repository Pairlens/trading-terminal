// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { note } from '../output'
import type { PluginManager } from '@pairlens/plugin-system/manager'
import type { Candle } from '@pairlens/shared/types'

/** More than this is a data export, and an exchange would throttle it. */
export const MOST_CANDLES = 5000

/**
 * The newest `limit` candles, oldest first.
 *
 * An exchange answers with a page (OKX 300, Upbit 200) however many were
 * asked for, and says nothing about the rest. So the pages before it are asked
 * for until there are enough, or until there are no older ones.
 */
export async function loadCandles(
  manager: PluginManager,
  ask: { market: string; pair: string; timeframe: string; limit: number },
): Promise<Array<Candle>> {
  const { market, pair, timeframe, limit } = ask
  const found = new Map<number, Candle>()
  let endTs: number | undefined
  while (found.size < limit) {
    const page = (await manager.execute(
      'market-data:history',
      {
        pair,
        timeframe,
        limit: limit - found.size,
        ...(endTs === undefined ? {} : { endTs }),
      },
      { market, pair, timeframe },
    )) as Array<Candle> | null
    const before = found.size
    for (const candle of page ?? []) found.set(candle.ts, candle)
    if (found.size === before) break
    endTs = Math.min(...found.keys())
  }
  return [...found.values()].sort((a, b) => a.ts - b.ts).slice(-limit)
}

export async function candles(
  manager: PluginManager,
  ask: { market: string; pair: string; timeframe: string; limit: number },
): Promise<Array<Candle>> {
  const loaded = await loadCandles(manager, ask)
  if (loaded.length < ask.limit) {
    note(
      `${ask.market} had ${loaded.length} of the ${ask.limit} candles asked for.`,
    )
  }
  return loaded
}

export function toCsv(rows: ReadonlyArray<Candle>): string {
  return [
    'ts,open,high,low,close,volume',
    ...rows.map((c) =>
      [c.ts, c.open, c.high, c.low, c.close, c.volume].join(','),
    ),
  ].join('\n')
}
