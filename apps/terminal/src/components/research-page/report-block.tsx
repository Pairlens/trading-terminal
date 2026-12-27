// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** One block, drawn by what it is. In a report, and in an answer about it. */
import type { ReactNode } from 'react'
import type { TFunction } from 'i18next'

import type { AskInstrument } from '@/lib/research/ask'
import type { ReportBlock } from '@/lib/research/report'
import type { ResearchSource } from '@/lib/research/web'
import type { ResearchEntry } from '@/stores/research-store'
import { ChartView } from '@/components/research-page/blocks/chart'
import {
  ClaimsView,
  TextView,
  TimelineView,
} from '@/components/research-page/blocks/claims'
import {
  BarsView,
  FactsView,
  OddsView,
  SplitView,
  TableView,
} from '@/components/research-page/blocks/figures'
import { FindsView } from '@/components/research-page/blocks/finds'
import { FlowView } from '@/components/research-page/blocks/flow'
import { MovesView, RankView } from '@/components/research-page/blocks/group'
import { LineView, StoryView } from '@/components/research-page/blocks/line'

/** Two of these stand side by side. The rest want the whole width. */
const HALVES: ReadonlySet<ReportBlock['kind']> = new Set([
  'bars',
  'split',
  'text',
])

export function rowsOf(
  blocks: ReadonlyArray<ReportBlock>,
): Array<Array<ReportBlock>> {
  const rows: Array<Array<ReportBlock>> = []
  for (const block of blocks) {
    const before = rows.at(-1)
    if (
      before?.length === 1 &&
      HALVES.has(block.kind) &&
      HALVES.has(before[0].kind)
    )
      before.push(block)
    else rows.push([block])
  }
  return rows
}

/** What a block is called, for whoever asks about it. */
export function blockName(t: TFunction, block: ReportBlock): string {
  switch (block.kind) {
    case 'chart':
      return t('researchPage.follow.chart')
    case 'facts':
      return t('researchPage.follow.facts')
    case 'claims':
      return block.sides.map(({ title }) => title).join(', ')
    default:
      return block.title
  }
}

export function Block({
  block,
  entry,
  sources,
  members,
}: {
  block: ReportBlock
  entry: ResearchEntry
  /** Every page it may name, and everything in it that trades here. */
  sources: ReadonlyArray<ResearchSource>
  members: ReadonlyArray<AskInstrument>
}): ReactNode {
  const { about } = entry.ask
  switch (block.kind) {
    case 'chart':
      return (
        <ChartView
          block={block}
          about={about}
          good={entry.good}
          left={Boolean(entry.out && entry.out.by !== 'day')}
        />
      )
    case 'bars':
      return <BarsView block={block} sources={sources} />
    case 'split':
      return <SplitView block={block} sources={sources} />
    case 'line':
      return <LineView block={block} about={about} />
    case 'claims':
      return <ClaimsView block={block} sources={sources} />
    case 'flow':
      return <FlowView block={block} members={members} sources={sources} />
    case 'moves':
      return <MovesView block={block} members={members} />
    case 'rank':
      return <RankView block={block} members={members} />
    case 'story':
      return <StoryView block={block} sources={sources} />
    case 'timeline':
      return <TimelineView block={block} sources={sources} />
    case 'finds':
      return <FindsView block={block} />
    case 'facts':
      return <FactsView block={block} sources={sources} />
    case 'text':
      return <TextView block={block} sources={sources} />
    case 'table':
      return <TableView block={block} sources={sources} />
    case 'odds':
      return <OddsView block={block} />
  }
}
