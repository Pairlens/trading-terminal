// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * "What about it?": what can be asked depends on what was picked, and next to
 * it stands what comes back. The AI and the effort are said here, before
 * anything starts, and a report that still holds takes the place of the button.
 */
import { ArrowRight, Check, Plus, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import type {
  AskInstrument,
  AskQuestion,
  ResearchAsk,
} from '@/lib/research/ask'
import type { ResearchEntry } from '@/stores/research-store'
import { useAiSwitcher } from '@/components/ai/use-ai-switcher'
import { useAiChoice } from '@/components/ai/use-ai-choice'
import { useAiProviders } from '@/components/ai/use-ai-connect'
import { AskFinder } from '@/components/chrome/ask-finder'
import { Words, slot } from '@/components/chrome/words'
import { useInstrumentSearch } from '@/hooks/use-instrument-search'
import { usePreferredMarketResolver } from '@/hooks/use-preferred-market'
import { useMarketData } from '@/lib/market-data-provider'
import { track } from '@/lib/analytics-events'
import {
  askKey,
  partsFor,
  partsOf,
  questionsFor,
  readsPricesOnly,
} from '@/lib/research/ask'
import { depthOf } from '@/lib/research/depth'
import { RESEARCH_AI } from '@/lib/research/desk'
import { existingFor, useResearchStore } from '@/stores/research-store'
import { useResearchQuestionStore } from '@/stores/research-question-store'
import { AiPanel, AiWord } from '@/components/research-page/ai-word'
import { AskField } from '@/components/research-page/ask-field'
import {
  fromInstrument,
  onlyOnce,
  onlyPricedIn,
} from '@/components/research-page/find'
import { AnswerSketch } from '@/components/research-page/sketches'
import { InstrumentMark } from '@/components/research-page/thing'
import { WhereWord, readSites } from '@/components/research-page/where-word'
import {
  addSearch,
  connectAi,
  useStart,
} from '@/components/research-page/use-start'
import {
  aboutName,
  byDay,
  goodText,
  partName,
  writtenText,
} from '@/components/research-page/words'
import { dayText } from '@/lib/format-time'

const MOST_OTHERS = 4

/** A question asked of somebody else keeps only what was said about where. */
const withQuestion = (
  ask: ResearchAsk,
  question: AskQuestion,
): ResearchAsk => ({
  about: ask.about,
  question,
  where: ask.where,
  sites: ask.sites,
  ...(question === 'own' ? { words: ask.words } : {}),
})

function ExistingTag({ entry }: { entry: ResearchEntry }) {
  const { t, i18n } = useTranslation()
  const at = entry.finishedAt ?? entry.askedAt
  return (
    <span className="rs-tag">
      {entry.status === 'working'
        ? t('researchPage.ask.tag.working')
        : t(
            byDay(
              at,
              'researchPage.ask.tag.today',
              'researchPage.ask.tag.yesterday',
              'researchPage.ask.tag.on',
            ),
            { day: dayText(at, i18n.language) },
          )}
    </span>
  )
}

/** The closes of the thing itself, for the pictures that are its chart. */
function useCloses({ about, question }: ResearchAsk) {
  const marketData = useMarketData()
  const wanted =
    about.kind === 'one' &&
    ['chart', 'why', 'history', 'peg'].includes(question) &&
    about.ref.cls !== 'prediction'
      ? about.ref
      : null
  return useQuery({
    queryKey: ['research-closes', wanted?.market, wanted?.id],
    enabled: Boolean(wanted && marketData?.pluginsReady),
    staleTime: 10 * 60_000,
    retry: false,
    queryFn: async () => {
      if (!wanted) return null
      const frame = wanted.cls === 'memecoin' ? '1h' : '1d'
      const bars = await marketData?.fetchHistory(
        wanted.market,
        wanted.id,
        frame,
        60,
      )
      const closes = (bars ?? [])
        .slice()
        .sort((a, b) => a.ts - b.ts)
        .map(({ close }) => close)
      return closes.length > 10 ? closes : null
    },
  }).data
}

function Parts({ ask }: { ask: ResearchAsk }) {
  const { t } = useTranslation()
  const change = useResearchQuestionStore((state) => state.change)
  const [typing, setTyping] = useState<string | null>(null)
  const chosen = partsOf(ask)
  const known = partsFor(ask).map(({ id }) => id)
  const own = (ask.parts ?? []).filter((id) => !known.includes(id))

  const toggle = (id: string) =>
    change({
      parts: chosen.includes(id)
        ? chosen.filter((one) => one !== id)
        : [...chosen, id],
    })
  const add = () => {
    const words = typing?.trim()
    if (words && !chosen.includes(words)) change({ parts: [...chosen, words] })
    setTyping(null)
  }

  return (
    <>
      <h3>{t('researchPage.ask.goesIn')}</h3>
      <div className="rs-parts">
        {[...known, ...own].map((id) => {
          const on = chosen.includes(id)
          return (
            <button
              key={id}
              type="button"
              className="rs-part"
              aria-pressed={on}
              onClick={() => toggle(id)}
            >
              {on ? (
                <Check size={16} strokeWidth={2.8} aria-hidden />
              ) : (
                <Plus size={16} strokeWidth={2.4} aria-hidden />
              )}
              {partName(t, ask.question, id)}
            </button>
          )
        })}
        {typing === null ? (
          <button
            type="button"
            className="rs-part"
            onClick={() => setTyping('')}
          >
            <Plus size={16} strokeWidth={2.4} aria-hidden />
            {t('researchPage.ask.more')}
          </button>
        ) : (
          <span className="rs-part">
            <input
              autoFocus
              value={typing}
              maxLength={120}
              aria-label={t('researchPage.ask.more')}
              onChange={(event) => setTyping(event.target.value)}
              onBlur={add}
              onKeyDown={(event) => {
                if (event.key === 'Enter') add()
                if (event.key === 'Escape') setTyping(null)
              }}
            />
          </span>
        )}
      </div>
    </>
  )
}

function Others({ ask }: { ask: ResearchAsk }) {
  const { t } = useTranslation()
  const change = useResearchQuestionStore((state) => state.change)
  const venueFor = usePreferredMarketResolver()
  const [query, setQuery] = useState('')
  const { data } = useInstrumentSearch(query)
  const others = ask.others ?? []
  const found = useMemo(
    () =>
      onlyOnce(
        (data ?? [])
          .filter((inst) => !onlyPricedIn(inst, query))
          .map((inst) => fromInstrument(inst, venueFor)),
        12,
      ),
    [data, query, venueFor],
  )
  const keyOf = ({ ref }: AskInstrument) => `${ref.cls}:${ref.market}:${ref.id}`

  return (
    <>
      <h3 className="mt-5">{t('researchPage.ask.with')}</h3>
      <div className="rs-parts">
        {others.map((one) => (
          <button
            key={keyOf(one)}
            type="button"
            className="rs-part"
            aria-pressed
            onClick={() =>
              change({ others: others.filter((other) => other !== one) })
            }
          >
            <InstrumentMark of={one} size={20} />
            {one.name}
            <X size={15} strokeWidth={2.6} aria-hidden />
          </button>
        ))}
        {others.length < MOST_OTHERS ? (
          <AskFinder
            label={t('researchPage.ask.with')}
            word={t('researchPage.ask.add')}
            value={null}
            chip={
              <>
                <Plus size={16} strokeWidth={2.4} aria-hidden />
                {t('researchPage.ask.add')}
              </>
            }
            groups={[
              {
                label: '',
                rows: found.map((one) => ({
                  value: keyOf(one),
                  label: one.name,
                  words: query,
                  icon: <InstrumentMark of={one} size={26} />,
                })),
              },
            ]}
            placeholder={t('researchPage.ask.add')}
            none={t('researchPage.home.none')}
            onQuery={setQuery}
            onChange={(key) => {
              const one = found.find((row) => keyOf(row) === key)
              if (one) change({ others: [...others, one] })
            }}
          />
        ) : null}
      </div>
    </>
  )
}

function Have({
  entry,
  onRead,
  onAnew,
}: {
  entry: ResearchEntry
  onRead: () => void
  onAnew: () => void
}) {
  const { t, i18n } = useTranslation()
  const { language } = i18n
  const working = entry.status === 'working'
  return (
    <div className="rs-have flex flex-1 flex-col">
      <h2 className="mb-4 font-display text-[19px] leading-[1.15] font-semibold tracking-[-0.03em]">
        {t(working ? 'researchPage.have.working' : 'researchPage.have.title')}
      </h2>
      {entry.headline ? <h3>{entry.headline}</h3> : null}
      {entry.summary ? <p className="line-clamp-5">{entry.summary}</p> : null}
      {working ? null : (
        <p className="rs-foot">
          {writtenText(t, entry.finishedAt ?? entry.askedAt, language)}
          {'. '}
          {entry.good ? goodText(t, entry.good, language) : null}
        </p>
      )}
      <div className="mt-auto grid gap-2 pt-6">
        <button type="button" className="rs-go mt-0!" onClick={onRead}>
          {t(working ? 'researchPage.have.watch' : 'researchPage.have.read')}
          <ArrowRight size={24} strokeWidth={2.4} aria-hidden />
        </button>
        {working ? null : (
          <button type="button" className="rs-button" onClick={onAnew}>
            {t('researchPage.have.anew')}
          </button>
        )}
      </div>
    </div>
  )
}

export function AskScreen({
  ask,
  sheet,
  onOpen,
}: {
  ask: ResearchAsk
  /** On a phone: what a sheet covers. */
  sheet?: HTMLElement | null
  onOpen: (id: string) => void
}) {
  const { t } = useTranslation()
  const change = useResearchQuestionStore((state) => state.change)
  const put = useResearchQuestionStore((state) => state.put)
  // Read for the tags and for "you have this already".
  useResearchStore((state) => state.items)
  const switcher = useAiSwitcher()
  const choice = useAiChoice(RESEARCH_AI)
  const { start } = useStart(onOpen)
  const [anew, setAnew] = useState<string | null>(null)
  const [sites, setSites] = useState((ask.sites ?? []).join(', '))
  const closes = useCloses(ask)

  const questions: ReadonlyArray<AskQuestion> = [
    ...(ask.words ? (['own'] as const) : []),
    ...questionsFor(ask.about),
  ]
  const name = aboutName(ask.about)
  const wanted = tidy(ask)
  const key = askKey(wanted)
  const there = anew === key ? null : existingFor(wanted)
  const { minutes } = depthOf(choice?.effort, ask)
  const pricesOnly = readsPricesOnly({ ...ask, where: 'everywhere' })
  // A model on the user's own computer has nobody to look things up for it.
  const searches = useAiProviders('ai:web-search')
  const canSearch =
    Boolean(choice?.provider.searchWeb) ||
    searches.some(({ connected }) => connected)
  const incomplete = canSearch && ask.where === 'sites' && !ask.sites?.length

  const pick = (question: AskQuestion) => {
    // The typed words stay with the row that shows them, whichever is picked.
    put({ ...withQuestion(ask, question), words: ask.words })
  }
  const begin = () => {
    if (incomplete || there) return
    start(wanted)
  }

  return (
    <section className="rs-field rs-choose">
      <AskField onSend={begin} />

      <div className="min-w-0">
        <h1>
          {t(
            ask.about.kind === 'group'
              ? 'researchPage.ask.many'
              : 'researchPage.ask.one',
          )}
        </h1>
        <div
          className="rs-choices"
          role="radiogroup"
          aria-label={t('researchPage.ask.one')}
        >
          {questions.map((question) => {
            const existing = existingFor(tidy(withQuestion(ask, question)))
            return (
              <button
                key={question}
                type="button"
                role="radio"
                aria-checked={ask.question === question}
                className="rs-choice"
                onClick={() => pick(question)}
              >
                <span className="min-w-0">
                  <b>
                    {question === 'own'
                      ? ask.words
                      : t(`researchPage.pick.${question}`)}
                    {existing ? <ExistingTag entry={existing} /> : null}
                  </b>
                  <small>{t(`researchPage.note.${question}`)}</small>
                </span>
                <Check size={24} strokeWidth={2.6} aria-hidden />
              </button>
            )
          })}
        </div>
      </div>

      <div className="rs-gets">
        {there ? (
          <Have
            entry={there}
            onRead={() => {
              track('research_existing_shown', { choice: 'read', from: 'page' })
              onOpen(there.id)
            }}
            onAnew={() => {
              track('research_existing_shown', { choice: 'new', from: 'page' })
              setAnew(key)
            }}
          />
        ) : (
          <>
            <h2>{t(`researchPage.gets.${ask.question}`)}</h2>
            <div key={ask.question} className="rs-picture" aria-hidden>
              <AnswerSketch
                question={ask.question}
                about={ask.about}
                others={ask.others ?? []}
                closes={closes ?? undefined}
              />
            </div>
            <Parts ask={ask} />
            {ask.question === 'compare' ? <Others ask={ask} /> : null}

            {choice ? (
              <div className="rs-takes relative">
                <Words
                  text={t('researchPage.ask.takes', {
                    count: minutes,
                    ai: slot('ai'),
                    where: slot('where'),
                  })}
                  slots={{
                    ai: <AiWord choice={choice} switcher={switcher} />,
                    where: pricesOnly ? (
                      t('researchPage.ask.prices')
                    ) : !canSearch ? (
                      t('researchPage.where.terminal')
                    ) : (
                      <WhereWord
                        ask={ask}
                        onPick={(where) => change({ where })}
                      />
                    ),
                  }}
                />
                <AiPanel choice={choice} switcher={switcher} sheet={sheet} />
                {canSearch || pricesOnly ? null : (
                  <p className="rs-foot">
                    {t('researchPage.ask.noSearch')}{' '}
                    <button type="button" onClick={addSearch}>
                      {t('aiConnect.searchAdd')}
                    </button>
                  </p>
                )}
              </div>
            ) : (
              <div className="rs-takes grid justify-items-start gap-3">
                <span className="leading-[1.3]">
                  {t('researchPage.noAi.title')}
                </span>
                <button type="button" className="rs-button" onClick={connectAi}>
                  {t('researchPage.noAi.connect')}
                </button>
              </div>
            )}
            {ask.where === 'sites' && canSearch ? (
              <label className="rs-add mt-0! mb-5">
                <input
                  autoFocus
                  value={sites}
                  spellCheck={false}
                  autoComplete="off"
                  aria-label={t('researchPage.where.sitesPick')}
                  placeholder={t('researchPage.where.sitesField')}
                  onChange={(event) => {
                    setSites(event.target.value)
                    change({ sites: readSites(event.target.value) })
                  }}
                />
              </label>
            ) : null}
            <button
              type="button"
              className="rs-go"
              disabled={incomplete}
              aria-label={`${t('researchPage.ask.find')}: ${name}`}
              onClick={begin}
            >
              {t('researchPage.ask.find')}
              <ArrowRight size={26} strokeWidth={2.4} aria-hidden />
            </button>
          </>
        )}
      </div>
    </section>
  )
}

/** Only what belongs to the question that is asked goes along with it. */
function tidy(ask: ResearchAsk): ResearchAsk {
  const { words, others, sites, ...rest } = ask
  return {
    ...rest,
    ...(ask.question === 'own' && words ? { words } : {}),
    ...(ask.question === 'compare' && others?.length ? { others } : {}),
    ...(ask.where === 'sites' && sites?.length ? { sites } : {}),
  }
}
