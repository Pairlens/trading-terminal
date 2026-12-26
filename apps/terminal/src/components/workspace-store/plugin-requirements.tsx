// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * What a desk needs before every panel on it works. One line when there is
 * nothing to do; every plugin with its state when there is, and always on
 * request.
 */
import {
  BadgeCheck,
  ChevronDown,
  Download,
  PowerOff,
  ShieldAlert,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@pairlens/ui'

import { DeskFact } from './desk-fact'
import type {
  RequiredPlugin,
  RequiredPluginStatus,
  TemplateDependencyReport,
} from '@/lib/workspace-store/dependency-analysis'
import { usePaneNames } from '@/hooks/use-pane-names'

const STATUS: Record<RequiredPluginStatus, { key: string; waiting: boolean }> =
  {
    active: { key: 'workspaceStore.status.installed', waiting: false },
    disabled: { key: 'workspaceStore.status.disabled', waiting: true },
    'missing-bundled': {
      key: 'workspaceStore.status.willInstall',
      waiting: false,
    },
    'missing-remote': { key: 'workspaceStore.status.fromStore', waiting: true },
    unknown: { key: 'workspaceStore.status.unavailable', waiting: true },
  }

const READINESS = {
  ready: {
    icon: BadgeCheck,
    title: 'workspaceStore.readiness.readyTitle',
    body: 'workspaceStore.readiness.readyBody',
  },
  'needs-enable': {
    icon: PowerOff,
    title: 'workspaceStore.readiness.enableTitle',
    body: 'workspaceStore.readiness.enableBody',
  },
  'needs-install': {
    icon: Download,
    title: 'workspaceStore.readiness.installTitle',
    body: 'workspaceStore.readiness.installBody',
  },
} as const

function Requirement({ plugin }: { plugin: RequiredPlugin }) {
  const { t } = useTranslation()
  const names = usePaneNames()
  const status = STATUS[plugin.status]
  const panels = plugin.panes.map((type) => names(type).name)

  return (
    <li className="rounded-xl bg-well px-3 py-2.5 text-[13px] leading-[1.35]">
      <div className="flex items-baseline gap-3">
        <span className="min-w-0 flex-1 truncate font-semibold">
          {plugin.name}
        </span>
        <span
          className={cn(
            'shrink-0 text-xs font-medium',
            status.waiting ? 'text-caution' : 'text-muted-foreground',
          )}
        >
          {t(status.key)}
        </span>
      </div>
      {plugin.reason ? (
        <p className="mt-0.5 text-xs text-muted-foreground">
          {/* Why this template needs this plugin. Written per template in the
              catalog, so the key is derived from the plugin id rather than
              threaded through dependency-analysis as a key. */}
          {t(`workspaceStore.pluginReasons.${plugin.pluginId}`, {
            defaultValue: plugin.reason,
          })}
        </p>
      ) : null}
      {panels.length > 0 ? (
        <p className="mt-0.5 text-xs text-muted-foreground">
          {panels.join(', ')}
        </p>
      ) : null}
      {/* Security: full-access (UI) plugins run in the main realm. */}
      {plugin.requiresFullTrust ? (
        <p
          className={cn(
            'mt-0.5 text-xs',
            plugin.trusted ? 'text-muted-foreground' : 'text-caution',
          )}
        >
          {plugin.trusted
            ? t('workspaceStore.security.trusted')
            : t('workspaceStore.security.needsApproval')}
        </p>
      ) : null}
    </li>
  )
}

export function PluginRequirements({
  report,
}: {
  report: TemplateDependencyReport
}) {
  const { t } = useTranslation()
  const ready = report.readiness === 'ready'
  // Open when there is something to do, until the reader decides otherwise.
  const [asked, setAsked] = useState<boolean | null>(null)
  const listed = asked ?? !ready
  const said = READINESS[report.readiness]

  if (report.plugins.length === 0) {
    return (
      <DeskFact icon={BadgeCheck} title={t('workspaceStore.noPluginsNeeded')} />
    )
  }

  return (
    <>
      <DeskFact icon={said.icon} title={t(said.title)} note={t(said.body)}>
        <button
          type="button"
          aria-expanded={listed}
          onClick={() => setAsked(!listed)}
          className="mt-1.5 inline-flex cursor-pointer items-center gap-1 rounded-pick text-[13px] font-semibold outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t('workspaceStore.itsPlugins', { count: report.plugins.length })}
          <ChevronDown
            className={cn(
              'size-3.5 transition-transform duration-200',
              listed && 'rotate-180',
            )}
          />
        </button>
      </DeskFact>
      {report.untrustedFullTrust.length > 0 ? (
        <DeskFact
          icon={ShieldAlert}
          caution
          title={t('workspaceStore.security.gateTitle')}
          note={t('workspaceStore.security.gateBody', {
            names: report.untrustedFullTrust.map((p) => p.name).join(', '),
          })}
        />
      ) : null}
      {listed ? (
        <ul className="grid gap-1.5 pt-1 pb-3">
          {report.plugins.map((plugin) => (
            <Requirement key={plugin.pluginId} plugin={plugin} />
          ))}
        </ul>
      ) : null}
    </>
  )
}
