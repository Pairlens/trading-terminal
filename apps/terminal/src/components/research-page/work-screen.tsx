// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * While it is being written: what it is reading right now, what the terminal
 * worked out in the meantime, and how long it still takes. Also where it
 * stands when it waits for an AI, or when the AI left halfway.
 */
import { Check, Globe, PenLine, Plus, Radio, X } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { LucideIcon } from 'lucide-react'
import type { TFunction } from 'i18next'

import type { LiveFigure, ResearchLive } from '@/lib/research/live'
import type { ResearchEntry } from '@/stores/research-store'
import { useAiChoice } from '@/components/ai/use-ai-choice'
import { dayText } from '@/lib/format-time'
import { storedTraderNotes } from '@/lib/ai/trader-notes'
import { formatMove } from '@/lib/format-move'
import { formatPredictionPrice } from '@/lib/format-price'
import { readsPricesOnly } from '@/lib/research/ask'
import { RESEARCH_AI, askLess, askMore, stopReading } from '@/lib/research/desk'
import { progressOf } from '@/lib/research/live'
import { keptMaterial } from '@/stores/research-store'
import {
  Column,
  Letter,
  hostOf,
  useNow,
  vars,
} from '@/components/research-page/kit'
import {
  minutesLeft,
  useLive,
  workText,
} from '@/components/research-page/report-row'
import { AboutMark } from '@/components/research-page/thing'
import { useAiWords } from '@/components/research-page/ai-word'
import { connectAi, useStart } from '@/components/research-page/use-start'
import {
  aboutName,
  aiText,
  askTitle,
  dollars,
  failureText,
  isAllItSays,
  percentText,
} from '@/components/research-page/words'
import { whereText } from '@/components/research-page/where-word'

const MOST_PAGES = 9

function figureText(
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

function Steps({
  live,
  ask,
}: {
  live: ResearchLive
  ask: ResearchEntry['ask']
}) {
  const { t } = useTranslation()
  const web = !readsPricesOnly(ask)
  // Both are read at once. The first to be done lets go of the block.
  const at =
    live.startedAt === null
      ? -1
      : live.step === 'writing'
        ? 2
        : live.figures.length > 0 && web
          ? 1
          : live.step === 'following'
            ? 1
            : 0
  const steps: Array<[number, LucideIcon, string]> = [
    [0, Radio, t('researchPage.work.terminal')],
    ...(web
      ? [[1, Globe, t('researchPage.work.web')] as [number, LucideIcon, string]]
      : []),
    [2, PenLine, t('researchPage.work.write')],
  ]
  return (
    <ol className="rs-steps">
      {steps.map(([step, Icon, name]) => {
        const Mark = step < at ? Check : Icon
        return (
          <li
            key={step}
            data-state={step < at ? 'done' : step === at ? 'on' : 'next'}
            aria-current={step === at ? 'step' : undefined}
          >
            <Mark size={16} strokeWidth={2.2} aria-hidden />
            {name}
          </li>
        )
      })}
    </ol>
  )
}

function Pages({ live }: { live: ResearchLive }) {
  const { t, i18n } = useTranslation()
  // What was read, what is open now, and the next one or two. In that order.
  const place = { read: 0, reading: 1, found: 2 }
  const pages = live.pages
    .map((page, i) => ({ page, i }))
    .sort((a, b) => place[a.page.state] - place[b.page.state] || a.i - b.i)
    .map(({ page }) => page)
  const opened = pages.filter(({ state }) => state !== 'found')
  const rest = pages.filter(({ state }) => state === 'found')
  const shown = [
    ...opened.slice(-MOST_PAGES + 2),
    ...rest.slice(0, Math.max(2, MOST_PAGES - opened.length)),
  ]
  if (shown.length === 0) return null
  return (
    <ul className="rs-pages">
      {shown.map(({ url, title, publishDate, state }) => {
        const at = publishDate ? Date.parse(publishDate) : NaN
        return (
          <li key={url} className="rs-page-row" data-state={state}>
            <Letter of={url} />
            <span>{hostOf(url)}</span>
            <span>{title}</span>
            <time>
              {state === 'reading'
                ? t('researchPage.work.now')
                : Number.isNaN(at)
                  ? null
                  : dayText(at, i18n.language)}
            </time>
          </li>
        )
      })}
    </ul>
  )
}

function Also({ entry }: { entry: ResearchEntry }) {
  const { t } = useTranslation()
  const [typed, setTyped] = useState('')
  const add = () => {
    askMore(entry.id, typed)
    setTyped('')
  }
  return (
    <Column title={t('researchPage.work.also')}>
      {(entry.added ?? []).map((words) => (
        <div key={words} className="rs-add">
          <span className="min-w-0 flex-1 py-2 text-[15px] leading-snug">
            {words}
          </span>
          <button
            type="button"
            className="flex size-[38px] shrink-0 items-center justify-center rounded-[11px] text-quiet hover:bg-raised"
            aria-label={`${t('researchPage.work.alsoDrop')}: ${words}`}
            onClick={() => askLess(entry.id, words)}
          >
            <X size={17} strokeWidth={2.2} aria-hidden />
          </button>
        </div>
      ))}
      <form
        className="rs-add"
        onSubmit={(event) => {
          event.preventDefault()
          add()
        }}
      >
        <input
          value={typed}
          maxLength={200}
          autoComplete="off"
          aria-label={t('researchPage.work.alsoField')}
          placeholder={t('researchPage.work.alsoField')}
          onChange={(event) => setTyped(event.target.value)}
        />
        <button
          type="submit"
          disabled={!typed.trim()}
          className="flex size-[38px] shrink-0 items-center justify-center rounded-[11px] text-quiet hover:bg-raised"
          aria-label={t('researchPage.work.alsoAdd')}
        >
          <Plus size={19} strokeWidth={2.2} aria-hidden />
        </button>
      </form>
    </Column>
  )
}

function Waits({
  entry,
  onOpen,
}: {
  entry: ResearchEntry
  onOpen: (id: string) => void
}) {
  const { t } = useTranslation()
  const { goOn } = useStart(onOpen)
  const words = useAiWords(useAiChoice(RESEARCH_AI))
  const { status, failure, id } = entry
  const nothing = failure?.kind === 'nothing'
  const pages = keptMaterial(id)?.pages.length ?? 0
  return (
    <section className="rs-band mx-0">
      <div className="min-w-0">
        <h2>
          {status === 'waiting'
            ? t('researchPage.noAi.title')
            : failureText(t, entry)}
        </h2>
        <p>
          {status === 'waiting'
            ? t('researchPage.noAi.kept')
            : nothing
              ? t('researchPage.failed.nothingNote')
              : pages > 0
                ? t('researchPage.failed.kept', { count: pages })
                : t('researchPage.failed.keptNone')}
        </p>
        {failure?.reason ? (
          <p className="text-[13px]! opacity-75">{failure.reason}</p>
        ) : null}
        <p className="text-[13.5px]!">
          {words
            ? t('researchPage.failed.with', { ai: words })
            : t('researchPage.noAi.own')}
        </p>
      </div>
      <div className="grid gap-2">
        <button
          type="button"
          className="rs-button"
          data-solid=""
          onClick={() => (words ? goOn(id) : connectAi())}
        >
          {words
            ? t(
                nothing
                  ? 'researchPage.failed.again'
                  : 'researchPage.home.goOn',
              )
            : t('researchPage.noAi.connect')}
        </button>
        {words && status === 'failed' ? (
          <button
            type="button"
            className="rs-button bg-transparent! text-inherit! shadow-[inset_0_0_0_1.5px_currentColor]"
            onClick={connectAi}
          >
            {t('researchPage.noAi.which')}
          </button>
        ) : null}
      </div>
    </section>
  )
}

type WorkProps = { entry: ResearchEntry; live: ResearchLive | undefined }

function StopButton({
  id,
  live,
  stopped,
  onStop,
}: {
  id: string
  live: ResearchLive | undefined
  stopped: boolean
  onStop: (stopped: boolean) => void
}) {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      className="rs-button mt-4 w-full"
      disabled={stopped || !live || live.step === 'writing'}
      onClick={() => {
        stopReading(id)
        onStop(true)
      }}
    >
      {t('researchPage.work.stop')}
    </button>
  )
}

/** When it is ready, and the way to have it sooner. */
function Ready({ entry, live }: WorkProps) {
  const { t } = useTranslation()
  const now = useNow(1000)
  const [stopped, setStopped] = useState(false)
  const read = live?.pages.filter(({ state }) => state === 'read').length ?? 0
  return (
    <section className="rs-col">
      {live?.startedAt ? (
        <>
          <span className="text-[14px] font-medium text-quiet">
            {t('researchPage.work.ready')}
          </span>
          <p className="rs-time tabular-nums">
            {t('researchPage.work.minutes', {
              count: minutesLeft(live, now),
            })}
          </p>
        </>
      ) : (
        <p className="font-display text-[23px] leading-[1.15] font-semibold tracking-[-0.035em]">
          {t('researchPage.work.line')}
        </p>
      )}
      <div
        className="rs-meter"
        role="progressbar"
        aria-label={t('researchPage.work.ready')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round((live ? progressOf(live, now) : 0) * 100)}
      >
        <i style={vars({ '--done': live ? progressOf(live, now) : 0 })} />
      </div>
      {live && live.pages.length > 0 ? (
        <p className="rs-line">
          <span>{t('researchPage.work.pages')}</span>
          <span className="font-mono text-[13.5px]">
            {t('researchPage.work.pagesOf', {
              read,
              all: live.pages.length,
            })}
          </span>
        </p>
      ) : null}
      <StopButton
        id={entry.id}
        live={live}
        stopped={stopped}
        onStop={setStopped}
      />
      <p className="rs-foot mt-3">
        {t(
          stopped ? 'researchPage.work.stopped' : 'researchPage.work.stopNote',
        )}
      </p>
    </section>
  )
}

/** The same, at the foot of a phone, where it stays in reach. */
export function WorkFoot({ entry }: { entry: ResearchEntry }) {
  const { t } = useTranslation()
  const live = useLive(entry.id)
  const now = useNow(1000)
  const [stopped, setStopped] = useState(false)
  return (
    <div className="rs-work-foot">
      <p>
        {live?.startedAt ? (
          <>
            <small>
              {t(
                stopped
                  ? 'researchPage.work.stopped'
                  : 'researchPage.work.ready',
              )}
            </small>
            <b className="tabular-nums">
              {t('researchPage.work.minutes', {
                count: minutesLeft(live, now),
              })}
            </b>
          </>
        ) : (
          <small>{t('researchPage.work.line')}</small>
        )}
      </p>
      <StopButton
        id={entry.id}
        live={live}
        stopped={stopped}
        onStop={setStopped}
      />
    </div>
  )
}

export function WorkScreen({
  entry,
  phone,
  onOpen,
}: {
  entry: ResearchEntry
  phone: boolean
  onOpen: (id: string) => void
}) {
  const { t, i18n } = useTranslation()
  const { language } = i18n
  const live = useLive(entry.id)
  const { ask, ai, status } = entry
  const working = status === 'working'
  const notes = storedTraderNotes().trade.trim()
  const figures = live?.figures ?? []

  return (
    <div className="rs-page">
      <div className="rs-report">
        <div className="rs-main">
          <header className="rs-work-head">
            <span className="rs-bubble">{askTitle(t, ask, language)}</span>
            {working ? <h1 aria-live="polite">{workText(t, live)}</h1> : null}
            <div className="rs-meta">
              {isAllItSays(ask) ? null : (
                <span>
                  <AboutMark about={ask.about} size={18} />
                  {aboutName(ask.about)}
                </span>
              )}
              <span>
                <Globe size={15} strokeWidth={1.9} aria-hidden />
                <span className="first-letter:uppercase">
                  {readsPricesOnly({ ...ask, where: 'everywhere' })
                    ? t('researchPage.ask.prices')
                    : whereText(t, ask)}
                </span>
              </span>
              {ai ? <span>{aiText(t, ai, language)}</span> : null}
            </div>
            {live ? <Steps live={live} ask={ask} /> : null}
          </header>

          {working ? (
            <ul className="rs-figures">
              {[0, 1, 2].map((i) => {
                const figure = figures.at(i)
                if (!figure)
                  return (
                    <li
                      key={i}
                      className="rs-figure"
                      data-empty=""
                      aria-hidden
                    />
                  )
                const { label, value, note } = figureText(t, figure, language)
                return (
                  <li key={i} className="rs-figure">
                    <small>{label}</small>
                    <b>{value}</b>
                    {note ? <p>{note}</p> : null}
                  </li>
                )
              })}
            </ul>
          ) : (
            <Waits entry={entry} onOpen={onOpen} />
          )}
          {live ? <Pages live={live} /> : null}
        </div>

        {working ? (
          <aside className="rs-side">
            {phone ? null : <Ready entry={entry} live={live} />}

            {live?.step !== 'writing' ? <Also entry={entry} /> : null}

            <Column title={t('researchPage.work.go')}>
              <p className="rs-foot mt-2.5">
                {t(
                  phone
                    ? 'researchPage.work.goPhone'
                    : 'researchPage.work.goNote',
                )}
              </p>
            </Column>

            {notes ? (
              <Column title={t('researchPage.work.you')}>
                <p className="mt-2.5 line-clamp-4 text-[14px] leading-normal">
                  {notes}
                </p>
                <p className="rs-foot mt-2">{t('researchPage.work.youNote')}</p>
              </Column>
            ) : null}
          </aside>
        ) : null}
      </div>
    </div>
  )
}
