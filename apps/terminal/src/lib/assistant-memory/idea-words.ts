// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** An idea as people read it: "Long above 63, wrong below 56". */
import type { TFunction } from 'i18next'
import type { Idea, IdeaMemory } from './memory'
import { plainNumber } from '@/lib/workflows/step-text'

/** What turns it on. The price is a string, so it can be a control as well. */
export function ideaStart(t: TFunction, idea: Idea, price: string): string {
  const { side, startsAt } = idea
  if (!startsAt)
    return side === 'long'
      ? t('assistantMemory.idea.long')
      : t('assistantMemory.idea.short')
  if (side === 'long')
    return startsAt.when === 'above'
      ? t('assistantMemory.idea.longAbove', { price })
      : t('assistantMemory.idea.longBelow', { price })
  return startsAt.when === 'above'
    ? t('assistantMemory.idea.shortAbove', { price })
    : t('assistantMemory.idea.shortBelow', { price })
}

export function ideaWrong(t: TFunction, idea: Idea, price: string): string {
  return idea.side === 'long'
    ? t('assistantMemory.idea.wrongBelow', { price })
    : t('assistantMemory.idea.wrongAbove', { price })
}

export function ideaSentence(t: TFunction, idea: Idea): string {
  return t('assistantMemory.idea.both', {
    start: ideaStart(t, idea, plainNumber(idea.startsAt?.price ?? 0)),
    wrong: ideaWrong(t, idea, plainNumber(idea.wrongAt)),
  })
}

/** Under the ruler and on the chart, where the price stands beside it. */
export function ideaLabels(
  t: TFunction,
  { side, startsAt }: Idea,
): { start: string | null; wrong: string } {
  const wrong =
    side === 'long'
      ? t('assistantMemory.idea.label.wrongBelow')
      : t('assistantMemory.idea.label.wrongAbove')
  if (!startsAt) return { start: null, wrong }
  const above = startsAt.when === 'above'
  const start =
    side === 'long'
      ? above
        ? t('assistantMemory.idea.label.longAbove')
        : t('assistantMemory.idea.label.longBelow')
      : above
        ? t('assistantMemory.idea.label.shortAbove')
        : t('assistantMemory.idea.label.shortBelow')
  return { start, wrong }
}

/** What the price did to an idea that has just turned, three lengths of it. */
export function ideaNews(
  t: TFunction,
  { idea, state, turned }: Pick<IdeaMemory, 'idea' | 'state' | 'turned'>,
): { title: string; line: string; more: string } {
  const { side, symbol, startsAt, wrongAt, timeframe } = idea
  const wrong = state === 'wrong' || !startsAt
  const price = plainNumber(wrong ? wrongAt : startsAt.price)
  const above = wrong ? side === 'short' : startsAt.when === 'above'
  const title = above
    ? t('assistantMemory.news.above', { symbol, price })
    : t('assistantMemory.news.below', { symbol, price })
  if (wrong)
    return {
      title,
      line: t('assistantMemory.news.lineWrong', { title }),
      more: t('assistantMemory.news.moreWrong', {
        idea: ideaSentence(t, idea),
        timeframe,
        close: plainNumber(turned?.close ?? wrongAt),
      }),
    }
  const still = { price: plainNumber(wrongAt) }
  return side === 'long'
    ? {
        title,
        line: t('assistantMemory.news.lineLong', { title }),
        more: t('assistantMemory.news.moreLong', still),
      }
    : {
        title,
        line: t('assistantMemory.news.lineShort', { title }),
        more: t('assistantMemory.news.moreShort', still),
      }
}

export const dayText = (at: number, language: string): string =>
  new Intl.DateTimeFormat(language, { day: 'numeric', month: 'long' }).format(
    at,
  )

/** "tomorrow", "in 7 days". */
export function daysAway(until: number, now: number, language: string): string {
  return new Intl.RelativeTimeFormat(language, { numeric: 'auto' }).format(
    Math.round((until - now) / 86_400_000),
    'day',
  )
}
