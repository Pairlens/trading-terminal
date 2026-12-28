// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What a report at work says about itself. */
import type { TFunction } from 'i18next'

import type { LiveErrand, LiveFigure, ResearchLive } from '@/lib/research/live'
import type { Unfinished } from '@/lib/research/draft'
import { dayText } from '@/lib/format-time'
import { formatMove } from '@/lib/format-move'
import { formatPredictionPrice } from '@/lib/format-price'
import { errandOf, progressOf } from '@/lib/research/live'
import { dollars, percentText } from '@/components/research-page/words'

/** The reads that a report makes in the terminal, by what they are about. */
const READS: Partial<Record<string, string>> = {
  get_candles: 'chart',
  get_ticker: 'chart',
  get_market_snapshot: 'chart',
  get_multi_timeframe: 'chart',
  get_signals: 'chart',
  compare_pairs: 'compare',
  get_funding_rates: 'funding',
  get_liquidation_clusters: 'liquidations',
  get_news: 'news',
  search_prediction_events: 'odds',
  get_prediction_event: 'odds',
  get_orderbook: 'book',
  get_pool_stats: 'pool',
  get_company_fundamentals: 'company',
  get_insider_activity: 'insiders',
  get_earnings_calendar: 'calendar',
  get_economic_calendar: 'calendar',
  get_ipo_calendar: 'calendar',
  get_nft_collection: 'nft',
  get_nft_book: 'nft',
  list_nft_collections: 'nft',
}

/** What it reads in the terminal. */
export function readText(
  t: TFunction,
  { tool, of }: { tool: string; of: string },
): string {
  const what = t(`researchPage.work.read.${READS[tool] ?? 'other'}`)
  return of ? `${what}: ${of}` : what
}

/** What it went to get. */
export const errandText = (t: TFunction, errand: LiveErrand): string =>
  errand.kind === 'search'
    ? t('researchPage.work.searching', { words: errand.words })
    : readText(t, errand)

/** The part of the work it is in. It stays for a while. */
export function stepText(
  t: TFunction,
  live: ResearchLive | undefined,
  web: boolean,
): string {
  if (!live || live.startedAt === null) return t('researchPage.work.line')
  if (live.step === 'writing') return t('researchPage.work.writing')
  if (live.step === 'following') return t('researchPage.work.following')
  return web ? t('researchPage.work.asking') : t('researchPage.work.reading')
}

/** What it is doing in one line, for a list or a card. */
export function workText(t: TFunction, live: ResearchLive | undefined): string {
  if (!live || live.startedAt === null) return t('researchPage.work.line')
  const { pages, step, draft } = live
  if (step === 'writing')
    return draft?.report.headline || t('researchPage.work.writing')
  const reading = pages.filter(({ state }) => state === 'reading').at(-1)
  if (reading) return t('researchPage.work.page', { title: reading.title })
  const errand = errandOf(live)
  if (errand) return errandText(t, errand)
  return stepText(t, live, false)
}

export const minutesLeft = (live: ResearchLive, now: number): number =>
  Math.max(1, Math.ceil(live.minutes * (1 - progressOf(live, now))))

/** What the block it is on is called, before it has a title. */
export function ghostName(t: TFunction, { kind, title }: Unfinished): string {
  if (title) return title
  if (kind === 'chart') return t('researchPage.follow.chart')
  if (kind === 'facts') return t('researchPage.follow.facts')
  return ''
}

export function figureText(
  t: TFunction,
  figure: LiveFigure,
  language: string,
): { label: string; value: string; note?: string } {
  switch (figure.kind) {
    case 'price': {
      const { value, unit, month } = figure
      return {
        label: t('researchPage.work.figure.price'),
        value:
          unit === '$' || !unit
            ? dollars(value)
            : `${dollars(value).slice(1)} ${unit}`,
        note:
          month === null
            ? undefined
            : t('researchPage.work.figure.month', { move: formatMove(month) }),
      }
    }
    case 'range':
      return {
        label: t('researchPage.work.figure.range'),
        value: percentText(figure.percent),
        note: t('researchPage.work.figure.rangeNote'),
      }
    case 'high':
      return {
        label: t('researchPage.work.figure.high'),
        value: percentText(Math.abs(figure.percent)),
        note: t('researchPage.work.figure.highNote', {
          day: dayText(figure.at, language),
        }),
      }
    case 'numbers':
      return {
        label: t('researchPage.work.figure.numbers'),
        value: dayText(figure.at, language),
      }
    case 'favourite':
      return {
        label: t('researchPage.work.figure.favourite'),
        value: formatPredictionPrice(figure.price),
        note: figure.name,
      }
    case 'coins':
      return {
        label: t('researchPage.work.figure.coins'),
        value: String(figure.count),
        note: t('researchPage.work.figure.coinsNote', { count: figure.traded }),
      }
    case 'best':
    case 'worst':
      return {
        label: t(`researchPage.work.figure.${figure.kind}`),
        value: formatMove(figure.month),
        note: figure.name,
      }
    case 'fell':
      return {
        label: t('researchPage.work.figure.fell'),
        value: percentText(figure.percent),
        note: figure.name,
      }
  }
}
