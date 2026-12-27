// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The way into Research from the Assistant tab: a telescope beside the other
 * two buttons, and before anything has been asked a whole row that says what
 * it is for, or what is new in there.
 */
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowUpRight, Telescope } from 'lucide-react'
import { cn } from '@pairlens/ui'

import { useMobileActions } from '../mobile-focus-context'
import { PRESS } from '../primitives/press'
import { newsWords } from '@/components/research-page/news-words'
import { researchNews } from '@/lib/research/news'
import { useResearchStore } from '@/stores/research-store'

export function ResearchButton({ beside }: { beside: boolean }) {
  const { t } = useTranslation()
  const { pushOverlay } = useMobileActions()
  const news = useResearchStore(({ items }) => researchNews(items).length > 0)
  return (
    <button
      type="button"
      className={cn(
        'pl-press-soft relative flex size-11 shrink-0 items-center justify-center rounded-board',
        // The row below says it with words, where there is room for the row.
        beside && '[@media(min-height:741px)]:hidden',
      )}
      aria-label={t('nav.research')}
      onClick={() => pushOverlay({ kind: 'research' })}
      {...PRESS}
    >
      <Telescope className="size-[22px]" />
      {news ? (
        <span
          aria-hidden
          className="absolute top-1.5 right-1.5 size-2.5 rounded-full bg-(--section-research)"
        />
      ) : null}
    </button>
  )
}

export function ResearchRow() {
  const { t, i18n } = useTranslation()
  const { pushOverlay } = useMobileActions()
  const items = useResearchStore((state) => state.items)
  const newest = useMemo(() => researchNews(items).at(0), [items])
  const words = newest ? newsWords(t, newest, i18n.language) : null
  const open = () => {
    pushOverlay({ kind: 'research' })
    // The news over the page it belongs to, so that back leads there. A step
    // later, or the two share one entry (see `use-mobile-route-sync.ts`).
    if (newest)
      void Promise.resolve().then(() =>
        pushOverlay({ kind: 'research', report: newest.entry.id }),
      )
  }
  return (
    <button
      type="button"
      className="pl-research-row pl-press-soft"
      onClick={open}
      {...PRESS}
    >
      <Telescope className="size-6 shrink-0" strokeWidth={1.9} aria-hidden />
      <span className="grid min-w-0 flex-1 text-left">
        <b>{words?.title ?? t('nav.research')}</b>
        <small>
          {words?.small ??
            (items.length > 0
              ? t('researchPage.phone.reports', { count: items.length })
              : t('researchPage.phone.invite'))}
        </small>
      </span>
      <ArrowUpRight className="size-5 shrink-0" strokeWidth={2} aria-hidden />
    </button>
  )
}
