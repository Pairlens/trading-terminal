// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** One report in the list: what was asked, the answer, and how it stands. */
import { ArrowRight, RefreshCw, X } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import type { ReactNode } from 'react'
import type { TFunction } from 'i18next'

import type { ResearchLive } from '@/lib/research/live'
import type { ResearchEntry } from '@/stores/research-store'
import { dayText } from '@/lib/format-time'
import { useMarketData } from '@/lib/market-data-provider'
import { forgetResearch } from '@/lib/research/desk'
import { progressOf, useResearchLive } from '@/lib/research/live'
import { Pieces, useNow, vars } from '@/components/research-page/kit'
import { AboutMark, MembersMark } from '@/components/research-page/thing'
import {
  askTitle,
  failureText,
  outReason,
  priceText,
  whenText,
} from '@/components/research-page/words'

export const useLive = (id: string): ResearchLive | undefined =>
  useResearchLive((state) => state.live[id] as ResearchLive | undefined)

/** What it is doing, in the words of the last thing it told. */
export function workText(t: TFunction, live: ResearchLive | undefined): string {
  if (!live || live.startedAt === null) return t('researchPage.work.line')
  const reading = live.pages.filter(({ state }) => state === 'reading').at(-1)
  if (live.step === 'writing') return t('researchPage.work.writing')
  if (reading) return t('researchPage.work.page', { title: reading.title })
  if (live.searching)
    return t('researchPage.work.searching', { words: live.searching })
  return live.step === 'reading'
    ? t('researchPage.work.reading')
    : t('researchPage.work.following')
}

export const minutesLeft = (live: ResearchLive, now: number): number =>
  Math.max(1, Math.ceil(live.minutes * (1 - progressOf(live, now))))

/** The price in its box. Asked for once a minute, and only where it is shown. */
function PriceRuler({ entry }: { entry: ResearchEntry }) {
  const marketData = useMarketData()
  const limits = entry.good?.price
  const { data } = useQuery({
    queryKey: ['research-price', limits?.ref.market, limits?.pair],
    enabled: Boolean(limits && !entry.out && marketData?.pluginsReady),
    staleTime: 60_000,
    refetchInterval: 60_000,
    retry: false,
    queryFn: async () => {
      if (!limits) return null
      const bars = await marketData?.fetchHistory(
        limits.ref.market,
        limits.pair,
        limits.frame,
        2,
      )
      const last = (bars ?? []).reduce<{ ts: number; close: number } | null>(
        (late, bar) => (late && late.ts > bar.ts ? late : bar),
        null,
      )
      return last?.close ?? null
    },
  })
  const { above, below, ref } = limits ?? {}
  const price = entry.out?.close ?? data ?? entry.price?.value
  if (!ref || above === undefined || below === undefined || price === undefined)
    return <DayRuler entry={entry} />
  const from = 0.25
  const to = 0.75
  const now = from + ((price - below) / (above - below)) * (to - from)
  return (
    <span
      className="rs-ruler"
      style={vars({
        '--from': from,
        '--to': to,
        '--now': Math.max(0, Math.min(1, now)),
      })}
    >
      <i />
      <em />
      <span style={vars({ '--at': from })}>{priceText(ref, below)}</span>
      <span style={vars({ '--at': to })}>{priceText(ref, above)}</span>
    </span>
  )
}

/** Today, between the day it was written and the last day it holds. */
function DayRuler({ entry }: { entry: ResearchEntry }) {
  const { i18n } = useTranslation()
  const { good, finishedAt = entry.askedAt } = entry
  if (!good) return null
  const now = Math.max(
    0,
    Math.min(1, (Date.now() - finishedAt) / (good.day - finishedAt || 1)),
  )
  return (
    <span
      className="rs-ruler"
      style={vars({ '--from': 0, '--to': now, '--now': now })}
    >
      <i />
      <em />
      <span data-end="0" style={vars({ '--at': 0 })}>
        {dayText(finishedAt, i18n.language)}
      </span>
      <span data-end="1" style={vars({ '--at': 1 })}>
        {dayText(good.day, i18n.language)}
      </span>
    </span>
  )
}

export function ReportRow({
  entry,
  onOpen,
  onAgain,
  onGoOn,
}: {
  entry: ResearchEntry
  onOpen: () => void
  onAgain: () => void
  onGoOn: () => void
}) {
  const { t, i18n } = useTranslation()
  const { language } = i18n
  const live = useLive(entry.id)
  const now = useNow(entry.status === 'working' ? 1000 : 60_000)
  const { ask, status, out, good, askedAt } = entry
  const title = askTitle(t, ask, language)
  const asked = t('researchPage.home.asked', {
    when: whenText(t, askedAt, language),
  })

  let answer: ReactNode = entry.headline ?? title
  let middle: ReactNode = null
  let state: [string, string] = ['', asked]
  let go: ReactNode = (
    <span className="rs-row-go">
      <ArrowRight size={19} strokeWidth={2.1} aria-hidden />
    </span>
  )
  switch (status) {
    case 'working':
      answer = workText(t, live)
      middle = <Pieces done={live ? progressOf(live, now) : 0} count={8} />
      state = [
        t('researchPage.home.working'),
        live?.startedAt
          ? t('researchPage.home.left', { count: minutesLeft(live, now) })
          : t('researchPage.home.line'),
      ]
      go = (
        <button
          type="button"
          className="rs-row-go"
          aria-label={`${t('researchPage.home.stop')}: ${title}`}
          title={t('researchPage.home.stop')}
          onClick={() => forgetResearch(entry.id)}
        >
          <X size={18} strokeWidth={2.2} aria-hidden />
        </button>
      )
      break
    case 'waiting':
    case 'failed':
      answer =
        status === 'waiting'
          ? t('researchPage.noAi.title')
          : failureText(t, entry)
      state = [
        t(
          status === 'waiting'
            ? 'researchPage.home.waits'
            : 'researchPage.home.stopped',
        ),
        asked,
      ]
      go = (
        <button
          type="button"
          className="rs-row-go"
          aria-label={`${t('researchPage.home.goOn')}: ${title}`}
          title={t('researchPage.home.goOn')}
          onClick={onGoOn}
        >
          <RefreshCw size={17} strokeWidth={2.2} aria-hidden />
        </button>
      )
      break
    case 'done':
      middle = good?.price ? (
        <PriceRuler entry={entry} />
      ) : ask.about.kind === 'group' ? (
        <MembersMark members={ask.about.members} size={28} />
      ) : (
        <DayRuler entry={entry} />
      )
      if (out) {
        // A last day that is over says nothing about the answer itself.
        if (out.by !== 'day' || good?.because !== 'age')
          answer = outReason(t, entry)
        state = [
          t('researchPage.home.outSince', { day: dayText(out.at, language) }),
          asked,
        ]
        go = (
          <button
            type="button"
            className="rs-row-go"
            aria-label={`${t('researchPage.out.look')}: ${title}`}
            title={t('researchPage.out.look')}
            onClick={onAgain}
          >
            <RefreshCw size={17} strokeWidth={2.2} aria-hidden />
          </button>
        )
      } else if (good)
        state = [
          t('researchPage.home.good', { day: dayText(good.day, language) }),
          entry.again ? t('researchPage.home.againToo') : asked,
        ]
      if (entry.answered) state[0] = t('researchPage.news.answeredTitle')
  }

  return (
    <li
      className="rs-row"
      data-state={status === 'working' ? 'working' : out ? 'out' : status}
      data-answered={entry.answered ? '' : undefined}
    >
      <button
        type="button"
        className="rs-row-open"
        aria-label={`${title}. ${state[0]}`}
        onClick={onOpen}
      />
      <AboutMark about={ask.about} size={40} />
      <span className="min-w-0">
        <small className="line-clamp-2">{title}</small>
        <b>{answer}</b>
      </span>
      <span className="rs-row-mid">{middle}</span>
      <span className="rs-row-state">
        {state[0]}
        <span>{state[1]}</span>
      </span>
      {go}
    </li>
  )
}
