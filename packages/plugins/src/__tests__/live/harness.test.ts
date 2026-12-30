// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The live harness's own verdicts, offline.
 *
 * The nightly can only be trusted if its candle check tells a broken stream
 * from a quiet market and does not race itself. Each case below is a shape a
 * real venue produced (or would produce if it broke), replayed through a fake
 * client on a fixed clock so the bucket arithmetic is deterministic.
 */

import { describe, expect, it } from 'bun:test'

import { ProviderThrottledError } from '@pairlens/market-engine/errors'
import { checkCandles, formatMatrix, isOpenBar } from './harness'
import type { ConnectorResults, LiveDriver, WsClientLike } from './harness'
import type { Candle, CandleUpdate } from '@pairlens/market-engine/types'

const MINUTE = 60_000
// 12:00:10 UTC: ten seconds into the open bar, far from either edge.
const OPEN = Date.UTC(2026, 11, 17, 12, 0, 0)
const NOW = OPEN + 10_000
const TIMEOUT = 60
const BEHIND = 60

function bar(ts: number, volume = 1): Candle {
  return { ts, open: 100, high: 101, low: 99, close: 100.5, volume }
}

type Emission = { after: number; update: CandleUpdate }

const snapshot = (after: number, candles: Array<Candle>): Emission => ({
  after,
  update: { type: 'snapshot', candles },
})
const update = (after: number, candles: Array<Candle>): Emission => ({
  after,
  update: { type: 'update', candles },
})

function fakeClient(emissions: Array<Emission>): WsClientLike {
  const never = () => () => {}
  return {
    subscribeTicker: never,
    subscribeOrderbook: never,
    subscribeCandles: (_pair, _tf, _country, cb) => {
      const timers = emissions.map(({ after, update: u }) =>
        setTimeout(() => cb(u), after),
      )
      return () => timers.forEach(clearTimeout)
    },
    destroy: async () => {},
  }
}

function driver(rest: Array<Candle> | Error): LiveDriver {
  return {
    name: 'fake',
    pluginId: 'fake',
    market: 'test',
    pair: 'BTC-USDT',
    timeframe: '1m',
    country: '',
    makeClient: () => fakeClient([]),
    fetchHistory: async () => {
      if (rest instanceof Error) throw rest
      return rest
    },
  }
}

const run = (emissions: Array<Emission>, rest: Array<Candle> | Error = []) =>
  checkCandles(fakeClient(emissions), driver(rest), {
    timeoutMs: TIMEOUT,
    behindMs: BEHIND,
    now: () => NOW,
  })

describe('isOpenBar', () => {
  it('reads the bar the clock is in as open', () => {
    expect(isOpenBar(bar(OPEN), MINUTE, NOW)).toBe(true)
  })

  it('reads the bar that just closed as closed, even on a slow clock', () => {
    // Delivered a second after the boundary by the venue's clock, seen a
    // second BEFORE it by a runner that is two seconds behind.
    expect(isOpenBar(bar(OPEN - MINUTE), MINUTE, OPEN - 1_000)).toBe(false)
  })
})

describe('live candle check', () => {
  it('waits for a snapshot that lands after the forming bar', async () => {
    // Kraken's shape: the socket's own rows and two ticks arrive before the
    // REST backfill does. The old check stopped at the second tick and
    // reported "no snapshot".
    const result = await run([
      update(1, [bar(OPEN - MINUTE), bar(OPEN)]),
      update(2, [bar(OPEN, 2)]),
      snapshot(10, [bar(OPEN - MINUTE), bar(OPEN)]),
    ])
    expect(result.snapshot.ok).toBe(true)
    expect(result.forming).toMatchObject({ ok: true })
    expect(result.forming.idle).toBeUndefined()
  })

  it('reads a market that never traded as idle, not failed', async () => {
    // Upbit Singapore: the newest bar is days old and REST agrees.
    const stale = OPEN - 8 * 24 * 60 * MINUTE
    const result = await run([snapshot(1, [bar(stale)])], [bar(stale)])
    expect(result.snapshot.ok).toBe(true)
    expect(result.forming).toMatchObject({ ok: true, idle: true })
  })

  it('fails a silent stream when the venue traded in the window', async () => {
    const result = await run(
      [snapshot(1, [bar(OPEN - MINUTE)])],
      [bar(OPEN - MINUTE), bar(OPEN)],
    )
    expect(result.forming.ok).toBe(false)
    expect(result.forming.info).toContain('never delivered')
  })

  it('gives a stream a moment to catch up with the venue', async () => {
    // Kalshi's shape: it is asked every few seconds, and the trade the check
    // read about reaches the chart with the next answer.
    const result = await run(
      [
        snapshot(1, [bar(OPEN - MINUTE)]),
        update(TIMEOUT + BEHIND / 3, [bar(OPEN)]),
      ],
      [bar(OPEN - MINUTE), bar(OPEN)],
    )
    expect(result.forming).toMatchObject({ ok: true, idle: true })
  })

  it('fails a close-only stream on a venue that is trading', async () => {
    // Every update is the bar that already ended; the venue's REST shows the
    // open bar moving.
    const result = await run(
      [
        snapshot(1, [bar(OPEN - 2 * MINUTE)]),
        update(2, [bar(OPEN - MINUTE)]),
        update(3, [bar(OPEN - MINUTE, 2)]),
      ],
      [bar(OPEN - MINUTE), bar(OPEN)],
    )
    expect(result.forming.ok).toBe(false)
    expect(result.forming.info).toContain('close-only')
  })

  it('does not count a closed bar delivered twice as forming', async () => {
    // Bitfinex re-sends the bar that just closed; the old same-bucket rule
    // took that as a forming bar.
    const result = await run(
      [snapshot(1, [bar(OPEN - MINUTE)]), update(2, [bar(OPEN - MINUTE)])],
      [bar(OPEN - MINUTE)],
    )
    expect(result.forming).toMatchObject({ ok: true, idle: true })
  })

  it('fails a bar stamped in the future', async () => {
    // A connector stamping the bucket END instead of its start.
    const result = await run([
      snapshot(1, [bar(OPEN - MINUTE)]),
      update(2, [bar(OPEN + MINUTE)]),
      update(3, [bar(OPEN + MINUTE, 2)]),
    ])
    expect(result.forming.ok).toBe(false)
    expect(result.forming.info).toContain('future')
  })

  it('fails when REST cannot settle idle against dead', async () => {
    const result = await run(
      [snapshot(1, [bar(OPEN - MINUTE)])],
      new Error('HTTP 503'),
    )
    expect(result.forming.ok).toBe(false)
    expect(result.forming.info).toContain('HTTP 503')
  })

  it('does not blame a venue whose turns strangers have taken', async () => {
    const busy = new ProviderThrottledError('Kalshi', 429, 1)
    const check = (more: Partial<LiveDriver>) =>
      checkCandles(
        fakeClient([]),
        { ...driver(busy), ...more },
        { timeoutMs: 1, patienceMs: 1 },
      )
    const shared = await check({ sharesItsTurns: true })
    expect(shared.snapshot).toMatchObject({ ok: true, idle: true })
    expect(shared.forming).toMatchObject({ ok: true, idle: true })
    // Anywhere else it means that we ask too often.
    const own = await check({})
    expect(own.snapshot.ok).toBe(false)
    expect(own.forming.ok).toBe(false)
  })

  it('still fails a stream that never sends a snapshot', async () => {
    const result = await run([
      update(1, [bar(OPEN)]),
      update(2, [bar(OPEN, 2)]),
    ])
    expect(result.snapshot.ok).toBe(false)
    expect(result.forming.ok).toBe(true)
  })
})

describe('matrix', () => {
  it('prints IDLE apart from PASS and explains it', () => {
    const ok = { ok: true, info: '' }
    const row: ConnectorResults = {
      name: 'upbit',
      restHistory: ok,
      tickerStream: ok,
      orderbookStream: ok,
      candleSnapshot: ok,
      candleFormingUpdate: { ok: true, idle: true, info: 'no trades in 40s' },
    }
    const matrix = formatMatrix([row])
    expect(matrix).toMatch(/upbit\s+PASS\s+PASS\s+PASS\s+PASS\s+IDLE/)
    expect(matrix).toContain('~ upbit / forming bar: no trades in 40s')
    expect(matrix).not.toContain('failures:')
  })
})
