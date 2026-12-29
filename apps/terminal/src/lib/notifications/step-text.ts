// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** One step of an alert flow in a few characters: "±3%", "1H", "13:00 to 21:00". */
import { readLineTouch } from '@pairlens/notification-engine/line-touch'
import type { TFunction } from 'i18next'
import { sayLine } from '@/lib/notifications/say-alert'
import { plainNumber } from '@/lib/workflows/step-text'

type StepLike = { type: string; data: Record<string, unknown> }

/** Hours and days in capitals, so 1m and 1M stay apart from 1H and 1D. */
export function timeframeMark(timeframe: string): string {
  return timeframe.replace(/^(\d+)([hdw])$/, (_, count, unit) => {
    return `${count}${String(unit).toUpperCase()}`
  })
}

export function moveText(percent: number, direction: unknown): string {
  const sign = direction === 'up' ? '+' : direction === 'down' ? '-' : '±'
  return `${sign}${plainNumber(Number(percent.toFixed(2)))}%`
}

export function clockHour(hour: number): string {
  return String(hour).padStart(2, '0')
}

/** A UTC hour on the clock of whoever is reading. */
export function hourHere(hour: number, day = new Date()): string {
  const at = new Date(day)
  at.setUTCHours(hour, 0, 0, 0)
  return `${clockHour(at.getHours())}:${clockHour(at.getMinutes())}`
}

const num = (value: unknown, fallback: number) =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback

/** A step's settings on one line, for the list of what changed. */
export function alertStepSummary(t: TFunction, step: StepLike): string {
  const { type, data } = step
  const mark = (value: unknown, fallback: string) =>
    timeframeMark(String(value ?? fallback))
  switch (type) {
    case 'price-alert':
    case 'price-condition':
      return `${
        data.direction === 'below'
          ? t('notifications.builder.below')
          : t('notifications.builder.above')
      } ${plainNumber(num(data.price, 0))}`
    case 'line-touch': {
      const line = readLineTouch(data)
      return line ? sayLine(t, line) : t('notifications.node.lineGone')
    }
    case 'percent-move':
      return `${moveText(num(data.percent, 5), data.direction)}, ${mark(data.window, '1h')}`
    case 'percent-change':
      return moveText(num(data.percent, 5), data.direction)
    case 'order-executed': {
      const side = String(data.side ?? 'any')
      const status = String(data.status ?? 'any')
      const label = (field: 'side' | 'status', value: string) =>
        t(
          `notifications.stepTypes.order-executed.fields.${field}.options.${value}`,
          { defaultValue: value },
        )
      return [
        label('side', side),
        status === 'any'
          ? t('notifications.node.anyFill')
          : label('status', status),
      ].join(', ')
    }
    case 'signal-generated':
      return [mark(data.timeframe, '1h'), String(data.signalType ?? '')]
        .filter(Boolean)
        .join(', ')
    case 'indicator-alert':
      return [
        mark(data.timeframe, '1h'),
        String(data.indicator ?? ''),
        String(data.condition ?? ''),
      ]
        .filter(Boolean)
        .join(', ')
    case 'candle-close':
      return mark(data.timeframe, '1h')
    case 'time-window':
      return `${clockHour(num(data.startHour, 9))}:00 - ${clockHour(num(data.endHour, 17))}:00 UTC`
    case 'os-notification':
      return data.sound === false ? t('notifications.node.noSound') : ''
    case 'webhook':
      return [String(data.method ?? 'POST'), String(data.url ?? '')]
        .filter(Boolean)
        .join(' ')
    case 'telegram':
      return String(data.chatId ?? '')
    default:
      return ''
  }
}
