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

/** It is always two in the morning here (UTC), so that there is a day before for
 * the indicators that ask for one. */
const closing = () => {
  const [hour, day] = [60 * MINUTE, 24 * 60 * MINUTE]
  return Math.floor((Date.now() - 2 * hour) / day) * day + 2 * hour
}

/** Where the price is drawn to, `at` bars from when the page was built. */
const swing = (at: number) =>
  MIDDLE + 2300 * Math.sin(at / 34 + 1.2) + 900 * Math.sin(at / 9)

/** A seeded random walk. It swings in slow waves, so the chart types that ignore
 * time have something to draw. */
export function makeBars(count: number): Array<ChartBar> {
  let seed = 7
  const random = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
  const start = closing() - (count - 1) * MINUTE
  const bars: Array<ChartBar> = []
  let price = MIDDLE
  for (let i = 0; i < count; i++) {
    const aim = swing(i - count)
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
let ticks = 0
let running = true
let watching = 0
/** Milliseconds between two ticks. */
let pace = 900
/** What a push still has to give: ticks, and how much each one moves. */
let gust = { ticks: 0, each: 0 }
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
  ticks += 1
  price += (Math.random() - 0.5) * 150 + (swing(ticks / 6) - price) * 0.012
  let volume = 4 + Math.random() * 13
  if (gust.ticks) {
    price += gust.each
    volume *= 3
    gust.ticks -= 1
    if (!gust.ticks) wind()
  }
  const tick = { seriesId: SERIES, ts: now, price, volume }
  add(tick)
  charts.forEach((chart) => chart(tick))
  readers.forEach((read) => read())
}

function wind() {
  clearInterval(timer)
  timer = undefined
  if (running && watching > 0)
    timer = setInterval(beat, gust.ticks ? Math.min(pace, 60) : pace)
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

/** How fast the time of the market goes by. 1 is a bar every five seconds. */
export function setPace(times: number) {
  pace = 900 / times
  wind()
}

/** Somebody with a lot of money. The price moves by about `amount` in a second,
 * tick by tick, and everything on the charts reacts to it. */
export function push(amount: number) {
  gust = { ticks: 14, each: amount / 14 }
  if (running) wind()
  else setRunning(true)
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
