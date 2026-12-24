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
type Line = Array<number | null>

export function ema(values: Array<number>, length: number): Array<number> {
  const k = 2 / (length + 1)
  let last = values[0]
  return values.map((value) => (last = value * k + last * (1 - k)))
}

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

/** The highest close of the `length` candles before each one. */
export function highestBefore(values: Array<number>, length: number): Line {
  return values.map((_, i) =>
    i < length ? null : Math.max(...values.slice(i - length, i)),
  )
}
