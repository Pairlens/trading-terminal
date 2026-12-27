// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** The ways to take a whole report along, in a menu or on a phone's sheet. */
import { Copy, FileText, Printer, Sheet } from 'lucide-react'

import type { LucideIcon } from 'lucide-react'
import type { ResearchEntry } from '@/stores/research-store'
import { useReportActions } from '@/components/research-page/report-actions'
import { useSave } from '@/components/research-page/use-save'

export type SaveChoice = {
  as: 'pdf' | 'word' | 'excel' | 'text'
  icon: LucideIcon
  run: () => void
}

export function useSaveChoices(entry: ResearchEntry): Array<SaveChoice> {
  const { copy } = useReportActions()
  const { saveReport } = useSave(entry)
  return [
    { as: 'pdf', icon: Printer, run: () => void saveReport('pdf') },
    { as: 'word', icon: FileText, run: () => void saveReport('word') },
    { as: 'excel', icon: Sheet, run: () => void saveReport('excel') },
    { as: 'text', icon: Copy, run: () => void copy(entry.id) },
  ]
}
