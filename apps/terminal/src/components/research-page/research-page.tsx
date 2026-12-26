// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Research on a computer: its screens, and what its top bar can do. */
import { useNavigate } from '@tanstack/react-router'
import { ArrowLeft, Copy, Trash2 } from 'lucide-react'
import { useMemo } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { cn } from '@pairlens/ui'

import type { ResearchEntry } from '@/stores/research-store'
import type { ResearchShell } from '@/components/research-page/shell'
import {
  HEADER_CHIP,
  HEADER_CHIP_MUTED,
  HEADER_ICON,
} from '@/components/chrome/header-chrome'
import { PAGE_GROUND } from '@/components/chrome/page-chrome'
import { chartLinkProps } from '@/lib/market-ref/link'
import { askAssistant } from '@/stores/assistant-store'
import { useResearchQuestionStore } from '@/stores/research-question-store'
import { useReportActions } from '@/components/research-page/report-actions'
import {
  ResearchScreens,
  useReport,
} from '@/components/research-page/research-screens'
import { ResearchShellContext } from '@/components/research-page/shell'

function ReportChips({ entry }: { entry: ResearchEntry }) {
  const { t } = useTranslation()
  const { copy, forget } = useReportActions()
  return (
    <>
      {entry.status === 'done' ? (
        <button
          type="button"
          className={HEADER_CHIP}
          onClick={() => void copy(entry.id)}
        >
          <Copy className="size-4" strokeWidth={1.75} aria-hidden />
          {t('researchPage.report.copy')}
        </button>
      ) : null}
      <button
        type="button"
        className={HEADER_ICON}
        aria-label={t('researchPage.report.delete')}
        title={t('researchPage.report.delete')}
        onClick={() => forget(entry.id)}
      >
        <Trash2 className="size-4" strokeWidth={1.75} aria-hidden />
      </button>
    </>
  )
}

export function ResearchPage({
  reportId,
  slot,
}: {
  reportId: string | null
  /** Where the page's own actions go, in the top bar. */
  slot: HTMLElement | null
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const entry = useReport(reportId)
  const asking = useResearchQuestionStore(({ ask }) => ask !== null)

  const shell = useMemo<ResearchShell>(
    () => ({
      phone: false,
      sheet: null,
      openChart: (ref) => void navigate(chartLinkProps(ref)),
      open: (id) =>
        void navigate({
          to: '/research',
          search: id === null ? {} : { report: id },
        }),
      talk: (words) => askAssistant(words),
    }),
    [navigate],
  )

  return (
    <ResearchShellContext.Provider value={shell}>
      {slot
        ? createPortal(
            <>
              {reportId !== null || asking ? (
                <button
                  type="button"
                  className={cn(HEADER_CHIP_MUTED, 'mr-auto')}
                  onClick={() => {
                    useResearchQuestionStore.getState().clear()
                    shell.open(null)
                  }}
                >
                  <ArrowLeft
                    className="size-4"
                    strokeWidth={1.75}
                    aria-hidden
                  />
                  {t('researchPage.home.back')}
                </button>
              ) : null}
              {entry ? <ReportChips entry={entry} /> : null}
            </>,
            slot,
          )
        : null}
      <div className={cn(PAGE_GROUND, 'flex-col')}>
        <ResearchScreens reportId={reportId} />
      </div>
    </ResearchShellContext.Provider>
  )
}
