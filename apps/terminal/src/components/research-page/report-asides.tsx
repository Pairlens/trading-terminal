// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What stands next to a report: what to do with it, and what it is based on. */
import { ArrowRight, Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { formatInstrumentRef } from '@pairlens/shared/market-ref'

import type { AskInstrument } from '@/lib/research/ask'
import type { ChartBlock, ResearchReport } from '@/lib/research/report'
import type { ResearchEntry } from '@/stores/research-store'
import { dateText, dayText } from '@/lib/format-time'
import { readsPricesOnly } from '@/lib/research/ask'
import { useChartService } from '@/hooks/use-chart-service'
import { useLayoutBoard } from '@/components/research-page/use-board'
import { toast } from '@/lib/messages'
import { chartable } from '@/lib/research/board'
import { thingsSaid } from '@/lib/research/names'
import { drawingsOf, putOnChart } from '@/lib/research/on-chart'
import { useResearchQuestionStore } from '@/stores/research-question-store'
import { useResearchStore } from '@/stores/research-store'
import { useWatchlistsStore } from '@/stores/watchlists-store'
import { Column, Letter, PageLink } from '@/components/research-page/kit'
import { NameChip, Say } from '@/components/research-page/names/say'
import { useNames } from '@/components/research-page/names/use-names'
import { useResearchShell } from '@/components/research-page/shell'
import { InstrumentMark } from '@/components/research-page/thing'
import { aboutName, askTitle, whenText } from '@/components/research-page/words'

const FIRST_SOURCES = 6

/** The box, on the chart where it can be traded against. */
function Draw({ entry, chart }: { entry: ResearchEntry; chart?: ChartBlock }) {
  const { t } = useTranslation()
  const { openChart } = useResearchShell()
  const service = useChartService()
  const { about } = entry.ask
  // An event has several prices, and its chart is another screen.
  if (about.kind !== 'one' || about.ref.cls === 'prediction') return null
  const { ref } = about
  const named = ref.cls === 'spot' || ref.cls === 'perp' ? ref.id : about.name
  if (!chart)
    return (
      <button
        type="button"
        className="rs-button"
        onClick={() => openChart(ref)}
      >
        <InstrumentMark of={about} size={20} />
        {t('researchPage.report.openChart', { pair: named })}
      </button>
    )
  return (
    <Column title={t('researchPage.report.draw')}>
      <p className="rs-foot mt-1.5">{t('researchPage.report.drawNote')}</p>
      <button
        type="button"
        className="rs-button mt-3.5 w-full"
        data-solid=""
        onClick={() => {
          putOnChart(
            ref,
            drawingsOf(entry.id, chart, entry.good?.day ?? Date.now()),
            service,
          )
          openChart(ref)
          toast.success(t('researchPage.report.drawn'))
        }}
      >
        {t('researchPage.report.drawOn', { pair: named })}
      </button>
    </Column>
  )
}

const keyOf = ({ ref: { cls, market, id } }: AskInstrument) =>
  `${cls}:${market}:${id}`

/** What it was made with first, then what its sentences name on top of that. */
function useEverythingNamed(report: ResearchReport): Array<AskInstrument> {
  const names = useNames()
  return useMemo(() => {
    const all = new Map(report.members.map((one) => [keyOf(one), one]))
    if (names)
      for (const { key } of thingsSaid(report, names.read)) {
        const one = names.known.get(key)
        if (one && !all.has(keyOf(one))) all.set(keyOf(one), one)
      }
    return [...all.values()]
  }, [report, names])
}

/** Everything it names that trades here. */
function Members({ entry, report }: Props) {
  const { t } = useTranslation()
  const { phone } = useResearchShell()
  const all = useEverythingNamed(report)
  const openBoard = useLayoutBoard()
  const followed = useWatchlistsStore((state) => state.watchedRefs)
  const { about } = entry.ask
  if (all.length < 2) return null
  const board = chartable(all)
  return (
    <Column
      title={
        about.kind === 'group'
          ? t('researchPage.report.group')
          : t('researchPage.report.work', { count: all.length })
      }
    >
      <div className="rs-parts mt-3">
        {all.map((member) => (
          <NameChip key={keyOf(member)} one={member} />
        ))}
      </div>
      <div className="mt-3.5 grid gap-2">
        {/* A phone has one chart. The rest is a tap on its name. */}
        {phone || board.length < 2 ? null : (
          <button
            type="button"
            className="rs-button"
            data-solid=""
            onClick={() => openBoard(aboutName(about), board)}
          >
            {t('researchPage.report.board')}
          </button>
        )}
        <button
          type="button"
          className="rs-button"
          onClick={() => {
            const { state, addToWatchlist } = useWatchlistsStore.getState()
            for (const { ref } of all) addToWatchlist(ref, [state.activeListId])
            toast.success(t('researchPage.report.watched'))
          }}
          disabled={all.every(({ ref }) => isFollowed(followed, ref))}
        >
          {t('researchPage.report.watch')}
        </button>
      </div>
    </Column>
  )
}

/** The words a list of coins was searched with, and room for one more. */
function Searched({
  entry: { ask },
  words,
}: {
  entry: ResearchEntry
  words: ReadonlyArray<string>
}) {
  const { t } = useTranslation()
  const { open } = useResearchShell()
  const [typing, setTyping] = useState<string | null>(null)
  const add = () => {
    const word = typing?.trim()
    setTyping(null)
    if (!word) return
    // A new question, with the choices and the AI in front of it.
    useResearchQuestionStore.getState().put({
      ...ask,
      about: { kind: 'topic', words: `${aboutName(ask.about)}, ${word}` },
    })
    open(null)
  }
  return (
    <Column title={t('researchPage.report.words')}>
      <div className="rs-parts mt-3">
        {words.map((word) => (
          <span key={word} className="rs-part">
            {word}
          </span>
        ))}
        {typing === null ? (
          <button
            type="button"
            className="rs-part"
            onClick={() => setTyping('')}
          >
            <Plus size={15} strokeWidth={2.4} aria-hidden />
            {t('researchPage.report.wordsMore')}
          </button>
        ) : (
          <span className="rs-part">
            <input
              autoFocus
              value={typing}
              maxLength={40}
              aria-label={t('researchPage.report.wordsMore')}
              onChange={(event) => setTyping(event.target.value)}
              onBlur={() => setTyping(null)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') add()
                if (event.key === 'Escape') setTyping(null)
              }}
            />
          </span>
        )}
      </div>
      <p className="rs-foot mt-3">{t('researchPage.report.wordsNote')}</p>
    </Column>
  )
}

const isFollowed = (
  followed: ReadonlySet<string>,
  ref: AskInstrument['ref'],
): boolean => followed.has(formatInstrumentRef(ref))

function Sources({ report }: { report: ResearchReport }) {
  const { t, i18n } = useTranslation()
  const [all, setAll] = useState(false)
  const { sources } = report
  if (sources.length === 0) return null
  return (
    <Column title={t('researchPage.report.sources', { count: sources.length })}>
      <ul className="rs-source-list">
        {(all ? sources : sources.slice(0, FIRST_SOURCES)).map(
          ({ url, title, publishDate }) => {
            const at = publishDate ? Date.parse(publishDate) : NaN
            return (
              <li key={url}>
                <PageLink to={url} title={title}>
                  <Letter of={url} />
                  <span>{title || url}</span>
                  {Number.isNaN(at) ? null : (
                    <time>{dayText(at, i18n.language)}</time>
                  )}
                </PageLink>
              </li>
            )
          },
        )}
      </ul>
      {sources.length > FIRST_SOURCES && !all ? (
        <button
          type="button"
          className="rs-button mt-2.5"
          data-size="sm"
          onClick={() => setAll(true)}
        >
          {t('researchPage.report.allSources')}
        </button>
      ) : null}
    </Column>
  )
}

/** Every look at the same question, the newest first. */
function Looks({ entry }: { entry: ResearchEntry }) {
  const { t, i18n } = useTranslation()
  const { open } = useResearchShell()
  const items = useResearchStore((state) => state.items)
  const byId = new Map(items.map((item) => [item.id, item]))
  const looks: Array<ResearchEntry> = [entry]
  // Both ways along the chain. It is as long as the list at most.
  for (const way of ['next', 'previous'] as const) {
    let at = entry[way]
    while (at && looks.length <= items.length) {
      const look = byId.get(at)
      if (!look) break
      looks.push(look)
      at = look[way]
    }
  }
  if (looks.length < 2) return null
  return (
    <Column
      title={t('researchPage.report.every', {
        name: aboutName(entry.ask.about),
      })}
    >
      <ol className="rs-dates">
        {looks
          .sort((a, b) => b.askedAt - a.askedAt)
          .map(({ id, askedAt, finishedAt, headline }) => (
            <li key={id}>
              <span className="first-letter:uppercase">
                {whenText(t, finishedAt ?? askedAt, i18n.language)}
              </span>
              {id === entry.id ? (
                <span className="font-semibold">{headline}</span>
              ) : (
                <button
                  type="button"
                  className="text-left text-quiet hover:text-foreground hover:underline"
                  onClick={() => open(id)}
                >
                  {headline ?? t('researchPage.home.working')}
                </button>
              )}
            </li>
          ))}
      </ol>
    </Column>
  )
}

function Next({ report }: { report: ResearchReport }) {
  const { t, i18n } = useTranslation()
  const { open } = useResearchShell()
  if (report.next.length === 0) return null
  return (
    <Column title={t('researchPage.report.next')}>
      <div className="rs-next">
        {report.next.map((ask) => {
          const title = askTitle(t, ask, i18n.language)
          return (
            <button
              key={title}
              type="button"
              onClick={() => {
                // Not started from here: the choices and the AI come first.
                useResearchQuestionStore.getState().put(ask)
                open(null)
              }}
            >
              {title}
              <ArrowRight size={18} strokeWidth={2.2} aria-hidden />
            </button>
          )
        })}
      </div>
    </Column>
  )
}

function Lines({ title, lines }: { title: string; lines: Array<string> }) {
  return lines.length === 0 ? null : (
    <Column title={title}>
      <ul className="rs-list">
        {lines.map((line) => (
          <li key={line}>
            <Say>{line}</Say>
          </li>
        ))}
      </ul>
    </Column>
  )
}

type Props = { entry: ResearchEntry; report: ResearchReport }

/** What to do with it. */
export function ActAsides({ entry, report }: Props) {
  const { t, i18n } = useTranslation()
  const { blocks, dates, checks, careful } = report
  const chart = blocks.find((block) => block.kind === 'chart')
  const finds = blocks.find((block) => block.kind === 'finds')
  return (
    <>
      <Draw entry={entry} chart={chart} />
      <Members entry={entry} report={report} />
      {careful ? (
        <Column title={t('researchPage.report.careful')}>
          <p className="mt-2 text-[14px] leading-[1.5]">
            <Say>{careful}</Say>
          </p>
        </Column>
      ) : null}
      {finds && finds.words.length > 0 ? (
        <Searched entry={entry} words={finds.words} />
      ) : null}
      {entry.out && !entry.next ? (
        <Column title={t('researchPage.out.if')}>
          <p className="rs-foot mt-2">
            {t('researchPage.out.ifNote', {
              when: whenText(
                t,
                entry.finishedAt ?? entry.askedAt,
                i18n.language,
              ),
            })}
          </p>
        </Column>
      ) : null}
      {dates.length > 0 ? (
        <Column title={t('researchPage.report.dates')}>
          <ul className="rs-dates">
            {dates.map(({ at, text }) => (
              <li key={`${at}${text}`}>
                <span>{dateText(at, i18n.language)}</span>
                <span>
                  <Say>{text}</Say>
                </span>
              </li>
            ))}
          </ul>
        </Column>
      ) : null}
      <Lines title={t('researchPage.report.checks')} lines={checks} />
    </>
  )
}

/** What it is based on, and what it is not. */
export function BasisAsides({ entry, report }: Props) {
  const { t } = useTranslation()
  return (
    <>
      <Looks entry={entry} />
      <Next report={report} />
      <Lines title={t('researchPage.report.missing')} lines={report.missing} />
      {readsPricesOnly({ ...entry.ask, where: 'everywhere' }) ? (
        <Column title={t('researchPage.report.only')}>
          <p className="rs-foot mt-2">{t('researchPage.report.onlyNote')}</p>
        </Column>
      ) : null}
      <Sources report={report} />
    </>
  )
}
