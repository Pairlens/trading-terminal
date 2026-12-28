// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A report, its question and its last day, as people read them.
 *
 * An ask is kept without a single sentence in it (lib/research/ask.ts), so
 * whoever changes the language of the terminal reads last month's questions in
 * the new one. Only what the user typed stays as it was typed.
 */
import type { TFunction } from 'i18next'
import type { MarketRef } from '@pairlens/shared/market-ref'
import type { AskAbout, AskPart, ResearchAsk } from '@/lib/research/ask'
import type { GoodUntil, ReportAi, Whose } from '@/lib/research/report'
import type { ResearchEntry } from '@/stores/research-store'
import { effortWord } from '@/components/ai/effort-words'
import { dayText } from '@/lib/format-time'
import {
  formatPredictionPrice,
  formatPrice,
  formatTokenPrice,
} from '@/lib/format-price'
import { RECIPES } from '@/lib/research/ask'
import { priceUnit } from '@/lib/research/subject'

const DAY_MS = 86_400_000

export const aboutName = (about: AskAbout): string =>
  about.kind === 'topic' ? about.words : about.name

/** `Bitcoin, BTC-USDT, Kraken`: whose prices a drawing of an answer shows. */
export function whoseText({ ref: { cls, id }, name, on }: Whose): string {
  // The id of a token or an event is an address, which tells nobody anything.
  const listed = cls === 'spot' || cls === 'perp' || cls === 'stocks'
  return [
    ...new Set([name === id && !listed ? '' : name, listed ? id : '', on]),
  ]
    .filter(Boolean)
    .join(', ')
}

/** What stands small next to a title, after whose drawing it is. */
export const besideTitle = (of: Whose | undefined, rest?: string) =>
  [of && whoseText(of), rest].filter(Boolean).join(', ') || undefined

/** `NVDA, AMD and TSM`, the way the language lists things. */
export function listOf(names: ReadonlyArray<string>, language: string): string {
  return new Intl.ListFormat(language, { type: 'conjunction' }).format(names)
}

/** The whole question, for a bubble and for a row. */
export function askTitle(
  t: TFunction,
  { about, question, words, others = [] }: ResearchAsk,
  language: string,
): string {
  if (words) return words
  const name = aboutName(about)
  if (question === 'own')
    return about.kind === 'topic' ? name : t('researchPage.title.own', { name })
  if (question === 'compare')
    return others.length > 0
      ? t('researchPage.title.compare', {
          name,
          others: listOf(
            others.map((other) => other.name),
            language,
          ),
        })
      : t('researchPage.title.compareAny', { name })
  return t(`researchPage.title.${question}`, { name })
}

/** A topic in the reader's own words is the whole question: once is enough. */
export const isAllItSays = ({ about, question, words }: ResearchAsk): boolean =>
  about.kind === 'topic' &&
  question === 'own' &&
  (words ?? about.words) === about.words

/** A part by its id, or what the user added in their own words. */
export function partName(
  t: TFunction,
  question: ResearchAsk['question'],
  id: string,
): string {
  const known: ReadonlyArray<AskPart> = RECIPES[question].parts
  return known.some((part) => part.id === id)
    ? t(`researchPage.part.${id}`)
    : id
}

// ── Prices ───────────────────────────────────────────────────────────

/** Four decimals say nothing when two of them are zeros: 72.20, not 72.2000. */
const trimmed = (price: string): string =>
  price.replace(/(\.\d\d\d*?)0+$/, '$1')

/** From here on nobody trades by the cent, and the cents take the room. */
const LARGE = 10_000

/** A price in dollars, as it is said in a sentence. */
export const dollars = (price: number): string =>
  price >= LARGE
    ? formatPrice(Math.round(price)).replace(/\.0+$/, '')
    : trimmed(formatPrice(price))

/** A price beside an axis, where the zeros go too: $90. */
export const tickText = (price: string): string =>
  price.replace(/(\.\d*?)0+(?=\D*$)/, '$1').replace(/\.(?=\D*$)/, '')

/** A price the way this kind of thing is priced: $61.52, 62¢, 2.35 ETH. */
export function priceText(ref: MarketRef, price: number): string {
  if (ref.cls === 'prediction') return formatPredictionPrice(price)
  const unit = priceUnit(ref)
  return unit === '$'
    ? dollars(price)
    : `${trimmed(formatTokenPrice(price))} ${unit}`
}

// ── Days ─────────────────────────────────────────────────────────────

/** How many midnights lie between a moment and now. */
export function daysAgo(at: number, now = Date.now()): number {
  const midnight = (moment: number) => new Date(moment).setHours(0, 0, 0, 0)
  return Math.round((midnight(now) - midnight(at)) / DAY_MS)
}

/** `today`, `yesterday`, `12 December`. */
export function whenText(t: TFunction, at: number, language: string): string {
  const ago = daysAgo(at)
  if (ago === 0) return t('researchPage.when.today')
  if (ago === 1) return t('researchPage.when.yesterday')
  return dayText(at, language)
}

/** One of three keys, for a sentence whose shape changes with the day. */
export function byDay<T>(at: number, today: T, yesterday: T, on: T): T {
  const ago = daysAgo(at)
  return ago === 0 ? today : ago === 1 ? yesterday : on
}

export function writtenText(t: TFunction, at: number, language: string) {
  return t(
    byDay(
      at,
      'researchPage.report.today',
      'researchPage.report.yesterday',
      'researchPage.report.on',
    ),
    { day: dayText(at, language) },
  )
}

// ── How long it holds ────────────────────────────────────────────────

/**
 * "Good until 9 January, or until a day closes above 72.20 or below 63.45."
 * The three figures come in from outside, so that they can be drawn.
 */
export function goodSentence(
  t: TFunction,
  { because, price }: GoodUntil,
  slots: { day: string; above: string; below: string },
): string {
  if (!price)
    return because === 'numbers'
      ? t('researchPage.good.numbers', slots)
      : t('researchPage.good.day', slots)
  const { above, below, frame, ref } = price
  const both = above !== undefined && below !== undefined
  if (ref.cls === 'nft')
    return both
      ? t('researchPage.good.floorBoth', slots)
      : above !== undefined
        ? t('researchPage.good.floorAbove', slots)
        : t('researchPage.good.floorBelow', slots)
  if (frame === '1d')
    return both
      ? t('researchPage.good.dayBoth', slots)
      : above !== undefined
        ? t('researchPage.good.dayAbove', slots)
        : t('researchPage.good.dayBelow', slots)
  const values = { ...slots, frame }
  return both
    ? t('researchPage.good.candleBoth', values)
    : above !== undefined
      ? t('researchPage.good.candleAbove', values)
      : t('researchPage.good.candleBelow', values)
}

/** The same with its figures in it, as one line. */
export function goodText(
  t: TFunction,
  good: GoodUntil,
  language: string,
): string {
  const { price } = good
  const figure = (value: number | undefined) =>
    price && value !== undefined ? priceText(price.ref, value) : ''
  return goodSentence(t, good, {
    day: dayText(good.day, language),
    above: figure(price?.above),
    below: figure(price?.below),
  })
}

/** Why it is no longer true, in one sentence. */
export function outReason(
  t: TFunction,
  { out, good, ask }: ResearchEntry,
): string {
  if (!out) return ''
  const { price, because, event } = good ?? {}
  if (out.by !== 'day' && price) {
    const values = {
      name: aboutName(ask.about),
      close: priceText(price.ref, out.close ?? 0),
      limit: priceText(price.ref, price[out.by] ?? 0),
    }
    return out.by === 'above'
      ? t('researchPage.out.above', values)
      : t('researchPage.out.below', values)
  }
  if (because === 'numbers') return t('researchPage.out.numbers')
  return because === 'event' && event
    ? t('researchPage.out.event', { event })
    : t('researchPage.out.day')
}

export function outSince(t: TFunction, at: number, language: string): string {
  return t(
    byDay(
      at,
      'researchPage.out.today',
      'researchPage.out.yesterday',
      'researchPage.out.on',
    ),
    { day: dayText(at, language) },
  )
}

// ── Who writes it ────────────────────────────────────────────────────

/** `Opus 5.6, medium effort`. A model without the setting is only its name. */
export function aiText(
  t: TFunction,
  { modelName, effort }: Pick<ReportAi, 'modelName' | 'effort'>,
  language: string,
): string {
  return effort && effort !== 'none'
    ? t('researchPage.ask.ai', {
        model: modelName,
        effort: effortWord(effort, t).toLocaleLowerCase(language),
      })
    : modelName
}

/** What went wrong, by what can be done about it. */
export function failureText(
  t: TFunction,
  { failure, ai }: Pick<ResearchEntry, 'failure' | 'ai'>,
) {
  const name = { ai: ai?.providerName ?? '' }
  switch (failure?.kind) {
    case 'quota':
    case 'plan-limit':
      return t('researchPage.failed.credit', name)
    case 'auth':
    case 'plan-ineligible':
      return t('researchPage.failed.auth', name)
    case 'rate-limit':
      return t('researchPage.failed.rate', name)
    case 'network':
      return t('researchPage.failed.network', name)
    case 'nothing':
      return t('researchPage.failed.nothing')
    case 'interrupted':
      return t('researchPage.failed.interrupted')
    default:
      return t('researchPage.failed.other', name)
  }
}

/** `3.2%`. The sign is said by the words around it. */
export const percentText = (percent: number): string =>
  `${percent.toFixed(Math.abs(percent) < 10 ? 1 : 0)}%`
