// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useState } from 'react'
import {
  ArrowUp,
  KeyRound,
  Settings2,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react'
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'
import { Button } from '@pairlens/ui/components/ui/button'
import { Switch } from '@pairlens/ui/components/ui/switch'

import { pluginShortName } from './plugin-names'
import { usePluginDesk } from './use-plugin-desk'
import type { PluginInstance } from '@pairlens/plugin-system'
import type { CSSProperties } from 'react'
import type {
  PluginSourceKind,
  PluginTrustLevel,
} from '@/lib/plugins/plugin-ledger'
import type { PluginUpdateInfo } from '@/stores/plugin-updates-store'
import { useThemePluginContext } from '@/hooks/use-theme-plugin'
import { track } from '@/lib/analytics-events'
import { ABOUT, toast } from '@/lib/messages'
import {
  localizedText,
  pluginDescription,
  pluginTitle,
} from '@/lib/plugin-text'
import { missingConfigHint } from '@/lib/plugins/config-requirements'
import {
  consentFor,
  isEmptyPermissions,
  permissionsBeyond,
  permissionsOf,
  remotePanelLabels,
} from '@/lib/plugins/plugin-consent'
import { isThemeManifest } from '@/lib/plugins/plugin-entry'
import {
  getLedgerEntry,
  getPluginTrust,
  pluginRequiresFullTrust,
  setLedgerConsent,
  setPluginTrust,
} from '@/lib/plugins/plugin-ledger'
import { getRemoteUi } from '@/lib/plugins/sandbox/sandboxed-plugin'
import { canUninstallPlugin } from '@/lib/plugins/uninstall-plugin'
import { HOUSE_THEME_ID, shownThemeId } from '@/lib/theme/house-theme'

const SOURCE_TEXT: Record<PluginSourceKind, string> = {
  bootstrap: 'pluginStore.about.builtIn',
  registry: 'pluginStore.about.registry',
  url: 'pluginStore.about.url',
  local: 'pluginStore.about.local',
}

/**
 * What an update asks for that nobody has approved. It keeps running with the
 * old grant until somebody does, which happens here.
 */
export function pendingAccessOf(plugin: PluginInstance) {
  const consent = getLedgerEntry(plugin.manifest.id)?.consent
  if (!consent) return null
  const beyond = permissionsBeyond(consent, permissionsOf(plugin.manifest))
  return isEmptyPermissions(beyond) ? null : beyond
}

const ACT = 'h-11 rounded-xl px-4 text-[15px] font-semibold'

/** The plugin you pressed, joined to its icon. */
export function InstalledDetails({
  plugin,
  source,
  update,
  end,
  style,
  onUpdate,
  onDisableCore,
}: {
  plugin: PluginInstance
  source: PluginSourceKind
  update?: PluginUpdateInfo
  /** The side of the line its icon stands at, which loses its round corner. */
  end?: 'first' | 'last'
  style?: CSSProperties
  onUpdate: (update: PluginUpdateInfo) => void
  onDisableCore: () => void
}) {
  const { t } = useTranslation()
  const desk = usePluginDesk()
  const { activeThemeId } = useThemePluginContext()
  const { manifest } = plugin
  const { id } = manifest
  const name = pluginShortName(manifest)
  const active = plugin.status === 'active'
  const busy = desk.busyId === id
  const feedback = desk.feedbackOf(id)
  const missing = active ? null : missingConfigHint(manifest)
  const panels = manifest.contributes?.panels?.length ?? 0
  const theme = isThemeManifest(manifest)
  const worn = theme && shownThemeId(activeThemeId) === id
  const house = id === HOUSE_THEME_ID

  // Trust is only about code that came from outside. A plugin with panes of
  // its own on the page can only run with full trust, and one with remote
  // panes only in the sandbox: neither has a choice to offer.
  const outside = source !== 'bootstrap'
  const wanted = permissionsOf(manifest)
  const needsFull = pluginRequiresFullTrust(manifest)
  const [trust, setTrust] = useState<PluginTrustLevel>(() => getPluginTrust(id))
  const [pending, setPending] = useState(() => pendingAccessOf(plugin))

  const restart = {
    label: t('pluginStore.restartNow'),
    onClick: () => window.location.reload(),
  }

  const review = async () => {
    if (!pending) return
    const ok = await desk.requestInstallConsent({
      id,
      name: pluginTitle(manifest),
      icon: manifest.icon,
      themeColors: manifest.theme?.previewColors,
      author: manifest.author,
      community: getRemoteUi(plugin)?.hardened ?? false,
      permissions: pending,
      panelLabels: remotePanelLabels(manifest, (v) => localizedText(v)),
      mode: 'review',
    })
    track('plugin_permissions_reviewed', {
      plugin_id: id,
      outcome: ok ? 'approved' : 'declined',
    })
    if (!ok) return
    setLedgerConsent(id, consentFor(wanted, manifest.version))
    setPending(null)
    toast.info(t('pluginStore.permissionsReview.approvedToast'), {
      ...ABOUT.plugins,
      action: restart,
    })
  }

  const changeTrust = async () => {
    const next: PluginTrustLevel = trust === 'full' ? 'sandboxed' : 'full'
    if (
      next === 'full' &&
      !(await desk.requestFullTrust({
        id,
        icon: manifest.icon,
        name: manifest.name,
        author: manifest.author,
      }))
    ) {
      return
    }
    setPluginTrust(id, next)
    setTrust(next)
    toast.info(
      t(
        next === 'full'
          ? 'pluginStore.fullTrustGrantedRestartToast'
          : 'pluginStore.sandboxedRestartToast',
      ),
      { ...ABOUT.plugins, action: restart },
    )
  }

  const flip = (on: boolean) => {
    if (on) void desk.turnOn(manifest)
    else if (!canUninstallPlugin(id)) onDisableCore()
    else void desk.turnOff(manifest)
  }

  const facts = [
    t(SOURCE_TEXT[source], { version: manifest.version }),
    ...(outside ? [manifest.author] : []),
    ...(panels > 0 ? [t('pluginStore.panelCount', { count: panels })] : []),
    ...(outside
      ? [
          t(
            trust === 'full'
              ? needsFull
                ? 'pluginStore.trustBadgeFullRequired'
                : 'pluginStore.trustBadgeFull'
              : 'pluginStore.trustBadgeSandboxed',
          ),
        ]
      : []),
  ]

  return (
    <aside
      aria-label={name}
      style={style}
      className={cn(
        'installed-details col-span-full mb-1.5 flex flex-wrap items-end justify-between gap-x-6 gap-y-5 overflow-hidden rounded-board bg-raised pt-5 pr-5 pb-[18px] pl-[22px]',
        end === 'first' && 'rounded-tl-none',
        end === 'last' && 'rounded-tr-none',
      )}
    >
      <div className="min-w-[min(340px,100%)] flex-1">
        <h4 className="font-display text-[38px] leading-[0.95] font-bold tracking-[-0.06em]">
          {name}
        </h4>
        <p className="mt-2 max-w-[620px] text-[15px] leading-[1.42] text-pretty">
          {pluginDescription(manifest)}
        </p>
        <p className="mt-2.5 text-[13px] text-muted-foreground">
          {facts.join(' · ')}
        </p>
        {feedback?.type === 'error' ? (
          <p role="alert" className="mt-2.5 text-[13px] font-medium text-down">
            {feedback.message}
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {pending ? (
          <Button
            variant="solid"
            className={ACT}
            disabled={busy}
            onClick={() => void review()}
          >
            <ShieldAlert className="size-[17px]" />
            {t('pluginStore.permissionsReview.button')}
          </Button>
        ) : null}
        {update ? (
          <Button
            className={ACT}
            disabled={busy}
            onClick={() => onUpdate(update)}
          >
            <ArrowUp className="size-[17px]" />
            {t('pluginStore.updateTo', { version: update.latestVersion })}
          </Button>
        ) : null}
        {theme && !worn ? (
          <Button
            className={ACT}
            disabled={busy}
            onClick={() =>
              void (house
                ? desk.takeOffTheme()
                : desk
                    .readyTheme(manifest)
                    .then((ready) => ready && desk.keepTheme(manifest)))
            }
          >
            {t('pluginStore.applyTheme')}
          </Button>
        ) : null}
        {missing ? (
          <Button
            className={cn(ACT, 'bg-field-gold text-ink hover:bg-field-gold/90')}
            nativeButton={false}
            render={
              <Link to="/plugins" search={{ tab: 'installed', manage: id }} />
            }
          >
            <KeyRound className="size-[17px]" />
            {missing}
          </Button>
        ) : (
          <Button
            variant="secondary"
            className={cn(ACT, 'bg-card hover:bg-card/70')}
            nativeButton={false}
            render={
              <Link to="/plugins" search={{ tab: 'installed', manage: id }} />
            }
          >
            <Settings2 className="size-[17px]" />
            {t(theme ? 'pluginStore.details' : 'pluginStore.configure')}
          </Button>
        )}
        {outside &&
        !needsFull &&
        wanted.panels.length === 0 &&
        !getRemoteUi(plugin)?.hardened ? (
          <Button
            variant="secondary"
            className={cn(ACT, 'bg-card px-3.5 hover:bg-card/70')}
            disabled={busy}
            onClick={() => void changeTrust()}
            aria-label={t(
              trust === 'full'
                ? 'pluginStore.revokeFullTrustAria'
                : 'pluginStore.grantFullTrustAria',
              { name },
            )}
            title={t(
              trust === 'full'
                ? 'pluginStore.fullTrustActiveTitle'
                : 'pluginStore.sandboxedTitle',
            )}
          >
            {trust === 'full' ? (
              <ShieldCheck className="size-[17px]" />
            ) : (
              <Shield className="size-[17px]" />
            )}
          </Button>
        ) : null}
        {canUninstallPlugin(id) && !house ? (
          <Button
            variant="secondary"
            className={cn(ACT, 'bg-card px-3.5 hover:bg-card/70')}
            disabled={busy}
            onClick={() => desk.askUninstall(manifest)}
            aria-label={t('pluginStore.uninstall')}
            title={t('pluginStore.uninstall')}
          >
            <Trash2 className="size-[17px]" />
          </Button>
        ) : null}
        {house ? null : (
          <Switch
            checked={active}
            disabled={busy || (missing !== null && !active)}
            onCheckedChange={flip}
            aria-label={t('pluginStore.toggleAria', { name })}
            className="ml-2"
          />
        )}
      </div>
    </aside>
  )
}
