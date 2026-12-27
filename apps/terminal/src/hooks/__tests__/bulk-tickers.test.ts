// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { describe, expect, test } from 'bun:test'

import type { BulkTickersResponse } from '@pairlens/shared/instrument-types'
import {
  EMPTY_SNAPSHOTS,
  bulkTickerCollector,
} from '@/hooks/use-bulk-ticker-quotes'

const quotes = (market: string, price = 1): BulkTickersResponse => ({
  market,
  ts: 0,
  tickers: [{ symbol: 'BTC-USDT', price, change24h: 0 }],
})

const waiting = {
  data: undefined,
  isPending: true,
  isError: false,
  isFetching: true,
}
const said = (data: BulkTickersResponse) => ({
  data,
  isPending: false,
  isError: false,
  isFetching: false,
})
const askingAgain = (data: BulkTickersResponse) => ({
  ...said(data),
  isFetching: true,
})
const refused = {
  data: undefined,
  isPending: false,
  isError: true,
  isFetching: false,
}

describe('the bulk quotes of every venue', () => {
  test('on a start each venue counts the moment it lands', () => {
    const collect = bulkTickerCollector()
    const okx = quotes('okx')
    const kraken = quotes('kraken')

    expect(collect([waiting, waiting])).toEqual({
      snapshots: EMPTY_SNAPSHOTS,
      settled: false,
    })
    expect(collect([said(okx), waiting])).toEqual({
      snapshots: [okx],
      settled: false,
    })
    expect(collect([said(okx), said(kraken)])).toEqual({
      snapshots: [okx, kraken],
      settled: true,
    })
  })

  test('nobody to ask is not everybody heard', () => {
    expect(bulkTickerCollector()([]).settled).toBe(false)
  })

  test('nothing said yet is always the same empty list', () => {
    const collect = bulkTickerCollector()
    expect(collect([waiting]).snapshots).toBe(EMPTY_SNAPSHOTS)
    expect(collect([refused]).snapshots).toBe(EMPTY_SNAPSHOTS)
  })

  test('a refresh is handed over in one go', () => {
    const collect = bulkTickerCollector()
    const before = [quotes('okx'), quotes('kraken')]
    const after = [quotes('okx', 2), quotes('kraken', 2)]
    const first = collect(before.map(said))

    expect(collect(before.map(askingAgain))).toBe(first)
    expect(collect([said(after[0]), askingAgain(before[1])])).toBe(first)
    expect(collect(after.map(said)).snapshots).toEqual(after)
  })

  test('a venue that goes down drops out, and comes back', () => {
    const collect = bulkTickerCollector()
    const okx = quotes('okx')
    const kraken = quotes('kraken')
    collect([said(okx), said(kraken)])

    // The query keeps what it had; the list must not.
    const down = { ...said(kraken), isError: true }
    expect(collect([said(okx), down]).snapshots).toEqual([okx])
    expect(collect([said(okx), said(kraken)]).snapshots).toEqual([okx, kraken])
  })

  test('a connector that starts later does not hide the others', () => {
    const collect = bulkTickerCollector()
    const okx = quotes('okx')
    collect([said(okx)])
    const grown = collect([said(okx), waiting])
    expect(grown).toEqual({ snapshots: [okx], settled: false })
  })
})
