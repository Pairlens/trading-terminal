// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Every value on one candle: the one under the crosshair, or the last. The
 * fastest way to answer "why is there a gap here" without adding prints.
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import type { ChartBar } from '@pairlens/fast-financial-charts/types'
import type { PreviewRun } from './indicator-preview'
import { usePairlensChartTheme } from '@/hooks/use-chart-theme'
import { shortMoment } from '@/lib/format-time'
import { resolveSeriesColor } from '@/lib/indicators/custom-indicator-presenter'

/** A value the way the script asked to see it. */
export function valueText(
  value: unknown,
  precision: number | undefined,
  format: PreviewRun['meta']['format'],
): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '--'
  if (format === 'volume') return Intl.NumberFormat().format(value)
  const size = Math.abs(value)
  const digits = precision ?? (size >= 1000 ? 2 : size >= 1 ? 4 : 6)
  return `${value.toFixed(digits)}${format === 'percent' ? '%' : ''}`
}

/** The candle at `ts`, the one before it if there is none, else the last. */
export function barAt(bars: ReadonlyArray<ChartBar>, ts: number | null) {
  let index = bars.length - 1
  if (ts !== null) while (index > 0 && bars[index].ts > ts) index -= 1
  return index
}

export function ScriptValues({
  run,
  hoverTs,
}: {
  run: PreviewRun
  hoverTs: number | null
}) {
  const { t, i18n } = useTranslation()
  const theme = usePairlensChartTheme('card')
  const index = useMemo(() => barAt(run.bars, hoverTs), [run.bars, hoverTs])
  if (index < 0) return null
  const bar = run.bars[index]
  const point = run.points[index] as Record<string, unknown> | undefined
  return (
    <dl
      aria-label={t('indicatorsPage.dataWindow')}
      className="flex shrink-0 flex-wrap gap-x-3.5 gap-y-1 px-[18px] pt-2.5 pb-3 font-mono text-[11.5px] leading-4 text-muted-foreground tabular-nums"
    >
      <div>{shortMoment(bar.ts, i18n.language)}</div>
      {(['open', 'high', 'low', 'close'] as const).map((field) => (
        <Value key={field} name={field.charAt(0).toUpperCase()}>
          {valueText(bar[field], undefined, 'price')}
        </Value>
      ))}
      <Value name="V">{valueText(bar.volume, 0, 'volume')}</Value>
      {run.meta.series.map((spec, at) =>
        // A tint holds the number of its colour, which is nothing to read.
        spec.style === 'background' ? null : (
          <Value
            key={spec.key}
            name={spec.title ?? spec.key}
            color={resolveSeriesColor(spec.color, at, theme)}
          >
            {valueText(point?.[spec.key], run.meta.precision, run.meta.format)}
          </Value>
        ),
      )}
    </dl>
  )
}

function Value({
  name,
  color,
  children,
}: {
  name: string
  color?: string
  children: string
}) {
  return (
    <div className="flex items-center gap-1.5">
      <dt className="flex items-center gap-1.5">
        {color ? (
          <i
            aria-hidden
            className="size-2 shrink-0 rounded-[3px]"
            style={{ backgroundColor: color }}
          />
        ) : null}
        {name}
      </dt>
      <dd className="text-foreground">{children}</dd>
    </div>
  )
}
