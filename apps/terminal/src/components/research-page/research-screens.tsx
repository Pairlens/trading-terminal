// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Which screen Research is on: where it opens, what about it, at work, or the
 * report. The same four on a computer and on a phone.
 */
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import type { ResearchEntry } from '@/stores/research-store'
import { useResearchQuestionStore } from '@/stores/research-question-store'
import { useResearchStore } from '@/stores/research-store'
import { AskScreen } from '@/components/research-page/ask-screen'
import { PaperHost } from '@/components/research-page/paper-host'
import { ReportScreen } from '@/components/research-page/report-screen'
import { useResearchShell } from '@/components/research-page/shell'
import { StartScreen } from '@/components/research-page/start-screen'
import { WorkScreen } from '@/components/research-page/work-screen'

export const useReport = (id: string | null): ResearchEntry | undefined =>
  useResearchStore(({ items }) =>
    id === null ? undefined : items.find((item) => item.id === id),
  )

/** Whoever has it in front of them has seen it. */
export function useSeen(entry: ResearchEntry | undefined): void {
  const change = useResearchStore((state) => state.change)
  const { id, status, readAt, out, outSeen, answered } = entry ?? {}
  const ended = status === 'done' || status === 'failed'
  const unread =
    (ended && !readAt) || (out !== undefined && !outSeen) || Boolean(answered)
  useEffect(() => {
    if (id && unread)
      change(id, (now) => ({
        readAt: now.readAt ?? Date.now(),
        ...(now.out ? { outSeen: true } : {}),
        ...(now.answered ? { answered: undefined } : {}),
      }))
  }, [id, unread, change])
}

export function ResearchScreens({ reportId }: { reportId: string | null }) {
  const { t } = useTranslation()
  const { open, phone, sheet } = useResearchShell()
  const ask = useResearchQuestionStore((state) => state.ask)
  const entry = useReport(reportId)
  useSeen(entry)

  // Each one starts at its top.
  const scroller = useRef<HTMLDivElement>(null)
  const place = reportId
    ? `${reportId}${entry?.status === 'done' ? '' : '…'}`
    : ask
      ? 'ask'
      : 'start'
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 })
  }, [place])

  return (
    <div ref={scroller} className="rs">
      {reportId !== null ? (
        !entry ? (
          <p className="rs-foot px-3 py-8">{t('researchPage.report.gone')}</p>
        ) : entry.status === 'done' ? (
          <ReportScreen key={entry.id} entry={entry} />
        ) : (
          <WorkScreen
            key={entry.id}
            entry={entry}
            phone={phone}
            onOpen={open}
          />
        )
      ) : ask ? (
        <AskScreen ask={ask} sheet={sheet} onOpen={open} />
      ) : (
        <StartScreen onOpen={open} />
      )}
      <PaperHost />
    </div>
  )
}
