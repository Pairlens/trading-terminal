// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A report in the chat that asked for it. The report itself lives on the
 * Research page: this shows how far it is, then what it says, and opens it.
 *
 * It is drawn from the store and not from what the tool answered, so an old
 * conversation tells how the report stands today.
 */
import { ArrowRight, Telescope } from 'lucide-react'
import { useContext, useEffect, useState } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import type { ReactNode } from 'react'

import type { ResearchReport } from '@/lib/research/report'
import type { ResearchEntry } from '@/stores/research-store'
import { dayText } from '@/lib/format-time'
import { goOnWith, lookAgain, stopReading } from '@/lib/research/desk'
import { progressOf } from '@/lib/research/live'
import { useAssistantStore } from '@/stores/assistant-store'
import { useResearchStore } from '@/stores/research-store'
import { Pieces, useNow } from '@/components/research-page/kit'
import { ChartPlot } from '@/components/research-page/blocks/chart'
import { useLive } from '@/components/research-page/report-row'
import { minutesLeft, workText } from '@/components/research-page/work/words'
import { useReport } from '@/components/research-page/research-screens'
import { ResearchShellContext } from '@/components/research-page/shell'
import {
  connectAi,
  connectIfWaiting,
} from '@/components/research-page/use-start'
import {
  aiText,
  askTitle,
  failureText,
  goodText,
  outReason,
  writtenText,
} from '@/components/research-page/words'

export type ResearchCardData = { id: string; there: boolean }

/** What `deep_research` answers since reports live on their own page. */
export function readResearchCard(
  output: Record<string, unknown> | undefined,
): ResearchCardData | null {
  const { id, state } = output ?? {}
  return typeof id === 'string' && (state === 'working' || state === 'there')
    ? { id, there: state === 'there' }
    : null
}

/** The picture a report opens with, when it is one that fits in a chat. */
function Picture({ entry }: { entry: ResearchEntry }) {
  const load = useResearchStore((state) => state.open)
  const report = useResearchStore(
    ({ reports }) => reports[entry.id] as ResearchReport | undefined,
  )
  useEffect(() => {
    load(entry.id)
  }, [load, entry.id])
  const chart = report?.blocks.find((block) => block.kind === 'chart')
  return chart ? (
    <ChartPlot block={chart} about={entry.ask.about} good={entry.good} brief />
  ) : null
}

export function ReportCard({ id: first, there }: ResearchCardData) {
  const { t, i18n } = useTranslation()
  const { language } = i18n
  const navigate = useNavigate()
  // Only a phone's assistant stands in one.
  const shell = useContext(ResearchShellContext)
  // Looking again from here goes on in the same card.
  const [id, setId] = useState(first)
  const entry = useReport(id)
  const live = useLive(id)
  const now = useNow(entry?.status === 'working' ? 1000 : 60_000)
  const [stopped, setStopped] = useState(false)

  if (!entry)
    return (
      <div className="rs-chat">
        <p className="rs-foot">{t('researchPage.card.gone')}</p>
      </div>
    )

  const { status, ask, ai, out, good, headline, summary } = entry
  const read = (report = id) => {
    if (shell) {
      shell.open(report)
      return
    }
    // The window would lie on top of what it opens.
    useAssistantStore.getState().close()
    void navigate({ to: '/research', search: { report } })
  }
  const again = () => {
    const next = lookAgain(id, { origin: 'chat', language })
    if (!next) return
    setId(next.id)
    connectIfWaiting(next)
  }

  let title: string
  let rest: ReactNode
  let actions: ReactNode
  switch (status) {
    case 'done': {
      const newer = entry.next
      title = headline ?? askTitle(t, ask, language)
      rest = (
        <>
          {there || out ? null : <Picture entry={entry} />}
          {!out && !there && !hasBox(entry) && summary ? (
            <p className="line-clamp-4">{summary}</p>
          ) : null}
          <p>
            {out
              ? outReason(t, entry)
              : good
                ? goodText(t, good, language)
                : null}
          </p>
        </>
      )
      actions = (
        <>
          <button
            type="button"
            className="rs-button"
            data-solid=""
            onClick={() => read()}
          >
            {t('researchPage.card.read')}
          </button>
          {newer ? (
            <button
              type="button"
              className="rs-button"
              onClick={() => read(newer)}
            >
              {t('researchPage.out.readNewer')}
            </button>
          ) : there || out ? (
            <button type="button" className="rs-button" onClick={again}>
              {t(
                out ? 'researchPage.out.look' : 'researchPage.card.lookAnyway',
              )}
            </button>
          ) : null}
        </>
      )
      break
    }
    case 'working':
      title = workText(t, live)
      rest = (
        <>
          <Pieces done={live ? progressOf(live, now) : 0} count={8} />
          <div className="rs-chat-wait">
            <span>
              {live?.startedAt
                ? stopped
                  ? t('researchPage.work.stopped')
                  : t('researchPage.card.ready', {
                      count: minutesLeft(live, now),
                    })
                : t('researchPage.home.line')}
            </span>
            <button
              type="button"
              className="rs-button"
              title={t('researchPage.work.stopNote')}
              disabled={stopped || !live?.startedAt || live.step === 'writing'}
              onClick={() => {
                stopReading(id)
                setStopped(true)
              }}
            >
              {t('researchPage.work.stop')}
            </button>
          </div>
        </>
      )
      break
    default:
      title =
        status === 'waiting'
          ? t('researchPage.noAi.title')
          : failureText(t, entry)
      rest = (
        <p>
          {status === 'waiting'
            ? t('researchPage.noAi.kept')
            : askTitle(t, ask, language)}
        </p>
      )
      actions = (
        <button
          type="button"
          className="rs-button"
          onClick={() => {
            if (!goOnWith(id)) connectAi()
          }}
        >
          {t(
            status === 'waiting'
              ? 'researchPage.noAi.connect'
              : 'researchPage.home.goOn',
          )}
        </button>
      )
  }

  return (
    <div className="rs-chat" data-state={out ? 'out' : status}>
      <div className="rs-chat-head">
        <i aria-hidden>
          <Telescope size={16} strokeWidth={2} />
        </i>
        <b>{t('nav.research')}</b>
        <small>
          {out
            ? t('researchPage.home.outSince', {
                day: dayText(out.at, language),
              })
            : there && entry.finishedAt
              ? writtenText(t, entry.finishedAt, language)
              : ai
                ? aiText(t, ai, language)
                : null}
        </small>
      </div>
      {status === 'working' ? (
        <h3 aria-live="polite">
          <button type="button" onClick={() => read()}>
            {title}
            <ArrowRight size={18} strokeWidth={2.3} aria-hidden />
            <span className="sr-only">{t('researchPage.card.follow')}</span>
          </button>
        </h3>
      ) : (
        <h3>{title}</h3>
      )}
      {rest}
      {actions ? <div className="rs-chat-actions">{actions}</div> : null}
    </div>
  )
}

/** The box says it all, and a summary under it would say it twice. */
const hasBox = ({ good }: ResearchEntry): boolean => Boolean(good?.price)
