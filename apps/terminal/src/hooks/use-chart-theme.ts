// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useMemo } from 'react'

import type { ChartThemeInput } from '@pairlens/fast-financial-charts/types'

import { usePaintedMode } from '@/hooks/use-painted-mode'
import { useThemePluginContext } from '@/hooks/use-theme-plugin'

/**
 * A CSS colour token, resolved to something a canvas can be handed.
 *
 * `getComputedStyle` gives back whatever the theme wrote (`oklch(...)` for
 * every Pairlens theme), so the value goes through a 1x1 canvas and comes out
 * as sRGB hex: the format the chart engine's own palettes are written in, and
 * the one its colour helpers can take apart.
 */
let probe: CanvasRenderingContext2D | null | undefined

export function resolveCssColor(token: string): string | null {
  if (typeof document === 'undefined') return null

  const raw = getComputedStyle(document.documentElement)
    .getPropertyValue(token)
    .trim()
  if (!raw) return null

  if (probe === undefined) {
    const canvas = document.createElement('canvas')
    canvas.width = 1
    canvas.height = 1
    probe = canvas.getContext('2d', { willReadFrequently: true })
  }
  if (!probe) return null

  probe.clearRect(0, 0, 1, 1)
  probe.fillStyle = raw
  probe.fillRect(0, 0, 1, 1)

  const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data
  if (a === 0) return null
  return `#${[r, g, b].map((c) => (c ?? 0).toString(16).padStart(2, '0')).join('')}`
}

/** The reading face, which a theme may replace. A canvas cannot follow a CSS
 *  variable, so it is handed what the variable holds. */
function resolveLabelFont(): string {
  const fallback = "'Hanken Grotesk Variable', ui-sans-serif, sans-serif"
  if (typeof document === 'undefined') return fallback
  return (
    getComputedStyle(document.documentElement)
      .getPropertyValue('--font-sans')
      .trim() || fallback
  )
}

/**
 * Which of the app's surfaces this chart is painted on.
 *
 * `card` is the workspace board: a chart pane sits directly on its column's
 * `--card` with nothing between them. `background` is the app ground, for a
 * chart that runs full-bleed on it: the phone's.
 */
export type ChartSurface = 'card' | 'background'

export function usePairlensChartTheme(
  surface: ChartSurface = 'card',
): ChartThemeInput {
  // The mode the page is painted in, not the one just asked for: the surface
  // colour below is measured, and the two differ for the length of a commit.
  const resolvedTheme = usePaintedMode()
  const { activeChartOverrides } = useThemePluginContext()

  return useMemo<ChartThemeInput>(() => {
    const isDark = resolvedTheme !== 'light'
    // Palettes are per-mode: a theme with no light palette gets the engine's
    // light defaults below, NOT its dark palette — the dark-plot-under-a-
    // light-UI combination is exactly the bug this split exists to prevent.
    const o = isDark ? activeChartOverrides?.dark : activeChartOverrides?.light

    // The house theme, dark and light, as hex conversions of the design tokens:
    // the engine reads concrete colors, not CSS variables.
    //
    // The plot's colour comes from the surface under it, not from the palette.
    // A chart pane sits directly on its column's `--card` with nothing between
    // them, so a plot painted in the theme's own `background` reads as a
    // rectangle inset into the card rather than as part of it. Themes keep
    // every colour that is genuinely theirs — candles, grid, crosshair, axis
    // text, HUD — and give up the two surface values, which then follow
    // whatever they are sitting on, across all 18 themes and both modes, with
    // nothing to re-tune per theme.
    const ground = resolveCssColor(`--${surface}`)
    const up = o?.upCandle ?? (isDark ? '#40c786' : '#008c53')
    const down = o?.downCandle ?? (isDark ? '#e94f55' : '#cc2631')
    const quiet = isDark ? '#a29c94' : '#8a8378'

    const axisBackground =
      ground ?? o?.axisBackground ?? (isDark ? '#0c0a08' : '#efece8')

    return {
      background: ground ?? o?.background ?? (isDark ? '#0f0d0b' : '#f6f3ee'),
      upCandle: up,
      downCandle: down,
      crosshair: o?.crosshair ?? (isDark ? '#a29c94' : '#8a8378'),
      grid: o?.grid ?? (isDark ? '#221f1a' : '#e0dcd5'),
      axisText: o?.axisText ?? (isDark ? '#96918c' : '#69625b'),
      axisBackground,
      axisLabelText: axisBackground,
      selection: o?.crosshair ?? (isDark ? '#929bf5' : '#575ac2'),
      hudBg:
        o?.hudBg ??
        (isDark ? 'rgba(26, 22, 18, 0.92)' : 'rgba(254, 253, 250, 0.92)'),
      hudText: o?.hudText ?? (isDark ? '#edebe7' : '#231e19'),
      fontFamilyMono:
        "'JetBrains Mono Variable', 'JetBrains Mono', ui-monospace, SFMono-Regular, monospace",
      fontSizeAxis: 11,
      fontSizeHud: 12,
      // Prices are reported in mono. Dates, times and the names on lines are
      // words, and read in the face every other word is set in.
      fontFamilyLabel: resolveLabelFont(),
      fontSizeLabel: 12,
      indicator: {
        // Grey, in every theme. Volume says how much, not which way: the bar
        // above it already did, and two rows of red and green say it twice.
        volume: isDark
          ? { up: '#edebe726', down: '#edebe726' }
          : { up: '#231e191f', down: '#231e191f' },
        // Each of these is one line in the indicator's own colour. Everything
        // it is read against is grey, so two of them on one chart never share
        // an amber signal line that belongs to neither.
        macd: {
          signal: quiet,
          histogramUp: isDark ? '#edebe74d' : '#231e1940',
          histogramDown: isDark ? '#edebe724' : '#231e191c',
          zeroLine: `${quiet}55`,
        },
        rsi: { guide: `${quiet}55` },
        stochastic: { signal: quiet, guide: `${quiet}55` },
        oscillator: { zeroLine: `${quiet}55` },
        // One line that jumps to the other side of the price. The jump says
        // which way; the colour says which indicator.
        supertrend: { up: 'line', down: 'other' },
        // These two do say up and down, so they say it like the candles do.
        adx: { plusDI: up, minusDI: down, guide: `${quiet}55` },
        ichimoku: {
          tenkan: '#53cae1',
          kijun: '#ef852e',
          senkouA: up,
          senkouB: down,
          chikou: quiet,
          cloudBullish: `${up}22`,
          cloudBearish: `${down}22`,
        },
      },
      layout: {
        // Price lines only. Time reads off the axis.
        gridColumns: 0,
        labelHeight: 20,
        labelRadius: 5,
        // Room for each strip, until somebody drags the divider.
        indicatorPanes: 'grow',
      },
    }
  }, [resolvedTheme, activeChartOverrides, surface])
}
