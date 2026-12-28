// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The page of a report. Everything on it that has a chart here can be pressed,
 * and rested on: the closer look opens beside it, so nobody has to leave the
 * report to find out who that is.
 */
import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'

import type { AskAbout } from '@/lib/research/ask'
import type { ResearchReport } from '@/lib/research/report'
import { countName } from '@/components/research-page/names/count'
import { HoverCard, useRowHover } from '@/components/hover-card/row-hover'
import { NameCard } from '@/components/research-page/names/name-card'
import {
  NamesContext,
  useReportNames,
} from '@/components/research-page/names/use-names'

export function WithNames({
  about,
  children,
  finished,
  report,
}: {
  about: AskAbout
  children: ReactNode
  finished: boolean
  /** As far as it is written. */
  report: ResearchReport | undefined
}) {
  const page = useRef<HTMLDivElement>(null)
  const names = useReportNames(report, about, finished)
  const { look } = useRowHover(page)
  // The same company is on a page five times, so its key stands behind a
  // number that no other name has.
  const one = look && names?.known.get(look.id.slice(look.id.indexOf(' ') + 1))
  const kind = one?.ref.cls
  useEffect(() => {
    if (kind) countName('look', kind)
  }, [kind])
  return (
    <NamesContext.Provider value={names}>
      <div className="rs-page" ref={page}>
        {children}
      </div>
      {one && page.current ? (
        <HoverCard list={page.current} look={look}>
          <NameCard key={look.id} one={one} />
        </HoverCard>
      ) : null}
    </NamesContext.Provider>
  )
}
