// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { beforeAll, expect, test } from 'bun:test'

import { CORE_NOTIFICATION_STEPS } from '@pairlens/notification-engine/core-steps'
import { registerStepTypes } from '@pairlens/notification-engine/step-registry'
import { newAlertDraft, specOf } from '../alert-draft'
import { ALERTS_UNTIL, LEVEL_PICTURE, MOVE_PICTURE } from '../picture-rings'
import { rehearse } from '../rehearsal'
import { simpleRule } from '../simple-rule'
import type { AlertDraft } from '../alert-draft'
import { HOURLY } from '@/lib/indicators/picture-candles'

const ON = { pair: 'BTC-USDT', market: 'okx' }
const candles = HOURLY.bars.slice(0, ALERTS_UNTIL)

beforeAll(() => registerStepTypes(CORE_NOTIFICATION_STEPS))

/** When the real alert rings on the candles of the card. */
function rings(draft: AlertDraft) {
  const played = rehearse(simpleRule(specOf(draft)), candles, ON)
  if (!played) throw new Error('this alert cannot be played back')
  const before = candles.length - played.bars.length
  return played.rings.map(({ from, index }) => ({
    from: from + before,
    ring: index + before,
  }))
}

test('the bells on "Price hits a level" are the ones the alert rings', () => {
  const draft = {
    ...newAlertDraft(ON, 'price-level'),
    price: LEVEL_PICTURE.price,
  }
  expect(rings(draft).map(({ ring }) => ring)).toEqual(LEVEL_PICTURE.rings)
})

test('so are the moves on "Price moves fast"', () => {
  const draft = newAlertDraft(ON, 'percent-move')
  expect(draft.percent).toBe(MOVE_PICTURE.percent)
  expect(rings(draft)).toEqual(MOVE_PICTURE.moves)
})
