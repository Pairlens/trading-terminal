// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * An alert on a line goes where the line goes. It is told by the chart somebody
 * draws on, and only of what they did there: a chart that opens, changes its
 * pair or takes over what another device drew removes nothing.
 */
import { readLineTouch } from '@pairlens/notification-engine/line-touch'
import { areSameLines, watchedOf } from './watched'
import type { DrawingObject } from '@pairlens/fast-financial-charts/types'
import type { NotificationRuleDSL } from '@pairlens/notification-engine/types'
import type { ChartTime } from './watched'
import type { RemovedAlerts } from '@/stores/notification-store'
import { useNotificationStore } from '@/stores/notification-store'

/** What went with drawings that are gone, by the id of the drawing. */
export type Forgotten = Map<string, RemovedAlerts>

/** What the alerts on lines wait for, by the id of the drawing. */
export function linesInAlerts(rules: ReadonlyArray<NotificationRuleDSL>) {
  const lines = new Map<string, Array<ReturnType<typeof readLineTouch>>>()
  for (const { steps } of rules) {
    for (const { type, data } of steps) {
      if (type !== 'line-touch') continue
      const id = String(data.drawingId)
      lines.set(id, [...(lines.get(id) ?? []), readLineTouch(data)])
    }
  }
  return lines
}

/** Write anew what an alert waits for, where that is not what is drawn. */
export function followLines(
  drawings: ReadonlyArray<DrawingObject>,
  time: ChartTime,
): void {
  const { rules, followLine } = useNotificationStore.getState()
  const known = linesInAlerts(rules)
  if (known.size === 0) return
  const now = Date.now()
  for (const drawing of drawings) {
    const before = known.get(drawing.id)
    const line = before && watchedOf(drawing, time)
    if (!line) continue
    if (before.every((one) => one && areSameLines(one, line, now))) continue
    followLine(line)
  }
}

/** Somebody drew, moved, removed or brought back something. */
export function followDrawings(
  was: ReadonlyArray<DrawingObject>,
  is: ReadonlyArray<DrawingObject>,
  time: ChartTime,
  forgotten: Forgotten,
): void {
  const store = useNotificationStore.getState()
  const known = linesInAlerts(store.rules)
  if (known.size === 0 && forgotten.size === 0) return

  const there = new Set(is.map(({ id }) => id))
  for (const { id } of was) {
    if (there.has(id) || !known.has(id)) continue
    forgotten.set(id, store.forgetLine(id))
  }
  for (const id of there) {
    const removed = forgotten.get(id)
    if (!removed) continue
    forgotten.delete(id)
    store.bringBackAlerts(removed)
  }
  followLines(is, time)
}
