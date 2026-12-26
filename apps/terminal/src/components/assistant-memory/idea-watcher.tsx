// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Renders nothing. Looks at the ideas in play while the terminal is open, and
 * writes a price that was reached into the notifications. Who says it out loud
 * is the assistant's own bubble, which reads it off the memory.
 */
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { parseMarketRef } from '@pairlens/shared/market-ref'

import type { IdeaMemory } from '@/lib/assistant-memory/memory'
import { track } from '@/lib/analytics-events'
import { IDEA_EVENT, watchIdeas } from '@/lib/assistant-memory/idea-watch'
import { ideaNews } from '@/lib/assistant-memory/idea-words'
import { useMarketData } from '@/lib/market-data-provider'
import {
  getSystemNotificationPermission,
  sendOsNotification,
} from '@/lib/notifications/platform-notify'
import { useNotificationLogStore } from '@/stores/notification-log-store'

export function IdeaWatcher() {
  const { t } = useTranslation()
  const marketData = useMarketData()
  const ready = marketData?.pluginsReady ?? false
  const latest = useRef({ marketData, t })
  latest.current = { marketData, t }

  useEffect(() => {
    // Before the connectors are in, no venue has an answer.
    if (!ready) return
    return watchIdeas({
      history: (...ask) =>
        latest.current.marketData?.probeVenueHistory(...ask) ?? null,
      onTurned: (item) => void tell(item, latest.current.t),
    })
  }, [ready])

  return null
}

async function tell(
  item: IdeaMemory,
  t: ReturnType<typeof useTranslation>['t'],
): Promise<void> {
  const to = item.state === 'wrong' ? 'wrong' : 'on'
  track('assistant_idea_turned', { to })
  if (!item.idea.tell) return
  const { title, more } = ideaNews(t, item)
  const shown = title.replace(/[.。]$/, '')
  useNotificationLogStore.getState().append({
    id: `${item.id}-${item.checkedTo}`,
    ruleId: item.id,
    ruleName: item.text,
    title: shown,
    body: more,
    severity: 'info',
    timestamp: Date.now(),
    channels: [],
    event: IDEA_EVENT,
    pair: parseMarketRef(item.idea.ref)?.id,
  })
  // Never asked for from here: nobody pressed anything.
  if ((await getSystemNotificationPermission()) !== 'granted') return
  await sendOsNotification(shown, more).catch(() => undefined)
}
