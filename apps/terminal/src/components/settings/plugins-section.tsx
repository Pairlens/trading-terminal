// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useEffect, useMemo, useState } from 'react'
import { Check, KeyRound, Lock, ShieldAlert, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@pairlens/ui/components/ui/alert-dialog'
import { Checkbox } from '@pairlens/ui/components/ui/checkbox'
import { Input } from '@pairlens/ui/components/ui/input'
import { Label } from '@pairlens/ui/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@pairlens/ui/components/ui/select'

import {
  Choice,
  Choices,
  SettingsBlock,
  SettingsButton,
  SettingsNote,
  SettingsPage,
  SettingsRow,
  SettingsRows,
  SettingsTitle,
  THREE_UP,
  TWO_UP,
} from './settings-kit'
import type { PluginAutoUpdateMode } from '@/stores/plugin-updates-store'
import type { RegistryMode } from '@/components/plugins/use-registry-settings'
import type { CustomPublisherKey } from '@/lib/plugins/custom-publisher-keys'
import { FIELD } from '@/components/chrome/secret-input'
import { useRegistrySettings } from '@/components/plugins/use-registry-settings'
import { usePersistedState } from '@/hooks/use-persisted-state'
import {
  publisherKeyFingerprint,
  validatePublisherKeyId,
  validatePublisherPublicKey,
} from '@/lib/plugins/custom-publisher-keys'
import {
  computeUngrantedHostList,
  grantNetworkHosts,
  isDesktopNetworkGoverned,
  reloadForGrants,
  revokeNetworkGrant,
} from '@/lib/plugins/network-grants'
import { usePluginAutoUpdateSettings } from '@/stores/plugin-updates-store'

const UPDATE_MODES: ReadonlyArray<{
  value: PluginAutoUpdateMode
  labelKey: string
  descKey: string
}> = [
  {
    value: 'auto',
    labelKey: 'settings.plugins.updateModeAuto',
    descKey: 'settings.plugins.updateModeAutoDescription',
  },
  {
    value: 'notify',
    labelKey: 'settings.plugins.updateModeNotify',
    descKey: 'settings.plugins.updateModeNotifyDescription',
  },
  {
    value: 'off',
    labelKey: 'settings.plugins.updateModeOffLabel',
    descKey: 'settings.plugins.updateModeOffDescription',
  },
]

const CHECK_INTERVALS: ReadonlyArray<{ hours: string; labelKey: string }> = [
  { hours: '1', labelKey: 'settings.plugins.intervalHourly' },
  { hours: '6', labelKey: 'settings.plugins.interval6Hours' },
  { hours: '12', labelKey: 'settings.plugins.interval12Hours' },
  { hours: '24', labelKey: 'settings.plugins.intervalDaily' },
]

/** Grant id under which the custom registry host is persisted in Rust. */
const CUSTOM_REGISTRY_GRANT_ID = 'custom-registry'

function isValidUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

export function PluginsSection() {
  const { t } = useTranslation()
  const { settings: updates, setSettings: setUpdates } =
    usePluginAutoUpdateSettings()

  return (
    <SettingsPage>
      <SettingsTitle
        title={t('settings.plugins.updatesTitle')}
        description={t('settings.plugins.updatesDescription')}
      />
      <Choices
        label={t('settings.plugins.updateModeLabel')}
        className={cn('mt-[18px]', THREE_UP)}
        value={updates.mode}
        onChange={(mode) => setUpdates((prev) => ({ ...prev, mode }))}
      >
        {UPDATE_MODES.map(({ value, labelKey, descKey }) => (
          <Choice
            key={value}
            value={value}
            title={t(labelKey)}
            description={t(descKey)}
          />
        ))}
      </Choices>
      {updates.mode === 'off' ? null : (
        <SettingsRows>
          <SettingsRow
            title={t('settings.plugins.checkIntervalLabel')}
            description={t('settings.plugins.checkIntervalDescription')}
          >
            <Select
              value={String(updates.checkIntervalHours)}
              items={Object.fromEntries(
                CHECK_INTERVALS.map(({ hours, labelKey }) => [
                  hours,
                  t(labelKey),
                ]),
              )}
              onValueChange={(hours) =>
                setUpdates((prev) => ({
                  ...prev,
                  checkIntervalHours: Number(hours),
                }))
              }
            >
              <SelectTrigger
                aria-label={t('settings.plugins.checkIntervalLabel')}
                className="h-[38px] min-w-[150px] rounded-[11px] bg-card"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CHECK_INTERVALS.map(({ hours, labelKey }) => (
                  <SelectItem key={hours} value={hours}>
                    {t(labelKey)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </SettingsRow>
        </SettingsRows>
      )}

      <Registry />
      <PublisherKeys />
    </SettingsPage>
  )
}

function Registry() {
  const { t } = useTranslation()
  const { settings, setSettings, defaultUrl } = useRegistrySettings()
  const url = settings.customUrl.trim()

  const choose = (mode: RegistryMode) => {
    setSettings((prev) => ({
      ...prev,
      mode,
      ...(mode === 'official' ? { customAcknowledged: false } : {}),
    }))
    // Leaving custom mode: the registry host no longer needs desktop egress.
    // Best-effort; the narrowed CSP applies on next load.
    if (mode === 'official') void revokeNetworkGrant(CUSTOM_REGISTRY_GRANT_ID)
  }

  return (
    <SettingsBlock
      title={t('settings.plugins.registry')}
      description={t('settings.plugins.registryDescription')}
    >
      <Choices
        label={t('settings.plugins.registry')}
        className={TWO_UP}
        value={settings.mode}
        onChange={choose}
      >
        <Choice
          value="official"
          title={t('settings.plugins.official')}
          description={
            <span className="font-mono text-xs break-all">{defaultUrl}</span>
          }
        >
          <span className="mt-3 rounded-[9px] bg-key px-2.5 py-1 text-[13px] font-medium text-foreground group-data-checked/choice:bg-ink group-data-checked/choice:text-cream">
            {t('settings.plugins.recommended')}
          </span>
        </Choice>
        <Choice
          value="custom"
          title={t('settings.plugins.custom')}
          description={t('settings.plugins.thirdPartyWarningDescription')}
        />
      </Choices>

      {settings.mode === 'custom' ? (
        <div className="mt-3 animate-in rounded-2xl bg-card px-5 pt-4 pb-5 duration-200 fade-in slide-in-from-top-1 motion-reduce:animate-none">
          <label className="flex cursor-pointer items-start gap-3">
            <Checkbox
              checked={settings.customAcknowledged}
              onCheckedChange={(checked: boolean) =>
                setSettings((prev) => ({
                  ...prev,
                  customAcknowledged: checked,
                  ...(!checked ? { customUrl: '' } : {}),
                }))
              }
              className="mt-0.5"
            />
            <span className="text-sm leading-[1.4] font-medium">
              {t('settings.plugins.thirdPartyAcknowledge')}
            </span>
          </label>
          <Input
            id="registry-custom-url"
            aria-label={t('settings.plugins.custom')}
            aria-invalid={Boolean(url) && !isValidUrl(url)}
            placeholder="https://your-registry.example.com"
            disabled={!settings.customAcknowledged}
            value={settings.customUrl}
            onChange={(e) =>
              setSettings((prev) => ({ ...prev, customUrl: e.target.value }))
            }
            className={cn(FIELD, 'mt-3.5')}
          />
          {url && !isValidUrl(url) ? (
            <SettingsNote icon={ShieldAlert} tone="bad" className="mt-2.5">
              {t('settings.plugins.invalidUrl')}
            </SettingsNote>
          ) : null}
          {settings.customAcknowledged && isValidUrl(url) ? (
            <CustomRegistryEgress url={url} />
          ) : null}
        </div>
      ) : null}
    </SettingsBlock>
  )
}

/**
 * Desktop-only: the CSP `connect-src` allowlist blocks a custom registry's
 * host until the user grants it egress. No-op (renders nothing) in the
 * browser, where no such boundary exists.
 */
function CustomRegistryEgress({ url }: { url: string }) {
  const { t } = useTranslation()
  const [ungrantedHost, setUngrantedHost] = useState<string | null>(null)
  const [checked, setChecked] = useState(false)

  const host = useMemo(() => {
    try {
      return new URL(url).hostname
    } catch {
      return null
    }
  }, [url])

  useEffect(() => {
    let cancelled = false
    setChecked(false)
    if (!isDesktopNetworkGoverned() || !host) {
      setUngrantedHost(null)
      setChecked(true)
      return
    }
    void computeUngrantedHostList([host]).then((missing) => {
      if (cancelled) return
      setUngrantedHost(missing[0] ?? null)
      setChecked(true)
    })
    return () => {
      cancelled = true
    }
  }, [host])

  if (!isDesktopNetworkGoverned() || !host || !checked) return null

  if (!ungrantedHost) {
    return (
      <SettingsNote icon={Check}>
        {t('settings.plugins.desktopEgressGranted')}
      </SettingsNote>
    )
  }

  return (
    <div className="mt-4">
      <p className="flex items-center gap-2 text-sm font-semibold text-caution">
        <Lock aria-hidden className="size-4" />
        {t('settings.plugins.desktopEgressTitle')}
      </p>
      <p className="mt-1 text-[13.5px] leading-[1.4] text-muted-foreground">
        {t('settings.plugins.desktopEgressDescription')}
      </p>
      <SettingsButton
        className="mt-3 max-w-full bg-key hover:bg-lip"
        onClick={() => {
          void grantNetworkHosts(CUSTOM_REGISTRY_GRANT_ID, [ungrantedHost])
            .then(() => reloadForGrants())
            .catch(() => {})
        }}
      >
        {t('settings.plugins.desktopEgressGrant')}
        <span className="truncate font-mono text-xs text-muted-foreground">
          {ungrantedHost}
        </span>
      </SettingsButton>
    </div>
  )
}

function KeyFingerprint({ publicKey }: { publicKey: string }) {
  const [fingerprint, setFingerprint] = useState('')
  useEffect(() => {
    let cancelled = false
    void publisherKeyFingerprint(publicKey)
      .then((fp) => {
        if (!cancelled) setFingerprint(fp)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [publicKey])
  return <span className="font-mono text-xs break-all">{fingerprint}</span>
}

function PublisherKeys() {
  const { t } = useTranslation()
  const [keys, setKeys] = usePersistedState<Array<CustomPublisherKey>>(
    'custom-publisher-keys',
    [],
  )
  const [adding, setAdding] = useState(false)
  const [draftId, setDraftId] = useState('')
  const [draftKey, setDraftKey] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState<CustomPublisherKey | null>(null)
  const [pendingFingerprint, setPendingFingerprint] = useState('')

  const startAdd = async () => {
    setError(null)
    const id = draftId.trim()
    const publicKey = draftKey.trim()

    const idVerdict = validatePublisherKeyId(id)
    if (idVerdict === 'invalid-format') {
      setError(t('settings.plugins.publisherKeyIdInvalid'))
      return
    }
    if (idVerdict === 'reserved') {
      setError(t('settings.plugins.publisherKeyIdReserved'))
      return
    }
    if (keys.some((k) => k.id === id)) {
      setError(t('settings.plugins.publisherKeyIdDuplicate'))
      return
    }
    if (!(await validatePublisherPublicKey(publicKey))) {
      setError(t('settings.plugins.publisherKeyValueInvalid'))
      return
    }

    setPendingFingerprint(await publisherKeyFingerprint(publicKey))
    setPending({ id, publicKey, addedAt: new Date().toISOString() })
  }

  const confirmAdd = () => {
    if (!pending) return
    setKeys((prev) => [...prev, pending])
    setPending(null)
    setDraftId('')
    setDraftKey('')
    setAdding(false)
  }

  return (
    <SettingsBlock
      title={t('settings.plugins.publisherKeys')}
      description={t('settings.plugins.publisherKeysDescription')}
    >
      <SettingsRows>
        {keys.map((key) => (
          <SettingsRow
            key={key.id}
            title={<span className="break-all">{key.id}</span>}
            description={
              <>
                {t('settings.plugins.publisherKeyFingerprint')}{' '}
                <KeyFingerprint publicKey={key.publicKey} />
              </>
            }
          >
            <SettingsButton
              variant="destructive"
              onClick={() =>
                setKeys((prev) => prev.filter((k) => k.id !== key.id))
              }
            >
              <Trash2 className="size-4" />
              {t('settings.plugins.publisherKeyRemove')}
            </SettingsButton>
          </SettingsRow>
        ))}
        {adding ? null : (
          <SettingsRow
            title={
              keys.length === 0
                ? t('settings.plugins.publisherKeysEmpty')
                : undefined
            }
          >
            <SettingsButton onClick={() => setAdding(true)}>
              <KeyRound className="size-4" />
              {t('settings.plugins.publisherKeyAdd')}
            </SettingsButton>
          </SettingsRow>
        )}
      </SettingsRows>

      {adding ? (
        <form
          className="mt-3 grid animate-in gap-3.5 rounded-2xl bg-card px-5 pt-4 pb-5 duration-200 fade-in slide-in-from-top-1 motion-reduce:animate-none"
          onSubmit={(event) => {
            event.preventDefault()
            void startAdd()
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="publisher-key-id" className="text-sm font-semibold">
              {t('settings.plugins.publisherKeyIdLabel')}
            </Label>
            <Input
              id="publisher-key-id"
              autoFocus
              autoComplete="off"
              spellCheck={false}
              placeholder={t('settings.plugins.publisherKeyIdPlaceholder')}
              value={draftId}
              onChange={(e) => setDraftId(e.target.value)}
              className={FIELD}
            />
          </div>
          <div className="grid gap-1.5">
            <Label
              htmlFor="publisher-key-value"
              className="text-sm font-semibold"
            >
              {t('settings.plugins.publisherKeyValueLabel')}
            </Label>
            <Input
              id="publisher-key-value"
              autoComplete="off"
              spellCheck={false}
              placeholder="base64…"
              value={draftKey}
              onChange={(e) => setDraftKey(e.target.value)}
              className={cn(FIELD, 'font-mono')}
            />
          </div>
          {error ? (
            <SettingsNote icon={ShieldAlert} tone="bad" className="mt-0">
              {error}
            </SettingsNote>
          ) : null}
          <div className="flex gap-2">
            <SettingsButton
              type="submit"
              variant="default"
              disabled={!draftId.trim() || !draftKey.trim()}
            >
              {t('settings.plugins.publisherKeyAdd')}
            </SettingsButton>
            <SettingsButton
              type="button"
              className="bg-key hover:bg-lip"
              onClick={() => {
                setAdding(false)
                setError(null)
              }}
            >
              {t('settings.plugins.publisherKeyConsentCancel')}
            </SettingsButton>
          </div>
        </form>
      ) : null}

      <AlertDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <ShieldAlert className="size-5 text-caution" />
              {t('settings.plugins.publisherKeyConsentTitle')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('settings.plugins.publisherKeyConsentBody')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="rounded-xl bg-well px-4 py-3 text-sm">
            <p className="font-semibold break-all">{pending?.id}</p>
            <p className="mt-1 text-[13px] text-muted-foreground">
              {t('settings.plugins.publisherKeyFingerprint')}{' '}
              <span className="font-mono text-xs break-all">
                {pendingFingerprint}
              </span>
            </p>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>
              {t('settings.plugins.publisherKeyConsentCancel')}
            </AlertDialogCancel>
            <AlertDialogAction variant="solid" onClick={confirmAdd}>
              {t('settings.plugins.publisherKeyConsentConfirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SettingsBlock>
  )
}
