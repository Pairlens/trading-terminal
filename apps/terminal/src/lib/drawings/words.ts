// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What is written about a drawing: on it by the chart, and beside its name in
 * the list.
 */
import { pointsOf } from './points'
import { BY_HAND, toolOfDrawing } from './tools'
import type { TFunction } from 'i18next'
import type {
  ChartOptions,
  DrawingObject,
} from '@pairlens/fast-financial-charts/types'
import { formatQuickMeasureDuration } from '@/lib/chart-quick-measure'
import { shortMoment } from '@/lib/format-time'

const SECOND_MS = 1000
const MINUTE_MS = 60 * SECOND_MS
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS

type DrawingWords = NonNullable<
  NonNullable<ChartOptions['localization']>['drawingWords']
>

/** The words that the chart paints on its drawings. */
export const drawingWords = (t: TFunction, language: string): DrawingWords => ({
  bars: (count) => t('chart.quickMeasure.bars', { count }),
  span: ({ days, hours, minutes, seconds }) =>
    formatQuickMeasureDuration(
      days * DAY_MS +
        hours * HOUR_MS +
        minutes * MINUTE_MS +
        seconds * SECOND_MS,
      language,
    ),
  target: t('chart.drawing.words.target'),
  stop: t('chart.drawing.words.stop'),
  after: (span) => t('chart.drawing.words.after', { span }),
  by: (time) => t('chart.drawing.words.by', { time }),
  ratio: (ratio) => t('chart.drawing.words.ratio', { ratio }),
  vwapSince: (time) => t('chart.drawing.words.vwapSince', { time }),
  neckline: t('chart.drawing.words.neckline'),
})

/** Drawings of the assistant have an id that says so. */
const ASSISTANT_IDS = /^(assistant|research)-/

export const isByAssistant = ({ id }: { id: string }): boolean =>
  ASSISTANT_IDS.test(id)

export const newAssistantDrawingId = (): string =>
  `assistant-${Math.random().toString(36).slice(2, 10)}`

/** The one it was given, what is written in it, or what it is. */
export function nameOf(drawing: DrawingObject, t: TFunction): string {
  if (drawing.label) return drawing.label
  if (
    (drawing.type === 'text' || drawing.type === 'callout') &&
    drawing.content.trim()
  ) {
    return `“${drawing.content.trim()}”`
  }
  const tool = toolOfDrawing(drawing)
  return tool ? t(tool.labelKey) : drawing.type
}

/** The second line of its row: at which price, between which two, how long. */
export function whatOf(
  drawing: DrawingObject,
  t: TFunction,
  {
    price,
    language,
  }: {
    price: (value: number) => string
    language: string
  },
): string {
  if (isByAssistant(drawing)) return t('chart.drawing.list.byAssistant')
  const tool = toolOfDrawing(drawing)
  if (tool?.points === BY_HAND) return t('chart.drawing.list.byHand')

  const at = (value: number) =>
    t('chart.drawing.list.at', { price: price(value) })
  const points = pointsOf(drawing)
  switch (drawing.type) {
    case 'hline':
    case 'hray':
      return at(drawing.price)
    case 'vline':
      return shortMoment(drawing.ts, language)
    case 'anchored-vwap':
      return t('chart.drawing.list.since', {
        time: shortMoment(drawing.point.ts, language),
      })
    case 'date-range':
      return formatQuickMeasureDuration(
        Math.abs(points[1].ts - points[0].ts),
        language,
      )
    case 'long-position':
    case 'short-position': {
      const [entry, target] = points
      const risk = Math.abs(entry.price - (drawing.stop ?? entry.price))
      if (risk === 0) return at(entry.price)
      return t('chart.drawing.list.position', {
        ratio: (Math.abs(target.price - entry.price) / risk).toFixed(1),
        price: price(entry.price),
      })
    }
  }
  if (points.length === 0) return ''
  if (points.length === 1 || drawing.type === 'callout') {
    return at(points[0].price)
  }
  const prices = points.map((point) => point.price)
  return t('chart.drawing.list.between', {
    from: price(Math.min(...prices)),
    to: price(Math.max(...prices)),
  })
}
