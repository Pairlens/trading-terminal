// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Where Research opens. The first time it says what it can find out and how it
 * works. After that it is the list of what was asked: what went out of date
 * first, then what is being written, then the rest.
 */
import { useState } from 'react'
import { Star } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { ReactNode } from 'react'

import type { AskInstrument, AskQuestion } from '@/lib/research/ask'
import type { ResearchEntry } from '@/stores/research-store'
import { dayText } from '@/lib/format-time'
import { usePreferredMarketResolver } from '@/hooks/use-preferred-market'
import { useResearchQuestionStore } from '@/stores/research-question-store'
import { useResearchStore } from '@/stores/research-store'
import { AskField, useFollowed } from '@/components/research-page/ask-field'
import { Column } from '@/components/research-page/kit'
import { ReportRow } from '@/components/research-page/report-row'
import {
  AroundSketch,
  BarsSketch,
  ChartSketch,
  FindsSketch,
  RankSketch,
  StorySketch,
} from '@/components/research-page/sketches'
import { InstrumentMark } from '@/components/research-page/thing'
import { useStart } from '@/components/research-page/use-start'
import { aboutName, whenText } from '@/components/research-page/words'

const coin = (base: string): AskInstrument => ({
  ref: { cls: 'spot', market: 'okx', id: `${base}-USDT` },
  name: base,
})
const stock = (id: string): AskInstrument => ({
  ref: { cls: 'stocks', market: 'alpaca', id },
  name: id,
})
const mark = (one: AskInstrument, size: number) => (
  <InstrumentMark key={one.name} of={one} size={size} />
)

/** What each card starts with, when it starts with a thing of its own. */
const PENGUINS: AskInstrument = {
  ref: {
    cls: 'nft',
    market: 'ethereum',
    id: '0xbd3531da5cf5857e7cfaa92426877b022e612cf8',
  },
  name: 'Pudgy Penguins',
}

function Follow() {
  const { t } = useTranslation()
  const begin = useResearchQuestionStore((state) => state.begin)
  const [first] = useFollowed()
  if (!first) return null
  return (
    <div className="rs-follow">
      <span>{t('researchPage.field.follow')}</span>
      {first.members.slice(0, 5).map((one) => (
        <button
          key={`${one.ref.cls}:${one.ref.market}:${one.ref.id}`}
          type="button"
          onClick={() => begin({ kind: 'one', ...one })}
        >
          <InstrumentMark of={one} size={26} />
          {one.name}
        </button>
      ))}
      <button type="button" className="pl-3!" onClick={() => begin(first)}>
        <Star size={17} strokeWidth={2.2} aria-hidden />
        {t('researchPage.field.watchlist')}
      </button>
    </div>
  )
}

function FirstVisit() {
  const { t } = useTranslation()
  const venueFor = usePreferredMarketResolver()
  const put = useResearchQuestionStore((state) => state.put)
  const [group] = useFollowed()

  const on = (one: AskInstrument): AskInstrument =>
    one.ref.cls === 'nft'
      ? one
      : { ...one, ref: { ...one.ref, market: venueFor(one.ref.cls) } }
  const about = (one: AskInstrument, question: AskQuestion) =>
    put({ about: { kind: 'one', ...on(one) }, question, where: 'everywhere' })

  const kinds: Array<{
    id: 'company' | 'around' | 'chart' | 'story' | 'group' | 'topic'
    picture: ReactNode
    take: () => void
  }> = [
    {
      id: 'company',
      picture: <BarsSketch />,
      take: () => about(stock('NVDA'), 'understand'),
    },
    {
      id: 'around',
      picture: (
        <AroundSketch
          centre={mark(stock('NVDA'), 46)}
          left={['ORCL', 'MSFT', 'META', 'AMZN', 'GOOGL'].map((id) =>
            mark(stock(id), 22),
          )}
          right={['TSM', 'ASML', 'AVGO', 'MU'].map((id) => mark(stock(id), 22))}
        />
      ),
      take: () => about(stock('NVDA'), 'around'),
    },
    {
      id: 'chart',
      picture: <ChartSketch />,
      take: () => about(coin('HYPE'), 'chart'),
    },
    {
      id: 'story',
      picture: <StorySketch />,
      take: () => about(PENGUINS, 'story'),
    },
    {
      id: 'group',
      picture: (
        <RankSketch
          marks={['HYPE', 'ETH', 'BTC', 'SOL', 'NEAR'].map((base) =>
            mark(coin(base), 20),
          )}
        />
      ),
      take: () =>
        put({
          about: group ?? {
            kind: 'group',
            name: 'BTC, ETH, SOL',
            members: ['BTC', 'ETH', 'SOL'].map((base) => on(coin(base))),
          },
          question: 'recovered',
          where: 'everywhere',
        }),
    },
    {
      id: 'topic',
      picture: <FindsSketch />,
      take: () =>
        put({
          about: { kind: 'topic', words: 'penguins' },
          question: 'coins',
          where: 'everywhere',
        }),
    },
  ]

  return (
    <div className="rs-page">
      <section className="rs-field rs-door">
        <h1>{t('researchPage.field.title')}</h1>
        <AskField />
        <Follow />
      </section>

      <h2 className="rs-hh">{t('researchPage.first.finds')}</h2>
      <div className="rs-kinds">
        {kinds.map(({ id, picture, take }) => (
          <button key={id} type="button" className="rs-kind" onClick={take}>
            <span>
              <b>{t(`researchPage.first.${id}`)}</b>
              <small>{t(`researchPage.first.${id}Note`)}</small>
            </span>
            <span aria-hidden>{picture}</span>
          </button>
        ))}
      </div>

      <h2 className="rs-hh">{t('researchPage.first.how')}</h2>
      <ol className="rs-how">
        <li>
          <h3>{t('researchPage.first.ask')}</h3>
          <span className="rs-bubble text-[22px]!">
            {t('researchPage.first.askLike')}
          </span>
          <p className="rs-foot">{t('researchPage.first.askNote')}</p>
        </li>
        <li>
          <h3>{t('researchPage.first.answer')}</h3>
          <blockquote>{t('researchPage.first.answerLike')}</blockquote>
          <p className="rs-foot">{t('researchPage.first.answerNote')}</p>
        </li>
        <li>
          <h3>{t('researchPage.first.holds')}</h3>
          <div className="flex flex-1 items-stretch gap-5">
            <div className="flex min-w-0 flex-1 flex-col gap-3">
              <p className="text-[15px] leading-normal text-pretty">
                {t('researchPage.first.holdsMore')}
              </p>
              <p className="rs-foot">{t('researchPage.first.holdsNote')}</p>
            </div>
            <span className="flex w-[44%] shrink-0 items-center" aria-hidden>
              <ChartSketch />
            </span>
          </div>
        </li>
      </ol>
    </div>
  )
}

type Shown = 'all' | 'out' | 'working'

/** Newest first, but what asks for something comes before what does not. */
const placeOf = ({ out, status }: ResearchEntry) =>
  out ? 0 : status === 'done' ? 2 : 1

function Home({
  entries,
  onOpen,
}: {
  entries: ReadonlyArray<ResearchEntry>
  onOpen: (id: string) => void
}) {
  const { t, i18n } = useTranslation()
  const { language } = i18n
  const [shown, setShown] = useState<Shown>('all')
  const { again, goOn } = useStart(onOpen)

  const rows = entries
    .filter(({ out, status }) =>
      shown === 'all'
        ? true
        : shown === 'out'
          ? Boolean(out)
          : status !== 'done',
    )
    .sort((a, b) => placeOf(a) - placeOf(b) || b.askedAt - a.askedAt)
  const ending = entries
    .filter(({ status, out, good }) => status === 'done' && !out && good)
    .sort((a, b) => (a.good?.day ?? 0) - (b.good?.day ?? 0))
    .slice(0, 5)

  return (
    <div className="rs-home" data-wide="">
      <section className="rs-field rs-door" data-small="">
        <h1>{t('researchPage.field.title')}</h1>
        <AskField />
      </section>

      <div className="rs-home-grid">
        <section className="min-w-0">
          <div className="rs-home-bar">
            <h2>{t('researchPage.home.title')}</h2>
            <div className="rs-tabs" role="tablist">
              {(['all', 'out', 'working'] as const).map((id) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={shown === id}
                  onClick={() => setShown(id)}
                >
                  {t(`researchPage.home.${id}`)}
                </button>
              ))}
            </div>
          </div>
          {rows.length > 0 ? (
            <ul className="rs-rows mt-2.5">
              {rows.map((entry) => (
                <ReportRow
                  key={entry.id}
                  entry={entry}
                  onOpen={() => onOpen(entry.id)}
                  onAgain={() => again(entry.id)}
                  onGoOn={() => goOn(entry.id)}
                />
              ))}
            </ul>
          ) : (
            <p className="rs-foot px-2.5 py-6">{t('researchPage.home.none')}</p>
          )}
        </section>

        <Column title={t('researchPage.home.next')} className="rs-ending">
          {ending.length > 0 ? (
            <>
              <ol className="rs-dates">
                {ending.map(({ id, good, ask, again: self, askedAt }) => (
                  <li key={id}>
                    <span>{dayText(good?.day ?? 0, language)}</span>
                    <span>
                      <button
                        type="button"
                        className="line-clamp-2 text-left font-semibold hover:underline"
                        onClick={() => onOpen(id)}
                      >
                        {aboutName(ask.about)}
                      </button>
                      <span className="rs-foot block">
                        {good?.event ??
                          (self
                            ? t('researchPage.home.againToo')
                            : t('researchPage.home.asked', {
                                when: whenText(t, askedAt, language),
                              }))}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
              <p className="rs-foot mt-3">{t('researchPage.home.sooner')}</p>
            </>
          ) : (
            <p className="rs-foot mt-3">{t('researchPage.home.nextNone')}</p>
          )}
        </Column>
      </div>
    </div>
  )
}

export function StartScreen({ onOpen }: { onOpen: (id: string) => void }) {
  const items = useResearchStore((state) => state.items)
  // A look that was followed by a newer one is reached from that one.
  const latest = items.filter(({ next }) => !next)
  return latest.length > 0 ? (
    <Home entries={latest} onOpen={onOpen} />
  ) : (
    <FirstVisit />
  )
}
