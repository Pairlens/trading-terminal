// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { ChartHudPayload } from '@pairlens/fast-financial-charts/types'

const fmt = (value: number, digits = 2) =>
  value.toLocaleString(undefined, {
    minimumFractionDigits: digits,
    maximumFractionDigits: Math.max(digits, 4),
  })

const fmtVol = (value: number) =>
  value.toLocaleString(undefined, { maximumFractionDigits: 2 })

type ChartHudProps = {
  hud: ChartHudPayload
}

export function ChartHud({ hud }: ChartHudProps) {
  if (!hud.hoveredBar) return null

  const { open, high, low, close, volume } = hud.hoveredBar
  const isUp = close >= open

  return (
    <div
      data-chart-hud
      // The names of the indicators share this line. Where they run this far
      // they say how far down theirs go, and this stands under them.
      style={{ marginTop: 'var(--chart-hud-drop, 0px)' }}
      className="flex items-center gap-3 rounded-chip bg-popover px-2.5 py-1.5 font-mono text-xs tabular-nums"
    >
      <span>
        <span className="text-muted-foreground mr-1">O</span>
        {fmt(open)}
      </span>
      <span>
        <span className="text-muted-foreground mr-1">H</span>
        {fmt(high)}
      </span>
      <span>
        <span className="text-muted-foreground mr-1">L</span>
        {fmt(low)}
      </span>
      <span className={isUp ? 'text-up' : 'text-down'}>
        <span className="text-muted-foreground mr-1">C</span>
        {fmt(close)}
      </span>
      <span>
        <span className="text-muted-foreground mr-1">V</span>
        {fmtVol(volume)}
      </span>
    </div>
  )
}
