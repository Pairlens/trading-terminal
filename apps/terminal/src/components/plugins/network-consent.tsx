// Copyright (c) 2026 Juan Ignacio Molina Estrada
// SPDX-License-Identifier: FSL-1.1-Apache-2.0
import { useTranslation } from 'react-i18next'
import { Globe } from 'lucide-react'

import { AlertDialogAction } from '@pairlens/ui/components/ui/alert-dialog'

import { PluginQuestion, QUESTION_ACTION } from './plugin-question'
import { usePendingQuestion } from './use-pending-question'
import type { ReactNode } from 'react'
import type { PluginFace } from './plugin-question'

export type NetworkConsentTarget = PluginFace & {
  name: string
  hosts: Array<string>
}

/**
 * Shared "allow this plugin to reach external servers?" question.
 * `requestNetworkConsent({ name, hosts })` resolves to the user's decision;
 * render `dialog` somewhere in the tree. On desktop the terminal only permits
 * network egress to hosts the user has explicitly allowed: this is the "be
 * upfront about what your terminal connects to" step. Approving persists a
 * grant and reloads to apply the widened CSP (handled by the caller).
 */
export function useNetworkConsent(): {
  requestNetworkConsent: (target: NetworkConsentTarget) => Promise<boolean>
  dialog: ReactNode
} {
  const { t } = useTranslation()
  const { target, open, ask, settle } =
    usePendingQuestion<NetworkConsentTarget>()

  const dialog = (
    <PluginQuestion
      open={open}
      onRefuse={() => settle(false)}
      face={target ?? undefined}
      title={t('pluginStore.network.title', { name: target?.name ?? '' })}
      description={t('pluginStore.network.description')}
      refuse={t('pluginStore.network.deny')}
      action={
        <AlertDialogAction
          className={QUESTION_ACTION}
          onClick={() => settle(true)}
        >
          {t('pluginStore.network.allow')}
        </AlertDialogAction>
      }
    >
      <p className="mt-5 text-sm text-muted-foreground">
        {t('pluginStore.network.hostsIntro')}
      </p>
      <ul className="mt-2 grid max-h-44 gap-2 overflow-y-auto rounded-xl bg-well px-4 py-3.5 font-mono text-sm font-medium">
        {target?.hosts.map((host) => (
          <li
            key={host}
            className="grid grid-cols-[18px_minmax(0,1fr)] gap-2.5 break-all"
          >
            <Globe
              className="mt-0.5 size-4 text-muted-foreground"
              aria-hidden
            />
            {host}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-muted-foreground">
        {t('pluginStore.network.reloadNote')}
      </p>
    </PluginQuestion>
  )

  return { requestNetworkConsent: ask, dialog }
}
