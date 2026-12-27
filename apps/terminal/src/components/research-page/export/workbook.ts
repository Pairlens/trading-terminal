// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** Every figure of a report as a workbook: a sheet per block, a page in front. */
import { goodLines, metaText } from './document'
import { footText, logoOf } from './foot'
import { tablesOf } from './tables'
import type { Exported } from './document'

import type { DataTable } from '@/lib/office/table'
import type { FrontLine, Workbook } from '@/lib/office/xlsx'
import type { ReportBlock, ResearchReport } from '@/lib/research/report'
import { hostOf } from '@/components/research-page/kit'
import { askTitle } from '@/components/research-page/words'

/** The blocks of the report, and those of the answers about it. */
const allBlocks = ({ blocks, asked = [] }: ResearchReport) => [
  ...blocks,
  ...asked.flatMap(({ status, pieces }) =>
    status === 'done'
      ? pieces.filter((piece): piece is ReportBlock => piece.kind !== 'words')
      : [],
  ),
]

export function reportTables({
  report,
  t,
  language,
}: Pick<Exported, 'report' | 't' | 'language'>): Array<DataTable> {
  return allBlocks(report)
    .flatMap((block) => tablesOf(block, { t, language }))
    .filter(({ rows }) => rows.length > 0)
}

export function workbookOf(from: Exported): Workbook {
  const { entry, report, t, language, at } = from
  const tables = reportTables(from)
  const empty: FrontLine = { text: '' }
  const pages = report.sources
  return {
    title: report.headline,
    at,
    foot: `Pairlens  ·  ${footText(entry, report, language)}`,
    front: {
      name: t('researchPage.save.front'),
      logo: logoOf(13),
      lines: [
        { text: askTitle(t, entry.ask, language), as: 'quiet' },
        { text: report.headline, as: 'title' },
        { text: report.summary },
        { text: metaText(from).join('  ·  '), as: 'quiet' },
        ...goodLines(from).map((text) => ({ text })),
        empty,
        { text: t('researchPage.save.sheets'), as: 'head' },
        ...tables.map(({ title }, sheet) => ({ text: title, sheet })),
        ...(pages.length > 0
          ? [
              empty,
              {
                text: t('researchPage.report.sources', { count: pages.length }),
                as: 'head' as const,
              },
              ...pages.map(({ url, title }) => ({
                text: title && title !== url ? `${title}, ${hostOf(url)}` : url,
                link: url,
              })),
            ]
          : []),
        empty,
        { text: t('researchPage.report.legal'), as: 'quiet' },
      ],
    },
    tables,
  }
}
