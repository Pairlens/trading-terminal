// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Research on a phone, over the Assistant tab. The screens are the ones of
 * the page on a computer: they measure the room they have. What is the
 * phone's own is the frame, the way from one to the next, and the two moments
 * a report has something to say before it is read.
 */
import { memo, useEffect, useLayoutEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Trash2 } from 'lucide-react'

import { useMobileActions } from '../mobile-focus-context'
import { FullScreenOverlay } from '../primitives/full-screen-overlay'
import { IconButton } from '../primitives/phone-kit'
import { useMobileResearchShell } from '../lib/use-research-shell'
import { ResearchMoment, momentOf } from './research/moments'
import { useNameSheet } from './research/name-sheet'
import { SaveSheet } from './research/save-sheet'
import type { MobileOverlay } from '../mobile-focus-context'
import type { ResearchEntry } from '@/stores/research-store'
import { useReportActions } from '@/components/research-page/report-actions'
import {
  ResearchScreens,
  useReport,
  useSeen,
} from '@/components/research-page/research-screens'
import { ResearchShellContext } from '@/components/research-page/shell'
import { WorkFoot } from '@/components/research-page/work/work-sides'
import { useResearchQuestionStore } from '@/stores/research-question-store'

type ResearchOverlay = Extract<MobileOverlay, { kind: 'research' }>

function ReportButtons({ entry }: { entry: ResearchEntry }) {
  const { t } = useTranslation()
  const { forget } = useReportActions()
  return (
    <>
      {entry.status === 'done' ? <SaveSheet entry={entry} /> : null}
      <IconButton
        icon={Trash2}
        label={t('researchPage.report.delete')}
        onClick={() => forget(entry.id)}
      />
    </>
  )
}

/** The question in the making opens over the start, and leaves with it. */
function useQuestionScreen(
  { report, asking }: ResearchOverlay,
  leave: () => void,
) {
  const { pushOverlay } = useMobileActions()
  const home = report === undefined && !asking
  const nothing = useResearchQuestionStore(({ ask }) => ask === null)

  useLayoutEffect(() => {
    if (!home) return
    // Back from it, or left here some other day.
    useResearchQuestionStore.getState().clear()
    return useResearchQuestionStore.subscribe(({ ask }, before) => {
      if (ask && !before.ask) pushOverlay({ kind: 'research', asking: true })
    })
  }, [home, pushOverlay])

  // What it was about was taken out of the field again.
  useEffect(() => {
    if (asking && nothing) leave()
  }, [asking, nothing, leave])
}

function Report({ entry }: { entry: ResearchEntry }) {
  const [moment, setMoment] = useState(() => momentOf(entry))
  // The report itself says so for itself.
  useSeen(moment ? entry : undefined)
  return moment ? (
    <div className="rs flex! flex-col">
      <ResearchMoment
        moment={moment}
        entry={entry}
        onRead={() => setMoment(null)}
      />
    </div>
  ) : (
    <ResearchScreens reportId={entry.id} />
  )
}

export default memo(function ResearchScreen({
  overlay,
  onClose,
}: {
  overlay: ResearchOverlay
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [sheet, setSheet] = useState<HTMLElement | null>(null)
  const names = useNameSheet(useMobileResearchShell(sheet, overlay))
  const entry = useReport(overlay.report ?? null)
  const working = entry?.status === 'working'
  const written = entry?.status === 'done'
  useQuestionScreen(overlay, onClose)

  return (
    <ResearchShellContext.Provider value={names.shell}>
      <FullScreenOverlay
        actions={entry && !working ? <ReportButtons entry={entry} /> : null}
        onBack={onClose}
        quietTitle={written}
        title={t(working ? 'researchPage.phone.work' : 'nav.research')}
      >
        <div className="-mb-6 flex h-[calc(100%+24px)] flex-col [&>.rs]:px-2.5">
          {entry ? (
            <Report key={entry.id} entry={entry} />
          ) : (
            <ResearchScreens reportId={overlay.report ?? null} />
          )}
          {entry && working ? <WorkFoot entry={entry} /> : null}
        </div>
        <div ref={setSheet} />
        {names.sheet}
      </FullScreenOverlay>
    </ResearchShellContext.Provider>
  )
})
