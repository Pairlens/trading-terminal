// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Renders nothing. Turns the two things that happen on their own, an order
 * that fills and an alert that goes off, into messages.
 *
 * Alerts are read off the notification log rather than off the runtime that
 * fires them: only one window runs the rules, and every window that is open
 * mirrors its log, so the message shows up on whichever one you are looking at.
 */
import { useEffect } from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { BellRing } from 'lucide-react'

import { IDEA_EVENT } from '@/lib/assistant-memory/idea-watch'
import { MESSAGE_ALERT_MS, say } from '@/lib/messages'
import { startFillMessages } from '@/lib/messages/order-messages'
import { RESEARCH_EVENT } from '@/lib/research/news'
import { useNotificationLogStore } from '@/stores/notification-log-store'

export function MessageNews() {
  const { t } = useTranslation()
  const navigate = useNavigate()

  useEffect(() => startFillMessages(), [])

  useEffect(() => {
    // Whatever is in the log already was news once. `load()` reads it after
    // this mounts, so the clock and not the list decides what is new.
    let heard = Date.now()
    return useNotificationLogStore.subscribe((state, before) => {
      if (state.entries === before.entries) return
      const fresh = state.entries.filter((entry) => entry.timestamp > heard)
      if (fresh.length === 0) return
      heard = Math.max(...fresh.map((entry) => entry.timestamp))
      for (const entry of fresh.reverse()) {
        // A filled order has its own message, with what you paid.
        if (entry.event === 'order-executed') continue
        // The assistant says this one itself.
        if (entry.event === IDEA_EVENT) continue
        // And Research tells it from the rail, or from its own screen.
        if (entry.event === RESEARCH_EVENT) continue
        const { pair } = entry
        say(
          {
            look: 'bell',
            icon: BellRing,
            color: undefined,
            title: entry.title,
            detail: entry.body,
            ms: MESSAGE_ALERT_MS,
            home: 'notifications',
            actions: pair
              ? [
                  {
                    label: t('messages.alert.open'),
                    onPress: () =>
                      void navigate({ to: '/pair/$pair', params: { pair } }),
                  },
                ]
              : [],
          },
          entry.id,
        )
      }
    })
  }, [navigate, t])

  return null
}
