// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import {
  linePriceAt,
  readLineTouch,
} from '@pairlens/notification-engine/line-touch'
import type {
  NotificationEventPayload,
  NotificationStepDSL,
} from '@pairlens/notification-engine/types'

/** An event the step itself lets through. */
export function testPayload(
  event: NotificationStepDSL,
  pair: string,
  market: string,
  price = 100,
): NotificationEventPayload {
  const { data, type } = event
  const base = { eventType: type, timestamp: Date.now(), pair, market, price }
  const timeframe = String(data.timeframe ?? '1h')

  switch (type) {
    case 'price-alert': {
      const level = Number(data.price) > 0 ? Number(data.price) : price
      const above = data.direction !== 'below'
      const near = (by: number) =>
        Number((level * (above ? 1 + by : 1 - by)).toPrecision(8))
      return {
        ...base,
        price: near(0.001),
        prevPrice: near(-0.001),
        data: { percentChange: above ? 1 : -1 },
      }
    }
    case 'line-touch': {
      const line = readLineTouch(data)
      const at = base.timestamp
      const level =
        line?.lines
          .map((one) => linePriceAt(one, at, line.isLog))
          .find((one) => one !== null) ?? price
      return {
        ...base,
        price: level,
        prevPrice: Number((level * 0.999).toPrecision(8)),
        data: { percentChange: 1, prevAt: at },
      }
    }
    case 'percent-move': {
      const percent = Math.abs(Number(data.percent)) || 1
      return {
        ...base,
        data: {
          window: data.window,
          percentChange: data.direction === 'down' ? -percent : percent,
        },
      }
    }
    case 'order-executed':
      return {
        ...base,
        data: {
          side: data.side && data.side !== 'any' ? data.side : 'buy',
          status: data.status && data.status !== 'any' ? data.status : 'filled',
        },
      }
    case 'signal-generated':
      return {
        ...base,
        data: {
          timeframe,
          signalType: String(data.signalType || 'breakout'),
          direction: 'long',
          percentChange: 1,
        },
      }
    case 'candle-close':
      return { ...base, data: { timeframe, percentChange: 1 } }
    default:
      // A plugin's own event: its settings are all there is to go by.
      return { ...base, data: { ...data } }
  }
}
