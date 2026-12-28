// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** One block, drawn by what it is. In a report, and in an answer about it. */
import type { ReactNode } from 'react'
import type { TFunction } from 'i18next'

import type { AskAbout, AskInstrument, ResearchAsk } from '@/lib/research/ask'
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
import {
  BridgeView,
  RangesView,
} from '@/components/research-page/blocks/expected'
import { FindsView } from '@/components/research-page/blocks/finds'
import { FlowView } from '@/components/research-page/blocks/flow'
import { MovesView, RankView } from '@/components/research-page/blocks/group'
import {
  AfterView,
  FallsView,
  MonthsView,
  ProfileView,
  SwingsView,
} from '@/components/research-page/blocks/habits'
import { LineView, StoryView } from '@/components/research-page/blocks/line'
import {
  SeriesView,
  VersusView,
} from '@/components/research-page/blocks/over-time'
import { CasesView, QuotesView } from '@/components/research-page/blocks/said'
import {
  DotsView,
  MatrixView,
  TilesView,
} from '@/components/research-page/blocks/together'

/** Two of these stand side by side. The rest want the whole width. */
const HALVES: ReadonlySet<ReportBlock['kind']> = new Set([
  'bars',
  'split',
  'swings',
  'text',
])

export function rowsOf<T extends Pick<ReportBlock, 'kind'>>(
  blocks: ReadonlyArray<T>,
): Array<Array<T>> {
  const rows: Array<Array<T>> = []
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
  const name = titleOf(t, block)
  // Its own drawings have no need to say whose they are.
  return 'of' in block && block.of ? `${name} (${block.of.name})` : name
}

function titleOf(t: TFunction, block: ReportBlock): string {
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

/** Whose prices are in it: what the report is about, unless it says so. */
export const aboutOf = (
  block: ReportBlock,
  { about }: ResearchAsk,
): AskAbout =>
  'of' in block && block.of ? { kind: 'one', ...block.of } : about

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
  const about = aboutOf(block, entry.ask)
  switch (block.kind) {
    case 'chart':
      return (
        <ChartView
          block={block}
          about={about}
          // How long the report holds is a matter of its own price.
          good={block.of ? undefined : entry.good}
          left={!block.of && Boolean(entry.out && entry.out.by !== 'day')}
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
    case 'versus':
      return <VersusView block={block} />
    case 'months':
      return <MonthsView block={block} />
    case 'falls':
      return <FallsView block={block} />
    case 'matrix':
      return <MatrixView block={block} members={members} />
    case 'after':
      return <AfterView block={block} />
    case 'swings':
      return <SwingsView block={block} />
    case 'profile':
      return <ProfileView block={block} about={about} />
    case 'series':
      return <SeriesView block={block} sources={sources} />
    case 'bridge':
      return <BridgeView block={block} sources={sources} />
    case 'dots':
      return <DotsView block={block} sources={sources} />
    case 'ranges':
      return <RangesView block={block} sources={sources} />
    case 'tiles':
      return <TilesView block={block} members={members} sources={sources} />
    case 'quotes':
      return <QuotesView block={block} sources={sources} />
    case 'cases':
      return <CasesView block={block} />
  }
}
