// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The few formulas the pictures on the ready-made scripts need.
 *
 * The scripts themselves are Python and run in a worker that takes seconds to
 * start, which is too much for a shelf of cards. These follow the SDK's own
 * versions (`lib/python/pairlens_sdk.py`), and nothing here ever reaches a
 * chart or an order.
 */
export type Line = Array<number | null>

/** Starts on the plain average of its first `length` values, like the SDK's. */
export function ema(values: Line, length: number): Line {
  const k = 2 / (length + 1)
  const start = values.findIndex((value) => value !== null)
  let sum = 0
  let last = 0
  return values.map((value, i) => {
    if (value === null) return null
    const seen = i - start + 1
    if (seen <= length) {
      sum += value
      last = sum / length
      return seen === length ? last : null
    }
    return (last = value * k + last * (1 - k))
  })
}

/** One line minus another, where both have an answer. */
export const minus = (a: Line, b: Line): Line =>
  a.map((value, i) => {
    const other = b[i]
    return value === null || other === null ? null : value - other
  })

export function sma(values: Array<number>, length: number): Line {
  let sum = 0
  return values.map((value, i) => {
    sum += value
    if (i >= length) sum -= values[i - length]
    return i < length - 1 ? null : sum / length
  })
}

/** Bollinger bands: the average, and two standard deviations either side. */
export function bands(
  values: Array<number>,
  length: number,
  width: number,
): { upper: Line; lower: Line } {
  const middle = sma(values, length)
  const spread = middle.map((mean, i) => {
    if (mean === null) return null
    const window = values.slice(i - length + 1, i + 1)
    return Math.sqrt(window.reduce((s, v) => s + (v - mean) ** 2, 0) / length)
  })
  const edge = (side: 1 | -1) =>
    middle.map((mean, i) => {
      const s = spread[i]
      return mean === null || s === null ? null : mean + side * width * s
    })
  return { upper: edge(1), lower: edge(-1) }
}

export function rsi(values: Array<number>, length: number): Line {
  let gain = 0
  let loss = 0
  return values.map((value, i) => {
    if (i === 0) return null
    const move = value - values[i - 1]
    const up = Math.max(move, 0)
    const down = Math.max(-move, 0)
    if (i <= length) {
      gain += up / length
      loss += down / length
    } else {
      gain = (gain * (length - 1) + up) / length
      loss = (loss * (length - 1) + down) / length
    }
    if (i < length) return null
    return loss === 0 ? 100 : 100 - 100 / (1 + gain / loss)
  })
}

export function supertrend(
  highs: Array<number>,
  lows: Array<number>,
  closes: Array<number>,
  length: number,
  factor: number,
): { line: Line; up: Array<boolean> } {
  const range = closes.map((_, i) =>
    i === 0
      ? highs[0] - lows[0]
      : Math.max(
          highs[i] - lows[i],
          Math.abs(highs[i] - closes[i - 1]),
          Math.abs(lows[i] - closes[i - 1]),
        ),
  )
  const line: Line = []
  const up: Array<boolean> = []
  let atr = 0
  let top: number | null = null
  let bottom: number | null = null
  let rising = true
  closes.forEach((close, i) => {
    atr =
      i < length
        ? atr + range[i] / length
        : (atr * (length - 1) + range[i]) / length
    if (i < length - 1) {
      line.push(null)
      up.push(true)
      return
    }
    const middle = (highs[i] + lows[i]) / 2
    const before = closes[i - 1]
    const newTop = middle + factor * atr
    const newBottom = middle - factor * atr
    top = top === null || newTop < top || before > top ? newTop : top
    bottom =
      bottom === null || newBottom > bottom || before < bottom
        ? newBottom
        : bottom
    if (rising && close < bottom) rising = false
    else if (!rising && close > top) rising = true
    line.push(rising ? bottom : top)
    up.push(rising)
  })
  return { line, up }
}

/** The highest of the `length` values before each one. */
export const highestBefore = (values: Array<number>, length: number): Line =>
  before(values, length, Math.max)

/** The lowest of the `length` values before each one. */
export const lowestBefore = (values: Array<number>, length: number): Line =>
  before(values, length, Math.min)

const before = (
  values: Array<number>,
  length: number,
  pick: (...values: Array<number>) => number,
): Line =>
  values.map((_, i) =>
    i < length ? null : pick(...values.slice(i - length, i)),
  )

/** The candles on which `line` got over `level`: 1 there, 0 everywhere else. */
export function crossesOver(line: Line, level: Line | number): Array<number> {
  const at = (i: number) => (typeof level === 'number' ? level : level[i])
  return line.map((value, i) => {
    const last = i > 0 ? line[i - 1] : null
    const mark = at(i)
    const lastMark = i > 0 ? at(i - 1) : null
    if (value === null || last === null || mark === null || lastMark === null)
      return 0
    return value > mark && last <= lastMark ? 1 : 0
  })
}

/** The candles on which `line` got under `level`. */
export function crossesUnder(line: Line, level: Line | number): Array<number> {
  const down = (values: Line): Line => values.map((v) => (v === null ? v : -v))
  return crossesOver(
    down(line),
    typeof level === 'number' ? -level : down(level),
  )
}
