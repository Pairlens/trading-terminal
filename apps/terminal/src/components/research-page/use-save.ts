// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Taking a report, or the figures of one block, out of the terminal. The file
 * is made on this device. A phone hands it to whatever they send files with, a
 * computer puts it in the Downloads folder.
 */
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import type { TFunction } from 'i18next'

import type { MadeFile } from '@/components/research-page/export/make'
import type { DataTable } from '@/lib/office/table'
import type { ReportBlock } from '@/lib/research/report'
import type { ResearchEntry } from '@/stores/research-store'
import { track } from '@/lib/analytics-events'
import { toast } from '@/lib/messages'
import {
  canRevealSavedFiles,
  revealSavedFile,
  saveToDownloads,
  savedFileFolder,
} from '@/lib/save-file'
import { useResearchStore } from '@/stores/research-store'
import { fileDay } from '@/components/research-page/export/tables'
import { usePaperStore } from '@/components/research-page/paper-store'
import { useResearchShell } from '@/components/research-page/shell'
import { useVenue } from '@/components/research-page/use-venue'
import { askTitle } from '@/components/research-page/words'

export type SaveReportAs = 'pdf' | 'word' | 'excel'

const makers = () => import('@/components/research-page/export/make')

/** So that the first press does not wait for it. */
export const readyToSave = (): void => void makers().catch(() => {})

const MOST_LETTERS = 60

/** A name that every system takes, and that says what is in it. */
export function fileNameOf(
  { ask, finishedAt, askedAt }: ResearchEntry,
  t: TFunction,
  language: string,
  part?: string,
): string {
  const words = [askTitle(t, ask, language), part].filter(Boolean).join(', ')
  const clean = words
    .replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const short = [...clean].slice(0, MOST_LETTERS).join('')
  // Nothing that hides a file, or ends one in the wrong place.
  const name = short.replace(/^[.\s]+|[.,\s]+$/g, '') || 'Pairlens'
  return `${name}, ${fileDay(finishedAt ?? askedAt)}`
}

/** True when it was handed on, or when they decided against it. */
async function shared(file: File): Promise<boolean> {
  const { share, canShare } = navigator as Partial<Navigator>
  if (!share || !canShare?.call(navigator, { files: [file] })) return false
  try {
    await share.call(navigator, { files: [file] })
    return true
  } catch (error) {
    return error instanceof DOMException && error.name === 'AbortError'
  }
}

export function useSave(entry: ResearchEntry) {
  const { t, i18n } = useTranslation()
  const { language } = i18n
  const { phone } = useResearchShell()
  const venue = useVenue(entry.ask)
  const lay = usePaperStore((state) => state.lay)

  const put = useCallback(
    async (name: string, made: () => Promise<MadeFile>): Promise<boolean> => {
      try {
        const { bytes, type, ending } = await made()
        const fileName = `${name}.${ending}`
        if (
          phone &&
          (await shared(new File([bytes as BlobPart], fileName, { type })))
        )
          return true
        const { path } = await saveToDownloads(bytes, fileName, type)
        const folder = savedFileFolder(path)
        toast.success(t('chart.exportData.saved', { file: fileName }), {
          description: folder
            ? t('chart.exportData.savedTo', { folder })
            : t('chart.exportData.savedToDownloads'),
          action:
            canRevealSavedFiles && path
              ? {
                  label: t('common.showInFolder'),
                  onClick: () => void revealSavedFile(path),
                }
              : undefined,
        })
        return true
      } catch (error) {
        console.warn('[research] a report could not be saved:', error)
        toast.error(t('researchPage.save.failed'))
        return false
      }
    },
    [phone, t],
  )

  const saveReport = useCallback(
    async (as: SaveReportAs) => {
      const report = useResearchStore.getState().open(entry.id)
      if (!report) return
      const name = fileNameOf(entry, t, language)
      if (as === 'pdf') lay(entry.id, name)
      else {
        const from = { entry, report, t, language, venue, at: new Date() }
        const done = await put(name, async () => {
          const { reportAsWord, reportAsExcel } = await makers()
          return as === 'word' ? reportAsWord(from) : reportAsExcel(from)
        })
        if (!done) return
      }
      track('research_saved', { as, of: 'report' })
    },
    [entry, language, lay, put, t, venue],
  )

  const saveTables = useCallback(
    async (block: ReportBlock, title: string, tables: Array<DataTable>) => {
      const done = await put(fileNameOf(entry, t, language, title), async () =>
        (await makers()).tablesAsExcel(title, tables),
      )
      if (done)
        track('research_saved', { as: 'excel', of: 'block', block: block.kind })
    },
    [entry, language, put, t],
  )

  const saveTable = useCallback(
    async (block: ReportBlock, table: DataTable) => {
      const done = await put(
        fileNameOf(entry, t, language, table.title),
        async () => (await makers()).tableAsCsv(table),
      )
      if (done)
        track('research_saved', { as: 'csv', of: 'block', block: block.kind })
    },
    [entry, language, put, t],
  )

  return { saveReport, saveTables, saveTable }
}
