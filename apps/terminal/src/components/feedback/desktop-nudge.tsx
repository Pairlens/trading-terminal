// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * Renders nothing; raises one message. Mounted by the Notifications and Bots
 * routes, which are the two pages whose feature only works while this page is
 * running — see `lib/desktop-nudge.ts` for why, and for every rule that decides
 * whether it appears at all.
 *
 * "Learn more" opens the same desktop dialog the nav-rail button does, through
 * the store, so there is one dialog and one place that knows how to pitch it.
 *
 * It does not auto-dismiss. Auto-dismiss is right for feedback on something the
 * user just did — they are looking at the spot they clicked. This one arrives
 * unprompted while they are reading elsewhere on the page, so a four-second
 * window would mostly serve people who happened to glance right. It waits, and
 * it takes an explicit ✕ (or a swipe) to go.
 */
import { useEffect } from 'react'
import { MonitorDown } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { DesktopNudgeSurface } from '@/lib/desktop-nudge'
import { say } from '@/lib/messages'
import {
  areSectionTipsDisabled,
  isSectionTourPending,
} from '@/components/onboarding/use-section-tour'
import { track } from '@/lib/analytics-events'
import {
  DESKTOP_NUDGE_DELAY_MS,
  hasSeenDesktopCta,
  markNudgeSeen,
  readNudgeSeen,
  shouldShowDesktopNudge,
} from '@/lib/desktop-nudge'
import { isHosted } from '@/lib/platform'
import { useDesktopCtaStore } from '@/stores/desktop-cta-store'

/** Copy per surface, spelled out so the keys stay greppable. */
const COPY: Record<DesktopNudgeSurface, { title: string; body: string }> = {
  notifications: {
    title: 'desktopCta.nudge.notifications.title',
    body: 'desktopCta.nudge.notifications.description',
  },
  bots: {
    title: 'desktopCta.nudge.bots.title',
    body: 'desktopCta.nudge.bots.description',
  },
}

export function DesktopSurfaceNudge({
  surface,
}: {
  surface: DesktopNudgeSurface
}) {
  const { t } = useTranslation()

  useEffect(() => {
    const allowed = shouldShowDesktopNudge({
      hosted: isHosted,
      ctaSeen: hasSeenDesktopCta(),
      nudgeSeen: readNudgeSeen()[surface] === true,
      tourPending: isSectionTourPending(surface),
      tipsDisabled: areSectionTipsDisabled(),
    })
    if (!allowed) return

    const timer = setTimeout(() => {
      // Marked before it is shown, not on dismiss: ignoring a nudge is an
      // answer, and asking again would make it a nag.
      markNudgeSeen(surface)
      track('desktop_nudge_shown', { surface })

      say(
        {
          icon: MonitorDown,
          color: 'var(--section-pairs)',
          title: t(COPY[surface].title),
          detail: t(COPY[surface].body),
          stays: true,
          home: 'desktop-app',
          actions: [
            {
              label: t('desktopCta.nudge.learnMore'),
              below: true,
              onPress: () => {
                track('desktop_nudge_clicked', { surface })
                useDesktopCtaStore
                  .getState()
                  .open(surface === 'bots' ? 'bots' : 'alerts')
              },
            },
          ],
        },
        `desktop-nudge:${surface}`,
      )
    }, DESKTOP_NUDGE_DELAY_MS)

    return () => clearTimeout(timer)
  }, [surface, t])

  return null
}
