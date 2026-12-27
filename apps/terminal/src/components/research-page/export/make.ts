// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** A report, or the figures of one block, as a file. Loaded when one is made. */
import { documentOf } from './document'
import { workbookOf } from './workbook'
import type { Exported } from './document'

import type { DataTable } from '@/lib/office/table'
import { csvOf } from '@/lib/office/csv'
import { docxOf } from '@/lib/office/docx'
import { xlsxOf } from '@/lib/office/xlsx'

export type MadeFile = { bytes: Uint8Array; type: string; ending: string }

const OFFICE = 'application/vnd.openxmlformats-officedocument'

const sheet = (bytes: Uint8Array): MadeFile => ({
  bytes,
  type: `${OFFICE}.spreadsheetml.sheet`,
  ending: 'xlsx',
})

export const reportAsWord = (from: Exported): MadeFile => ({
  bytes: docxOf(documentOf(from)),
  type: `${OFFICE}.wordprocessingml.document`,
  ending: 'docx',
})

export const reportAsExcel = (from: Exported): MadeFile =>
  sheet(xlsxOf(workbookOf(from)))

export const tablesAsExcel = (
  title: string,
  tables: Array<DataTable>,
): MadeFile => sheet(xlsxOf({ title, at: new Date(), tables }))

export const tableAsCsv = (table: DataTable): MadeFile => ({
  bytes: new TextEncoder().encode(csvOf(table)),
  type: 'text/csv',
  ending: 'csv',
})
