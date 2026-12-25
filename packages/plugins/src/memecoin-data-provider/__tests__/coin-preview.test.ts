// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** The chart of one coin and the holders of many, as the preview asks for them. */
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { PREVIEW_BARS, chartStep } from '../coin-preview'
import {
  createMemecoinDataProviderPlugin,
  memecoinDataProviderManifest,
} from '../index'
import { jupiterLimiter } from '../rate-limiter'
import type {
  LaunchpadChart,
  LaunchpadHolders,
} from '@pairlens/shared/instrument-types'

const BONK = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'
const SPEEDY = '5DLJu2UgaLXWqRehryDZxisS6voRp2wmBaXvhfsPpump'

let realFetch: typeof globalThis.fetch
let asked: Array<URL>
let answer: unknown

beforeEach(() => {
  jupiterLimiter.reset()
  asked = []
  realFetch = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String((input as Request).url ?? input))
    if (url.host !== 'datapi.jup.ag') throw new Error(`unexpected ${url.host}`)
    asked.push(url)
    return Response.json(answer)
  }) as typeof globalThis.fetch
})

afterEach(() => {
  globalThis.fetch = realFetch
  jupiterLimiter.reset()
})

const read = (params: Record<string, unknown>) =>
  createMemecoinDataProviderPlugin(memecoinDataProviderManifest).execute({
    capability: 'market-data:launchpad',
    params,
    context: {} as never,
  })

const MINUTE = 60_000

describe('the chart', () => {
  test('a life fits in the bars there is room for, until it is too long', () => {
    for (const { minutes, barMs } of [
      { minutes: 0.5, barMs: 1_000 },
      { minutes: 14, barMs: 15_000 },
      { minutes: 59, barMs: MINUTE },
      { minutes: 299, barMs: 5 * MINUTE },
      { minutes: 899, barMs: 15 * MINUTE },
    ]) {
      expect(chartStep(minutes * MINUTE).barMs).toBe(barMs)
      expect((minutes * MINUTE) / barMs).toBeLessThanOrEqual(PREVIEW_BARS)
    }
    expect(chartStep(90 * 24 * 60 * MINUTE).barMs).toBe(60 * MINUTE)
    // No birthday published: an old coin is the safe guess.
    expect(chartStep(null).barMs).toBe(60 * MINUTE)
    // A clock behind the feed's makes a mint look unborn.
    expect(chartStep(-4_000).barMs).toBe(1_000)
  })

  test('asks in milliseconds and answers in milliseconds, oldest first', async () => {
    const born = Date.now() - 40 * MINUTE
    const at = Math.floor(born / 1000)
    const bar = { open: 1, high: 3, low: 0.5, close: 2, volume: 9 }
    answer = {
      candles: [
        { time: at + 60, ...bar },
        { time: at, ...bar },
        { time: at + 120, open: 1, high: null, low: 1, close: 1 },
      ],
    }
    const chart = (await read({
      action: 'chart',
      address: SPEEDY,
      createdAt: new Date(born).toISOString(),
    })) as LaunchpadChart

    expect(asked).toHaveLength(1)
    const [url] = asked
    expect(url.pathname).toBe(`/v2/charts/${SPEEDY}`)
    expect(url.searchParams.get('interval')).toBe('1_MINUTE')
    expect(url.searchParams.get('candles')).toBe(String(PREVIEW_BARS))
    expect(Number(url.searchParams.get('from'))).toBeGreaterThan(1e12)

    expect(chart.barMs).toBe(MINUTE)
    // The bar with a hole in it is dropped, not drawn at zero.
    expect(chart.bars.map((b) => b.time)).toEqual([
      at * 1000,
      at * 1000 + MINUTE,
    ])
    expect(chart.bars[0]).toEqual({
      time: at * 1000,
      open: 1,
      high: 3,
      low: 0.5,
      close: 2,
    })
  })

  test('a coin of another chain is refused without a request', async () => {
    const pepe = '0x6982508145454ce325ddbe47a25d4ec3d2311933'
    await expect(read({ action: 'chart', address: pepe })).rejects.toThrow()
    expect(asked).toHaveLength(0)
  })
})

describe('the holders', () => {
  test('one request for the whole list, and only what was asked for', async () => {
    answer = [
      {
        id: BONK,
        liquidity: 5_490_235,
        holderCount: 1_017_772,
        audit: {
          mintAuthorityDisabled: true,
          freezeAuthorityDisabled: true,
          topHoldersPercentage: 30.31,
          bundlerStats: { holdingPct: 0.351 },
        },
      },
      { id: 'So11111111111111111111111111111111111111112', holderCount: 5 },
    ]
    const holders = (await read({
      action: 'audits',
      addresses: [BONK, SPEEDY, 'dogecoin'],
    })) as Record<string, LaunchpadHolders>

    expect(asked).toHaveLength(1)
    expect(asked[0].searchParams.get('query')).toBe(`${BONK},${SPEEDY}`)
    expect(Object.keys(holders)).toEqual([BONK])
    expect(holders[BONK].holders).toBe(1_017_772)
    expect(holders[BONK].liquidityUsd).toBe(5_490_235)
    expect(holders[BONK].audit!.topHoldersPercent).toBeCloseTo(0.3031, 6)
    expect(holders[BONK].audit!.bundlesPercent).toBeCloseTo(0.00351, 6)
  })

  test('nothing on this chain costs nothing', async () => {
    expect(await read({ action: 'audits', addresses: ['dogecoin'] })).toEqual(
      {},
    )
    expect(asked).toHaveLength(0)
  })
})
