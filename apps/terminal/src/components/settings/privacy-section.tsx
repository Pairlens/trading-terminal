// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useState } from 'react'
import {
  AlertTriangle,
  Download,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@pairlens/ui/components/ui/alert-dialog'
import { Button } from '@pairlens/ui/components/ui/button'
import { Input } from '@pairlens/ui/components/ui/input'
import { Label } from '@pairlens/ui/components/ui/label'
import { Switch } from '@pairlens/ui/components/ui/switch'

import {
  SettingsBlock,
  SettingsButton,
  SettingsPage,
  SettingsRow,
  SettingsRows,
  SettingsSay,
  SettingsTitle,
} from './settings-kit'
import { LegalLinksRow } from '@/components/legal-links'
import { useAccountDeletion, useAccountExport } from '@/hooks/use-account'
import { isAnalyticsConfigured, useAnalyticsEnabled } from '@/lib/analytics'
import { hasAppServer } from '@/lib/auth-client'
import { useDeepSearchEnabled } from '@/lib/instruments/deep-search-setting'
import { toast } from '@/lib/messages'
import { savedFileFolder } from '@/lib/save-file'
import { useOptimisticSession } from '@/lib/session'

export function PrivacySection() {
  const { t } = useTranslation()
  const [analyticsEnabled, setAnalyticsEnabled] = useAnalyticsEnabled()
  const [deepSearchEnabled, setDeepSearchEnabled] = useDeepSearchEnabled()
  const configured = isAnalyticsConfigured()

  return (
    <SettingsPage>
      <SettingsTitle
        title={t('settings.privacy.title')}
        description={t('settings.privacy.description')}
      />
      <SettingsRows>
        <SettingsRow
          title={t('settings.privacy.shareTitle')}
          description={
            configured
              ? t('settings.privacy.toggleDescription')
              : t('settings.privacy.notConfigured')
          }
          labelFor="usage-analytics"
        >
          <Switch
            id="usage-analytics"
            checked={configured && analyticsEnabled}
            onCheckedChange={setAnalyticsEnabled}
            disabled={!configured}
          />
        </SettingsRow>
        {/* Hidden (not disabled) in standalone builds: with no App Server
            there is nothing to consent to. A privacy choice, not a
            performance one: local search is faster. */}
        {hasAppServer ? (
          <SettingsRow
            title={t('settings.privacy.deepSearchTitle')}
            description={
              deepSearchEnabled
                ? t('settings.privacy.deepSearchDescription')
                : `${t('settings.privacy.deepSearchDescription')} ${t('settings.privacy.deepSearchOff')}`
            }
            labelFor="deep-search"
          >
            <Switch
              id="deep-search"
              checked={deepSearchEnabled}
              onCheckedChange={setDeepSearchEnabled}
            />
          </SettingsRow>
        ) : null}
      </SettingsRows>

      <AccountDataControls />

      <SettingsSay>
        <ShieldCheck aria-hidden className="size-10" strokeWidth={1.9} />
        <p className="mt-[26px] max-w-[600px] font-display text-[clamp(26px,5.6cqw,34px)] leading-none font-bold tracking-[-0.055em] text-balance">
          {t('settings.privacy.never')}
        </p>
      </SettingsSay>
      <LegalLinksRow className="mt-4 text-[13.5px]" />
    </SettingsPage>
  )
}

/**
 * The in-app half of the GDPR rights the privacy policy commits to. Both
 * controls only reach what the App Server holds. Signed out, or with no App
 * Server configured, there is nothing on a server to export or erase and the
 * page says exactly that.
 */
function AccountDataControls() {
  const { t } = useTranslation()
  const { session } = useOptimisticSession()
  const exportData = useAccountExport()
  const deleteAccount = useAccountDeletion()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [confirmText, setConfirmText] = useState('')

  const email = session?.user?.email ?? ''
  // Typing the account's own email is the confirmation: it is unguessable
  // muscle memory, unlike clicking through a second "are you sure".
  const confirmed =
    confirmText.trim().toLowerCase() === email.trim().toLowerCase() &&
    email.length > 0

  if (!hasAppServer || !session) {
    return (
      <SettingsBlock
        title={t('settings.privacy.dataTitle')}
        description={t('settings.privacy.dataSignedOut')}
      />
    )
  }

  const runExport = () => {
    exportData.mutate(undefined, {
      onSuccess: (saved) => {
        const folder = savedFileFolder(saved.path)
        toast.success(t('settings.privacy.exportDone'), {
          description: folder
            ? t('settings.privacy.exportSavedTo', { folder })
            : t('settings.privacy.exportSavedBrowser'),
        })
      },
      onError: () => toast.error(t('settings.privacy.exportFailed')),
    })
  }

  const runDelete = () => {
    deleteAccount.mutate(undefined, {
      onSuccess: (summary) => {
        setConfirmOpen(false)
        // Analytics erasure is the one step that can fail after the account is
        // already gone, and nothing retries it, so say so rather than let the
        // success message overstate what happened.
        toast.success(t('settings.privacy.deleteDone'), {
          description:
            summary.analytics === 'failed'
              ? t('settings.privacy.deleteDoneAnalyticsFailed')
              : summary.subscriptionsCancelled > 0
                ? t('settings.privacy.deleteDoneSubscription')
                : t('settings.privacy.deleteDoneDescription'),
          duration: summary.analytics === 'failed' ? 12000 : 6000,
        })
        // Reload rather than unwind in place: every store hydrated from the
        // now-deleted remote account has to go, and a fresh boot is the only
        // way to be sure none of it lingers. Hold off long enough to read the
        // message: the analytics warning is actionable and only shown once.
        const readingTime = summary.analytics === 'failed' ? 12000 : 2000
        window.setTimeout(() => window.location.assign('/'), readingTime)
      },
      onError: (error) =>
        toast.error(t('settings.privacy.deleteFailed'), {
          description: error instanceof Error ? error.message : undefined,
        }),
    })
  }

  return (
    <SettingsBlock title={t('settings.privacy.dataTitle')}>
      <SettingsRows>
        <SettingsRow
          title={t('settings.privacy.exportTitle')}
          description={`${t('settings.privacy.exportDescription')} ${t('settings.privacy.localDataNote')}`}
        >
          <SettingsButton disabled={exportData.isPending} onClick={runExport}>
            {exportData.isPending ? (
              <RefreshCw className="size-4 animate-spin" />
            ) : (
              <Download className="size-4" />
            )}
            {exportData.isPending
              ? t('settings.privacy.exporting')
              : t('settings.privacy.exportAction')}
          </SettingsButton>
        </SettingsRow>
        <SettingsRow
          title={t('settings.privacy.deleteTitle')}
          description={`${t('settings.privacy.deleteDescription')} ${t('settings.privacy.deleteLocalNote')}`}
        >
          <SettingsButton
            variant="destructive"
            onClick={() => setConfirmOpen(true)}
          >
            <Trash2 className="size-4" />
            {t('settings.privacy.deleteAction')}
          </SettingsButton>
        </SettingsRow>
      </SettingsRows>

      <AlertDialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (deleteAccount.isPending) return
          setConfirmOpen(open)
          if (!open) setConfirmText('')
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="size-5 text-destructive" />
              {t('settings.privacy.confirmTitle')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('settings.privacy.confirmBody')}
            </AlertDialogDescription>
          </AlertDialogHeader>

          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            <li>{t('settings.privacy.confirmBullet1')}</li>
            <li>{t('settings.privacy.confirmBullet2')}</li>
            <li>{t('settings.privacy.confirmBullet3')}</li>
          </ul>

          <div className="space-y-2">
            <Label htmlFor="delete-account-confirm" className="text-[13px]">
              {t('settings.privacy.confirmPrompt', { email })}
            </Label>
            <Input
              id="delete-account-confirm"
              autoComplete="off"
              spellCheck={false}
              placeholder={email}
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              disabled={deleteAccount.isPending}
            />
          </div>

          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteAccount.isPending}>
              {t('settings.privacy.confirmCancel')}
            </AlertDialogCancel>
            <Button
              variant="destructive"
              disabled={!confirmed || deleteAccount.isPending}
              onClick={runDelete}
            >
              {deleteAccount.isPending ? (
                <RefreshCw className="size-4 animate-spin" />
              ) : null}
              {deleteAccount.isPending
                ? t('settings.privacy.deleting')
                : t('settings.privacy.confirmAction')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SettingsBlock>
  )
}
