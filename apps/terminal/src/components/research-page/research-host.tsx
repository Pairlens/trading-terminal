// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Renders nothing. The desk every report is written at, for as long as the
 * terminal is open, whatever page is on the screen: it writes, it notices when
 * a report is out of date, and it tells.
 *
 * It never looks again by itself unless that report's switch is on: a look is
 * the user's own AI at work.
 */
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import type { ResearchNewsKind } from '@/lib/research/news'
import type { ResearchEntry } from '@/stores/research-store'
import { useCapabilityAccess } from '@/hooks/use-capability-access'
import { useAssistantDeps } from '@/lib/assistant-core/assistant-provider'
import { useMarketData } from '@/lib/market-data-provider'
import {
  getSystemNotificationPermission,
  sendOsNotification,
} from '@/lib/notifications/platform-notify'
import { answerWaiting, onOutOfDate, openDesk } from '@/lib/research/desk'
import { watchReports } from '@/lib/research/expiry'
import { RESEARCH_EVENT } from '@/lib/research/news'
import { useNotificationLogStore } from '@/stores/notification-log-store'
import { newsWords } from '@/components/research-page/news-words'

export function ResearchHost() {
  const { t, i18n } = useTranslation()
  const deps = useAssistantDeps()
  const marketData = useMarketData()
  const ready = marketData?.pluginsReady ?? false
  const hasAi = useCapabilityAccess('ai:inference').status === 'granted'
  const latest = useRef({ deps, marketData, t, language: i18n.language })
  latest.current = { deps, marketData, t, language: i18n.language }

  useEffect(() => {
    // Before the plugins are in, there is neither an AI nor a price to read.
    if (!ready) return
    const tellOf = (kind: ResearchNewsKind, entry: ResearchEntry) => {
      const { t: words, language } = latest.current
      const { small, title } = newsWords(
        words,
        { kind, entry, at: Date.now() },
        language,
      )
      void tell(entry, kind, title, small)
    }
    const closeDesk = openDesk({
      deps: () => latest.current.deps,
      onEnded: (entry) =>
        tellOf(
          entry.status === 'failed'
            ? 'failed'
            : entry.origin === 'again'
              ? 'changed'
              : 'done',
          entry,
        ),
      onAnswered: (entry) => tellOf('answered', entry),
    })
    const stopWatching = watchReports({
      history: (...ask) =>
        latest.current.marketData?.probeVenueHistory(...ask) ?? null,
      onOut: (entry, out) => {
        if (!onOutOfDate(entry, out)) tellOf('out', entry)
      },
    })
    return () => {
      stopWatching()
      closeDesk()
    }
  }, [ready])

  // The question was kept until there was somebody to answer it.
  useEffect(() => {
    if (ready && hasAi) answerWaiting()
  }, [ready, hasAi])

  return null
}

async function tell(
  { id, ask }: ResearchEntry,
  kind: ResearchNewsKind,
  title: string,
  body: string,
): Promise<void> {
  const shown = title.replace(/[.。]$/, '')
  useNotificationLogStore.getState().append({
    id: `${id}-${kind}-${Date.now()}`,
    ruleId: id,
    ruleName: shown,
    title: shown,
    body,
    severity: 'info',
    timestamp: Date.now(),
    channels: [],
    event: RESEARCH_EVENT,
    pair: ask.about.kind === 'one' ? ask.about.ref.id : undefined,
  })
  // Whoever is looking at the terminal sees it there.
  if (document.visibilityState === 'visible' && document.hasFocus()) return
  // Never asked for from here: nobody pressed anything.
  if ((await getSystemNotificationPermission()) !== 'granted') return
  await sendOsNotification(shown, body).catch(() => undefined)
}
