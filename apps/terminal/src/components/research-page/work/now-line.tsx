// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/** What it is doing this second, on one line that rolls over. */
import { FileText, Radio, Search, Telescope } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { LucideIcon } from 'lucide-react'
import type { TFunction } from 'i18next'

import type { ResearchLive } from '@/lib/research/live'
import { errandOf } from '@/lib/research/live'
import { Roll } from '@/components/ai/switch-motion'
import { errandText } from '@/components/research-page/work/words'

/** A title over a thought is in English, whatever the report is in. */
const readable = (thought: string | null, language: string) =>
  language.startsWith('en') ? thought : null

function nowOf(
  t: TFunction,
  live: ResearchLive,
  language: string,
): [LucideIcon, string] {
  const reading = live.pages.filter(({ state }) => state === 'reading').at(-1)
  if (reading)
    return [FileText, t('researchPage.work.page', { title: reading.title })]
  const errand = errandOf(live)
  if (errand)
    return [errand.kind === 'search' ? Search : Radio, errandText(t, errand)]
  return [
    Telescope,
    readable(live.thought, language) ??
      (live.pages.length > 0
        ? t('researchPage.work.thinking', { count: live.pages.length })
        : t('researchPage.work.thinkingAll')),
  ]
}

export function NowLine({ live }: { live: ResearchLive }) {
  const { t, i18n } = useTranslation()
  const [Icon, text] = nowOf(t, live, i18n.language)
  return (
    <p className="rs-now">
      <i aria-hidden>
        <Icon size={16} strokeWidth={2.2} />
      </i>
      <Roll text={text} />
    </p>
  )
}
