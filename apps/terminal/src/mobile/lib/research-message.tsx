// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Renders nothing. A report that is ready, out of date or stopped halfway,
 * said from the top of the screen: the phone has no rail to say it from.
 */
import { useEffect, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { Telescope } from 'lucide-react'

import { useMobileActions, useMobileNav } from '../mobile-focus-context'
import { litTab } from './overlay-tabs'
import { newsWords } from '@/components/research-page/news-words'
import { researchNews } from '@/lib/research/news'
import { MESSAGE_ALERT_MS, hush, say } from '@/lib/messages'
import { useResearchStore } from '@/stores/research-store'

const MESSAGE = 'research-report'

export function ResearchMessage() {
  const { t, i18n } = useTranslation()
  const { pushOverlay } = useMobileActions()
  // The Assistant tab says it by itself: on its telescope, in the row under
  // it, and on the card of the conversation it was asked in.
  const { activeTab, overlays } = useMobileNav()
  const there = litTab(activeTab, overlays) === 'copilot'
  const items = useResearchStore((state) => state.items)
  const newest = useMemo(() => researchNews(items).at(0), [items])
  const key = newest ? `${newest.entry.id}:${newest.kind}` : null
  const latest = useRef(newest)
  latest.current = newest
  const said = useRef<string | null>(null)

  useEffect(() => {
    const news = latest.current
    if (!news || key === said.current) return
    said.current = key
    if (there) return
    const { small, title, open } = newsWords(t, news, i18n.language)
    say(
      {
        look: 'bell',
        icon: Telescope,
        color: 'var(--section-research)',
        title,
        detail: small,
        ms: MESSAGE_ALERT_MS,
        actions: [
          {
            label: open,
            onPress: () =>
              pushOverlay({ kind: 'research', report: news.entry.id }),
          },
        ],
      },
      MESSAGE,
    )
  }, [key, there, pushOverlay, t, i18n.language])

  // It was read some other way.
  useEffect(() => {
    if (!key || there) hush(MESSAGE)
  }, [key, there])

  return null
}
