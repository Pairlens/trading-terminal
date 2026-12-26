// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What the price did to an idea, read off closed candles. The terminal does
 * this itself: no model is asked and nothing is sent anywhere.
 */
import { TIMEFRAME_TO_MS } from '@pairlens/shared/timeframe'
import { ideasIn, isInPlay } from './memory'
import type { AssistantMemory, IdeaMemory } from './memory'

type Bar = { ts: number; close: number }

/** Beyond the price, on the side that proves it wrong. */
export function provesWrong(
  { side, wrongAt }: IdeaMemory['idea'],
  price: number,
): boolean {
  return side === 'long' ? price < wrongAt : price > wrongAt
}

/** Has it reached the price it was waiting for? */
export function turnsOn(
  { startsAt }: IdeaMemory['idea'],
  price: number,
): boolean {
  if (!startsAt) return true
  return startsAt.when === 'above'
    ? price > startsAt.price
    : price < startsAt.price
}

/**
 * The idea after these candles. Only ones that closed since the last look
 * count, in the order they closed: an idea can turn on and be proven wrong
 * while the terminal was shut, and then wrong is what it is.
 */
export function judge(
  item: IdeaMemory,
  candles: ReadonlyArray<Bar>,
  now: number,
): IdeaMemory {
  const length = TIMEFRAME_TO_MS[item.idea.timeframe]
  let { state, turned, checkedTo } = item
  for (const { ts, close } of [...candles].sort((a, b) => a.ts - b.ts)) {
    const closedAt = ts + length
    if (closedAt <= checkedTo || !Number.isFinite(close) || close <= 0) continue
    // Still forming, or closed after its time was up.
    if (closedAt > now || closedAt > item.idea.until || state === 'wrong') break
    checkedTo = closedAt
    if (provesWrong(item.idea, close)) {
      state = 'wrong'
      turned = { at: closedAt, close }
    } else if (state === 'waiting' && turnsOn(item.idea, close)) {
      state = 'on'
      turned = { at: closedAt, close }
    }
  }
  return checkedTo === item.checkedTo
    ? item
    : { ...item, state, turned, checkedTo }
}

/** When the next candle that matters closes, or null with nothing in play. */
export function nextClose(memory: AssistantMemory, now: number): number | null {
  if (!memory.on) return null
  const closes = ideasIn(memory)
    .filter((item) => isInPlay(item, now))
    .map(({ idea }) => {
      const length = TIMEFRAME_TO_MS[idea.timeframe]
      return (Math.floor(now / length) + 1) * length
    })
  return closes.length > 0 ? Math.min(...closes) : null
}

/** The ideas with a candle that closed and was not looked at yet. */
export function overdue(
  memory: AssistantMemory,
  now: number,
): Array<IdeaMemory> {
  if (!memory.on) return []
  return ideasIn(memory).filter((item) => {
    if (!isInPlay(item, now)) return false
    const length = TIMEFRAME_TO_MS[item.idea.timeframe]
    return Math.floor(now / length) * length > item.checkedTo
  })
}

/**
 * Write a look down, unless the idea was changed or forgotten meanwhile. That
 * nothing happened is no change: it must not win from a real one made on
 * another device.
 */
export function applyJudged(
  memory: AssistantMemory,
  judged: IdeaMemory,
  now: number,
): AssistantMemory {
  const { state, turned, checkedTo } = judged
  return {
    ...memory,
    items: memory.items.map((item) =>
      item.kind === 'idea' &&
      item.id === judged.id &&
      item.createdAt === judged.createdAt &&
      item.checkedTo < checkedTo
        ? {
            ...item,
            state,
            turned,
            checkedTo,
            news: item.news || (item.state !== state && item.idea.tell),
            updatedAt: item.state === state ? item.updatedAt : now,
          }
        : item,
    ),
  }
}
