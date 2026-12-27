// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A chart that has not happened yet: candles of one quiet colour that rise and
 * fall together with nothing to say. A leaf of its own, because the outline a
 * build draws into the page needs it without the app.
 */
import type { CSSProperties } from 'react'

/** Body heights, as shares of the plot, and where each one stands. */
const CANDLES = [
  [18, 30],
  [12, 41],
  [22, 38],
  [9, 52],
  [15, 47],
  [26, 34],
  [11, 30],
  [19, 22],
  [8, 33],
  [24, 28],
  [13, 45],
  [17, 50],
  [28, 42],
  [10, 60],
  [14, 56],
] as const

export function GhostPlot() {
  return (
    <div className="pl-ghost-plot">
      {CANDLES.map(([body, from], i) => (
        <i
          key={i}
          style={
            {
              '--body': `${body}%`,
              '--from': `${from}%`,
              '--i': i,
            } as CSSProperties
          }
        />
      ))}
    </div>
  )
}
