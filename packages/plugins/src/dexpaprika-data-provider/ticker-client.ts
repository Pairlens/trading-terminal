// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { restFetch as fetch } from '@pairlens/market-engine/http'
import { dayChangePct } from '@pairlens/market-engine/pool-leg'
import { fetchOhlcv } from './ohlcv-client'
import { resolvePool } from './pool-resolver'
import type { PoolLeg } from '@pairlens/market-engine/pool-leg'
import type { Candle } from '@pairlens/shared/types'
import type { TickerSnapshot } from '@pairlens/market-engine/types'

// DexPaprika ticker client.
//
// The legacy SSE endpoint this connector used (streaming.dexpaprika.com/stream
// ?pools=...) no longer exists — the current stream is /sse/prices and carries
// ONLY a price, no 24h change/volume. So the ticker is sourced by polling the
// pool-details REST endpoint, which returns price plus a `24h` window object.
//
// Verified against the live API: `24h.last_price_usd_change` is a PERCENT, not
// an absolute delta — for SOL at last_price_usd 64.88 it reported 4.70, and the
// implied 24h-ago price (64.88 / 1.047 = 61.97) falls within
// [low_24h 61.27, high_24h 66.11]; the absolute reading (60.18) would sit below
// the 24h low, which is impossible. So it maps straight to change24h.

const API_BASE = 'https://api.dexpaprika.com'
const POLL_INTERVAL_MS = 5000

type PoolDetail = {
  last_price?: number
  last_price_usd?: number
  price_time?: string
  price_stats?: { high_24h?: number; low_24h?: number }
  '24h'?: { last_price_usd_change?: number; volume_usd?: number }
}

/**
 * The second coin of the pool. Its price follows from the two that are there;
 * the day's change and range are the first coin's and are left out.
 */
function secondCoin(d: PoolDetail): PoolDetail {
  const usd = Number(d.last_price_usd ?? 0)
  const inQuote = Number(d.last_price ?? 0)
  return {
    last_price_usd: inQuote > 0 ? usd / inQuote : 0,
    price_time: d.price_time,
    '24h': { volume_usd: d['24h']?.volume_usd },
  }
}

/** Map a DexPaprika pool-details response to a normalized ticker. */
export function toTicker(
  pool: PoolDetail,
  leg: PoolLeg = 'base',
): TickerSnapshot {
  const d = leg === 'quote' ? secondCoin(pool) : pool
  const last = Number(d.last_price_usd ?? d.last_price ?? 0)
  const stats = d.price_stats ?? {}
  const window = d['24h'] ?? {}
  const tsMs = d.price_time ? Date.parse(d.price_time) : Date.now()
  return {
    last,
    // DEX pools have no order book; synthesize a tight bid/ask around last so
    // downstream consumers expecting a spread still get sane, non-crossed values.
    bid: last * 0.999,
    ask: last * 1.001,
    high24h: Number(stats.high_24h ?? 0),
    low24h: Number(stats.low_24h ?? 0),
    volume24h: Number(window.volume_usd ?? 0),
    change24h: Number(window.last_price_usd_change ?? 0), // already a percent
    ts: Number.isFinite(tsMs) ? tsMs : Date.now(),
  }
}

type Conn = {
  timer: ReturnType<typeof setInterval>
  callbacks: Set<(t: TickerSnapshot) => void>
  last: TickerSnapshot | null
  dayBars: Array<Candle>
  dayBarsAt: number
}

const connections = new Map<string, Conn>()

type Polled = {
  key: string
  network: string
  id: string
  leg: PoolLeg
  pair: string
}

/** How long the hourly bars behind a day's change stay good. */
const DAY_BARS_MS = 5 * 60_000

/** The day's change of a pool's second coin, off that coin's own bars. */
async function dayChange(
  conn: Conn,
  { pair, network }: Polled,
  last: number,
): Promise<number> {
  if (Date.now() - conn.dayBarsAt > DAY_BARS_MS) {
    conn.dayBarsAt = Date.now()
    conn.dayBars = await fetchOhlcv(pair, '1h', 24, network).catch(
      () => conn.dayBars,
    )
  }
  return dayChangePct(conn.dayBars, last) ?? 0
}

async function poll(polled: Polled): Promise<void> {
  const { key, network, id, leg } = polled
  const conn = connections.get(key)
  if (!conn) return
  try {
    const res = await fetch(`${API_BASE}/networks/${network}/pools/${id}`)
    if (!res.ok) return
    const ticker = toTicker((await res.json()) as PoolDetail, leg)
    if (!(ticker.last > 0)) return
    if (leg === 'quote') {
      ticker.change24h = await dayChange(conn, polled, ticker.last)
    }
    conn.last = ticker
    for (const cb of conn.callbacks) cb(ticker)
  } catch {
    // Transient error — retry on the next interval.
  }
}

/**
 * Subscribe to ticker updates for a pair by polling its most-liquid pool.
 * Returns an unsubscribe function. Connections are shared per pool.
 */
export async function subscribeTicker(
  pair: string,
  callback: (ticker: TickerSnapshot) => void,
  network = 'solana',
): Promise<() => void> {
  const pool = await resolvePool(pair, network)
  if (!pool) return () => {}

  const key = `${pool.network}:${pool.id}:${pool.leg}`
  const polled = {
    key,
    network: pool.network,
    id: pool.id,
    leg: pool.leg,
    pair,
  }
  let conn = connections.get(key)
  if (!conn) {
    conn = {
      timer: setInterval(() => poll(polled), POLL_INTERVAL_MS),
      callbacks: new Set(),
      last: null,
      dayBars: [],
      dayBarsAt: 0,
    }
    connections.set(key, conn)
    void poll(polled) // prime immediately
  }

  conn.callbacks.add(callback)
  if (conn.last) callback(conn.last)

  return () => {
    const c = connections.get(key)
    if (!c) return
    c.callbacks.delete(callback)
    if (c.callbacks.size === 0) {
      clearInterval(c.timer)
      connections.delete(key)
    }
  }
}

/** Stop all polling. Call from plugin destroy(). */
export function closeAllConnections(): void {
  for (const [, c] of connections) {
    clearInterval(c.timer)
    c.callbacks.clear()
  }
  connections.clear()
}
