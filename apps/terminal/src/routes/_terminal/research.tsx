// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { Telescope } from 'lucide-react'
import { Suspense, useState } from 'react'
import { createFileRoute } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { PAGE_FRAME } from '@/components/chrome/page-chrome'
import { PageTab } from '@/components/chrome/page-tab'
import { PageHeader } from '@/components/page-header'
import { lazyPageChunk } from '@/lib/pending-pacing'

const ResearchPage = lazyPageChunk(() =>
  import('@/components/research-page/research-page').then((m) => ({
    default: m.ResearchPage,
  })),
)

/** `report` opens one of them. Without it: your research, and a new question. */
type ResearchSearch = {
  report?: string
}

export const Route = createFileRoute('/_terminal/research')({
  component: ResearchRoute,
  validateSearch: (search: Record<string, unknown>): ResearchSearch => ({
    report: typeof search.report === 'string' ? search.report : undefined,
  }),
})

function ResearchRoute() {
  const { t } = useTranslation()
  const { report } = Route.useSearch()
  // Both are drawn by the page: the way back stands beside the page's name,
  // and what can be done with the report that is open at the other end.
  const [way, setWay] = useState<HTMLElement | null>(null)
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  return (
    <main className={PAGE_FRAME}>
      <PageHeader actions={<div ref={setSlot} className="contents" />}>
        <PageTab section="research" icon={Telescope}>
          {t('nav.research')}
        </PageTab>
        <div ref={setWay} className="contents" />
      </PageHeader>
      {/* The page is one light piece: a skeleton would only blink. */}
      <Suspense fallback={null}>
        <ResearchPage reportId={report ?? null} way={way} slot={slot} />
      </Suspense>
    </main>
  )
}
