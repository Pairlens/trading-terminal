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

async function polymarket(points: Array<Point>): Promise<{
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
      data: points,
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

    expect(requests.length).toBe(1)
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

  it('keeps an explicit window inside the 15 days the venue allows', async () => {
    const { exchange, requests } = await polymarket([])

    await exchange.fetchOHLCV(TOKEN_ID, '1d', undefined, 300)

    const query = requests[0].searchParams
    const span = Number(query.get('end')) - Number(query.get('start'))
    expect(span).toBe(15 * 24 * HOUR_S)
    expect(query.get('bucket_seconds')).toBe('86400')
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
      await exchange.fetchOHLCV(TOKEN_ID, '1h', undefined, 300),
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
})
