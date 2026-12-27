// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** How a report tells you something, in the rail, on a phone and outside. */
import type { TFunction } from 'i18next'

import type { ResearchNews } from '@/lib/research/news'
import { researchEntry } from '@/stores/research-store'
import {
  aboutName,
  askTitle,
  outReason,
  priceText,
} from '@/components/research-page/words'

export type NewsWords = {
  /** What it is about, small. */
  small: string
  title: string
  /** What the button says. It opens the report and starts nothing. */
  open: string
}

function outTitle(t: TFunction, { ask, good, out }: ResearchNews['entry']) {
  const { above, below, ref } = good?.price ?? {}
  const name = aboutName(ask.about)
  if (ref && out?.by === 'above' && above !== undefined)
    return t('researchPage.news.outAbove', {
      name,
      limit: priceText(ref, above),
    })
  if (ref && out?.by === 'below' && below !== undefined)
    return t('researchPage.news.outBelow', {
      name,
      limit: priceText(ref, below),
    })
  return t('researchPage.news.outTitle')
}

export function newsWords(
  t: TFunction,
  { kind, entry }: ResearchNews,
  language: string,
): NewsWords {
  const title = askTitle(t, entry.ask, language)
  switch (kind) {
    case 'done':
      return {
        small: t('researchPage.news.doneTitle'),
        title: entry.headline ?? title,
        open: t('researchPage.news.read'),
      }
    case 'changed': {
      const before = entry.previous ? researchEntry(entry.previous) : undefined
      return {
        small: (before && outReason(t, before)) || title,
        title: entry.headline ?? title,
        open: t('researchPage.news.changed'),
      }
    }
    case 'failed':
      return {
        small: t('researchPage.news.failedTitle'),
        title,
        open: t('researchPage.news.see'),
      }
    case 'answered':
      return {
        small: t('researchPage.news.answeredTitle'),
        title: entry.answered?.question ?? title,
        open: t('researchPage.news.read'),
      }
    case 'out':
      return {
        small: title,
        title: outTitle(t, entry),
        open: t('researchPage.news.see'),
      }
  }
}
