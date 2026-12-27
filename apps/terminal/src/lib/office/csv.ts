// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import type { Cell, DataTable, Is } from './table'
import { formatCsvNumber } from '@/lib/chart-csv'

/** Without it Excel reads every accent and every Chinese name as noise. */
const MARK = '\ufeff'

const quoted = (field: string): string =>
  /[",\n\r]/.test(field) ? `"${field.replace(/"/g, '""')}"` : field

/**
 * A text that begins like a formula is one to a spreadsheet, and these texts
 * come from pages and from a model. The apostrophe makes it a text again.
 */
const words = (field: string): string =>
  quoted(/^[=+\-@\t\r]/.test(field) ? `'${field}` : field)

function cell(value: Cell, is: Is): string {
  if (value === null) return ''
  if (typeof value === 'string') return words(value)
  if (is === 'day') return new Date(value).toISOString().slice(0, 10)
  if (is === 'time')
    return new Date(value).toISOString().slice(0, 16).replace('T', ' ')
  // 0.1 + 0.2 is nobody's figure.
  return formatCsvNumber(Number(value.toPrecision(12)))
}

const PERCENT: ReadonlySet<Is> = new Set(['percent', 'share'])

/** One table as RFC 4180 wants it, with a header row. */
export function csvOf({ columns, rows }: DataTable): string {
  const head = columns.map(({ name, is }) =>
    words(PERCENT.has(is) && !name.includes('%') ? `${name} (%)` : name),
  )
  return `${MARK}${[
    head,
    ...rows.map((row) => columns.map(({ is }, i) => cell(row[i] ?? null, is))),
  ]
    .map((line) => line.join(','))
    .join('\r\n')}\r\n`
}
