// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Translated notification text.
 *
 * `@pairlens/notification-engine` ships each event step with an English
 * `formatMessage`, because the engine is shared with headless callers that
 * have no i18next. The evaluator calls whatever definition is in the engine's
 * registry, so the terminal swaps in translating implementations at startup —
 * the same override seam `registerChannelDeliveries` already uses for
 * `deliver`.
 *
 * This is the text the user actually receives: the toast body, the OS
 * notification. Leaving it English while the builder around it is translated
 * would be the one place the terminal still speaks English at you.
 *
 * Enum fragments (side, status, direction) reuse the step's own config-option
 * keys rather than duplicating them — `registry-labels.ts` derives the same
 * keys for the builder's dropdowns, so a notification and the dropdown that
 * configured it always read the same word.
 */
import {
  levelPriceOf,
  readLineTouch,
  touchedBy,
} from '@pairlens/notification-engine/line-touch'
import {
  getStepType,
  registerStepType,
} from '@pairlens/notification-engine/step-registry'

import type { NotificationEventPayload } from '@pairlens/notification-engine/types'
import { formatTokenPrice } from '@/lib/format-price'
import i18n from '@/lib/i18n'
import { plainNumber } from '@/lib/workflows/step-text'

/** A step's config-option label, e.g. `filled` → "Filled". */
function optionLabel(
  stepType: string,
  field: string,
  value: unknown,
  fallback: string,
): string {
  const raw = String(value ?? '')
  if (!raw) return fallback
  return i18n.t(
    `notifications.stepTypes.${stepType}.fields.${field}.options.${raw}`,
    { defaultValue: raw },
  )
}

/** 58 is 58, not 58.0000. Only a tiny one gets the short form. */
const priceText = (price: number) =>
  price < 0.0001
    ? formatTokenPrice(price)
    : plainNumber(
        Number(price >= 1000 ? price.toFixed(2) : price.toPrecision(6)),
      )

/** Nothing when nobody said: "The price now is ?" helps no one. */
const priceNow = ({ price }: NotificationEventPayload) =>
  price === undefined
    ? ''
    : i18n.t('notifications.messages.priceNow', { price: priceText(price) })

const UNKNOWN_PAIR = () =>
  i18n.t('notifications.messages.unknownPair', { defaultValue: 'unknown' })

/**
 * First value that is actually text.
 *
 * The optional fields on these steps default to `''`, not `undefined` —
 * "leave it blank to match everything" is the documented normal case. A `??`
 * chain treats `''` as present, so the engine's own formatters title a blank
 * indicator alert with an empty string. Skip empties instead.
 */
function firstText(...values: Array<unknown>): string | undefined {
  for (const v of values) {
    if (typeof v === 'string' && v.trim() !== '') return v
    if (typeof v === 'number') return String(v)
  }
  return undefined
}

/**
 * Replace the English `formatMessage` on every built-in event step. Call once
 * at startup, after core steps are registered and before any rule can fire.
 */
export function registerEventMessages(): void {
  const priceAlert = getStepType('price-alert')
  if (priceAlert) {
    registerStepType({
      ...priceAlert,
      formatMessage: (data, payload) => ({
        // The news first: a lock screen and a message both cut the second line.
        title: i18n.t(
          data.direction === 'below'
            ? 'notifications.messages.priceAlert.below'
            : 'notifications.messages.priceAlert.above',
          {
            pair: payload.pair ?? UNKNOWN_PAIR(),
            price: plainNumber(Number(data.price)),
          },
        ),
        body: priceNow(payload),
        severity: 'info',
      }),
    })
  }

  const lineTouch = getStepType('line-touch')
  if (lineTouch) {
    registerStepType({
      ...lineTouch,
      formatMessage: (data, payload) => {
        const line = readLineTouch(data)
        const level = touchedBy(data, payload)?.line.label
        const pair = payload.pair ?? UNKNOWN_PAIR()
        const price = line && levelPriceOf(line)
        return {
          title: line?.name
            ? i18n.t('notifications.messages.lineTouch.named', {
                pair,
                name: line.name,
              })
            : price
              ? i18n.t('notifications.messages.lineTouch.price', {
                  pair,
                  price: plainNumber(price),
                })
              : level
                ? i18n.t('notifications.messages.lineTouch.level', {
                    pair,
                    level,
                  })
                : i18n.t(
                    line?.drawing === 'channel'
                      ? 'notifications.messages.lineTouch.channel'
                      : 'notifications.messages.lineTouch.line',
                    { pair },
                  ),
          body: priceNow(payload),
          severity: 'info',
        }
      },
    })
  }

  const percentMove = getStepType('percent-move')
  if (percentMove) {
    registerStepType({
      ...percentMove,
      formatMessage: (data, payload) => {
        const change = Number(payload.data.percentChange ?? 0)
        return {
          title: i18n.t(
            change < 0
              ? 'notifications.messages.percentMove.down'
              : 'notifications.messages.percentMove.up',
            {
              pair: payload.pair ?? UNKNOWN_PAIR(),
              percent: plainNumber(Number(Math.abs(change).toFixed(2))),
              window: firstText(payload.data.window, data.window) ?? '',
            },
          ),
          body: priceNow(payload),
          severity: change < 0 ? 'warning' : 'success',
        }
      },
    })
  }

  const orderExecuted = getStepType('order-executed')
  if (orderExecuted) {
    registerStepType({
      ...orderExecuted,
      formatMessage: (data, payload) => ({
        title: i18n.t('notifications.messages.orderExecuted.title'),
        body: i18n.t('notifications.messages.orderExecuted.body', {
          side: optionLabel(
            'order-executed',
            'side',
            payload.data.side ?? data.side,
            '',
          ),
          pair: String(payload.pair ?? ''),
          status: optionLabel(
            'order-executed',
            'status',
            payload.data.status ?? 'filled',
            'filled',
          ),
        }),
        severity: 'success',
      }),
    })
  }

  const signalGenerated = getStepType('signal-generated')
  if (signalGenerated) {
    registerStepType({
      ...signalGenerated,
      formatMessage: (data, payload) => ({
        title: i18n.t('notifications.messages.signalGenerated.title'),
        body: i18n.t('notifications.messages.signalGenerated.body', {
          // Free-text the user typed into the step, not an enum — passed
          // through as written.
          signal:
            firstText(payload.data.signalType, data.signalType) ??
            i18n.t('notifications.messages.signalGenerated.genericSignal'),
          pair: String(payload.pair ?? UNKNOWN_PAIR()),
        }),
        severity: 'info',
      }),
    })
  }

  const indicatorAlert = getStepType('indicator-alert')
  if (indicatorAlert) {
    registerStepType({
      ...indicatorAlert,
      // The title and body here are usually the user's own words — the
      // `alert.condition` title and message from their Python indicator — so
      // only the generic fallbacks are translated.
      formatMessage: (data, payload) => ({
        title:
          firstText(payload.data.conditionTitle, data.condition) ??
          i18n.t('notifications.messages.indicatorAlert.title'),
        body:
          firstText(payload.data.message) ??
          i18n.t('notifications.messages.indicatorAlert.body', {
            indicator:
              firstText(payload.data.indicatorTitle, data.indicator) ??
              i18n.t('notifications.messages.indicatorAlert.genericName'),
            pair: String(payload.pair ?? UNKNOWN_PAIR()),
          }),
        severity: 'info',
      }),
    })
  }

  const candleClose = getStepType('candle-close')
  if (candleClose) {
    registerStepType({
      ...candleClose,
      formatMessage: (data, payload) => ({
        title: i18n.t('notifications.messages.candleClose.title'),
        // Timeframes ('1h', '4h') are notation, not words — left as they are.
        body: i18n.t('notifications.messages.candleClose.body', {
          timeframe: String(data.timeframe),
          pair: String(payload.pair ?? UNKNOWN_PAIR()),
        }),
        severity: 'info',
      }),
    })
  }
}
