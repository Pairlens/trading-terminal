// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import {
  Bot,
  CandlestickChart,
  CircleCheck,
  Cloud,
  CloudOff,
  Info,
  LayoutGrid,
  NotebookPen,
  Puzzle,
  RefreshCw,
  SlidersHorizontal,
  TriangleAlert,
  Workflow,
} from 'lucide-react'
import { useNavigate } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'
import { Switch } from '@pairlens/ui/components/ui/switch'

import {
  SettingsBlock,
  SettingsNote,
  SettingsPage,
  SettingsRow,
  SettingsRows,
  SettingsTitle,
} from './settings-kit'
import type { SyncDomainId } from '@/lib/sync/sync-domains'
import { SYNC_DOMAINS } from '@/lib/sync/sync-domains'
import {
  setCloudSyncEnabled,
  setDomainSyncEnabled,
} from '@/lib/sync/sync-preferences'
import { useCloudSyncPreferences, useSyncStatus } from '@/hooks/use-cloud-sync'
import { useOptimisticSession } from '@/lib/session'
import { track } from '@/lib/analytics-events'
import { acceptMandatoryUpdate, updateButtonKey } from '@/lib/update-prompt'
import { useSettingsDialogStore } from '@/stores/settings-dialog-store'
import { useUpdateRequired } from '@/stores/update-store'

/**
 * Cloud sync: what this device is willing to put in the account.
 *
 * The copy carries as much weight as the switches. Turning something off never
 * deletes the copy already in the account, it just stops updating it; turning
 * it back on merges rather than picking a winner; and two of these domains have
 * no local store at all, so off there means "not recorded", which the row has
 * to say out loud rather than imply.
 */

const DOMAIN_ICONS: Record<SyncDomainId, typeof Puzzle> = {
  preferences: SlidersHorizontal,
  charts: CandlestickChart,
  workspaces: LayoutGrid,
  automation: Workflow,
  plugins: Puzzle,
  assistant: Bot,
  trades: NotebookPen,
}

export function CloudSyncSection() {
  const { t } = useTranslation()
  const { session } = useOptimisticSession()
  const preferences = useCloudSyncPreferences()
  const outdated = useUpdateRequired()
  const navigate = useNavigate()

  const signIn = () => {
    useSettingsDialogStore.getState().close()
    void navigate({ to: '/sign-in' })
  }

  // The nav entry is hidden without an App Server, so the only way to land
  // here with nothing to sync is being signed out.
  if (!session) {
    return (
      <SettingsPage>
        <SettingsTitle
          title={t('settings.cloudSync.signedOutTitle')}
          description={t('settings.cloudSync.signedOut')}
        />
        <div className="mt-5">
          <Button size="lg" onClick={signIn}>
            {t('settings.profile.signInButton')}
          </Button>
        </div>
      </SettingsPage>
    )
  }

  const master = preferences.enabled

  const onMasterChange = (enabled: boolean) => {
    setCloudSyncEnabled(enabled)
    track('cloud_sync_toggled', { domain: 'all', enabled })
  }

  const onDomainChange = (id: SyncDomainId, enabled: boolean) => {
    setDomainSyncEnabled(id, enabled)
    track('cloud_sync_toggled', { domain: id, enabled })
  }

  return (
    <SettingsPage>
      <SettingsTitle
        title={t('settings.cloudSync.masterTitle')}
        description={t('settings.cloudSync.masterDescription')}
      />
      <SettingsRows>
        <SettingsRow
          title={<SyncStatusLine paused={!master} outdated={outdated} />}
          labelFor="cloud-sync"
          below={
            outdated ? (
              <Button className="mt-2.5" onClick={acceptMandatoryUpdate}>
                {t(updateButtonKey)}
              </Button>
            ) : null
          }
        >
          <Switch
            id="cloud-sync"
            aria-label={t('settings.cloudSync.masterTitle')}
            checked={master}
            onCheckedChange={onMasterChange}
          />
        </SettingsRow>
      </SettingsRows>

      <SettingsBlock
        title={t('settings.cloudSync.title')}
        description={t('settings.cloudSync.description')}
      >
        <SettingsRows>
          {SYNC_DOMAINS.map((domain) => {
            const on = preferences.domains[domain.id] !== false
            return (
              <SettingsRow
                key={domain.id}
                icon={DOMAIN_ICONS[domain.id]}
                title={t(domain.labelKey)}
                description={t(domain.descriptionKey)}
                labelFor={`sync-${domain.id}`}
                className={master ? undefined : 'opacity-50'}
                below={
                  <>
                    {/* Shown whether the row is on or off: the point is to
                        warn before the switch is flipped, not to explain
                        afterwards. */}
                    {domain.cloudOnly ? (
                      <SettingsNote
                        icon={TriangleAlert}
                        tone={!on && master ? 'caution' : 'quiet'}
                        className="mt-1.5"
                      >
                        {t('settings.cloudSync.cloudOnlyWarning')}
                      </SettingsNote>
                    ) : null}
                    {/* Only meaningful while the row is off: it says what
                        deletions do NOT reach while syncing is paused. */}
                    {domain.caveatKey && !on && master ? (
                      <SettingsNote
                        icon={TriangleAlert}
                        tone="caution"
                        className="mt-1.5"
                      >
                        {t(domain.caveatKey)}
                      </SettingsNote>
                    ) : null}
                  </>
                }
              >
                <Switch
                  id={`sync-${domain.id}`}
                  checked={on}
                  disabled={!master}
                  onCheckedChange={(next) => onDomainChange(domain.id, next)}
                />
              </SettingsRow>
            )
          })}
        </SettingsRows>
        <SettingsNote icon={Info} className="mt-4">
          <span className="grid gap-2">
            <span>{t('settings.cloudSync.deviceOnly')}</span>
            <span>{t('settings.cloudSync.nothingDeleted')}</span>
            <span>{t('settings.cloudSync.resumeNote')}</span>
          </span>
        </SettingsNote>
      </SettingsBlock>
    </SettingsPage>
  )
}

/**
 * What the transport is doing right now. Paused wins over the last status:
 * "Synced" under a switch the user just turned off would read as a promise
 * that it is still keeping up. An account that refuses this version comes
 * next: nothing syncs until the update, whatever the last request said.
 */
function SyncStatusLine({
  paused,
  outdated,
}: {
  paused: boolean
  outdated: boolean
}) {
  const { t } = useTranslation()
  const status = useSyncStatus()
  const [Icon, text] = paused
    ? [CloudOff, t('settings.cloudSync.pausedNotice')]
    : outdated
      ? [CloudOff, t('updater.syncPaused')]
      : status === 'error'
        ? [TriangleAlert, t('settings.cloudSync.status.error')]
        : status === 'syncing'
          ? [RefreshCw, t('settings.cloudSync.status.syncing')]
          : status === 'synced'
            ? [CircleCheck, t('settings.cloudSync.status.synced')]
            : [Cloud, t('settings.cloudSync.status.idle')]

  return (
    <span
      className={cn(
        'flex items-center gap-2.5',
        !paused && (outdated || status === 'error') && 'text-caution',
      )}
    >
      <Icon
        aria-hidden
        className={cn(
          'size-[18px] shrink-0',
          !paused && !outdated && status === 'syncing' && 'animate-spin',
        )}
      />
      {text}
    </span>
  )
}
