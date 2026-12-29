// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect, useRef } from 'react'

import type { PluginCandle } from '@/hooks/use-candle-stream'
import type {
  CompareEntry,
  CompareFeedState,
} from '@/hooks/use-chart-terminal-state'
import { useCandleStream } from '@/hooks/use-candle-stream'
import { compareSeriesId } from '@/hooks/use-chart-terminal-state'
import { useMarketCredentialGate } from '@/hooks/use-market-credential-gate'

type FeedCallbacks = {
  onSnapshot: (seriesId: string, candles: Array<PluginCandle>) => void
  onCandle: (seriesId: string, candle: PluginCandle) => void
  /** How it goes. Null when nobody asks for these candles any more. */
  onState: (seriesId: string, state: CompareFeedState | null) => void
}

/**
 * Headless candle subscription for one compare symbol. The REST snapshot
 * seeds the compare series (chart rebuild); every later candle refines the
 * forming bar imperatively through the chart engine, mirroring the main
 * series' live path.
 */
function CompareFeed({
  entry,
  timeframe,
  onSnapshot,
  onCandle,
  onState,
}: {
  entry: CompareEntry
  timeframe: string
} & FeedCallbacks) {
  const seriesId = compareSeriesId(entry)
  const { state: gate } = useMarketCredentialGate(entry.market)
  const { candles, hasSnapshot, noData, desktopOnly } = useCandleStream({
    market: entry.market,
    pairKey: entry.pairKey,
    timeframe,
    // A venue that only answers an account says nothing without one, and its
    // silence would end up here as "no candles".
    enabled: gate === 'ok',
  })

  const seededKeyRef = useRef<string | null>(null)
  const lastTsRef = useRef(0)
  const streamKey = `${seriesId}:${timeframe}`

  useEffect(() => {
    if (!hasSnapshot || candles.length === 0) return
    const latest = candles[candles.length - 1]
    if (!latest) return

    if (seededKeyRef.current !== streamKey) {
      seededKeyRef.current = streamKey
      lastTsRef.current = latest.ts
      onSnapshot(seriesId, candles)
      return
    }

    // Replay candles at or after the last applied one — a same-ts candle
    // refines the forming bar, a newer ts rolls a fresh aligned bar.
    for (const candle of candles) {
      if (candle.ts < lastTsRef.current) continue
      onCandle(seriesId, candle)
      lastTsRef.current = candle.ts
    }
  }, [candles, hasSnapshot, onCandle, onSnapshot, seriesId, streamKey])

  const state: CompareFeedState =
    gate !== 'ok'
      ? gate
      : desktopOnly
        ? 'desktop'
        : hasSnapshot && candles.length > 0
          ? 'ready'
          : noData || hasSnapshot
            ? 'none'
            : 'loading'
  // Keyed on the stream too: another timeframe starts from nothing.
  useEffect(() => {
    onState(seriesId, state)
  }, [onState, seriesId, state, streamKey])
  useEffect(() => () => onState(seriesId, null), [onState, seriesId])

  return null
}

/** Mounts one headless candle feed per pair that needs its candles. */
export function CompareFeeds({
  entries,
  timeframe,
  ...callbacks
}: {
  entries: Array<CompareEntry>
  timeframe: string
} & FeedCallbacks) {
  return (
    <>
      {entries.map((entry) => (
        <CompareFeed
          key={compareSeriesId(entry)}
          entry={entry}
          timeframe={timeframe}
          {...callbacks}
        />
      ))}
    </>
  )
}
