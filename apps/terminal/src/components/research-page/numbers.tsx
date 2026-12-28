// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The figures behind a block, in the place of its drawing: to read them one
 * by one, and to take them along as a file.
 */
import { ChartNoAxesColumn, Download, Table2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'
import type { ReactNode } from 'react'

import type { DataTable, Is } from '@/lib/office/table'
import type { ReportBlock } from '@/lib/research/report'
import type { ResearchEntry } from '@/stores/research-store'
import { valuesOf, writtenAs } from '@/lib/office/table'
import { tablesOf } from '@/components/research-page/export/tables'
import { blockName } from '@/components/research-page/report-block'
import { readyToSave, useSave } from '@/components/research-page/use-save'

const isWords = (is: Is): boolean =>
  is === 'text' || is === 'day' || is === 'time'

/** Its tables, for a block that has figures. What is only words is read. */
export function numbersOf(
  block: ReportBlock,
  t: TFunction,
  language: string,
): Array<DataTable> {
  const tables = tablesOf(block, { t, language }).filter(
    ({ rows }) => rows.length > 0,
  )
  return block.kind === 'table' ||
    tables.some(({ columns }) => columns.some(({ is }) => !isWords(is)))
    ? tables
    : []
}

function Table({ table }: { table: DataTable }) {
  const { i18n } = useTranslation()
  const { language } = i18n
  const written = useMemo(
    () =>
      table.columns.map(({ is }, i) =>
        writtenAs(is, valuesOf(table, i), language),
      ),
    [table, language],
  )
  return (
    // Something this can scroll, so the keys have to reach it.
    <div
      className="rs-numbers"
      role="region"
      aria-label={table.title}
      tabIndex={0}
    >
      <table>
        <thead>
          <tr>
            {table.columns.map(({ name, is }, i) => (
              <th key={i} scope="col" data-words={isWords(is) || undefined}>
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, y) => (
            <tr key={y}>
              {table.columns.map(({ is }, x) => (
                <td key={x} data-words={isWords(is) || undefined}>
                  {written[x](row[x] ?? null)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function SaveButton({
  label,
  of,
  onSave,
}: {
  label: string
  of: string
  onSave: () => void
}) {
  return (
    <button
      type="button"
      className="rs-button"
      data-size="sm"
      aria-label={`${label}: ${of}`}
      onPointerEnter={readyToSave}
      onClick={onSave}
    >
      <Download size={14} strokeWidth={2.2} aria-hidden />
      {label}
    </button>
  )
}

function Numbers({
  block,
  entry,
  tables,
  onBack,
}: {
  block: ReportBlock
  entry: ResearchEntry
  tables: Array<DataTable>
  onBack: () => void
}) {
  const { t } = useTranslation()
  const { saveTables, saveTable } = useSave(entry)
  const name = blockName(t, block)
  const [first, ...rest] = tables
  const csv = (table: DataTable) => (
    <SaveButton
      label={t('researchPage.save.csv')}
      of={table.title}
      onSave={() => void saveTable(block, table)}
    />
  )
  return (
    <section className="rs-col">
      <h2 className="rs-numbers-head">
        <span>{name}</span>
        <span>
          {csv(first)}
          <SaveButton
            label={t('researchPage.save.excel')}
            of={name}
            onSave={() => void saveTables(block, name, tables)}
          />
          <button
            type="button"
            className="rs-button"
            data-size="sm"
            aria-label={`${t('researchPage.save.drawing')}: ${name}`}
            onClick={onBack}
          >
            <ChartNoAxesColumn size={15} strokeWidth={2.2} aria-hidden />
            {t('researchPage.save.drawing')}
          </button>
        </span>
      </h2>
      <Table table={first} />
      {rest.map((table) => (
        <div key={table.title}>
          <h3 className="rs-numbers-head">
            {/* In a file it stands alone. Here its block is right above it. */}
            <span>{table.title.replace(`${first.title}: `, '')}</span>
            <span>{csv(table)}</span>
          </h3>
          <Table table={table} />
        </div>
      ))}
    </section>
  )
}

/** A block with what can be done with it, over its corner. */
export function WithNumbers({
  block,
  entry,
  busy = false,
  chosen,
  tools,
  children,
}: {
  block: ReportBlock
  entry: ResearchEntry
  /** It is still being written, so there is nothing to do with it yet. */
  busy?: boolean
  /** The next question is about this one. */
  chosen?: boolean
  tools?: ReactNode
  children: ReactNode
}) {
  const { t, i18n } = useTranslation()
  const { language } = i18n
  const [open, setOpen] = useState(false)
  const tables = useMemo(
    () => (busy ? [] : numbersOf(block, t, language)),
    [busy, block, t, language],
  )
  return (
    <div className="rs-askable" data-chosen={chosen || undefined}>
      {open ? (
        <Numbers
          block={block}
          entry={entry}
          tables={tables}
          onBack={() => setOpen(false)}
        />
      ) : (
        <>
          {children}
          {busy ? null : (
            <div className="rs-tools">
              {tables.length > 0 ? (
                <button
                  type="button"
                  className="rs-tool"
                  data-quiet=""
                  aria-label={`${t('researchPage.save.numbers')}: ${blockName(t, block)}`}
                  onClick={() => setOpen(true)}
                >
                  <Table2 size={16} strokeWidth={2.2} aria-hidden />
                  {t('researchPage.save.numbers')}
                </button>
              ) : null}
              {tools}
            </div>
          )}
        </>
      )}
    </div>
  )
}
