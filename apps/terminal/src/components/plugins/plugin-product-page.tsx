// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * A plugin's own page: what it is on the left, in its colour and at full size,
 * and what you do with it on the right. It lies over the tab it was opened
 * from and closes back into it.
 */
import { useMemo } from 'react'
import { Link } from '@tanstack/react-router'
import {
  ArrowUpRight,
  Check,
  Globe,
  Loader2,
  Lock,
  Monitor,
  Trash2,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { CAPABILITY_META_MAP } from '@pairlens/shared/capability-meta'
import { pluginFamilyOf } from '@pairlens/shared/plugin-families'
import { Button } from '@pairlens/ui/components/ui/button'
import { Switch } from '@pairlens/ui/components/ui/switch'
import { useTheme } from 'next-themes'

import { capabilityIcon } from './capability-icon'
import { pluginField } from './plugin-field'
import { InstallingButton } from './installing-button'
import { PluginMark } from './plugin-mark'
import { needsDesktop, pluginLine, pluginShortName } from './plugin-names'
import { BoardInMiniature } from './board-in-miniature'
import { useThemeLooks } from './theme-look'
import { usePluginDesk } from './use-plugin-desk'
import type { PluginManifest } from '@pairlens/plugin-system'
import type { RegistryPluginEntry } from '@pairlens/shared/registry-types'
import type { FormEvent, ReactNode } from 'react'
import type { AiSetupTarget } from '@/stores/ai-setup-store'
import { ConfigFieldInput } from '@/components/config-field-input'
import { PairLogo } from '@/components/pair-picker/pair-avatar'
import { useMarketCredentialGate } from '@/hooks/use-market-credential-gate'
import { useThemePluginContext } from '@/hooks/use-theme-plugin'
import { AI_PROVIDER_INFO } from '@/lib/ai/provider-catalog'
import { getPaneIcon } from '@/lib/layout/pane-icons'
import { isStandalone, openExternalUrl } from '@/lib/platform'
import { localizedText, pluginDescription } from '@/lib/plugin-text'
import { isCommunityEntry } from '@/lib/plugins/community-tier'
import { editableConfigFields } from '@/lib/plugins/config-requirements'
import { hostsFromManifest } from '@/lib/plugins/network-grants'
import { isThemeManifest } from '@/lib/plugins/plugin-entry'
import { canUninstallPlugin } from '@/lib/plugins/uninstall-plugin'
import { manifestWalletChains } from '@/lib/market-data-provider'
import { credentialMarketFor } from '@/lib/venues/credential-alias'
import { capabilityDescription, capabilityLabel } from '@/lib/registry-labels'
import { HOUSE_THEME_ID, shownThemeId } from '@/lib/theme/house-theme'
import { themeScope } from '@/lib/theme/theme-scope'
import { useAiSetupStore } from '@/stores/ai-setup-store'
import { useCredentialsStore } from '@/stores/credentials-store'
import { useWalletsStore } from '@/stores/wallets-store'

/** What you would open first with each of these, to stand in its picture. */
const COINS = ['BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'DOGE', 'ADA', 'AVAX', 'LINK']
const SHARES = [
  'AAPL',
  'NVDA',
  'MSFT',
  'GOOGL',
  'AMZN',
  'META',
  'TSLA',
  'DIS',
  'INTC',
]

function formatSize(bytes?: number): string | null {
  if (!bytes || bytes <= 0) return null
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** The terminal fills these in by itself. */
function fieldsOf(manifest: PluginManifest) {
  if (manifest.id !== 'pairlens-intelligence') {
    return editableConfigFields(manifest)
  }
  return editableConfigFields(manifest).filter(
    ([key]) => key !== 'serverUrl' && key !== 'authToken',
  )
}

/**
 * An AI is connected in one place, the same one the assistant opens: it tries
 * the key before it keeps it, and it knows the ways in that are not a key.
 */
function aiTargetOf(manifest: PluginManifest): AiSetupTarget | null {
  if (manifest.id === 'chatgpt-inference') return 'chatgpt'
  if (manifest.id === 'local-inference') return 'local'
  const capabilities = manifest.capabilities.map((capability) => capability.id)
  if (!(manifest.id in AI_PROVIDER_INFO)) return null
  if (capabilities.includes('ai:web-search')) return 'search'
  return `provider:${manifest.id}`
}

export function PluginProductPage({
  entry,
  categoryLabel,
}: {
  entry: RegistryPluginEntry
  categoryLabel: string
}) {
  const isTheme = isThemeManifest(entry.manifest)
  return (
    <div className="absolute inset-0 z-10 overflow-y-auto pr-2.5 pb-2.5 duration-300 animate-in fade-in-0 slide-in-from-bottom-3 motion-reduce:animate-none">
      <div className="grid min-h-full grid-cols-[minmax(0,1fr)_404px] gap-2.5 max-lg:grid-cols-[minmax(0,1fr)]">
        <div className="@container/plugin flex min-w-0 flex-col gap-2.5">
          {isTheme ? (
            <ThemeField entry={entry} />
          ) : (
            <PluginField entry={entry} />
          )}
          {isTheme ? null : <WhatItDoes manifest={entry.manifest} />}
          <MoreAbout entry={entry} />
        </div>
        <div className="min-w-0">
          <aside className="sticky top-0 flex min-h-[calc(100dvh-60px)] flex-col rounded-board bg-card p-6 max-lg:static max-lg:min-h-0">
            {isTheme ? (
              <ThemeActions entry={entry} />
            ) : (
              <Actions entry={entry} />
            )}
            <Details entry={entry} categoryLabel={categoryLabel} />
          </aside>
        </div>
      </div>
    </div>
  )
}

const FIELD_FRAME =
  'relative flex min-h-[min(640px,calc(100dvh-180px))] flex-1 flex-col justify-between gap-16 overflow-hidden rounded-board px-9 pt-[34px] pb-8'

function Name({ manifest, line }: { manifest: PluginManifest; line: string }) {
  const name = pluginShortName(manifest)
  return (
    <div className="relative">
      <h1
        lang="en"
        className={cn(
          '-ml-1 font-display leading-[0.84] font-semibold tracking-[-0.065em] text-balance break-words',
          name.length > 13
            ? 'text-[clamp(44px,9cqw,92px)]'
            : 'text-[clamp(56px,13.4cqw,128px)]',
        )}
      >
        {name}
      </h1>
      <p className="mt-6 max-w-[24em] font-display text-2xl leading-[1.18] font-medium tracking-[-0.03em] text-pretty">
        {line}
      </p>
    </div>
  )
}

function PluginField({ entry }: { entry: RegistryPluginEntry }) {
  const { t } = useTranslation()
  const { manifest } = entry
  const family = pluginFamilyOf(manifest)
  const picture =
    family === 'equities'
      ? { bases: SHARES, assetClass: 'equity' }
      : family === 'cex-spot' || family === 'cex-futures'
        ? { bases: COINS, assetClass: undefined }
        : null

  return (
    <section className={cn(FIELD_FRAME, pluginField(manifest))}>
      <div className="flex items-start justify-between gap-6">
        <PluginMark
          id={manifest.id}
          icon={manifest.icon}
          themeColors={manifest.theme?.previewColors}
          size={104}
        />
        {picture ? (
          <div
            aria-hidden
            className="grid grid-cols-3 gap-2.5 @max-[620px]/plugin:hidden"
          >
            {picture.bases.map((base) => (
              <PairLogo
                key={base}
                base={base}
                assetClass={picture.assetClass}
                className="size-[88px] rounded-[24px] text-lg"
              />
            ))}
          </div>
        ) : null}
      </div>
      <Name
        manifest={manifest}
        line={pluginDescription(manifest) || pluginLine(manifest, t)}
      />
    </section>
  )
}

/** The theme itself, with the page's corner dressed in it. */
function ThemeField({ entry }: { entry: RegistryPluginEntry }) {
  const { t } = useTranslation()
  const { manifest } = entry
  const { resolvedTheme } = useTheme()
  const mode = resolvedTheme === 'light' ? 'light' : 'dark'
  const entries = useMemo(() => [entry], [entry])
  const looks = useThemeLooks(entries)
  const definition = looks?.find((look) => look.id === manifest.id)?.definition
  const house = looks?.find((look) => look.id === HOUSE_THEME_ID)?.definition
  const scope = definition ? themeScope(definition, house, mode) : null

  return (
    <section
      style={scope?.style}
      className={cn(
        FIELD_FRAME,
        scope
          ? cn(scope.className, 'bg-primary text-primary-foreground')
          : pluginField(manifest),
      )}
    >
      <div className="flex items-start justify-between gap-8">
        <PluginMark
          id={manifest.id}
          icon={manifest.icon}
          themeColors={manifest.theme?.previewColors}
          size={104}
        />
        {scope ? (
          <div className="@container/look grid h-[330px] w-full max-w-[640px] rounded-board bg-background p-2.5 text-foreground @max-[620px]/plugin:hidden">
            <BoardInMiniature />
          </div>
        ) : null}
      </div>
      <Name
        manifest={manifest}
        line={pluginLine(manifest, t) || pluginDescription(manifest)}
      />
    </section>
  )
}

function WhatItDoes({ manifest }: { manifest: PluginManifest }) {
  const { t } = useTranslation()
  const ids = [...new Set(manifest.capabilities.map((c) => c.id))]
  if (ids.length === 0) return null
  return (
    <ul
      aria-label={t('pluginStore.page.does')}
      className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-2.5"
    >
      {ids.map((id) => {
        const Icon = capabilityIcon(id)
        const meta = CAPABILITY_META_MAP[id]
        return (
          <li
            key={id}
            className="flex min-h-[103px] flex-col justify-between gap-3 rounded-board bg-card p-4"
          >
            <Icon className="size-5 text-primary" aria-hidden />
            <span>
              <b className="block font-display text-base leading-tight font-semibold tracking-[-0.025em]">
                {meta ? capabilityLabel(t, meta) : id}
              </b>
              {meta ? (
                <span className="mt-0.5 block text-[13px] leading-snug text-muted-foreground">
                  {capabilityDescription(t, meta)}
                </span>
              ) : null}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-board bg-card p-6">
      <h2 className="mb-3 font-display text-xl leading-none font-semibold tracking-[-0.03em]">
        {title}
      </h2>
      {children}
    </section>
  )
}

/** The rest: everything worth knowing before you say yes. */
function MoreAbout({ entry }: { entry: RegistryPluginEntry }) {
  const { t } = useTranslation()
  const { resolvedTheme } = useTheme()
  const { manifest } = entry
  const isTheme = isThemeManifest(entry.manifest)
  const hosts = useMemo(() => hostsFromManifest(manifest), [manifest])
  const panels = manifest.contributes?.panels ?? []
  const permissions = entry.permissions ?? []
  const screenshots = entry.screenshots ?? []
  const colors = manifest.theme?.previewColors
  const palette = colors
    ? (resolvedTheme === 'light' ? colors.light : colors.dark).slice(0, 5)
    : []
  // What the field already says is not said twice.
  const story =
    entry.longDescription === pluginDescription(manifest)
      ? undefined
      : entry.longDescription

  return (
    <>
      {story ? (
        <Block title={t('pluginStore.overview')}>
          <p className="max-w-[72ch] text-[15px] leading-relaxed text-pretty text-muted-foreground">
            {story}
          </p>
        </Block>
      ) : null}

      {isTheme && palette.length > 0 ? (
        <Block title={t('pluginStore.palette')}>
          <div className="grid grid-cols-5 gap-2 @max-[620px]/plugin:grid-cols-3">
            {palette.map((color) => (
              <div key={color} className="min-w-0">
                <div
                  className="h-[88px] rounded-xl"
                  style={{ backgroundColor: color }}
                />
                <p className="mt-1.5 truncate font-mono text-xs text-muted-foreground">
                  {color}
                </p>
              </div>
            ))}
          </div>
        </Block>
      ) : null}

      {screenshots.length > 0 ? (
        <Block title={t('pluginStore.preview')}>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-2.5">
            {screenshots.slice(0, 3).map((src) => (
              <img
                key={src}
                src={src}
                alt=""
                className="aspect-video w-full rounded-xl object-cover"
              />
            ))}
          </div>
        </Block>
      ) : null}

      {panels.length > 0 ? (
        <Block title={t('pluginStore.page.panels')}>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(260px,100%),1fr))] gap-x-6 gap-y-3">
            {panels.map((panel) => {
              const Icon = getPaneIcon(panel.icon)
              const label = localizedText(panel.label) ?? ''
              const about = localizedText(panel.description) ?? ''
              const text = panel.descriptionKey
                ? t(panel.descriptionKey, about)
                : about
              return (
                <li key={panel.id} className="flex min-w-0 gap-3">
                  <Icon
                    className="mt-0.5 size-[18px] shrink-0 text-muted-foreground"
                    aria-hidden
                  />
                  <span className="min-w-0">
                    <b className="block text-[15px] font-semibold">
                      {panel.labelKey ? t(panel.labelKey, label) : label}
                    </b>
                    {text ? (
                      <span className="line-clamp-2 text-[13px] leading-snug text-muted-foreground">
                        {text}
                      </span>
                    ) : null}
                  </span>
                </li>
              )
            })}
          </ul>
        </Block>
      ) : null}

      {isTheme ? null : (
        <Block title={t('pluginStore.page.reaches')}>
          {hosts.length > 0 ? (
            <ul className="flex flex-wrap gap-1.5">
              {hosts.map((host) => (
                <li
                  key={host}
                  className="inline-flex h-8 items-center gap-2 rounded-chip bg-well px-3 font-mono text-[13px]"
                >
                  <Globe
                    className="size-3.5 text-muted-foreground"
                    aria-hidden
                  />
                  {host}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[15px] text-muted-foreground">
              {t('pluginStore.noNetworkAccess')}
            </p>
          )}
          {permissions.length > 0 ? (
            <>
              <h3 className="mt-5 mb-2 text-[13px] font-medium text-muted-foreground">
                {t('pluginStore.page.asks')}
              </h3>
              <ul className="flex flex-wrap gap-1.5">
                {permissions.map((permission) => (
                  <li
                    key={permission}
                    className="inline-flex h-8 items-center rounded-chip bg-well px-3 font-mono text-[13px]"
                  >
                    {permission}
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </Block>
      )}
    </>
  )
}

const TITLE =
  'min-w-0 font-display text-[26px] leading-[1.08] font-semibold tracking-[-0.04em] text-balance'
const NOTE =
  'mt-2.5 text-[15px] leading-[1.42] text-pretty text-muted-foreground'
const WIDE = 'h-[50px] w-full rounded-xl text-base font-semibold'
const WIDE_QUIET = 'h-11 w-full rounded-xl text-[15px] font-semibold'

function Actions({ entry }: { entry: RegistryPluginEntry }) {
  const { t } = useTranslation()
  const desk = usePluginDesk()
  const openAiSetup = useAiSetupStore((s) => s.open)
  const { manifest } = entry
  const name = pluginShortName(manifest)
  const installed = desk.isInstalled(manifest.id)
  const active = desk.isActive(manifest.id)
  const busy = desk.busyId === manifest.id
  const feedback = desk.feedbackOf(manifest.id)
  const desktopOnly = needsDesktop(manifest) && !isStandalone
  const isCore = !canUninstallPlugin(manifest.id)
  const community = isCommunityEntry(entry)
  const aiTarget = aiTargetOf(manifest)
  const fields = aiTarget ? [] : fieldsOf(manifest)
  const connects = aiTarget !== null || fields.length > 0
  const venue = manifest.capabilities
    .find((capability) => capability.id === 'trading:orders')
    ?.markets?.at(0)
  const chain = manifestWalletChains(manifest.metadata).at(0)
  const gate = useMarketCredentialGate(venue ?? '')
  const hasKeys = useCredentialsStore((s) =>
    s.credentials.some((c) => c.market === credentialMarketFor(venue ?? '')),
  )
  const hasWallet = useWalletsStore((s) =>
    s.wallets.some((wallet) => wallet.chain === chain),
  )
  const connected = chain ? hasWallet : hasKeys
  const keyUrl = AI_PROVIDER_INFO[manifest.id]?.keyUrl
  const draft = desk.draftOf(manifest)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    void desk.saveConfig(manifest)
  }

  let title: string
  if (!installed) title = t('pluginStore.page.installName', { name })
  else if (connects) title = t('pluginStore.page.connect', { name })
  else if (active) title = t('pluginStore.page.isOn')
  else title = t('pluginStore.page.isOff')

  let note: string
  if (desktopOnly) note = t('pluginStore.page.desktopNote')
  else if (isCore) note = t('pluginStore.page.alwaysOn')
  else if (!installed) note = t('pluginStore.page.installNote')
  else if (connects) note = t('pluginStore.page.keysHere')
  else if (active && venue) {
    if (connected) note = t('pluginStore.page.connected')
    else if (gate.state === 'missing') note = t('pluginStore.page.needsAccount')
    else if (chain) note = t('pluginStore.page.readyWallet')
    else note = t('pluginStore.page.readyVenue')
  } else if (active) note = t('pluginStore.page.ready')
  else note = t('pluginStore.page.offNote')

  return (
    <div className="pb-8">
      <div className="flex items-start justify-between gap-4">
        <h2 className={TITLE}>{title}</h2>
        {isCore ? (
          <Lock
            className="mt-1 size-5 shrink-0 text-muted-foreground"
            aria-hidden
          />
        ) : installed && !desktopOnly && (active || !aiTarget) ? (
          <Switch
            checked={active}
            disabled={busy}
            onCheckedChange={(on) =>
              void (on
                ? desk.turnOn(manifest, { entry })
                : desk.turnOff(manifest))
            }
            aria-label={t('pluginStore.toggleAria', { name })}
            className="mt-0.5"
          />
        ) : desktopOnly ? (
          <Monitor
            className="mt-1 size-5 shrink-0 text-muted-foreground"
            aria-hidden
          />
        ) : null}
      </div>
      <p className={NOTE}>{note}</p>

      {!installed && !desktopOnly ? (
        busy ? (
          <InstallingButton className={cn(WIDE, 'mt-6')} />
        ) : (
          <Button
            className={cn(WIDE, 'mt-6')}
            onClick={() => void desk.turnOn(manifest, { entry })}
          >
            {t('pluginStore.install')}
          </Button>
        )
      ) : null}

      {installed && !desktopOnly && aiTarget ? (
        <Button
          className={cn(WIDE, 'mt-6')}
          variant={active ? 'secondary' : 'default'}
          onClick={() => openAiSetup({ target: aiTarget, surface: 'settings' })}
        >
          {active
            ? t('pluginStore.page.manageAi')
            : t('pluginStore.page.connect', { name })}
        </Button>
      ) : null}

      {installed && !desktopOnly && fields.length > 0 ? (
        <form onSubmit={submit} className="mt-6 space-y-4">
          {fields.map(([key, field]) => (
            <ConfigFieldInput
              key={key}
              fieldKey={key}
              field={field}
              value={draft[key]}
              disabled={busy}
              onChange={(value) => desk.setDraft(manifest, key, value)}
            />
          ))}
          <Button type="submit" className={cn(WIDE, 'mt-2')} disabled={busy}>
            {busy ? <Loader2 className="size-5 animate-spin" /> : null}
            {t(
              active
                ? 'pluginStore.updateReactivate'
                : 'pluginStore.saveActivate',
            )}
          </Button>
        </form>
      ) : null}

      {keyUrl && connects && !desktopOnly ? (
        <Button
          variant="secondary"
          className={cn(WIDE_QUIET, 'mt-2')}
          onClick={() => void openExternalUrl(keyUrl)}
        >
          {t('pluginStore.page.getKey', { name })}
          <ArrowUpRight className="size-4" />
        </Button>
      ) : null}

      {venue && !connects && active ? (
        <Button
          variant={gate.state === 'missing' ? 'default' : 'secondary'}
          className={cn(WIDE, 'mt-6')}
          nativeButton={false}
          render={
            <Link
              to="/accounts"
              search={
                connected
                  ? {}
                  : chain
                    ? { connectChain: chain }
                    : { connect: venue }
              }
            />
          }
        >
          {t(
            connected
              ? 'pluginStore.page.accounts'
              : chain
                ? 'pluginStore.page.wallet'
                : 'pluginStore.page.account',
          )}
        </Button>
      ) : null}

      {feedback ? (
        <p
          role={feedback.type === 'error' ? 'alert' : 'status'}
          className={cn(
            'mt-4 text-[15px] leading-snug font-medium',
            feedback.type === 'error' ? 'text-down' : 'text-foreground',
          )}
        >
          {feedback.message}
        </p>
      ) : null}

      {community ? <CommunityNote entry={entry} /> : null}
    </div>
  )
}

function ThemeActions({ entry }: { entry: RegistryPluginEntry }) {
  const { t } = useTranslation()
  const desk = usePluginDesk()
  const { activeThemeId } = useThemePluginContext()
  const { manifest } = entry
  const worn = shownThemeId(activeThemeId) === manifest.id
  const house = manifest.id === HOUSE_THEME_ID
  const busy = desk.busyId === manifest.id
  const feedback = desk.feedbackOf(manifest.id)

  const wear = async () => {
    if (house) {
      desk.takeOffTheme()
      return
    }
    if (await desk.readyTheme(manifest, entry)) desk.keepTheme(manifest)
  }

  return (
    <div className="pb-8">
      <h2 className={TITLE}>
        {worn ? t('pluginStore.page.wearing') : pluginShortName(manifest)}
      </h2>
      <p className={NOTE}>{t('pluginStore.page.tryNote')}</p>
      {worn ? (
        house ? null : (
          <Button
            variant="secondary"
            className={cn(WIDE, 'mt-6')}
            onClick={desk.takeOffTheme}
          >
            {t('pluginStore.useDefaultTheme')}
          </Button>
        )
      ) : (
        <Button
          className={cn(WIDE, 'mt-6')}
          disabled={busy}
          onClick={() => void wear()}
        >
          {busy ? (
            <Loader2 className="size-5 animate-spin" />
          ) : (
            <Check className="size-5" />
          )}
          {t('pluginStore.applyTheme')}
        </Button>
      )}
      {feedback?.type === 'error' ? (
        <p
          role="alert"
          className="mt-4 text-[15px] leading-snug font-medium text-down"
        >
          {feedback.message}
        </p>
      ) : null}
      {isCommunityEntry(entry) ? <CommunityNote entry={entry} /> : null}
    </div>
  )
}

/** Who made it and who looked at it, when that was not Pairlens. */
function CommunityNote({ entry }: { entry: RegistryPluginEntry }) {
  const { t } = useTranslation()
  return (
    <div className="mt-6 rounded-xl bg-well p-4 text-[13px] leading-relaxed text-muted-foreground">
      <p>{t('pluginStore.communityNotice')}</p>
      <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
        {entry.githubUser ? (
          <span>
            {t('pluginStore.communityMaintainer')}{' '}
            <b className="font-semibold text-foreground">@{entry.githubUser}</b>
          </span>
        ) : null}
        {entry.sourceUrl ? (
          <a
            href={entry.sourceUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-foreground underline decoration-1 underline-offset-[3px]"
          >
            {t('pluginStore.communityViewSource')}
            <ArrowUpRight className="size-3.5" />
          </a>
        ) : null}
      </p>
    </div>
  )
}

function Details({
  entry,
  categoryLabel,
}: {
  entry: RegistryPluginEntry
  categoryLabel: string
}) {
  const { t } = useTranslation()
  const desk = usePluginDesk()
  const { manifest } = entry
  const size = formatSize(entry.size)
  const removable =
    desk.isInstalled(manifest.id) &&
    canUninstallPlugin(manifest.id) &&
    manifest.id !== HOUSE_THEME_ID

  const rows: Array<[string, ReactNode]> = [
    [t('pluginStore.author'), manifest.author],
    [
      t('pluginStore.version'),
      <span className="font-mono">{manifest.version}</span>,
    ],
    [t('pluginStore.category'), categoryLabel],
  ]
  if (size) {
    rows.push([
      t('pluginStore.size'),
      <span className="font-mono">{size}</span>,
    ])
  }
  if ((entry.entitlementTier ?? 'free') === 'free') {
    rows.push([t('pluginStore.tier'), t('pluginStore.free')])
  }
  if (entry.installCount) {
    rows.push([
      t('pluginStore.installs'),
      <span className="font-mono">{entry.installCount.toLocaleString()}</span>,
    ])
  }
  if (manifest.homepage) {
    rows.push([
      t('pluginStore.homepage'),
      <a
        href={manifest.homepage}
        target="_blank"
        rel="noopener noreferrer"
        className="underline decoration-1 underline-offset-[3px]"
      >
        {t('pluginStore.visit')}
      </a>,
    ])
  }

  return (
    <div className="mt-auto border-t border-(--pane-rule) pt-4">
      <dl className="space-y-1.5 text-sm">
        {rows.map(([label, value]) => (
          <div
            key={label}
            className="flex items-baseline justify-between gap-6"
          >
            <dt className="shrink-0 text-muted-foreground">{label}</dt>
            <dd className="min-w-0 truncate font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      {removable ? (
        <button
          type="button"
          disabled={desk.busyId === manifest.id}
          onClick={() => desk.askUninstall(manifest)}
          className="mt-4 -ml-2 inline-flex h-8 cursor-pointer items-center gap-2 rounded-pick px-2 text-sm font-medium text-muted-foreground transition-colors outline-hidden hover:text-down focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
        >
          <Trash2 className="size-4" aria-hidden />
          {t('pluginStore.uninstall')}
        </button>
      ) : null}
    </div>
  )
}
