// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Lays a report out for the printer once somebody asks for it. */
import { Suspense, lazy } from 'react'

import type { ResearchReport } from '@/lib/research/report'
import { useResearchStore } from '@/stores/research-store'
import { usePaperStore } from '@/components/research-page/paper-store'

const Paper = lazy(() => import('@/components/research-page/export/paper'))

export function PaperHost() {
  const sheet = usePaperStore((state) => state.sheet)
  const entry = useResearchStore(({ items }) =>
    items.find(({ id }) => id === sheet?.id),
  )
  const report = useResearchStore(({ reports }) =>
    sheet ? (reports[sheet.id] as ResearchReport | undefined) : undefined,
  )
  return sheet && entry && report ? (
    <Suspense fallback={null}>
      <Paper entry={entry} report={report} name={sheet.name} />
    </Suspense>
  ) : null
}
