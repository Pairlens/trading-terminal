// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Beside a report at work: when it is ready and how to have it sooner, what
 * else it should find out, and every page it came across.
 */
import { ArrowDown, Plus, X } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { ResearchLive } from '@/lib/research/live'
import type { ResearchEntry } from '@/stores/research-store'
import { dayText } from '@/lib/format-time'
import { storedTraderNotes } from '@/lib/ai/trader-notes'
import { askLess, askMore, stopReading } from '@/lib/research/desk'
import { hasBlocks, progressOf } from '@/lib/research/live'
import {
  Column,
  Letter,
  PageLink,
  useNow,
  vars,
} from '@/components/research-page/kit'
import { useLive } from '@/components/research-page/report-row'
import { followWriting } from '@/components/research-page/work/follow-writing'
import { minutesLeft } from '@/components/research-page/work/words'

const MOST_PAGES = 10

type WorkProps = { entry: ResearchEntry; live: ResearchLive | undefined }

/** It writes further down than they may be looking. */
function FollowButton({ id }: { id: string }) {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      className="rs-button mt-4 w-full"
      onClick={() => followWriting(id)}
    >
      {t('researchPage.work.follow')}
      <ArrowDown size={18} strokeWidth={2.2} aria-hidden />
    </button>
  )
}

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

/** What it has done so far. Only what there is some of. */
function Counts({ live }: { live: ResearchLive }) {
  const { t } = useTranslation()
  const { errands, pages, lines, draft } = live
  const counts: Array<[string, number]> = [
    ['searches', errands.filter(({ kind }) => kind === 'search').length],
    ['found', pages.length],
    ['opened', pages.filter(({ state }) => state === 'read').length],
    ['charts', lines.length],
    ['written', draft?.report.blocks.length ?? 0],
  ]
  return (
    <dl className="rs-counts">
      {counts.map(([name, count]) =>
        count > 0 ? (
          <div key={name} className="rs-line">
            <dt>{t(`researchPage.work.count.${name}`)}</dt>
            <dd key={count}>{count}</dd>
          </div>
        ) : null,
      )}
    </dl>
  )
}

/** When it is ready, and the way to have it sooner. */
function Ready({ entry, live }: WorkProps) {
  const { t } = useTranslation()
  const now = useNow(1000)
  const [stopped, setStopped] = useState(false)
  const done = live ? progressOf(live, now) : 0
  const writing = live?.step === 'writing'
  return (
    <section className="rs-col rs-ready">
      {live?.startedAt ? (
        <>
          <span className="text-[14px] font-medium text-quiet">
            {t('researchPage.work.ready')}
          </span>
          <p className="rs-time tabular-nums">
            {t('researchPage.work.minutes', { count: minutesLeft(live, now) })}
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
        aria-valuenow={Math.round(done * 100)}
      >
        <i style={vars({ '--done': done })} />
      </div>
      {live ? <Counts live={live} /> : null}
      {/* Once it writes there is nothing left to cut short. */}
      {writing ? (
        hasBlocks(live.draft) ? (
          <FollowButton id={entry.id} />
        ) : null
      ) : (
        <>
          <StopButton
            id={entry.id}
            live={live}
            stopped={stopped}
            onStop={setStopped}
          />
          <p className="rs-foot mt-3">
            {t(
              stopped
                ? 'researchPage.work.stopped'
                : 'researchPage.work.stopNote',
            )}
          </p>
        </>
      )}
    </section>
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

/** The pages by name, the ones it opened first. */
function Pages({ live: { pages } }: { live: ResearchLive }) {
  const { t, i18n } = useTranslation()
  if (pages.length === 0) return null
  const place = { reading: 0, read: 1, found: 2 }
  const shown = [...pages]
    .sort((a, b) => place[a.state] - place[b.state])
    .slice(0, MOST_PAGES)
  return (
    <Column title={t('researchPage.work.table')} aside={pages.length}>
      <ul className="rs-source-list">
        {shown.map(({ url, title, publishDate, state }) => {
          const at = publishDate ? Date.parse(publishDate) : NaN
          return (
            <li key={url} data-state={state}>
              <PageLink to={url} title={title}>
                <Letter of={url} />
                <span>{title || url}</span>
                <time>
                  {state === 'reading'
                    ? t('researchPage.work.now')
                    : Number.isNaN(at)
                      ? null
                      : dayText(at, i18n.language)}
                </time>
              </PageLink>
            </li>
          )
        })}
      </ul>
    </Column>
  )
}

export function WorkSides({
  entry,
  live,
  phone,
}: WorkProps & { phone: boolean }) {
  const { t } = useTranslation()
  const notes = storedTraderNotes().trade.trim()
  return (
    <>
      <div className="rs-side">
        {phone ? null : <Ready entry={entry} live={live} />}
        {live?.step !== 'writing' ? <Also entry={entry} /> : null}
      </div>
      <div className="rs-side">
        {live ? <Pages live={live} /> : null}
        <Column title={t('researchPage.work.go')}>
          <p className="rs-foot mt-2.5">
            {t(
              phone ? 'researchPage.work.goPhone' : 'researchPage.work.goNote',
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
      </div>
    </>
  )
}

/** The same, at the foot of a phone, where it stays in reach. */
export function WorkFoot({ entry }: { entry: ResearchEntry }) {
  const { t } = useTranslation()
  const live = useLive(entry.id)
  const now = useNow(1000)
  const [stopped, setStopped] = useState(false)
  const done = live ? progressOf(live, now) : 0
  return (
    <div className="rs-work-foot">
      <div className="rs-meter" aria-hidden>
        <i style={vars({ '--done': done })} />
      </div>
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
      {live?.step === 'writing' ? (
        hasBlocks(live.draft) ? (
          <FollowButton id={entry.id} />
        ) : null
      ) : (
        <StopButton
          id={entry.id}
          live={live}
          stopped={stopped}
          onStop={setStopped}
        />
      )}
    </div>
  )
}
