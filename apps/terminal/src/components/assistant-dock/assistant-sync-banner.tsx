// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
// ── Asking once about cloud sync ─────────────────────────────────────
//
// Conversations are written to this device and stay there unless the user
// says otherwise. This is where they are asked, in the rail, next to the
// threads the question is about.
//
// It asks exactly once. The `assistant` sync domain is the only one with
// three states rather than two: no entry at all means nobody has been
// asked, and that is the only state this renders in. Either button writes
// an explicit boolean, so the banner is gone for good and the answer is
// then a switch in Settings like every other domain.
//
// Signed out there is nothing to offer, so it does not render at all
// rather than showing a sign-in pitch: the rail is for finding a thread,
// and an account is not needed to have one.

import { useTranslation } from 'react-i18next'

import { Button } from '@pairlens/ui/components/ui/button'

import type { AssistantRailSurface } from './assistant-conversation-list'
import { track } from '@/lib/analytics-events'
import { useCloudSyncPreferences } from '@/hooks/use-cloud-sync'
import { setDomainSyncEnabled } from '@/lib/sync/sync-preferences'
import { useOptimisticSession } from '@/lib/session'

export function AssistantSyncBanner({
  surface = 'dock',
}: {
  surface?: AssistantRailSurface
}) {
  const { t } = useTranslation()
  const { session } = useOptimisticSession()
  // Subscribed rather than read once: answering has to make this disappear
  // in the same tick, and in every window at that.
  const preferences = useCloudSyncPreferences()

  // No account, no question. Also covers standalone builds, where
  // `useOptimisticSession` reports null and there is no server to sync to.
  if (!session) return null
  if (preferences.domains.assistant !== undefined) return null

  const answer = (enabled: boolean) => {
    setDomainSyncEnabled('assistant', enabled)
    track('assistant_sync_choice', { enabled, surface })
  }

  return (
    <div className="assistant-tile mx-2.5 mb-1 shrink-0 px-3.5 pt-3 pb-2.5">
      <p className="text-[14.5px] font-semibold">
        {t('assistantDock.conversations.syncTitle')}
      </p>
      <p className="text-muted-foreground mt-1 text-[13px] leading-[1.4]">
        {t('assistantDock.conversations.syncDescription')}
      </p>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        <Button variant="solid" size="sm" onClick={() => answer(true)}>
          {t('assistantDock.conversations.syncEnable')}
        </Button>
        <Button variant="secondary" size="sm" onClick={() => answer(false)}>
          {t('assistantDock.conversations.syncDecline')}
        </Button>
      </div>
      {/* Says where the decision lives afterwards, so declining does not
          read as closing the door. */}
      <p className="text-muted-foreground mt-2 text-[12.5px] leading-snug">
        {t('assistantDock.conversations.syncChangeLater')}
      </p>
    </div>
  )
}
