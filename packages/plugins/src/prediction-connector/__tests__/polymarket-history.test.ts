// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Polymarket price history, driven through the REAL ccxt class.
 *
 * The other suites here replace the exchange with a fake, so none of them
 * could notice when the venue retired the route ccxt calls (2026-12-11) and
 * every Polymarket chart went empty. This one keeps ccxt and fakes only the
 * network underneath it: the retired CLOB route answers 410 exactly as the
 * venue does, so a class that is not patched, or a ccxt bump that moves the
 * call somewhere else, fails here.
 */

import { describe, expect, it } from 'bun:test'
import { parsePredictionOhlcvBatch } from '../parser'
import { polymarketPredictionVenue } from '../venues/polymarket'
import type { PredictionExchangeLike } from '../types'

const TOKEN_ID = '54533043819946592547517511176940999955633860128497669742'
const HOUR_S = 3_600
/** An hour boundary, in seconds: 2026-12-23T04:00:00Z. */
const OPEN_BAR_S = 1_797_998_400

type Point = { timestamp: number; price: number; resolution_seconds: number }

async function polymarket(
  points: Array<Point>,
  life: Array<Point> = points,
): Promise<{
  exchange: PredictionExchangeLike
  requests: Array<URL>
}> {
  const requests: Array<URL> = []
  const Exchange = await polymarketPredictionVenue.loadExchangeClass()
  const exchange = new Exchange({ enableRateLimit: false })
  // Resolving an outcome is its own request and not what is under test.
  Object.assign(exchange, {
    loadOutcome: async () => ({ outcomeId: TOKEN_ID }),
  })
  exchange.fetchImplementation = async (input) => {
    const url = new URL(String(input))
    requests.push(url)
    if (url.hostname === 'clob.polymarket.com') {
      return Response.json(
        {
          error: 'CLOB price history has been retired',
          migration: 'https://data-api.polymarket.com/v2/prices-history',
        },
        { status: 410, statusText: 'Gone' },
      )
    }
    return Response.json({
      data: url.searchParams.get('interval') === 'max' ? life : points,
      pagination: { limit: 10_000, offset: 0, has_more: false },
    })
  }
  return { exchange, requests }
}

describe('polymarket price history', () => {
  it('reads the data host, with the window in the units it expects', async () => {
    const { exchange, requests } = await polymarket([])
    const since = (OPEN_BAR_S - 200 * HOUR_S) * 1_000

    await exchange.fetchOHLCV(TOKEN_ID, '1h', since, 200)

    const url = requests[0]
    expect(`${url.origin}${url.pathname}`).toBe(
      'https://data-api.polymarket.com/v2/prices-history',
    )
    // Exactly these: the venue answers 400 to a CLOB-style request.
    expect(Object.fromEntries(url.searchParams)).toEqual({
      token_id: TOKEN_ID,
      start: String(OPEN_BAR_S - 200 * HOUR_S),
      end: String(OPEN_BAR_S),
      bucket_seconds: '3600',
    })
  })

  it('asks for the whole life of a market when it wants daily bars', async () => {
    const day = 24 * HOUR_S
    const { exchange, requests } = await polymarket(
      Array.from({ length: 400 }, (_, i) => ({
        timestamp: OPEN_BAR_S - (399 - i) * day,
        price: 0.5,
        resolution_seconds: day,
      })),
    )

    const rows = await exchange.fetchOHLCV(TOKEN_ID, '1d', undefined, 200)

    expect(requests.length).toBe(1)
    expect(Object.fromEntries(requests[0].searchParams)).toEqual({
      token_id: TOKEN_ID,
      interval: 'max',
      bucket_seconds: '86400',
    })
    expect(rows.length).toBe(200)
  })

  it('covers a wide window in steps the venue allows, without a hole', async () => {
    const { exchange, requests } = await polymarket([])
    const hours = 500

    await exchange.fetchOHLCV(
      TOKEN_ID,
      '1h',
      (OPEN_BAR_S - hours * HOUR_S) * 1_000,
      hours,
    )

    // Sent side by side, so in no order worth pinning.
    const windows = requests
      .filter((url) => url.searchParams.has('start'))
      .map((url) => ({
        start: Number(url.searchParams.get('start')),
        end: Number(url.searchParams.get('end')),
      }))
      .sort((a, b) => a.start - b.start)
    expect(windows.length).toBe(2)
    for (const { start, end } of windows) {
      expect(end - start).toBeLessThanOrEqual(15 * 24 * HOUR_S)
    }
    expect(windows[0].start).toBe(OPEN_BAR_S - hours * HOUR_S)
    expect(windows[0].end).toBe(windows[1].start)
    expect(windows[1].end).toBe(OPEN_BAR_S)
  })

  it('turns the points into candles, the last tick filling the open bar', async () => {
    const { exchange } = await polymarket([
      {
        timestamp: OPEN_BAR_S - HOUR_S,
        price: 0.141,
        resolution_seconds: 3600,
      },
      { timestamp: OPEN_BAR_S, price: 0.1415, resolution_seconds: 3600 },
      // The venue ends a series on the latest tick, off the bucket boundary.
      { timestamp: OPEN_BAR_S + 2_189, price: 0.139, resolution_seconds: 0 },
    ])

    const candles = parsePredictionOhlcvBatch(
      await exchange.fetchOHLCV(
        TOKEN_ID,
        '1h',
        (OPEN_BAR_S - 299 * HOUR_S) * 1_000,
        299,
      ),
    )

    expect(candles).toEqual([
      {
        ts: (OPEN_BAR_S - HOUR_S) * 1_000,
        open: 0.141,
        high: 0.141,
        low: 0.141,
        close: 0.141,
        volume: 0,
      },
      {
        ts: OPEN_BAR_S * 1_000,
        open: 0.1415,
        high: 0.1415,
        low: 0.139,
        close: 0.139,
        volume: 0,
      },
    ])
  })

  it('draws the bars in which nothing changed at the price that stood', async () => {
    const { exchange } = await polymarket([
      {
        timestamp: OPEN_BAR_S - 5 * HOUR_S,
        price: 0.14,
        resolution_seconds: 0,
      },
      {
        timestamp: OPEN_BAR_S - 2 * HOUR_S,
        price: 0.15,
        resolution_seconds: 0,
      },
    ])

    const candles = parsePredictionOhlcvBatch(
      await exchange.fetchOHLCV(
        TOKEN_ID,
        '1h',
        (OPEN_BAR_S - 6 * HOUR_S) * 1_000,
        6,
      ),
    )

    // Nothing before the first price it knows: that page is asked for later.
    expect(candles.map((c) => [c.ts / 1_000 - OPEN_BAR_S, c.close])).toEqual([
      [-5 * HOUR_S, 0.14],
      [-4 * HOUR_S, 0.14],
      [-3 * HOUR_S, 0.14],
      [-2 * HOUR_S, 0.15],
      [-1 * HOUR_S, 0.15],
      [0, 0.15],
    ])
  })

  it('answers a window without a single change with the price before it', async () => {
    const { exchange, requests } = await polymarket(
      [],
      [
        {
          timestamp: OPEN_BAR_S - 400 * HOUR_S,
          price: 0.2,
          resolution_seconds: 0,
        },
        {
          timestamp: OPEN_BAR_S - 182 * HOUR_S,
          price: 0.2275,
          resolution_seconds: 0,
        },
      ],
    )
    const since = (OPEN_BAR_S - 24 * HOUR_S) * 1_000

    const rows = parsePredictionOhlcvBatch(
      await exchange.fetchOHLCV(TOKEN_ID, '1h', since, 24),
    )

    expect(rows.length).toBe(24)
    expect(new Set(rows.map((row) => row.close))).toEqual(new Set([0.2275]))
    expect(requests.length).toBe(2)
  })

  it('stays empty for a market with no price yet', async () => {
    const { exchange } = await polymarket([])

    const rows = await exchange.fetchOHLCV(TOKEN_ID, '1h', undefined, 24)

    expect(rows).toEqual([])
  })
})
