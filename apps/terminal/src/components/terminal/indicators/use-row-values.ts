// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The number beside each indicator in the list, on the user's own candles.
 *
 * Ninety indicators over six hundred candles is work nobody asked for, so only
 * the rows in view are computed, a few milliseconds per frame, and again every
 * few seconds while the panel stays open.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import type {
  FastFinancialChartRef,
  IndicatorParams,
} from '@pairlens/fast-financial-charts/types'

import { indicatorNow } from '@/lib/indicators/indicator-now'

const FRAME_MS = 7
const REFRESH_MS = 5000
const RETRY_MS = 400
/** How far outside the list a row is still worth computing. */
const MARGIN = 60

export type ValueRow = { key: string; type: string; params: IndicatorParams }

export function useRowValues({
  listRef,
  chartRef,
  rows,
  chartKey,
}: {
  listRef: RefObject<HTMLElement | null>
  chartRef: RefObject<FastFinancialChartRef | null>
  /** In the order of the `data-row` elements inside the list. */
  rows: ReadonlyArray<ValueRow>
  /** Changes with the candles underneath: pair, venue, timeframe. */
  chartKey: string
}): { values: ReadonlyMap<string, number | null>; look: () => void } {
  const [values, setValues] = useState<ReadonlyMap<string, number | null>>(
    () => new Map(),
  )
  const rowsRef = useRef(rows)
  rowsRef.current = rows
  const known = useRef(
    new Map<string, { value: number | null; round: number }>(),
  )
  const round = useRef(0)
  const frame = useRef(0)

  const retry = useRef<ReturnType<typeof setTimeout> | null>(null)

  const look = useCallback(() => {
    cancelAnimationFrame(frame.current)
    if (retry.current) clearTimeout(retry.current)
    const pass = () => {
      frame.current = 0
      const list = listRef.current
      const bars = chartRef.current?.data() ?? []
      if (!list) return
      if (bars.length < 2) {
        // Opened before the candles were there.
        retry.current = setTimeout(look, RETRY_MS)
        return
      }
      const began = performance.now()
      const top = list.getBoundingClientRect().top - MARGIN
      const bottom = top + list.clientHeight + MARGIN * 2
      let changed = false
      let left = false
      for (const node of list.querySelectorAll<HTMLElement>('[data-row]')) {
        const row = rowsRef.current[Number(node.dataset.row)]
        if (!row || known.current.get(row.key)?.round === round.current) {
          continue
        }
        const box = node.getBoundingClientRect()
        if (box.bottom < top || box.top > bottom) continue
        if (performance.now() - began > FRAME_MS) {
          left = true
          break
        }
        const value = indicatorNow(row.type, row.params, bars)
        if (known.current.get(row.key)?.value !== value) changed = true
        known.current.set(row.key, { value, round: round.current })
      }
      if (changed) {
        setValues(
          new Map([...known.current].map(([key, entry]) => [key, entry.value])),
        )
      }
      if (left) frame.current = requestAnimationFrame(pass)
    }
    frame.current = requestAnimationFrame(pass)
  }, [chartRef, listRef])

  // Other candles: every number is wrong until it is computed again.
  useEffect(() => {
    known.current.clear()
    setValues(new Map())
    look()
  }, [chartKey, look])

  useEffect(() => {
    look()
  }, [rows, look])

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.hidden) return
      round.current += 1
      look()
    }, REFRESH_MS)
    return () => {
      clearInterval(timer)
      cancelAnimationFrame(frame.current)
      if (retry.current) clearTimeout(retry.current)
    }
  }, [look])

  return { values, look }
}
