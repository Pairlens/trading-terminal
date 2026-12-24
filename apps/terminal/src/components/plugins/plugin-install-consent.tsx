// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
/**
 * The install sheet for community plugins and for any plugin that brings its
 * own panes: what it adds, what it can see, where it can connect, and what it
 * cannot do. Shown before the plugin's code is downloaded, and again (as a
 * review) when an installed update asks for more than the user approved.
 *
 * `requestInstallConsent(target)` resolves to the user's answer; render
 * `dialog` once in the tree, like the full-trust consent next to it.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Eye, Globe, LayoutPanelLeft, ShieldCheck } from 'lucide-react'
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
import type { ReactNode } from 'react'

import type { ThemePreviewColors } from './plugin-mark'
import type { PluginPermissions } from '@/lib/plugins/plugin-ledger'

export type InstallConsentTarget = {
  id: string
  name: string
  icon?: string
  themeColors?: ThemePreviewColors
  sourceUrl?: string
  author?: string
  /** Set for community plugins: the GitHub namespace that submitted it. */
  githubUser?: string
  community: boolean
  /** What the sheet lists. For a review, only what is new. */
  permissions: PluginPermissions
  /** Display names for `permissions.panels`, by panel id. */
  panelLabels: Record<string, string>
  mode: 'install' | 'review'
}

type Pending = InstallConsentTarget & { resolve: (ok: boolean) => void }

function Section({
  icon: Icon,
  title,
  children,
}: {
  icon: typeof Globe
  title: string
  children: ReactNode
}) {
  return (
    <div className="flex gap-2.5">
      <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium">{title}</p>
        <div className="mt-0.5 text-[12.5px] leading-relaxed text-muted-foreground">
          {children}
        </div>
      </div>
    </div>
  )
}

export function usePluginInstallConsent(): {
  requestInstallConsent: (target: InstallConsentTarget) => Promise<boolean>
  dialog: ReactNode
} {
  const { t } = useTranslation()
  const [pending, setPending] = useState<Pending | null>(null)
  const pendingRef = useRef<Pending | null>(null)
  pendingRef.current = pending

  const requestInstallConsent = useCallback(
    (target: InstallConsentTarget) =>
      new Promise<boolean>((resolve) => {
        pendingRef.current?.resolve(false)
        setPending({ ...target, resolve })
      }),
    [],
  )

  const settle = useCallback((ok: boolean) => {
    pendingRef.current?.resolve(ok)
    pendingRef.current = null
    setPending(null)
  }, [])

  useEffect(
    () => () => {
      pendingRef.current?.resolve(false)
      pendingRef.current = null
    },
    [],
  )

  const p = pending
  const review = p?.mode === 'review'
  const panels = p?.permissions.panels ?? []
  const hosts = p?.permissions.hosts ?? []
  const seesPair = p?.permissions.context.includes('workspace:active-pair')

  const dialog = (
    <AlertDialog
      open={p !== null}
      onOpenChange={(open) => {
        if (!open) settle(false)
      }}
    >
      <AlertDialogContent className="sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>
            {review
              ? t('pluginStore.installConsent.reviewTitle', {
                  name: p?.name ?? '',
                })
              : t('pluginStore.installConsent.title', { name: p?.name ?? '' })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {review
              ? t('pluginStore.installConsent.reviewDescription')
              : p?.community
                ? t('pluginStore.installConsent.community', {
                    user: p.githubUser ?? p.author ?? '',
                  })
                : t('pluginStore.installConsent.publisher', {
                    author: p?.author ?? '',
                  })}
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="space-y-3">
          {panels.length > 0 && (
            <Section
              icon={LayoutPanelLeft}
              title={t('pluginStore.installConsent.panes')}
            >
              {panels.map((id) => p?.panelLabels[id] ?? id).join(', ')}
            </Section>
          )}
          {(!review || seesPair) && (
            <Section icon={Eye} title={t('pluginStore.installConsent.sees')}>
              {seesPair
                ? t('pluginStore.installConsent.seesPair')
                : t('pluginStore.installConsent.seesNothing')}
            </Section>
          )}
          {(!review || hosts.length > 0) && (
            <Section
              icon={Globe}
              title={t('pluginStore.installConsent.connects')}
            >
              {hosts.length > 0 ? (
                <span className="font-mono text-[11.5px]">
                  {hosts.join(', ')}
                </span>
              ) : (
                t('pluginStore.installConsent.connectsNone')
              )}
            </Section>
          )}
          {/* Only the community tier is denied trading and credentials by
              policy; another publisher's sandboxed plugin may serve them. */}
          {p?.community && (
            <Section
              icon={ShieldCheck}
              title={t('pluginStore.installConsent.cannot')}
            >
              {t('pluginStore.installConsent.cannotBody')}
            </Section>
          )}
        </div>

        <AlertDialogFooter>
          <AlertDialogCancel onClick={() => settle(false)}>
            {t('common.cancel')}
          </AlertDialogCancel>
          <AlertDialogAction onClick={() => settle(true)}>
            {review
              ? t('pluginStore.installConsent.allow')
              : t('pluginStore.installConsent.install')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )

  return { requestInstallConsent, dialog }
}
