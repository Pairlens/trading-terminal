// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What can be done with a whole report, from its header or a phone's menu. */
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'

import { track } from '@/lib/analytics-events'
import { toast } from '@/lib/messages'
import { forgetResearch } from '@/lib/research/desk'
import { reportText } from '@/lib/research/report-text'
import { researchEntry, useResearchStore } from '@/stores/research-store'
import { useResearchShell } from '@/components/research-page/shell'

export function useReportActions() {
  const { t } = useTranslation()
  const { open } = useResearchShell()

  const copy = useCallback(
    async (id: string) => {
      const report = useResearchStore.getState().open(id)
      if (!report) return
      try {
        await navigator.clipboard.writeText(
          reportText(report, { most: Infinity }),
        )
        toast.success(t('researchPage.report.copied'))
        track('research_saved', { as: 'text', of: 'report' })
      } catch {
        toast.error(t('researchPage.report.notCopied'))
      }
    },
    [t],
  )

  const forget = useCallback(
    (id: string) => {
      const entry = researchEntry(id)
      const report = useResearchStore.getState().open(id)
      forgetResearch(id)
      open(null)
      if (!entry || !report) return
      toast(t('researchPage.report.deleted'), {
        action: {
          label: t('messages.undo'),
          onClick: () => {
            const { add, finish } = useResearchStore.getState()
            add(entry)
            finish(id, report, {})
            open(id)
          },
        },
      })
    },
    [open, t],
  )

  return { copy, forget }
}
