// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// The made-up market behind every chart on /charts. It starts the same for every
// visitor, and each tick after that is random. One timer moves all the charts,
// and only while one of them is on screen.
import { reducedMotion } from '@pairlens/design-system/behaviors'
import { useSyncExternalStore } from 'react'
import type { ChartBar, TickUpdate } from '@pairlens/fast-financial-charts'

export const SERIES = 'BTC-USD'
export const MINUTE = 60_000
/** What the price keeps coming back to. */
export const MIDDLE = 63_200

/** A seeded random walk. It swings in slow waves, so the chart types that ignore
 * time have something to draw. */
export function makeBars(count: number): Array<ChartBar> {
  let seed = 7
  const random = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
  const start = Math.floor(Date.now() / MINUTE) * MINUTE - (count - 1) * MINUTE
  const bars: Array<ChartBar> = []
  let price = MIDDLE
  for (let i = 0; i < count; i++) {
    const back = i - count
    const aim =
      MIDDLE + 2300 * Math.sin(back / 34 + 1.2) + 900 * Math.sin(back / 9)
    const move = (random() - 0.5) * 430 + (aim - price) * 0.09
    const wick = Math.abs(move) * (0.4 + random() * 0.9) + 60
    const open = price
    const close = open + move
    bars.push({
      ts: start + i * MINUTE,
      open,
      high: Math.max(open, close) + wick * random(),
      low: Math.min(open, close) - wick * random(),
      close,
      volume: 20 + random() * 80,
    })
    price = close
  }
  return bars
}

const bars = makeBars(900)
let now = bars[bars.length - 1].ts
let price = bars[bars.length - 1].close
let running = true
let watching = 0
let timer: ReturnType<typeof setInterval> | undefined
const charts = new Set<(tick: TickUpdate) => void>()
const readers = new Set<() => void>()

export const last = () => bars[bars.length - 1]
/** What the page was built with. The market may be further when somebody comes
 * back to it from another page. */
const built = last()

function add(tick: TickUpdate) {
  const bucket = Math.floor(tick.ts / MINUTE) * MINUTE
  const bar = last()
  const volume = tick.volume ?? 0
  if (bucket > bar.ts) {
    bars.push({
      ts: bucket,
      open: bar.close,
      high: Math.max(bar.close, tick.price),
      low: Math.min(bar.close, tick.price),
      close: tick.price,
      volume,
    })
  } else {
    // A new object, so the price on the page knows it changed.
    bars[bars.length - 1] = {
      ...bar,
      close: tick.price,
      high: Math.max(bar.high, tick.price),
      low: Math.min(bar.low, tick.price),
      volume: (bar.volume ?? 0) + volume,
    }
  }
}

function beat() {
  // Each tick is a sixth of a bar later than the last one.
  now += MINUTE / 6
  price += (Math.random() - 0.5) * 150 + (MIDDLE - price) * 0.004
  const tick = { seriesId: SERIES, ts: now, price, volume: 4 }
  add(tick)
  charts.forEach((chart) => chart(tick))
  readers.forEach((read) => read())
}

function wind() {
  clearInterval(timer)
  timer = undefined
  if (running && watching > 0) timer = setInterval(beat, 900)
}

/** The market so far, for a chart to start from. */
export const history = () => bars.map((bar) => ({ ...bar }))

/** Every tick from now on. */
export function follow(chart: (tick: TickUpdate) => void): () => void {
  charts.add(chart)
  return () => void charts.delete(chart)
}

/** Keeps the market moving while something of it is on screen. */
export function watch(): () => void {
  watching += 1
  wind()
  return () => {
    watching -= 1
    wind()
  }
}

export function setRunning(on: boolean) {
  running = on
  wind()
  readers.forEach((read) => read())
}

function read(change: () => void): () => void {
  // Asked for once the page runs, because the server cannot know.
  if (readers.size === 0 && running && reducedMotion()) setRunning(false)
  readers.add(change)
  return () => void readers.delete(change)
}

export const useRunning = () =>
  useSyncExternalStore(
    read,
    () => running,
    () => true,
  )

export const useLastBar = () => useSyncExternalStore(read, last, () => built)
